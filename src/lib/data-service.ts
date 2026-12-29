import { Medicine, Batch, Supplier, Profile, AuditLogEntry, StockMovement, Sale, RegisterLedgerEntry, RegisterMedicineTotal } from '@/types/database';
import { createClient } from './supabase/client';
import { INITIAL_MEDICINES, INITIAL_BATCHES, INITIAL_SUPPLIERS, INITIAL_TEST_PROFILES, INITIAL_AUDIT_LOGS, INITIAL_STOCK_MOVEMENTS, INITIAL_REGISTER_LEDGER, INITIAL_REGISTER_TOTALS } from './mockData';

// Local storage key for offline persistence when Supabase keys are not set yet
const STORAGE_KEY_MEDICINES = 'drrk_pharmacy_medicines';
const STORAGE_KEY_BATCHES = 'drrk_pharmacy_batches';
const STORAGE_KEY_SUPPLIERS = 'drrk_pharmacy_suppliers';
const STORAGE_KEY_AUDIT = 'drrk_pharmacy_audit';
const STORAGE_KEY_USERS = 'drrk_pharmacy_users';
const STORAGE_KEY_MOVEMENTS = 'drrk_pharmacy_stock_movements';
const STORAGE_KEY_SALES = 'drrk_pharmacy_sales';
const STORAGE_KEY_DATASET_VERSION = 'drrk_dataset_version';
const CURRENT_DATASET_VERSION = 'stock_register_2026_v6';

function ensureCleanDatasetCache() {
  if (typeof window === 'undefined') return;
  try {
    if (localStorage.getItem(STORAGE_KEY_DATASET_VERSION) !== CURRENT_DATASET_VERSION) {
      [
        STORAGE_KEY_MEDICINES,
        STORAGE_KEY_BATCHES,
        STORAGE_KEY_AUDIT,
        STORAGE_KEY_MOVEMENTS,
        STORAGE_KEY_SALES,
        STORAGE_KEY_USERS,
      ].forEach((k) => localStorage.removeItem(k));
      localStorage.setItem(STORAGE_KEY_DATASET_VERSION, CURRENT_DATASET_VERSION);
    }
  } catch {
    // ignore storage errors
  }
}

export function isSupabaseConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
    process.env.NEXT_PUBLIC_SUPABASE_URL.startsWith('http') &&
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY &&
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY.length > 20
  );
}

// In-browser local storage helpers for demo mode
function getLocal<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  ensureCleanDatasetCache();
  try {
    const item = localStorage.getItem(key);
    return item ? JSON.parse(item) : fallback;
  } catch {
    return fallback;
  }
}

function setLocal<T>(key: string, value: T) {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (e) {
    console.warn('LocalStorage error:', e);
  }
}

export function notifyDataUpdated() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('drrk-data-updated'));
  }
}

let cachedLiveMedicines: Medicine[] | null = null;
let cachedLiveBatches: Batch[] | null = null;
let cachedLiveMovements: StockMovement[] | null = null;

function getMedicinesSnapshot(): Medicine[] {
  return cachedLiveMedicines ?? getLocal<Medicine[]>(STORAGE_KEY_MEDICINES, INITIAL_MEDICINES);
}

function getBatchesSnapshot(): Batch[] {
  return cachedLiveBatches ?? getLocal<Batch[]>(STORAGE_KEY_BATCHES, INITIAL_BATCHES);
}

