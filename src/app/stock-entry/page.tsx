'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Medicine, Supplier, StockMovement } from '@/types/database';
import {
  fetchMedicines,
  fetchSuppliers,
  fetchStockMovements,
  saveMedicine,
  saveBatch,
  recordStockMovement,
  subscribeToRealtimeUpdates,
} from '@/lib/data-service';
import { useAuth } from '@/lib/auth-context';
import {
  RefreshCw,
  Plus,
  Pill,
  Pencil,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  Save,
  FileText,
  Layers,
  ArrowRight,
  Calendar,
} from 'lucide-react';

const NEW_MEDICINE_CATEGORIES = [
  'Tablet',
  'Capsule',
  'Injection',
  'IV Infusion',
  'Syrup',
  'Suspension',
  'Ointment / Gel',
  'Eye / Ear Drops',
  'Inhaler / Rotacap',
  'Powder / Sachet',
  'Other',
];

const MONTHS_UPPER = [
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

const DRAFT_STORAGE_KEY = 'drrk_stock_entry_draft_v1';

interface QueuedEntry {
  queueId: string;
  mode: 'existing' | 'new';
  medicineId: string;
  medicineName: string;
  category: string;
  unitPackSize: string;
  strength: string;
  gstPct: number;
  prevBalance: number;
  entryDate: string;
  received: number;
  unitCost: number;
  mrp: number;
  free: number;
  used: number;
  billAmount: number;
  sellAmount: number;
  newBalance: number;
  closingAmount: number;
  batchNumber: string;
  expiryDate: string;
  createNewBatch: boolean;
  supplierId: string;
}

function defaultExpiry(): string {
  const d = new Date();
  d.setFullYear(d.getFullYear() + 2);
  return d.toISOString().slice(0, 10);
}

function monthLabelFromDate(dateStr: string): string {
  const mIdx = Number((dateStr || '').slice(5, 7)) - 1;
  const yr = (dateStr || '').slice(0, 4);
  if (mIdx >= 0 && mIdx < 12) return `${MONTHS_UPPER[mIdx]} ${yr}`;
  return 'CURRENT';
}

export default function StockEntryPage() {
  const { user, canEditInventory } = useAuth();
  const currency = process.env.NEXT_PUBLIC_CURRENCY_SYMBOL || '₹';

  const [medicines, setMedicines] = useState<Medicine[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [recentMovements, setRecentMovements] = useState<StockMovement[]>([]);
  const [loading, setLoading] = useState(true);

  // Mode Tabs: Restock Existing vs Add New Medicine
  const [mode, setMode] = useState<'existing' | 'new'>('existing');
  const [editingQueueId, setEditingQueueId] = useState<string | null>(null);

  // Step 1: Select Medicine / New Medicine Fields
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [selectedMedicineId, setSelectedMedicineId] = useState<string>('');
  const [newName, setNewName] = useState('');
  const [newCategory, setNewCategory] = useState('Tablet');
  const [newStrength, setNewStrength] = useState('');
  const [newPackSize, setNewPackSize] = useState('1 Unit');
  const [newGst, setNewGst] = useState('12');

  // Step 2: Stock & Pricing (Excel Register Columns)
  const [entryDate, setEntryDate] = useState('');
  const [receivedInput, setReceivedInput] = useState('');
  const [freeInput, setFreeInput] = useState('');
  const [unitCostInput, setUnitCostInput] = useState('');
  const [mrpInput, setMrpInput] = useState('');
  const [usedInput, setUsedInput] = useState('');
  const [billInput, setBillInput] = useState('');
  const [sellInput, setSellInput] = useState('');
  const [batchNumber, setBatchNumber] = useState('');
  const [expiryDate, setExpiryDate] = useState('');
  const [createNewBatch, setCreateNewBatch] = useState(false);
  const [supplierId, setSupplierId] = useState('');

  // Step 3: Queued Stock Entry List + Remarks
  const [entryList, setEntryList] = useState<QueuedEntry[]>([]);
  const [remarks, setRemarks] = useState('');

  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const loadData = async () => {
    try {
      setLoading(true);
      const [meds, sups, movRes] = await Promise.all([
        fetchMedicines(),
        fetchSuppliers(),
        fetchStockMovements(),
      ]);
      setMedicines(meds);
      setSuppliers(sups);
      setRecentMovements(movRes.movements.slice(0, 6));

      if (meds.length > 0 && !selectedMedicineId) {
        const first = meds[0];
        const firstBatch = first.batches?.[0];
        setSelectedCategory(first.category || 'ALL');
        setSelectedMedicineId(first.id);
        setUnitCostInput(firstBatch?.purchase_price ? String(firstBatch.purchase_price) : '');
        setMrpInput(first.mrp ? String(first.mrp) : firstBatch?.mrp ? String(firstBatch.mrp) : '');
        setBatchNumber(firstBatch?.batch_number || '');
        if (firstBatch?.expiry_date) setExpiryDate(firstBatch.expiry_date);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setEntryDate((prev) => prev || new Date().toISOString().slice(0, 10));
    setExpiryDate((prev) => prev || defaultExpiry());
    loadData();
    try {
      const savedDraft = localStorage.getItem(DRAFT_STORAGE_KEY);
      if (savedDraft) {
        const parsed = JSON.parse(savedDraft);
        if (Array.isArray(parsed.entryList)) setEntryList(parsed.entryList);
        if (typeof parsed.remarks === 'string') setRemarks(parsed.remarks);
      }
    } catch {
      // ignore invalid draft
    }
    return subscribeToRealtimeUpdates(loadData);
  }, []);

  const categories = useMemo(() => {
    const set = new Set<string>();
    medicines.forEach((m) => {
      if (m.category) set.add(m.category);
    });
    return ['ALL', ...Array.from(set).sort()];
  }, [medicines]);

  const categoryMedicines = useMemo(() => {
    if (selectedCategory === 'ALL') return medicines;
    return medicines.filter((m) => m.category === selectedCategory);
  }, [medicines, selectedCategory]);

  const activeMedicine = useMemo(
    () => medicines.find((m) => m.id === selectedMedicineId) || categoryMedicines[0] || null,
    [medicines, selectedMedicineId, categoryMedicines]
  );

  const applyMedicineDefaults = (med?: Medicine | null) => {
    if (!med) return;
    const batch = med.batches?.[0];
    setSelectedMedicineId(med.id);
    setUnitCostInput(batch?.purchase_price ? String(batch.purchase_price) : '');
    setMrpInput(med.mrp ? String(med.mrp) : batch?.mrp ? String(batch.mrp) : '');
    setBatchNumber(batch?.batch_number || '');
    setExpiryDate(batch?.expiry_date || defaultExpiry());
    setCreateNewBatch(false);
  };

  const handleCategoryChange = (cat: string) => {
    setSelectedCategory(cat);
    const list = cat === 'ALL' ? medicines : medicines.filter((m) => m.category === cat);
    if (list.length > 0) {
      applyMedicineDefaults(list[0]);
    } else {
      setSelectedMedicineId('');
    }
  };

  const handleModeSwitch = (nextMode: 'existing' | 'new') => {
    setMode(nextMode);
    setEditingQueueId(null);
    setErrorMsg(null);
    if (nextMode === 'new') {
      setNewName('');
      setNewStrength('');
      setUnitCostInput('');
      setMrpInput('');
      setReceivedInput('');
      setFreeInput('');
      setUsedInput('');
      setBillInput('');
      setSellInput('');
      setBatchNumber(`SR-${Date.now().toString().slice(-5)}`);
      setExpiryDate(defaultExpiry());
    } else {
      applyMedicineDefaults(activeMedicine || medicines[0]);
    }
  };

  // Live auto-calculations for preview & queueing
  const recQty = Math.max(0, Number(receivedInput) || 0);
  const freeQty = Math.max(0, Number(freeInput) || 0);
  const usedQty = Math.max(0, Number(usedInput) || 0);
  const unitCost = Math.max(0, Number(unitCostInput) || 0);
  const mrpVal = Math.max(0, Number(mrpInput) || 0);
  const computedBill =
    billInput !== '' ? Math.max(0, Number(billInput) || 0) : Number((recQty * unitCost).toFixed(2));
  const computedSell =
    sellInput !== '' ? Math.max(0, Number(sellInput) || 0) : Number((usedQty * mrpVal).toFixed(2));

  const currentPrevBal = mode === 'existing' ? activeMedicine?.total_stock || 0 : 0;
  const projectedBalance = Math.max(0, currentPrevBal + recQty + freeQty - usedQty);
  const projectedClosingVal = Number(
    (projectedBalance * (mrpVal > 0 ? mrpVal : unitCost)).toFixed(2)
  );

  const handleAddToList = () => {
    setErrorMsg(null);
    setSuccessMsg(null);

    if (mode === 'existing' && !activeMedicine) {
      setErrorMsg('Please select a category and medicine first.');
      return;
    }
    if (mode === 'new' && !newName.trim()) {
      setErrorMsg('Please enter the new medicine name.');
      return;
    }
    if (recQty === 0 && freeQty === 0 && usedQty === 0 && mode === 'existing') {
      setErrorMsg('Enter quantity in Received, Free, or Used before adding to the list.');
      return;
    }

    const item: QueuedEntry = {
      queueId: editingQueueId || `q-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      mode,
      medicineId: mode === 'existing' ? activeMedicine!.id : '',
      medicineName: mode === 'existing' ? activeMedicine!.name : newName.trim().toUpperCase(),
      category: mode === 'existing' ? activeMedicine!.category : newCategory,
      unitPackSize: mode === 'existing' ? activeMedicine!.unit_pack_size || '1 Unit' : newPackSize || '1 Unit',
      strength: mode === 'existing' ? activeMedicine!.strength || '' : newStrength.trim() || 'Standard',
      gstPct: mode === 'existing' ? activeMedicine!.tax_gst_percentage || 12 : Number(newGst) || 12,
      prevBalance: currentPrevBal,
      entryDate,
      received: recQty,
      unitCost,
      mrp: mrpVal,
      free: freeQty,
      used: usedQty,
      billAmount: computedBill,
      sellAmount: computedSell,
      newBalance: projectedBalance,
      closingAmount: projectedClosingVal,
      batchNumber: batchNumber.trim() || `SR-${Date.now().toString().slice(-5)}`,
      expiryDate: expiryDate || defaultExpiry(),
      createNewBatch: mode === 'new' ? true : createNewBatch,
      supplierId,
    };

    if (editingQueueId) {
      setEntryList((prev) => prev.map((q) => (q.queueId === editingQueueId ? item : q)));
      setEditingQueueId(null);
    } else {
      setEntryList((prev) => [...prev, item]);
    }

    // Reset quantities for next entry smoothly
    setReceivedInput('');
    setFreeInput('');
    setUsedInput('');
    setBillInput('');
    setSellInput('');
    if (mode === 'new') {
      setNewName('');
      setNewStrength('');
      setUnitCostInput('');
      setMrpInput('');
    }
  };

  const handleEditQueuedItem = (item: QueuedEntry) => {
    setEditingQueueId(item.queueId);
    setMode(item.mode);
    if (item.mode === 'existing') {
      setSelectedCategory(item.category || 'ALL');
      setSelectedMedicineId(item.medicineId);
    } else {
      setNewName(item.medicineName);
      setNewCategory(item.category);
      setNewStrength(item.strength);
      setNewPackSize(item.unitPackSize);
      setNewGst(String(item.gstPct));
    }
    setEntryDate(item.entryDate);
    setReceivedInput(item.received ? String(item.received) : '');
    setFreeInput(item.free ? String(item.free) : '');
    setUsedInput(item.used ? String(item.used) : '');
    setUnitCostInput(item.unitCost ? String(item.unitCost) : '');
    setMrpInput(item.mrp ? String(item.mrp) : '');
    setBillInput(item.billAmount ? String(item.billAmount) : '');
    setSellInput(item.sellAmount ? String(item.sellAmount) : '');
    setBatchNumber(item.batchNumber);
    setExpiryDate(item.expiryDate);
    setCreateNewBatch(item.createNewBatch);
    setSupplierId(item.supplierId);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleRemoveQueuedItem = (queueId: string) => {
    setEntryList((prev) => prev.filter((q) => q.queueId !== queueId));
    if (editingQueueId === queueId) setEditingQueueId(null);
  };

  const listTotals = useMemo(() => {
    return entryList.reduce(
      (acc, q) => {
        acc.received += q.received;
        acc.free += q.free;
        acc.used += q.used;
        acc.bill += q.billAmount;
        acc.sell += q.sellAmount;
        return acc;
      },
      { received: 0, free: 0, used: 0, bill: 0, sell: 0 }
    );
  }, [entryList]);

  const handleSaveAsDraft = () => {
    try {
      localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify({ entryList, remarks }));
      setSuccessMsg(`Saved draft (${entryList.length} item(s)) locally in this browser.`);
      setErrorMsg(null);
    } catch {
      setErrorMsg('Unable to save draft to browser storage.');
    }
  };

  const handleCancelList = () => {
    setEntryList([]);
    setRemarks('');
    setEditingQueueId(null);
    try {
      localStorage.removeItem(DRAFT_STORAGE_KEY);
    } catch {
      // ignore
    }
  };

  const handleSaveStockEntry = async () => {
    if (!canEditInventory) {
      setErrorMsg('Switch active user to Dr. Ramkumar (Admin) or Pharmacist (Uma / Abishek) to save stock.');
      return;
    }

    if (entryList.length === 0) {
      setErrorMsg('Your Stock Entry List is empty. Click "+ Add to List" first.');
      return;
    }

    setSaving(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    let savedMovements = 0;
    let newMedsCreated = 0;

    try {
      for (const q of entryList) {
        let targetMedId = q.medicineId;
        const matchedMed = medicines.find((m) => m.id === q.medicineId);
        let targetBatchId: string | null = matchedMed?.batches?.[0]?.id || null;

        if (q.mode === 'new') {
          const medRes = await saveMedicine(
            {
              name: q.medicineName,
              generic_name: q.medicineName,
              manufacturer: 'Stock Register Entry',
              category: q.category,
              strength: q.strength || 'Standard',
              unit_pack_size: q.unitPackSize || '1 Unit',
              hsn_code: '30049099',
              tax_gst_percentage: q.gstPct || 12,
              mrp: q.mrp,
              default_supplier_id: q.supplierId || null,
              reorder_level: 10,
              prescription_required: false,
            },
            user ? { id: user.id, name: user.full_name } : undefined
          );
          if (!medRes.success || !medRes.data) {
            throw new Error(medRes.error || `Failed to create medicine ${q.medicineName}`);
          }
          targetMedId = medRes.data.id;
          newMedsCreated++;

          const batchRes = await saveBatch(
            {
              medicine_id: targetMedId,
              batch_number: q.batchNumber,
              expiry_date: q.expiryDate,
              quantity: 0,
              purchase_price: q.unitCost,
              mrp: q.mrp,
              supplier_id: q.supplierId || null,
              storage_location: 'Main Pharmacy Rack',
            },
            user ? { id: user.id, name: user.full_name } : undefined,
            { skipInitialMovement: true }
          );
          if (batchRes.success && batchRes.data) {
            targetBatchId = batchRes.data.id;
          }
        } else if (q.createNewBatch || !targetBatchId) {
          const batchRes = await saveBatch(
            {
              medicine_id: targetMedId,
              batch_number: q.batchNumber,
              expiry_date: q.expiryDate,
              quantity: 0,
              purchase_price: q.unitCost,
              mrp: q.mrp,
              supplier_id: q.supplierId || null,
              storage_location: 'Main Pharmacy Rack',
            },
            user ? { id: user.id, name: user.full_name } : undefined,
            { skipInitialMovement: true }
          );
          if (batchRes.success && batchRes.data) {
            targetBatchId = batchRes.data.id;
          }
        }

        const noteSuffix = remarks.trim() ? ` | ${remarks.trim()}` : '';

        if (q.received > 0 || q.free > 0) {
          const resIn = await recordStockMovement({
            medicine_id: targetMedId,
            batch_id: targetBatchId,
            movement_type: 'purchase',
            quantity_change: q.received + q.free,
            movement_date: q.entryDate,
            reason: `Stock Entry (${monthLabelFromDate(q.entryDate)}): Rec ${q.received}${
              q.free > 0 ? ` + ${q.free} Free` : ''
            }${noteSuffix}`,
            created_by: user?.id,
            user_name: user?.full_name || 'Staff',
            free_quantity: q.free,
            unit_cost: q.unitCost,
            mrp: q.mrp,
            bill_amount: q.billAmount,
          });
          if (!resIn.success) throw new Error(resIn.error || 'Failed to save purchase movement');
          savedMovements++;
        }

        if (q.used > 0) {
          const resOut = await recordStockMovement({
            medicine_id: targetMedId,
            batch_id: targetBatchId,
            movement_type: 'sale',
            quantity_change: -q.used,
            movement_date: q.entryDate,
            reason: `Stock Entry Usage (${monthLabelFromDate(q.entryDate)}): Used ${q.used}${noteSuffix}`,
            created_by: user?.id,
            user_name: user?.full_name || 'Staff',
            unit_cost: q.unitCost,
            mrp: q.mrp,
            sell_amount: q.sellAmount,
          });
          if (!resOut.success) throw new Error(resOut.error || 'Failed to save usage movement');
          savedMovements++;
        }
      }

      handleCancelList();
      await loadData();
      setSuccessMsg(
        `Saved ${savedMovements} stock movement(s)${
          newMedsCreated > 0 ? ` and ${newMedsCreated} new medicine(s)` : ''
        } live to Supabase & Stock Register!`
      );
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save Stock Entry.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Mode Switcher Tabs: Restock Existing vs Add New Medicine */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-2xl bg-white p-1 border border-gray-200/80 shadow-2xs gap-1">
          <button
            type="button"
            onClick={() => handleModeSwitch('existing')}
            className={`flex items-center gap-2 px-4 sm:px-5 py-2.5 rounded-xl text-xs font-extrabold transition ${
              mode === 'existing'
                ? 'bg-[#132A24] text-[#D9F378] shadow-xs'
                : 'text-gray-600 hover:text-[#132A24]'
            }`}
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Restock Existing Medicine</span>
          </button>

          <button
            type="button"
            onClick={() => handleModeSwitch('new')}
            className={`flex items-center gap-2 px-4 sm:px-5 py-2.5 rounded-xl text-xs font-extrabold transition ${
              mode === 'new'
                ? 'bg-[#132A24] text-[#D9F378] shadow-xs'
                : 'text-gray-600 hover:text-[#132A24]'
            }`}
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add New Medicine</span>
          </button>
        </div>

        <Link
          href="/audit"
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white border border-gray-200 text-xs font-bold text-[#132A24] hover:bg-gray-50 shadow-2xs transition"
        >
          <Layers className="w-3.5 h-3.5 text-emerald-700" />
          <span>View Full Stock Register</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </Link>
      </div>

      {/* Feedback Alerts */}
      {errorMsg && (
        <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 flex items-center justify-between text-xs text-rose-800">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
            <span className="font-semibold">{errorMsg}</span>
          </div>
          <button type="button" onClick={() => setErrorMsg(null)} className="font-bold">
            ✕
          </button>
        </div>
      )}

      {successMsg && (
        <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-900">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span className="font-semibold">{successMsg}</span>
          </div>
          <Link
            href="/audit"
            className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-[#132A24] text-[#D9F378] text-[11px] font-bold"
          >
            Open Stock Register &amp; Charts →
          </Link>
        </div>
      )}

      {/* CARD 1: 3-STEP ENTRY FORM */}
      <div className="bg-white rounded-2xl border border-gray-200/80 p-4 sm:p-6 shadow-2xs space-y-5">
        {/* Step Indicator Row */}
        <div className="flex flex-wrap items-center gap-4 sm:gap-8 pb-3 border-b border-gray-100 text-xs font-extrabold">
          <div className="flex items-center gap-2 text-[#132A24]">
            <span className="w-6 h-6 rounded-full bg-[#132A24] text-[#D9F378] flex items-center justify-center text-[11px] font-black">
              1
            </span>
            <span>{mode === 'existing' ? 'Select Medicine' : 'New Medicine Details'}</span>
          </div>
          <div className="flex items-center gap-2 text-gray-500">
            <span className="w-6 h-6 rounded-full bg-[#F5F7F6] text-[#132A24] flex items-center justify-center text-[11px] font-black border border-gray-200">
              2
            </span>
            <span>Stock &amp; Pricing (Excel Columns)</span>
          </div>
          <div className="flex items-center gap-2 text-gray-500">
            <span className="w-6 h-6 rounded-full bg-[#F5F7F6] text-[#132A24] flex items-center justify-center text-[11px] font-black border border-gray-200">
              3
            </span>
            <span>Add to Entry List</span>
          </div>
        </div>

        {/* Step 1 Grid: Category -> Medicine Drop Box OR Type New + Medicine Preview Card */}
        {mode === 'existing' ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-end">
            <div className="lg:col-span-3">
              <label className="block text-[11px] font-extrabold text-[#132A24] mb-1.5">
                Category <span className="text-rose-500">*</span>
              </label>
              <select
                value={selectedCategory}
                onChange={(e) => handleCategoryChange(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 bg-white text-xs font-bold text-[#132A24] focus:outline-hidden focus:ring-2 focus:ring-[#D9F378]"
              >
                {categories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat === 'ALL' ? `All Categories (${medicines.length})` : cat}
                  </option>
                ))}
              </select>
            </div>

            <div className="lg:col-span-4">
              <label className="block text-[11px] font-extrabold text-[#132A24] mb-1.5">
                Medicine <span className="text-rose-500">*</span>
              </label>
              <select
                value={activeMedicine?.id || ''}
                onChange={(e) => {
                  const found = medicines.find((m) => m.id === e.target.value);
                  applyMedicineDefaults(found);
                }}
                className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 bg-white text-xs font-bold text-[#132A24] focus:outline-hidden focus:ring-2 focus:ring-[#D9F378]"
              >
                {categoryMedicines.map((med) => (
                  <option key={med.id} value={med.id}>
                    {med.name}
                  </option>
                ))}
              </select>
            </div>

            {/* Right Preview Pill Card matching reference mockup */}
            <div className="lg:col-span-5 rounded-2xl bg-[#F5F7F6] border border-gray-200/80 px-4 py-3 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-[#132A24] text-[#D9F378] flex items-center justify-center shrink-0">
                  <Pill className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs sm:text-sm font-black text-[#132A24] truncate">
                    {activeMedicine?.name || 'Select a Medicine'}
                  </p>
                  <p className="text-[11px] text-gray-500 truncate">
                    Category: <strong>{activeMedicine?.category || '—'}</strong> | Unit:{' '}
                    {activeMedicine?.unit_pack_size || '1 Unit'}
                  </p>
                </div>
              </div>
              <div className="text-right shrink-0">
                <span className="block text-[10px] font-bold text-gray-400">Current Balance</span>
                <span className="inline-block mt-0.5 px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-xs font-black font-mono">
                  {activeMedicine?.total_stock ?? 0} Units
                </span>
              </div>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3.5 items-end">
            <div className="lg:col-span-3">
              <label className="block text-[11px] font-extrabold text-[#132A24] mb-1.5">
                Category <span className="text-rose-500">*</span>
              </label>
              <select
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 bg-white text-xs font-bold text-[#132A24]"
              >
                {NEW_MEDICINE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div className="lg:col-span-4">
              <label className="block text-[11px] font-extrabold text-[#132A24] mb-1.5">
                New Medicine Name <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="e.g. INJ. MONOCEF 1G"
                className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-xs font-bold text-[#132A24]"
              />
            </div>
            <div className="lg:col-span-2">
              <label className="block text-[11px] font-extrabold text-[#132A24] mb-1.5">
                Strength
              </label>
              <input
                type="text"
                value={newStrength}
                onChange={(e) => setNewStrength(e.target.value)}
                placeholder="500MG / 1ML"
                className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-xs"
              />
            </div>
            <div className="lg:col-span-2">
              <label className="block text-[11px] font-extrabold text-[#132A24] mb-1.5">
                Pack / Unit
              </label>
              <input
                type="text"
                value={newPackSize}
                onChange={(e) => setNewPackSize(e.target.value)}
                placeholder="10 Tabs / Strip"
                className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-xs"
              />
            </div>
            <div className="lg:col-span-1">
              <label className="block text-[11px] font-extrabold text-[#132A24] mb-1.5">
                GST %
              </label>
              <input
                type="number"
                value={newGst}
                onChange={(e) => setNewGst(e.target.value)}
                className="w-full px-2.5 py-2.5 rounded-xl border border-gray-200 text-xs font-mono"
              />
            </div>
          </div>
        )}

        {/* Step 2 Grid: Excel Register Columns + Batch + Add to List */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-12 gap-3 items-end">
          <div className="col-span-2 sm:col-span-1 lg:col-span-2">
            <label className="block text-[11px] font-extrabold text-[#132A24] mb-1">
              Month / Date <span className="text-rose-500">*</span>
            </label>
            <input
              type="date"
              value={entryDate}
              onChange={(e) => setEntryDate(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-xs font-mono text-[#132A24]"
            />
          </div>

          <div className="lg:col-span-1">
            <label className="block text-[11px] font-extrabold text-[#132A24] mb-1">
              Received <span className="text-rose-500">*</span>
            </label>
            <input
              type="number"
              min="0"
              value={receivedInput}
              onChange={(e) => setReceivedInput(e.target.value)}
              placeholder="0"
              className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-xs font-mono font-bold text-emerald-700"
            />
          </div>

          <div className="lg:col-span-1">
            <label className="block text-[11px] font-extrabold text-[#132A24] mb-1">
              Free
            </label>
            <input
              type="number"
              min="0"
              value={freeInput}
              onChange={(e) => setFreeInput(e.target.value)}
              placeholder="0"
              className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-xs font-mono"
            />
          </div>

          <div className="lg:col-span-1">
            <label className="block text-[11px] font-extrabold text-[#132A24] mb-1">
              Amount ({currency})
            </label>
            <input
              type="number"
              min="0"
              step="0.01"
              value={unitCostInput}
              onChange={(e) => setUnitCostInput(e.target.value)}
              placeholder="0.00"
              className="w-full px-2.5 py-2.5 rounded-xl border border-gray-200 text-xs font-mono"
            />
          </div>

          <div className="lg:col-span-1">
            <label className="block text-[11px] font-extrabold text-[#132A24] mb-1">
              MRP ({currency})
            </label>
            <input
              type="number"
              min="0"
              step="0.01"
              value={mrpInput}
              onChange={(e) => setMrpInput(e.target.value)}
              placeholder="0.00"
              className="w-full px-2.5 py-2.5 rounded-xl border border-gray-200 text-xs font-mono"
            />
          </div>

          <div className="lg:col-span-1">
            <label className="block text-[11px] font-extrabold text-[#132A24] mb-1">
              Used
            </label>
            <input
              type="number"
              min="0"
              value={usedInput}
              onChange={(e) => setUsedInput(e.target.value)}
              placeholder="0"
              className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-xs font-mono font-bold text-rose-700"
            />
          </div>

          <div className="lg:col-span-1">
            <label className="block text-[11px] font-extrabold text-[#132A24] mb-1">
              Bill ({currency})
            </label>
            <input
              type="number"
              min="0"
              step="0.01"
              value={billInput}
              onChange={(e) => setBillInput(e.target.value)}
              placeholder={computedBill.toFixed(0)}
              className="w-full px-2.5 py-2.5 rounded-xl border border-gray-200 bg-[#F5F7F6] text-xs font-mono"
            />
          </div>

          <div className="lg:col-span-1">
            <label className="block text-[11px] font-extrabold text-[#132A24] mb-1">
              Sell ({currency})
            </label>
            <input
              type="number"
              min="0"
              step="0.01"
              value={sellInput}
              onChange={(e) => setSellInput(e.target.value)}
              placeholder={computedSell.toFixed(0)}
              className="w-full px-2.5 py-2.5 rounded-xl border border-gray-200 bg-[#F5F7F6] text-xs font-mono"
            />
          </div>

          <div className="lg:col-span-1">
            <label className="block text-[11px] font-extrabold text-[#132A24] mb-1">
              Batch No.
            </label>
            <input
              type="text"
              value={batchNumber}
              onChange={(e) => setBatchNumber(e.target.value)}
              placeholder="Batch #"
              className="w-full px-2.5 py-2.5 rounded-xl border border-gray-200 text-xs font-mono"
            />
          </div>

          <div className="lg:col-span-2 flex items-end gap-2 col-span-2 sm:col-span-3">
            <div className="flex-1 min-w-0">
              <label className="block text-[11px] font-extrabold text-[#132A24] mb-1">
                Expiry Date
              </label>
              <div className="relative">
                <input
                  type="date"
                  value={expiryDate}
                  onChange={(e) => setExpiryDate(e.target.value)}
                  className="w-full px-2.5 py-2.5 rounded-xl border border-gray-200 text-xs font-mono"
                />
              </div>
            </div>

            <button
              type="button"
              onClick={handleAddToList}
              disabled={loading}
              className="px-4 py-2.5 rounded-xl bg-[#132A24] hover:bg-[#1D3E37] text-[#D9F378] text-xs font-black inline-flex items-center gap-1.5 shadow-sm transition shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>{editingQueueId ? 'Update Row' : 'Add to List'}</span>
            </button>
          </div>
        </div>

        {/* Live New Balance Preview Strip + Supplier / New Batch Option */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-gray-100 text-[11px]">
          <div className="flex flex-wrap items-center gap-4">
            {mode === 'existing' && (
              <label className="inline-flex items-center gap-1.5 font-bold text-[#132A24]">
                <input
                  type="checkbox"
                  checked={createNewBatch}
                  onChange={(e) => setCreateNewBatch(e.target.checked)}
                  className="rounded border-gray-300"
                />
                <span>Create New Batch on Save</span>
              </label>
            )}
            <div className="flex items-center gap-1.5">
              <span className="font-bold text-gray-500">Supplier:</span>
              <select
                value={supplierId}
                onChange={(e) => setSupplierId(e.target.value)}
                className="px-2.5 py-1 rounded-lg border border-gray-200 bg-[#F5F7F6] text-[11px] font-semibold"
              >
                <option value="">Default Supplier</option>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex items-center gap-3 font-mono">
            <span className="text-gray-500">
              Projected Balance:{' '}
              <strong className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                {projectedBalance}
              </strong>
            </span>
            <span className="text-gray-500">
              Closing Value:{' '}
              <strong className="text-[#132A24]">
                {currency}
                {projectedClosingVal.toFixed(2)}
              </strong>
            </span>
          </div>
        </div>
      </div>

      {/* CARD 2: STOCK ENTRY LIST + TOTALS + SAVE */}
      <div className="bg-white rounded-2xl border border-gray-200/80 shadow-2xs overflow-hidden">
        <div className="px-5 py-4 border-b border-gray-100 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-[#132A24] text-[#D9F378] flex items-center justify-center">
              <FileText className="w-4 h-4" />
            </div>
            <h2 className="text-sm sm:text-base font-extrabold text-[#132A24]">
              Stock Entry List
            </h2>
            <span className="px-2.5 py-0.5 rounded-full bg-[#F5F7F6] border border-gray-200 text-[11px] font-bold text-[#132A24]">
              {entryList.length} Item{entryList.length === 1 ? '' : 's'}
            </span>
          </div>

          <span className="text-[11px] text-gray-400">
            Excel Columns: MONTH • RECEIVED • AMOUNT • MRP • FREE • USED • BILL • SELL • BALANCE • AMOUNT
          </span>
        </div>

        {/* Desktop Table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#F5F7F6] border-b border-gray-200 text-[10px] font-black uppercase tracking-wider text-gray-500">
                <th className="py-3 px-4">#</th>
                <th className="py-3 px-3">MEDICINE</th>
                <th className="py-3 px-2">MONTH</th>
                <th className="py-3 px-2 text-right">RECEIVED</th>
                <th className="py-3 px-2 text-right">AMOUNT ({currency})</th>
                <th className="py-3 px-2 text-right">MRP ({currency})</th>
                <th className="py-3 px-2 text-right">FREE</th>
                <th className="py-3 px-2 text-right">USED</th>
                <th className="py-3 px-2 text-right">BILL ({currency})</th>
                <th className="py-3 px-2 text-right">SELL ({currency})</th>
                <th className="py-3 px-2 text-center">BALANCE</th>
                <th className="py-3 px-3 text-right">AMOUNT ({currency})</th>
                <th className="py-3 px-3 text-center">ACTION</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {entryList.length === 0 ? (
                <tr>
                  <td colSpan={13} className="py-10 text-center text-xs text-gray-400">
                    No items in list yet. Select a Category &amp; Medicine above and click{' '}
                    <strong>+ Add to List</strong>.
                  </td>
                </tr>
              ) : (
                entryList.map((q, idx) => (
                  <tr key={q.queueId} className="hover:bg-[#F5F7F6]/60">
                    <td className="py-3 px-4 font-mono text-gray-500 font-bold">{idx + 1}</td>
                    <td className="py-3 px-3">
                      <div className="flex items-center gap-2">
                        <span className="font-extrabold text-[#132A24]">{q.medicineName}</span>
                        {q.mode === 'new' && (
                          <span className="px-1.5 py-0.5 rounded-full bg-[#D9F378] text-[#132A24] text-[9px] font-black">
                            NEW
                          </span>
                        )}
                      </div>
                      <p className="text-[10px] text-gray-400 mt-0.5">
                        {q.category} &nbsp;|&nbsp; Batch: {q.batchNumber} &nbsp;|&nbsp; Exp:{' '}
                        {q.expiryDate}
                      </p>
                    </td>
                    <td className="py-3 px-2 text-[11px] font-semibold text-gray-600">
                      {monthLabelFromDate(q.entryDate)}
                    </td>
                    <td className="py-3 px-2 text-right font-mono font-bold text-[#132A24]">
                      {q.received || '—'}
                    </td>
                    <td className="py-3 px-2 text-right font-mono">
                      {q.unitCost ? q.unitCost.toFixed(2) : '—'}
                    </td>
                    <td className="py-3 px-2 text-right font-mono">
                      {q.mrp ? q.mrp.toFixed(2) : '—'}
                    </td>
                    <td className="py-3 px-2 text-right font-mono">{q.free || '—'}</td>
                    <td className="py-3 px-2 text-right font-mono text-rose-700 font-bold">
                      {q.used || '—'}
                    </td>
                    <td className="py-3 px-2 text-right font-mono">
                      {q.billAmount ? q.billAmount.toFixed(2) : '—'}
                    </td>
                    <td className="py-3 px-2 text-right font-mono">
                      {q.sellAmount ? q.sellAmount.toFixed(2) : '—'}
                    </td>
                    <td className="py-3 px-2 text-center">
                      <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-mono font-black text-[11px]">
                        {q.newBalance}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-right font-mono font-bold text-[#132A24]">
                      {q.closingAmount.toFixed(2)}
                    </td>
                    <td className="py-3 px-3 text-center">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleEditQueuedItem(q)}
                          className="p-1.5 rounded-lg border border-gray-200 text-gray-500 hover:text-[#132A24]"
                          title="Edit row"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRemoveQueuedItem(q.queueId)}
                          className="p-1.5 rounded-lg border border-gray-200 text-rose-500 hover:bg-rose-50"
                          title="Remove row"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Mobile Queued Cards */}
        <div className="md:hidden divide-y divide-gray-100">
          {entryList.length === 0 ? (
            <div className="p-8 text-center text-xs text-gray-400">
              No items in list yet. Fill Step 1 &amp; 2 above and tap <strong>+ Add to List</strong>.
            </div>
          ) : (
            entryList.map((q, idx) => (
              <div key={q.queueId} className="p-4 space-y-2 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-extrabold text-[#132A24]">
                      #{idx + 1} {q.medicineName}
                    </p>
                    <p className="text-[10px] text-gray-400">
                      {q.category} • {monthLabelFromDate(q.entryDate)} • Batch: {q.batchNumber}
                    </p>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => handleEditQueuedItem(q)}
                      className="p-1.5 rounded-lg border border-gray-200 text-gray-600"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRemoveQueuedItem(q.queueId)}
                      className="p-1.5 rounded-lg border border-gray-200 text-rose-500"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-4 gap-2 bg-[#F5F7F6] p-2.5 rounded-xl text-[11px] font-mono">
                  <div>
                    <span className="block text-[9px] text-gray-400">REC</span>
                    <strong>{q.received}</strong>
                  </div>
                  <div>
                    <span className="block text-[9px] text-gray-400">FREE</span>
                    <strong>{q.free}</strong>
                  </div>
                  <div>
                    <span className="block text-[9px] text-gray-400">USED</span>
                    <strong className="text-rose-700">{q.used}</strong>
                  </div>
                  <div>
                    <span className="block text-[9px] text-gray-400">BAL</span>
                    <strong className="text-emerald-700">{q.newBalance}</strong>
                  </div>
                  <div>
                    <span className="block text-[9px] text-gray-400">COST</span>
                    <span>{q.unitCost.toFixed(2)}</span>
                  </div>
                  <div>
                    <span className="block text-[9px] text-gray-400">MRP</span>
                    <span>{q.mrp.toFixed(2)}</span>
                  </div>
                  <div>
                    <span className="block text-[9px] text-gray-400">BILL</span>
                    <span>{q.billAmount.toFixed(0)}</span>
                  </div>
                  <div>
                    <span className="block text-[9px] text-gray-400">AMOUNT</span>
                    <strong>{q.closingAmount.toFixed(0)}</strong>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Footer: Remarks + Summary Box + Cancel / Save as Draft / Save Stock Entry */}
        <div className="p-4 sm:p-5 border-t border-gray-100 space-y-4 bg-[#FAFBFA]">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
            <div className="lg:col-span-6 flex flex-col">
              <label className="text-[11px] font-extrabold text-[#132A24] mb-1.5">Remarks</label>
              <textarea
                rows={2}
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                placeholder="Enter remarks / supplier invoice # (optional)..."
                className="flex-1 w-full px-3.5 py-2.5 rounded-xl border border-gray-200 bg-white text-xs text-[#132A24] focus:outline-hidden focus:ring-2 focus:ring-[#D9F378]"
              />
            </div>

            <div className="lg:col-span-6 rounded-2xl bg-[#F5F7F6] border border-gray-200/80 grid grid-cols-3 divide-x divide-gray-200/80">
              <div className="p-3 sm:p-4 text-center flex flex-col justify-center">
                <span className="text-[11px] font-bold text-gray-500">Total Received</span>
                <span className="text-lg sm:text-xl font-black font-mono text-[#132A24] mt-0.5">
                  {listTotals.received}
                </span>
              </div>
              <div className="p-3 sm:p-4 text-center flex flex-col justify-center">
                <span className="text-[11px] font-bold text-gray-500">Total Free</span>
                <span className="text-lg sm:text-xl font-black font-mono text-[#132A24] mt-0.5">
                  {listTotals.free}
                </span>
              </div>
              <div className="p-3 sm:p-4 text-center flex flex-col justify-center">
                <span className="text-[11px] font-bold text-gray-500">Total Bill Amount</span>
                <span className="text-lg sm:text-xl font-black font-mono text-[#132A24] mt-0.5">
                  {currency}
                  {listTotals.bill.toLocaleString('en-IN', {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })}
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2 border-t border-gray-200/70">
            <button
              type="button"
              onClick={handleCancelList}
              className="px-5 py-2.5 rounded-xl border border-gray-200 bg-white hover:bg-gray-50 text-xs font-extrabold text-gray-700 transition"
            >
              Cancel / Clear
            </button>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={handleSaveAsDraft}
                disabled={entryList.length === 0}
                className="px-4 py-2.5 rounded-xl border border-gray-200 bg-white hover:bg-gray-50 text-xs font-extrabold text-[#132A24] inline-flex items-center gap-1.5 disabled:opacity-50 transition"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>Save as Draft</span>
              </button>

              <button
                type="button"
                onClick={handleSaveStockEntry}
                disabled={saving || entryList.length === 0}
                className="px-5 py-2.5 rounded-xl bg-[#132A24] hover:bg-[#1D3E37] text-[#D9F378] text-xs font-black inline-flex items-center gap-2 shadow-sm disabled:opacity-50 transition"
              >
                {saving ? (
                  <RefreshCw className="w-4 h-4 animate-spin" />
                ) : (
                  <Save className="w-4 h-4" />
                )}
                <span>{saving ? 'Saving to Supabase...' : 'Save Stock Entry'}</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Recent Live Saved Movements */}
      {recentMovements.length > 0 && (
        <div className="bg-white rounded-2xl border border-gray-200/70 p-4 sm:p-5 shadow-2xs space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-extrabold text-[#132A24] flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-emerald-700" />
              Recent Live Movements in Supabase
            </span>
            <Link href="/audit" className="text-xs font-bold text-[#132A24] hover:underline">
              Open Register →
            </Link>
          </div>
          <div className="divide-y divide-gray-100">
            {recentMovements.map((mv) => (
              <div key={mv.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <p className="font-bold text-[#132A24] truncate">{mv.medicine_name || 'Medicine'}</p>
                  <p className="text-[11px] text-gray-400 truncate">
                    {mv.created_at?.slice(0, 10)} • {mv.reason || mv.movement_type}
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <span
                    className={`font-mono font-black ${
                      mv.quantity_change >= 0 ? 'text-emerald-700' : 'text-rose-700'
                    }`}
                  >
                    {mv.quantity_change >= 0 ? `+${mv.quantity_change}` : mv.quantity_change}
                  </span>
                  <p className="text-[10px] font-mono text-gray-400">Bal: {mv.balance_after}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