export function subscribeToRealtimeUpdates(onUpdate: () => void): () => void {
  if (typeof window === 'undefined') return () => {};

  let timer: ReturnType<typeof setTimeout> | null = null;
  const trigger = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => onUpdate(), 180);
  };

  window.addEventListener('drrk-data-updated', trigger);
  window.addEventListener('storage', trigger);

  const supabase = isSupabaseConfigured() ? createClient() : null;
  const channel = supabase
    ? supabase
        .channel(`drrk-live-sync-${Math.random().toString(36).slice(2, 8)}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'medicines' }, trigger)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'batches' }, trigger)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'stock_movements' }, trigger)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'sales' }, trigger)
        .subscribe()
    : null;

  return () => {
    if (timer) clearTimeout(timer);
    window.removeEventListener('drrk-data-updated', trigger);
    window.removeEventListener('storage', trigger);
    if (supabase && channel) {
      supabase.removeChannel(channel);
    }
  };
}

// ----------------------------------------------------------------------
// MEDICINES & BATCHES
// ----------------------------------------------------------------------

export async function fetchMedicines(): Promise<Medicine[]> {
  const configured = isSupabaseConfigured();

  if (configured) {
    // In browser, call our secure server API route which uses service role key
    if (typeof window !== 'undefined') {
      try {
        const res = await fetch('/api/inventory');
        if (res.ok) {
          const json = await res.json();
          if (json.success && Array.isArray(json.medicines) && json.medicines.length > 0) {
            cachedLiveMedicines = json.medicines;
            cachedLiveBatches = json.batches || [];
            return processMedicinesWithBatches(json.medicines, json.batches || []);
          }
        }
      } catch (e) {
        console.warn('API /api/inventory fetch failed, trying direct client:', e);
      }
    }

    const supabase = createClient();
    if (supabase) {
      try {
        const { data: medicinesData, error: medError } = await supabase
          .from('medicines')
          .select('*')
          .eq('is_active', true)
          .order('name');

        if (!medError && medicinesData && medicinesData.length > 0) {
          const { data: batchesData } = await supabase
            .from('batches')
            .select('*')
            .eq('is_active', true)
            .order('expiry_date', { ascending: true });

          cachedLiveMedicines = medicinesData;
          cachedLiveBatches = batchesData || [];
          return processMedicinesWithBatches(medicinesData, batchesData || []);
        }
      } catch (err) {
        console.error('Supabase fetch failed, falling back to local data:', err);
      }
    }
  }

  // Fallback to local storage or initial seed
  const localMeds = getLocal<Medicine[]>(STORAGE_KEY_MEDICINES, INITIAL_MEDICINES);
  const localBatches = getLocal<Batch[]>(STORAGE_KEY_BATCHES, INITIAL_BATCHES);
  return processMedicinesWithBatches(localMeds, localBatches);
}

export async function fetchMedicineById(id: string): Promise<Medicine | null> {
  const all = await fetchMedicines();
  return all.find((m) => m.id === id) || null;
}

export async function saveMedicine(
  medicineData: Partial<Medicine>,
  currentUser?: { id: string; name: string }
): Promise<{ success: boolean; data?: Medicine; error?: string }> {
  const configured = isSupabaseConfigured();

  if (configured && typeof window !== 'undefined') {
    try {
      const res = await fetch('/api/inventory', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'save_medicine',
          medicine: medicineData,
          userId: currentUser?.id,
          userName: currentUser?.name,
        }),
      });
      const json = await res.json();
      if (res.ok && json.success && json.data) {
        notifyDataUpdated();
        return { success: true, data: json.data };
      }
    } catch (err) {
      console.warn('API /api/inventory save_medicine failed:', err);
    }
  }

  const supabase = configured ? createClient() : null;

  if (supabase) {
    try {
      if (medicineData.id) {
        // Update
        const { data, error } = await supabase
          .from('medicines')
          .update({
            name: medicineData.name,
            generic_name: medicineData.generic_name,
            manufacturer: medicineData.manufacturer,
            category: medicineData.category,
            strength: medicineData.strength,
            unit_pack_size: medicineData.unit_pack_size,
            hsn_code: medicineData.hsn_code,
            tax_gst_percentage: medicineData.tax_gst_percentage,
            mrp: medicineData.mrp,
            default_supplier_id: medicineData.default_supplier_id || null,
            reorder_level: medicineData.reorder_level,
            prescription_required: medicineData.prescription_required,
            updated_at: new Date().toISOString(),
          })
          .eq('id', medicineData.id)
          .select()
          .single();

        if (error) throw error;
        notifyDataUpdated();
        return { success: true, data };
      } else {
        // Insert
        const { data, error } = await supabase
          .from('medicines')
          .insert({
            name: medicineData.name,
            generic_name: medicineData.generic_name,
            manufacturer: medicineData.manufacturer,
            category: medicineData.category,
            strength: medicineData.strength,
            unit_pack_size: medicineData.unit_pack_size,
            hsn_code: medicineData.hsn_code || '3004',
            tax_gst_percentage: medicineData.tax_gst_percentage || 12,
            mrp: medicineData.mrp || 0,
            default_supplier_id: medicineData.default_supplier_id || null,
            reorder_level: medicineData.reorder_level ?? 20,
            prescription_required: medicineData.prescription_required || false,
            is_active: true,
          })
          .select()
          .single();

        if (error) throw error;
        notifyDataUpdated();
        return { success: true, data };
      }
    } catch (err: unknown) {
      console.warn('Supabase saveMedicine failed, falling back to local storage:', err);
    }
  }

  // Local storage fallback
  const meds = getLocal<Medicine[]>(STORAGE_KEY_MEDICINES, INITIAL_MEDICINES);
  let updatedMed: Medicine;

  if (medicineData.id) {
    const idx = meds.findIndex((m) => m.id === medicineData.id);
    if (idx >= 0) {
      updatedMed = { ...meds[idx], ...medicineData, updated_at: new Date().toISOString() };
      meds[idx] = updatedMed;
      recordMockAudit('medicines', updatedMed.id, 'UPDATE', meds[idx], updatedMed, currentUser);
    } else {
      return { success: false, error: 'Medicine not found' };
    }
  } else {
    updatedMed = {
      id: 'med-' + Date.now(),
      name: medicineData.name || '',
      generic_name: medicineData.generic_name || '',
      manufacturer: medicineData.manufacturer || '',
      category: medicineData.category || 'Tablet',
      strength: medicineData.strength || '',
      unit_pack_size: medicineData.unit_pack_size || '',
      hsn_code: medicineData.hsn_code || '3004',
      tax_gst_percentage: medicineData.tax_gst_percentage || 12,
      mrp: medicineData.mrp || 0,
      default_supplier_id: medicineData.default_supplier_id || null,
      reorder_level: medicineData.reorder_level ?? 20,
      prescription_required: medicineData.prescription_required || false,
      is_active: true,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    meds.unshift(updatedMed);
    recordMockAudit('medicines', updatedMed.id, 'INSERT', null, updatedMed, currentUser);
  }

  setLocal(STORAGE_KEY_MEDICINES, meds);
  return { success: true, data: updatedMed };
}

export async function softDeleteMedicine(
  id: string,
  currentUser?: { id: string; name: string }
): Promise<{ success: boolean; error?: string }> {
  const configured = isSupabaseConfigured();
  const supabase = configured ? createClient() : null;

  if (supabase) {
    try {
      const { error } = await supabase
        .from('medicines')
        .update({ is_active: false, updated_at: new Date().toISOString() })
        .eq('id', id);

      if (error) throw error;
      notifyDataUpdated();
      return { success: true };
    } catch (err: unknown) {
      console.warn('Supabase softDeleteMedicine failed, falling back to local storage:', err);
    }
  }

  // Local storage fallback
  const meds = getLocal<Medicine[]>(STORAGE_KEY_MEDICINES, INITIAL_MEDICINES);
  const med = meds.find((m) => m.id === id);
  if (med) {
    med.is_active = false;
    setLocal(STORAGE_KEY_MEDICINES, meds);
    recordMockAudit('medicines', id, 'SOFT_DELETE', { is_active: true }, { is_active: false }, currentUser);
  }
  return { success: true };
}

// ----------------------------------------------------------------------
// BATCH MANAGEMENT
// ----------------------------------------------------------------------

export async function saveBatch(
  batchData: Partial<Batch>,
  currentUser?: { id: string; name: string },
  options?: { skipInitialMovement?: boolean }
): Promise<{ success: boolean; data?: Batch; error?: string }> {
  const configured = isSupabaseConfigured();

  if (configured && typeof window !== 'undefined') {
    try {
      const res = await fetch('/api/inventory', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'save_batch',
          batch: batchData,
          skipInitialMovement: options?.skipInitialMovement,
          userId: currentUser?.id,
          userName: currentUser?.name,
        }),
      });
      const json = await res.json();
      if (res.ok && json.success && json.data) {
        notifyDataUpdated();
        return { success: true, data: json.data };
      }
    } catch (err) {
      console.warn('API /api/inventory save_batch failed:', err);
    }
  }

  const supabase = configured ? createClient() : null;

  if (supabase) {
    try {
      if (batchData.id) {
        // Update batch
        const { data, error } = await supabase
          .from('batches')
          .update({
            batch_number: batchData.batch_number,
            expiry_date: batchData.expiry_date,
            quantity: batchData.quantity,
            purchase_price: batchData.purchase_price,
            mrp: batchData.mrp,
            supplier_id: batchData.supplier_id || null,
            storage_location: batchData.storage_location || null,
            updated_at: new Date().toISOString(),
          })
          .eq('id', batchData.id)
          .select()
          .single();

        if (error) throw error;
        notifyDataUpdated();
        return { success: true, data };
      } else {
        // Insert batch
        const { data, error } = await supabase
          .from('batches')
          .insert({
            medicine_id: batchData.medicine_id,
            batch_number: batchData.batch_number,
            expiry_date: batchData.expiry_date,
            quantity: batchData.quantity || 0,
            purchase_price: batchData.purchase_price || 0,
            mrp: batchData.mrp || 0,
            supplier_id: batchData.supplier_id || null,
            storage_location: batchData.storage_location || null,
            is_active: true,
          })
          .select()
          .single();

        if (error) throw error;

        // Record stock movement
        if (data && batchData.quantity) {
          const baseBatchMove = {
            medicine_id: batchData.medicine_id,
            batch_id: data.id,
            movement_type: 'initial',
            quantity_change: batchData.quantity,
            balance_after: batchData.quantity,
            reason: 'Batch creation',
            created_by: currentUser?.id || null,
          };
          const { error: bmErr } = await supabase.from('stock_movements').insert({
            ...baseBatchMove,
            unit_cost: batchData.purchase_price || 0,
            mrp: batchData.mrp || 0,
            bill_amount: Number(((batchData.quantity || 0) * (batchData.purchase_price || 0)).toFixed(2)),
          });
          if (bmErr && (bmErr.message.includes('schema cache') || bmErr.message.includes('does not exist'))) {
            await supabase.from('stock_movements').insert(baseBatchMove);
          }
        }

        notifyDataUpdated();
        return { success: true, data };
      }
    } catch (err: unknown) {
      console.warn('Supabase saveBatch failed, falling back to local storage:', err);
    }
  }

  // Local storage fallback
  const batches = [...getLocal<Batch[]>(STORAGE_KEY_BATCHES, INITIAL_BATCHES)];
  const meds = getLocal<Medicine[]>(STORAGE_KEY_MEDICINES, INITIAL_MEDICINES);
  const storedMovements = getLocal<StockMovement[]>(STORAGE_KEY_MOVEMENTS, INITIAL_STOCK_MOVEMENTS);
  const allMovements = storedMovements.length > 0 ? [...storedMovements] : [...INITIAL_STOCK_MOVEMENTS];
  let updatedBatch: Batch;

  if (batchData.id) {
    const idx = batches.findIndex((b) => b.id === batchData.id);
    if (idx >= 0) {
      const prevQty = batches[idx].quantity || 0;
      const newQty = batchData.quantity ?? prevQty;
      const qtyDiff = newQty - prevQty;
      updatedBatch = { ...batches[idx], ...batchData, updated_at: new Date().toISOString() };
      batches[idx] = updatedBatch;
      recordMockAudit('batches', updatedBatch.id, 'UPDATE', batches[idx], updatedBatch, currentUser);

      if (qtyDiff !== 0) {
        const med = meds.find((m) => m.id === updatedBatch.medicine_id);
        allMovements.unshift({
          id: `sm-batch-${Date.now()}`,
          medicine_id: updatedBatch.medicine_id,
          batch_id: updatedBatch.id,
          movement_type: 'adjustment',
          quantity_change: qtyDiff,
          balance_after: newQty,
          reason: `Batch ${updatedBatch.batch_number} stock updated (${prevQty} -> ${newQty})`,
          created_by: currentUser?.id,
          created_by_name: currentUser?.name || 'Staff',
          created_at: new Date().toISOString(),
          medicine_name: med?.name || 'Medicine',
          batch_number: updatedBatch.batch_number,
          unit_cost: updatedBatch.purchase_price,
          mrp: updatedBatch.mrp,
        });
        setLocal(STORAGE_KEY_MOVEMENTS, allMovements);
      }
    } else {
      return { success: false, error: 'Batch not found' };
    }
  } else {
    updatedBatch = {
      id: 'batch-' + Date.now(),
      medicine_id: batchData.medicine_id!,
      batch_number: batchData.batch_number || '',
      expiry_date: batchData.expiry_date || new Date().toISOString().split('T')[0],
      quantity: batchData.quantity || 0,
      purchase_price: batchData.purchase_price || 0,
      mrp: batchData.mrp || 0,
      supplier_id: batchData.supplier_id || null,
      storage_location: batchData.storage_location || 'General Shelf',
      is_active: true,
      created_at: new Date().toISOString(),
    };
    batches.push(updatedBatch);
    recordMockAudit('batches', updatedBatch.id, 'INSERT', null, updatedBatch, currentUser);

    if (updatedBatch.quantity > 0) {
      const med = meds.find((m) => m.id === updatedBatch.medicine_id);
      allMovements.unshift({
        id: `sm-batch-${Date.now()}`,
        medicine_id: updatedBatch.medicine_id,
        batch_id: updatedBatch.id,
        movement_type: 'purchase',
        quantity_change: updatedBatch.quantity,
        balance_after: updatedBatch.quantity,
        reason: `New batch ${updatedBatch.batch_number} added`,
        created_by: currentUser?.id,
        created_by_name: currentUser?.name || 'Staff',
        created_at: new Date().toISOString(),
        medicine_name: med?.name || 'Medicine',
        batch_number: updatedBatch.batch_number,
        unit_cost: updatedBatch.purchase_price,
        mrp: updatedBatch.mrp,
        bill_amount: Number((updatedBatch.quantity * (updatedBatch.purchase_price || 0)).toFixed(2)),
      });
      setLocal(STORAGE_KEY_MOVEMENTS, allMovements);
    }
  }

  setLocal(STORAGE_KEY_BATCHES, batches);
  notifyDataUpdated();
  return { success: true, data: updatedBatch };
}

export async function softDeleteBatch(
  id: string,
  currentUser?: { id: string; name: string }
): Promise<{ success: boolean; error?: string }> {
  const configured = isSupabaseConfigured();
  const supabase = configured ? createClient() : null;

  if (supabase) {
    try {
      const { error } = await supabase
        .from('batches')
        .update({ is_active: false, updated_at: new Date().toISOString() })
        .eq('id', id);

      if (error) throw error;
      notifyDataUpdated();
      return { success: true };
    } catch (err: unknown) {
      console.warn('Supabase softDeleteBatch failed, falling back to local storage:', err);
    }
  }

  // Local fallback
  const batches = getLocal<Batch[]>(STORAGE_KEY_BATCHES, INITIAL_BATCHES);
  const b = batches.find((item) => item.id === id);
  if (b) {
    b.is_active = false;
    setLocal(STORAGE_KEY_BATCHES, batches);
    recordMockAudit('batches', id, 'SOFT_DELETE', { is_active: true }, { is_active: false }, currentUser);
  }
  return { success: true };
}

// ----------------------------------------------------------------------
// SUPPLIERS
// ----------------------------------------------------------------------

export async function fetchSuppliers(): Promise<Supplier[]> {
  const configured = isSupabaseConfigured();

  if (configured) {
    if (typeof window !== 'undefined') {
      try {
        const res = await fetch('/api/suppliers');
        if (res.ok) {
          const json = await res.json();
          if (json.success && Array.isArray(json.suppliers) && json.suppliers.length > 0) {
            return json.suppliers;
          }
        }
      } catch (e) {
        console.warn('API /api/suppliers fetch failed:', e);
      }
    }

    const supabase = createClient();
    if (supabase) {
      try {
        const { data, error } = await supabase
          .from('suppliers')
          .select('*')
          .eq('is_active', true)
          .order('name');

        if (!error && data && data.length > 0) return data;
      } catch (e) {
        console.error('Fetch suppliers failed:', e);
      }
    }
  }

  return getLocal<Supplier[]>(STORAGE_KEY_SUPPLIERS, INITIAL_SUPPLIERS);
}

// ----------------------------------------------------------------------
// USERS MANAGEMENT (Admin only)
// ----------------------------------------------------------------------

export async function fetchUsers(): Promise<Profile[]> {
  const configured = isSupabaseConfigured();

  if (configured && typeof window !== 'undefined') {
    try {
      const res = await fetch('/api/admin/create-user');
      if (res.ok) {
        const json = await res.json();
        if (json.success && Array.isArray(json.users) && json.users.length > 0) {
          return json.users;
        }
      }
    } catch (e) {
      console.warn('API /api/admin/create-user GET failed:', e);
    }
  }

  const supabase = configured ? createClient() : null;

  if (supabase) {
    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .order('created_at', { ascending: false });

      if (!error && data && data.length > 0) return data;
    } catch (e) {
      console.error('Fetch users error:', e);
    }
  }

  return getLocal<Profile[]>(STORAGE_KEY_USERS, INITIAL_TEST_PROFILES);
}

export async function updateUserRole(
  userId: string,
  role: 'admin' | 'pharmacist' | 'accountant',
  currentUser?: { id: string; name: string }
): Promise<{ success: boolean; error?: string }> {
  const configured = isSupabaseConfigured();

  if (configured && typeof window !== 'undefined') {
    try {
      const res = await fetch('/api/admin/create-user', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId, role }),
      });
      if (res.ok) {
        const json = await res.json();
        if (json.success) return { success: true };
      }
    } catch (e) {
      console.warn('API /api/admin/create-user PATCH failed:', e);
    }
  }

  const supabase = configured ? createClient() : null;

  if (supabase) {
    try {
      const { error } = await supabase
        .from('profiles')
        .update({ role, updated_at: new Date().toISOString() })
        .eq('id', userId);

      if (error) throw error;
      return { success: true };
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Role update error';
      return { success: false, error: message };
    }
  }

  // Local fallback
  const users = getLocal<Profile[]>(STORAGE_KEY_USERS, INITIAL_TEST_PROFILES);
  const u = users.find((item) => item.id === userId);
  if (u) {
    const oldRole = u.role;
    u.role = role;
    setLocal(STORAGE_KEY_USERS, users);
    recordMockAudit('profiles', userId, 'UPDATE', { role: oldRole }, { role }, currentUser);
  }
  return { success: true };
}

// ----------------------------------------------------------------------
// AUDIT LOG
// ----------------------------------------------------------------------

export async function fetchAuditLogs(): Promise<AuditLogEntry[]> {
  const configured = isSupabaseConfigured();
  const supabase = configured ? createClient() : null;

  if (supabase) {
    try {
      const { data, error } = await supabase
        .from('audit_log')
        .select('*')
        .order('changed_at', { ascending: false })
        .limit(100);

      if (!error && data) return data;
    } catch (e) {
      console.error('Fetch audit log error:', e);
    }
  }

  return getLocal<AuditLogEntry[]>(STORAGE_KEY_AUDIT, INITIAL_AUDIT_LOGS);
}

function recordMockAudit(
  table: string,
  recordId: string,
  action: 'INSERT' | 'UPDATE' | 'DELETE' | 'SOFT_DELETE',
  oldData: unknown,
  newData: unknown,
  user?: { id: string; name: string }
) {
  const logs = getLocal<AuditLogEntry[]>(STORAGE_KEY_AUDIT, INITIAL_AUDIT_LOGS);
  logs.unshift({
    id: 'aud-' + Date.now(),
    table_name: table,
    record_id: recordId,
    action,
    old_data: oldData as Record<string, unknown> | null,
    new_data: newData as Record<string, unknown> | null,
    changed_by: user?.id,
    changed_by_name: user?.name || 'Local Staff',
    changed_at: new Date().toISOString(),
  });
  setLocal(STORAGE_KEY_AUDIT, logs.slice(0, 100));
}

// ----------------------------------------------------------------------
// STOCK IN / OUT MOVEMENTS (STOCK LEDGER)
// ----------------------------------------------------------------------

export interface StockMovementSummary {
  movements: StockMovement[];
  summary: {
    total_in: number;
    total_out: number;
    net_balance: number;
  };
}

const MONTH_NAMES_UPPER = [
  'JANUARY',
  'FEBRUARY',
  'MARCH',
  'APRIL',
  'MAY',
  'JUNE',
  'JULY',
  'AUGUST',
  'SEPTEMBER',
  'OCTOBER',
  'NOVEMBER',
  'DECEMBER',
];

function getLiveMovementsSnapshot(): StockMovement[] {
  if (cachedLiveMovements !== null) {
    return cachedLiveMovements.filter((m) => !m.id.startsWith('dddddddd-'));
  }
  const stored = getLocal<StockMovement[]>(STORAGE_KEY_MOVEMENTS, INITIAL_STOCK_MOVEMENTS);
  const all = stored.length > 0 ? stored : INITIAL_STOCK_MOVEMENTS;
  return all.filter((m) => !m.id.startsWith('dddddddd-'));
}

function buildLiveRegisterForMedicine(
  medicineId: string,
  liveMovements: StockMovement[],
  allBatches: Batch[]
): { entries: RegisterLedgerEntry[]; total: RegisterMedicineTotal | null } {
  const baseEntries = INITIAL_REGISTER_LEDGER
    .filter((entry) => entry.medicine_id === medicineId)
    .map((entry) => ({ ...entry }))
    .sort((a, b) => a.start_date.localeCompare(b.start_date));

  const baseTotal = INITIAL_REGISTER_TOTALS.find((t) => t.medicine_id === medicineId);
  const medLiveMovements = liveMovements
    .filter((m) => m.medicine_id === medicineId)
    .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());

  if (medLiveMovements.length === 0) {
    return {
      entries: baseEntries,
      total: baseTotal ? { ...baseTotal } : null,
    };
  }

  let liveRec = 0;
  let liveFree = 0;
  let liveUsed = 0;
  let liveBill = 0;
  let liveSell = 0;

  for (const mv of medLiveMovements) {
    // POS counter sales & returns are tracked directly in `sales` / `sale_items`
    // so exclude them here to avoid double-counting against POS revenue & returns.
    const isPosMovement =
      (mv.movement_type === 'sale' || mv.movement_type === 'return') &&
      (Boolean(mv.reference_id) ||
        (mv.reason || '').includes('Counter Bill #') ||
        (mv.reason || '').includes('Return on Bill #'));
    if (isPosMovement) {
      continue;
    }

    const ym = (mv.created_at || new Date().toISOString()).slice(0, 7);
    const [yrStr, moStr] = ym.split('-');
    const yr = Number(yrStr) || 2026;
    const moIdx = Math.max(0, Math.min(11, (Number(moStr) || 12) - 1));
    const lastDay = new Date(yr, moIdx + 1, 0).getDate();

    let row = baseEntries.find((e) => (e.start_date || '').slice(0, 7) === ym);
    if (!row) {
      const prevBal = baseEntries.length
        ? baseEntries[baseEntries.length - 1].closing_balance
        : 0;
      row = {
        medicine_id: medicineId,
        month: `${MONTH_NAMES_UPPER[moIdx]} ${yr}`,
        period: `${MONTH_NAMES_UPPER[moIdx]} ${yr}`,
        start_date: `${ym}-01`,
        end_date: `${ym}-${String(lastDay).padStart(2, '0')}`,
        opening_balance: prevBal,
        received_raw: '',
        received: 0,
        raw_amount: 0,
        raw_mrp: 0,
        free_raw: '',
        free: 0,
        used_raw: '',
        used: 0,
        unit_cost: 0,
        cogs_amount: 0,
        mrp: 0,
        bill_raw: '',
        bill_amount: 0,
        sell_raw: '',
        sell_amount: 0,
        balance_raw: '',
        closing_balance: prevBal,
        closing_value_raw: '',
        closing_value: 0,
      };
      baseEntries.push(row);
      baseEntries.sort((a, b) => a.start_date.localeCompare(b.start_date));
    }

    if (mv.quantity_change > 0) {
      const freeAdd = Math.min(mv.quantity_change, mv.free_quantity || 0);
      const recAdd = mv.quantity_change - freeAdd;
      row.received += recAdd;
      row.received_raw = String(row.received);
      row.free += freeAdd;
      if (row.free > 0) row.free_raw = String(row.free);

      if (mv.unit_cost && mv.unit_cost > 0) {
        row.unit_cost = mv.unit_cost;
        row.raw_amount = mv.unit_cost;
      }
      if (mv.mrp && mv.mrp > 0) {
        row.mrp = mv.mrp;
        row.raw_mrp = mv.mrp;
      }
      const billAdd =
        mv.bill_amount !== undefined
          ? mv.bill_amount
          : Number((recAdd * (mv.unit_cost || row.unit_cost || 0)).toFixed(2));
      row.bill_amount = Number((row.bill_amount + billAdd).toFixed(2));
      if (row.bill_amount > 0) row.bill_raw = String(row.bill_amount);

      liveRec += recAdd;
      liveFree += freeAdd;
      liveBill += billAdd;
    } else if (mv.quantity_change < 0) {
      const usedAdd = Math.abs(mv.quantity_change);
      row.used += usedAdd;
      row.used_raw = String(row.used);
      const sellAdd =
        mv.sell_amount !== undefined
          ? mv.sell_amount
          : Number((usedAdd * (mv.mrp || row.mrp || 0)).toFixed(2));
      row.sell_amount = Number((row.sell_amount + sellAdd).toFixed(2));
      const cogsAdd = usedAdd * (mv.unit_cost || row.unit_cost || 0);
      row.cogs_amount = Number(((row.cogs_amount ?? (row.used - usedAdd) * (row.unit_cost || 0)) + cogsAdd).toFixed(2));
      if (row.sell_amount > 0) row.sell_raw = String(row.sell_amount);

      liveUsed += usedAdd;
      liveSell += sellAdd;
    }

    const rowDelta = row.received + row.free - row.used;
    const prevRowIdx = baseEntries.indexOf(row) - 1;
    const prevBal = prevRowIdx >= 0 ? baseEntries[prevRowIdx].closing_balance : row.opening_balance;
    row.opening_balance = prevBal;
    row.closing_balance = Math.max(0, prevBal + rowDelta);
    row.balance_raw = String(row.closing_balance);
  }

  // Recompute running closing balance forward from first touched month
  let running = 0;
  baseEntries.forEach((e, idx) => {
    if (idx === 0) {
      running = Math.max(0, (e.opening_balance || 0) + e.received + e.free - e.used);
    } else {
      e.opening_balance = running;
      running = Math.max(0, running + e.received + e.free - e.used);
    }
    const touchedByLive = medLiveMovements.some(
      (mv) => (mv.created_at || '').slice(0, 7) === (e.start_date || '').slice(0, 7)
    );
    if (touchedByLive) {
      e.closing_balance = running;
      e.balance_raw = String(running);
    } else {
      running = e.closing_balance;
    }
  });

  const medBatches = allBatches.filter((b) => b.medicine_id === medicineId && b.is_active !== false);
  const liveBatchStock =
    medBatches.length > 0
      ? medBatches.reduce((sum, b) => sum + (b.quantity || 0), 0)
      : running;

  const baseUnitVal =
    baseTotal && baseTotal.balance > 0 && baseTotal.closing_amount > 0
      ? baseTotal.closing_amount / baseTotal.balance
      : medBatches[0]?.mrp || 0;

  const totalObj: RegisterMedicineTotal = {
    medicine_id: medicineId,
    received: (baseTotal?.received || 0) + liveRec,
    free: (baseTotal?.free || 0) + liveFree,
    used: (baseTotal?.used || 0) + liveUsed,
    bill: Number(((baseTotal?.bill || 0) + liveBill).toFixed(2)),
    sell: Number(((baseTotal?.sell || 0) + liveSell).toFixed(2)),
    balance: liveBatchStock,
    balance_display: liveBatchStock === 0 ? 'NIL' : String(liveBatchStock),
    closing_amount: Number((liveBatchStock * baseUnitVal).toFixed(2)),
  };

  return { entries: baseEntries, total: totalObj };
}

export function fetchAllRegisterEntries(): RegisterLedgerEntry[] {
  const liveMovements = getLiveMovementsSnapshot();
  if (liveMovements.length === 0) return INITIAL_REGISTER_LEDGER;

  const allMeds = getMedicinesSnapshot();
  const allBatches = getBatchesSnapshot();
  const touchedMedIds = new Set(liveMovements.map((m) => m.medicine_id));

  const untouched = INITIAL_REGISTER_LEDGER.filter((e) => !touchedMedIds.has(e.medicine_id));
  const updated: RegisterLedgerEntry[] = [];
  touchedMedIds.forEach((id) => {
    if (allMeds.some((m) => m.id === id) || INITIAL_REGISTER_LEDGER.some((e) => e.medicine_id === id)) {
      updated.push(...buildLiveRegisterForMedicine(id, liveMovements, allBatches).entries);
    }
  });
  return [...untouched, ...updated];
}

export function fetchAllRegisterTotals(): RegisterMedicineTotal[] {
  const liveMovements = getLiveMovementsSnapshot();
  if (liveMovements.length === 0) return INITIAL_REGISTER_TOTALS;

  const allBatches = getBatchesSnapshot();
  const touchedMedIds = new Set(liveMovements.map((m) => m.medicine_id));

  const result = INITIAL_REGISTER_TOTALS.map((t) =>
    touchedMedIds.has(t.medicine_id)
      ? buildLiveRegisterForMedicine(t.medicine_id, liveMovements, allBatches).total || t
      : t
  );
  touchedMedIds.forEach((id) => {
    if (!INITIAL_REGISTER_TOTALS.some((t) => t.medicine_id === id)) {
      const built = buildLiveRegisterForMedicine(id, liveMovements, allBatches).total;
      if (built) result.push(built);
    }
  });
  return result;
}

export function fetchMedicineRegisterTotal(medicineId: string): RegisterMedicineTotal | null {
  const liveMovements = getLiveMovementsSnapshot();
  const allBatches = getBatchesSnapshot();
  return buildLiveRegisterForMedicine(medicineId, liveMovements, allBatches).total;
}

export function fetchMedicineRegisterEntries(medicineId: string): RegisterLedgerEntry[] {
  const liveMovements = getLiveMovementsSnapshot();
  const allBatches = getBatchesSnapshot();
  return buildLiveRegisterForMedicine(medicineId, liveMovements, allBatches).entries;
}

export async function fetchStockMovements(
  medicineId?: string,
  options?: { startDate?: string; endDate?: string }
): Promise<StockMovementSummary> {
  const configured = isSupabaseConfigured();

  const applyFilters = (rows: StockMovement[]) => {
    const start = options?.startDate?.trim();
    const end = options?.endDate?.trim();
    const filtered = rows
      .filter((m) => {
        if (medicineId && m.medicine_id !== medicineId) return false;
        const d = (m.created_at || '').slice(0, 10);
        if (start && d < start) return false;
        if (end && d > end) return false;
        return true;
      })
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

    let totalIn = 0;
    let totalOut = 0;
    filtered.forEach((m) => {
      if (m.quantity_change > 0) totalIn += m.quantity_change;
      else totalOut += Math.abs(m.quantity_change);
    });

    return {
      movements: filtered,
      summary: { total_in: totalIn, total_out: totalOut, net_balance: totalIn - totalOut },
    };
  };

  if (configured && typeof window !== 'undefined') {
    try {
      const url = medicineId
        ? `/api/stock-movements?medicine_id=${encodeURIComponent(medicineId)}`
        : '/api/stock-movements';
      const res = await fetch(url);
      if (res.ok) {
        const json = await res.json();
        if (json.success && Array.isArray(json.movements)) {
          if (!medicineId && json.movements.length > 0) {
            cachedLiveMovements = json.movements;
          } else if (medicineId && cachedLiveMovements !== null) {
            const other = cachedLiveMovements.filter((m) => m.medicine_id !== medicineId);
            cachedLiveMovements = [...json.movements, ...other];
          }
          return applyFilters(json.movements);
        }
      }
    } catch (e) {
      console.warn('API /api/stock-movements fetch failed:', e);
    }
  }

  // Fallback to local data (if browser cached an empty array earlier, seed with INITIAL_STOCK_MOVEMENTS)
  const stored = getLocal<StockMovement[]>(STORAGE_KEY_MOVEMENTS, INITIAL_STOCK_MOVEMENTS);
  const allMovements = stored.length > 0 ? stored : INITIAL_STOCK_MOVEMENTS;
  return applyFilters(allMovements);
}

export async function recordStockMovement(data: {
  medicine_id: string;
  batch_id?: string | null;
  movement_type: 'initial' | 'purchase' | 'sale' | 'adjustment' | 'return' | 'expired_disposal';
  quantity_change: number;
  movement_date?: string;
  reason?: string;
  created_by?: string;
  user_name?: string;
  free_quantity?: number;
  unit_cost?: number;
  mrp?: number;
  bill_amount?: number;
  sell_amount?: number;
}): Promise<{ success: boolean; movement?: StockMovement; error?: string }> {
  const configured = isSupabaseConfigured();

  if (configured && typeof window !== 'undefined') {
    try {
      const res = await fetch('/api/stock-movements', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      });
      if (res.ok) {
        const json = await res.json();
        if (json.success) {
          if (json.movement) {
            const prev = cachedLiveMovements ?? [];
            cachedLiveMovements = [json.movement, ...prev.filter((m) => m.id !== json.movement.id)];
          }
          notifyDataUpdated();
          return { success: true, movement: json.movement };
        }
      }
    } catch (e) {
      console.warn('API /api/stock-movements POST failed, falling back to local ledger:', e);
    }
  }

  // Local fallback: update batch stock and append movement with requested date
  const storedMovements = getLocal<StockMovement[]>(STORAGE_KEY_MOVEMENTS, INITIAL_STOCK_MOVEMENTS);
  const allMovements = storedMovements.length > 0 ? [...storedMovements] : [...INITIAL_STOCK_MOVEMENTS];
  const allMeds = getLocal<Medicine[]>(STORAGE_KEY_MEDICINES, INITIAL_MEDICINES);
  const allBatches = [...getLocal<Batch[]>(STORAGE_KEY_BATCHES, INITIAL_BATCHES)];

  const targetMed = allMeds.find((m) => m.id === data.medicine_id);
  let targetBatch = data.batch_id
    ? allBatches.find((b) => b.id === data.batch_id)
    : allBatches
        .filter((b) => b.medicine_id === data.medicine_id && b.is_active !== false)
        .sort((a, b) => new Date(a.expiry_date).getTime() - new Date(b.expiry_date).getTime())[0];

  let newBalance = Math.max(0, data.quantity_change);
  if (targetBatch) {
    newBalance = Math.max(0, (targetBatch.quantity || 0) + data.quantity_change);
    targetBatch.quantity = newBalance;
    if (data.unit_cost && data.unit_cost > 0) targetBatch.purchase_price = data.unit_cost;
    if (data.mrp && data.mrp > 0) targetBatch.mrp = data.mrp;
    targetBatch.updated_at = new Date().toISOString();
    setLocal(STORAGE_KEY_BATCHES, allBatches);
  }

  const createdAt = data.movement_date
    ? new Date(`${data.movement_date}T12:00:00.000Z`).toISOString()
    : new Date().toISOString();

  const newMovement: StockMovement = {
    id: 'sm-' + Date.now(),
    medicine_id: data.medicine_id,
    batch_id: targetBatch?.id || data.batch_id || null,
    movement_type: data.movement_type,
    quantity_change: data.quantity_change,
    balance_after: newBalance,
    reason: data.reason || 'Manual movement',
    created_by: data.created_by,
    created_by_name: data.user_name || 'Staff',
    created_at: createdAt,
    medicine_name: targetMed?.name || 'Medicine',
    batch_number: targetBatch?.batch_number || 'General Batch',
    free_quantity: data.free_quantity,
    unit_cost: data.unit_cost ?? targetBatch?.purchase_price,
    mrp: data.mrp ?? targetBatch?.mrp ?? targetMed?.mrp,
    bill_amount: data.bill_amount,
    sell_amount: data.sell_amount,
  };

  allMovements.unshift(newMovement);
  setLocal(STORAGE_KEY_MOVEMENTS, allMovements);
  notifyDataUpdated();
  recordMockAudit(
    'stock_movements',
    newMovement.id,
    data.quantity_change >= 0 ? 'INSERT' : 'UPDATE',
    null,
    newMovement,
    data.created_by ? { id: data.created_by, name: data.user_name || 'Staff' } : undefined
  );

  return { success: true, movement: newMovement };
}

// ----------------------------------------------------------------------
// FEFO & ALERT COMPUTATION LOGIC
// ----------------------------------------------------------------------

function processMedicinesWithBatches(medicines: Medicine[], batches: Batch[]): Medicine[] {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  // Group active batches by medicine_id
  const batchMap: Record<string, Batch[]> = {};
  for (const b of batches) {
    if (b.is_active === false) continue;

    const expDate = new Date(b.expiry_date);
    expDate.setHours(0, 0, 0, 0);
    const diffTime = expDate.getTime() - today.getTime();
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

    b.days_to_expiry = diffDays;
    if (diffDays <= 0) {
      b.expiry_status = 'expired'; // RED
    } else if (diffDays <= 90) {
      b.expiry_status = 'expiring_soon'; // AMBER
    } else {
      b.expiry_status = 'healthy';
    }

    if (!batchMap[b.medicine_id]) {
      batchMap[b.medicine_id] = [];
    }
    batchMap[b.medicine_id].push(b);
  }

  return medicines
    .filter((m) => m.is_active !== false)
    .map((m) => {
      // First-Expiry-First-Out (FEFO): sort ascending by expiry_date
      const medBatches = (batchMap[m.id] || []).sort(
        (a, b) => new Date(a.expiry_date).getTime() - new Date(b.expiry_date).getTime()
      );

      // Compute total active non-expired stock
      const totalStock = medBatches.reduce((acc, curr) => acc + (curr.quantity || 0), 0);
      const hasExpired = medBatches.some((b) => b.expiry_status === 'expired');
      const hasExpiringSoon = medBatches.some((b) => b.expiry_status === 'expiring_soon');
      const isLowStock = totalStock <= m.reorder_level;

      return {
        ...m,
        batches: medBatches,
        total_stock: totalStock,
        has_expired: hasExpired,
        has_expiring_soon: hasExpiringSoon,
        is_low_stock: isLowStock,
      };
    });
}

// ----------------------------------------------------------------------
// SALES BILLING & POS
// ----------------------------------------------------------------------

export async function fetchSales(search?: string): Promise<Sale[]> {
  try {
    const url = search ? `/api/sales?search=${encodeURIComponent(search)}` : '/api/sales';
    const res = await fetch(url, { cache: 'no-store' });
    const json = await res.json();
    if (res.ok && json.success && Array.isArray(json.sales)) {
      return json.sales;
    }
  } catch (err) {
    console.warn('API /api/sales fetch failed:', err);
  }
  const localSales = getLocal<Sale[]>(STORAGE_KEY_SALES, []);
  if (!search) return localSales;
  const q = search.toLowerCase().trim();
  return localSales.filter(
    (s) =>
      s.bill_number.toLowerCase().includes(q) ||
      (s.customer_name && s.customer_name.toLowerCase().includes(q)) ||
      (s.customer_phone && s.customer_phone.toLowerCase().includes(q))
  );
}

export async function recordSale(payload: {
  customer_name?: string;
  customer_phone?: string;
  doctor_name?: string;
  payment_method: string;
  discount_amount?: number;
  items: Array<{
    medicine_id: string;
    batch_id: string;
    quantity: number;
    unit_price: number;
    mrp: number;
    tax_percentage: number;
    medicine_name?: string;
  }>;
  user?: { id: string; name: string };
}): Promise<{ success: boolean; sale?: Sale; bill_number?: string; error?: string }> {
  try {
    const res = await fetch('/api/sales', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        customer_name: payload.customer_name,
        customer_phone: payload.customer_phone,
        doctor_name: payload.doctor_name,
        payment_method: payload.payment_method,
        discount_amount: payload.discount_amount || 0,
        items: payload.items,
        created_by: payload.user?.id || null,
        user_name: payload.user?.name || 'Counter Staff',
      }),
    });

    const json = await res.json();
    if (res.ok && !json.error) {
      notifyDataUpdated();
      return {
        success: true,
        sale: json.sale,
        bill_number: json.bill_number,
      };
    }
    if (res.status >= 400 && res.status < 500) {
      return { success: false, error: json.error || 'Failed to complete sale' };
    }
  } catch (err) {
    console.warn('API /api/sales POST failed, falling back to local billing:', err);
  }

  // Local billing fallback when Supabase is unreachable
  const localSales = [...getLocal<Sale[]>(STORAGE_KEY_SALES, [])];
  const allBatches = [...getLocal<Batch[]>(STORAGE_KEY_BATCHES, INITIAL_BATCHES)];
  const storedMovements = getLocal<StockMovement[]>(STORAGE_KEY_MOVEMENTS, INITIAL_STOCK_MOVEMENTS);
  const allMovements = storedMovements.length > 0 ? [...storedMovements] : [...INITIAL_STOCK_MOVEMENTS];

  const today = new Date();
  const datePrefix = today.toISOString().slice(0, 10).replace(/-/g, '');
  const billNumber = `DRRK-${datePrefix}-${String(localSales.length + 1).padStart(4, '0')}`;

  let subtotal = 0;
  let totalTax = 0;

  const validatedItems = payload.items.map((item, idx) => {
    const itemTotal = parseFloat((item.quantity * item.unit_price).toFixed(2));
    const itemTax = parseFloat(((itemTotal * (item.tax_percentage || 0)) / 100).toFixed(2));
    subtotal += itemTotal;
    totalTax += itemTax;

    const batch = allBatches.find((b) => b.id === item.batch_id);
    if (batch) {
      batch.quantity = Math.max(0, (batch.quantity || 0) - item.quantity);
      allMovements.unshift({
        id: `sm-${Date.now()}-${idx}`,
        medicine_id: item.medicine_id,
        batch_id: item.batch_id,
        movement_type: 'sale',
        quantity_change: -item.quantity,
        balance_after: batch.quantity,
        reason: `Sold in Counter Bill #${billNumber} to ${payload.customer_name || 'Counter Patient'}`,
        reference_id: `sale-local-${today.getTime()}`,
        created_at: today.toISOString(),
        medicine_name: item.medicine_name || 'Medicine',
        batch_number: batch.batch_number,
        created_by_name: payload.user?.name || 'Counter Staff',
        mrp: item.unit_price,
        sell_amount: itemTotal,
      });
    }

    return {
      id: `si-${Date.now()}-${idx}`,
      sale_id: `sale-${Date.now()}`,
      medicine_id: item.medicine_id,
      batch_id: item.batch_id,
      quantity: item.quantity,
      unit_price: item.unit_price,
      mrp: item.mrp,
      tax_percentage: item.tax_percentage,
      total_amount: itemTotal,
      medicine_name: item.medicine_name || 'Medicine',
      batch_number: batch?.batch_number || '',
      expiry_date: batch?.expiry_date || '',
    };
  });

  const discount = payload.discount_amount || 0;
  const netAmount = parseFloat(Math.max(0, subtotal + totalTax - discount).toFixed(2));
  const saleId = `sale-${Date.now()}`;
  const newSale: Sale = {
    id: saleId,
    bill_number: billNumber,
    customer_name: payload.customer_name?.trim() || 'Counter Patient',
    customer_phone: payload.customer_phone?.trim() || null,
    doctor_name: payload.doctor_name?.trim() || null,
    total_amount: parseFloat(subtotal.toFixed(2)),
    discount_amount: discount,
    tax_amount: parseFloat(totalTax.toFixed(2)),
    net_amount: netAmount,
    payment_method: (payload.payment_method as Sale['payment_method']) || 'cash',
    created_by: payload.user?.id || null,
    created_by_name: payload.user?.name || 'Counter Staff',
    is_active: true,
    created_at: today.toISOString(),
    items: validatedItems.map((vi) => ({ ...vi, sale_id: saleId })),
  };

  localSales.unshift(newSale);
  setLocal(STORAGE_KEY_SALES, localSales);
  setLocal(STORAGE_KEY_BATCHES, allBatches);
  setLocal(STORAGE_KEY_MOVEMENTS, allMovements);
  notifyDataUpdated();

  return {
    success: true,
    sale: newSale,
    bill_number: billNumber,
  };
}

