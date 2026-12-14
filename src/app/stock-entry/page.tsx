'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Medicine,
  Supplier,
  StockMovement,
} from '@/types/database';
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
  Plus,
  Trash2,
  Save,
  CheckCircle2,
  AlertTriangle,
  Sparkles,
  RefreshCw,
  FileSpreadsheet,
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Layers,
} from 'lucide-react';

const CATEGORIES = [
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

interface EntryRow {
  rowId: string;
  mode: 'existing' | 'new';
  rowCategory: string;
  medicineId: string;
  // For brand-new medicine
  newName: string;
  newCategory: string;
  newStrength: string;
  newPackSize: string;
  newGst: number;
  // Excel Stock Register columns
  entryDate: string;
  received: string;
  unitCost: string;
  mrp: string;
  free: string;
  used: string;
  billOverride: string;
  sellOverride: string;
  // Optional batch / invoice info
  showAdvanced: boolean;
  createNewBatch: boolean;
  batchNumber: string;
  expiryDate: string;
  supplierId: string;
  notes: string;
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

function createEmptyRow(firstMed?: Medicine, mode: 'existing' | 'new' = 'existing'): EntryRow {
  const firstBatch = mode === 'existing' ? firstMed?.batches?.[0] : undefined;
  return {
    rowId: `row-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    mode,
    rowCategory: mode === 'existing' ? firstMed?.category || 'ALL' : 'Tablet',
    medicineId: mode === 'existing' ? firstMed?.id || '' : '',
    newName: '',
    newCategory: 'Tablet',
    newStrength: '',
    newPackSize: '1 Unit',
    newGst: 12,
    entryDate: new Date().toISOString().slice(0, 10),
    received: '',
    unitCost: firstBatch?.purchase_price ? String(firstBatch.purchase_price) : '',
    mrp: mode === 'existing' && firstMed?.mrp ? String(firstMed.mrp) : '',
    free: '',
    used: '',
    billOverride: '',
    sellOverride: '',
    showAdvanced: false,
    createNewBatch: false,
    batchNumber: '',
    expiryDate: defaultExpiry(),
    supplierId: '',
    notes: '',
  };
}

export default function StockEntryPage() {
  const { user, canEditInventory } = useAuth();
  const currency = process.env.NEXT_PUBLIC_CURRENCY_SYMBOL || '₹';

  const [medicines, setMedicines] = useState<Medicine[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [recentMovements, setRecentMovements] = useState<StockMovement[]>([]);
  const [loading, setLoading] = useState(true);
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [rows, setRows] = useState<EntryRow[]>([]);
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
      setRecentMovements(movRes.movements.slice(0, 12));
      setRows((prev) => (prev.length === 0 ? [createEmptyRow(meds[0])] : prev));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    return subscribeToRealtimeUpdates(loadData);
  }, []);

  const medMap = useMemo(() => {
    const map = new Map<string, Medicine>();
    medicines.forEach((m) => map.set(m.id, m));
    return map;
  }, [medicines]);

  const categories = useMemo(() => {
    const set = new Set<string>();
    medicines.forEach((m) => {
      if (m.category) set.add(m.category);
    });
    return ['ALL', ...Array.from(set).sort()];
  }, [medicines]);

  const groupedMedicines = useMemo(() => {
    const filtered =
      categoryFilter === 'ALL'
        ? medicines
        : medicines.filter((m) => m.category === categoryFilter);
    const groups = new Map<string, Medicine[]>();
    filtered.forEach((m) => {
      const cat = m.category || 'Other';
      const arr = groups.get(cat) || [];
      arr.push(m);
      groups.set(cat, arr);
    });
    return Array.from(groups.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [medicines, categoryFilter]);

  const computeRowMetrics = (r: EntryRow) => {
    const med = r.mode === 'existing' ? medMap.get(r.medicineId) : undefined;
    const prevBal = med ? med.total_stock || 0 : 0;
    const rec = Math.max(0, Number(r.received) || 0);
    const free = Math.max(0, Number(r.free) || 0);
    const used = Math.max(0, Number(r.used) || 0);
    const cost = Math.max(0, Number(r.unitCost) || 0);
    const mrp = Math.max(0, Number(r.mrp) || 0);

    const autoBill = Number((rec * cost).toFixed(2));
    const bill = r.billOverride !== '' ? Number(r.billOverride) || 0 : autoBill;

    const autoSell = Number((used * mrp).toFixed(2));
    const sell = r.sellOverride !== '' ? Number(r.sellOverride) || 0 : autoSell;

    const balance = Math.max(0, prevBal + rec + free - used);
    const closingRate = mrp > 0 ? mrp : cost;
    const closingAmount = Number((balance * closingRate).toFixed(2));

    return {
      med,
      prevBal,
      rec,
      free,
      used,
      cost,
      mrp,
      bill,
      sell,
      balance,
      closingAmount,
    };
  };

  const totals = useMemo(() => {
    return rows.reduce(
      (acc, r) => {
        const m = computeRowMetrics(r);
        acc.rec += m.rec;
        acc.free += m.free;
        acc.used += m.used;
        acc.bill += m.bill;
        acc.sell += m.sell;
        acc.balance += m.balance;
        acc.closingAmount += m.closingAmount;
        return acc;
      },
      { rec: 0, free: 0, used: 0, bill: 0, sell: 0, balance: 0, closingAmount: 0 }
    );
  }, [rows, medMap]);

  const updateRow = (rowId: string, patch: Partial<EntryRow>) => {
    setRows((prev) => prev.map((r) => (r.rowId === rowId ? { ...r, ...patch } : r)));
  };

  const handleRowCategoryChange = (rowId: string, category: string) => {
    const list =
      category === 'ALL'
        ? medicines
        : medicines.filter((m) => m.category === category);
    const first = list[0];
    const firstBatch = first?.batches?.[0];
    setRows((prev) =>
      prev.map((r) => {
        if (r.rowId !== rowId) return r;
        if (r.mode === 'new') {
          return {
            ...r,
            rowCategory: category,
            newCategory: category === 'ALL' ? 'Tablet' : category,
          };
        }
        return {
          ...r,
          rowCategory: category,
          medicineId: first?.id || '',
          unitCost: firstBatch?.purchase_price ? String(firstBatch.purchase_price) : '',
          mrp: first?.mrp ? String(first.mrp) : firstBatch?.mrp ? String(firstBatch.mrp) : '',
        };
      })
    );
  };

  const handleSelectMedicine = (rowId: string, medId: string) => {
    if (medId === '__NEW__') {
      updateRow(rowId, {
        mode: 'new',
        medicineId: '',
        unitCost: '',
        mrp: '',
      });
      return;
    }
    const med = medMap.get(medId);
    const firstBatch = med?.batches?.[0];
    updateRow(rowId, {
      mode: 'existing',
      rowCategory: med?.category || 'ALL',
      medicineId: medId,
      unitCost: firstBatch?.purchase_price ? String(firstBatch.purchase_price) : '',
      mrp: med?.mrp ? String(med.mrp) : firstBatch?.mrp ? String(firstBatch.mrp) : '',
    });
  };

  const handleAddRow = () => {
    const filteredFirst =
      groupedMedicines[0]?.[1]?.[0] || medicines[0];
    setRows((prev) => [...prev, createEmptyRow(filteredFirst)]);
  };

  const handleRemoveRow = (rowId: string) => {
    setRows((prev) => (prev.length <= 1 ? prev : prev.filter((r) => r.rowId !== rowId)));
  };

  const handleSaveAll = async () => {
    if (!canEditInventory) {
      setErrorMsg('Switch role to Admin or Pharmacist to save stock entries.');
      return;
    }

    setErrorMsg(null);
    setSuccessMsg(null);

    // Validate before saving
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      const metrics = computeRowMetrics(r);
      if (r.mode === 'existing' && !r.medicineId) {
        setErrorMsg(`Row ${i + 1}: Please select a medicine.`);
        return;
      }
      if (r.mode === 'new' && !r.newName.trim()) {
        setErrorMsg(`Row ${i + 1}: Please enter the new medicine name.`);
        return;
      }
      if (metrics.rec === 0 && metrics.free === 0 && metrics.used === 0 && r.mode === 'existing') {
        setErrorMsg(`Row ${i + 1}: Enter a quantity in RECEIVED, FREE, or USED.`);
        return;
      }
    }

    setSaving(true);
    let savedEntries = 0;
    let newMedsCreated = 0;

    try {
      for (const r of rows) {
        const m = computeRowMetrics(r);
        let targetMedId = r.medicineId;
        let targetBatchId: string | null = m.med?.batches?.[0]?.id || null;

        // 1. Create new medicine + initial batch container if needed
        if (r.mode === 'new') {
          const medRes = await saveMedicine(
            {
              name: r.newName.trim().toUpperCase(),
              generic_name: r.newName.trim().toUpperCase(),
              manufacturer: 'Stock Register Entry',
              category: r.newCategory,
              strength: r.newStrength.trim() || 'Standard',
              unit_pack_size: r.newPackSize.trim() || '1 Unit',
              hsn_code: '30049099',
              tax_gst_percentage: Number(r.newGst) || 12,
              mrp: m.mrp,
              default_supplier_id: r.supplierId || null,
              reorder_level: 10,
              prescription_required: false,
            },
            user ? { id: user.id, name: user.full_name } : undefined
          );

          if (!medRes.success || !medRes.data) {
            throw new Error(medRes.error || `Failed to create medicine "${r.newName}"`);
          }
          targetMedId = medRes.data.id;
          newMedsCreated++;

          const batchRes = await saveBatch(
            {
              medicine_id: targetMedId,
              batch_number: r.batchNumber.trim() || `SR-${Date.now().toString().slice(-5)}`,
              expiry_date: r.expiryDate || defaultExpiry(),
              quantity: 0,
              purchase_price: m.cost,
              mrp: m.mrp,
              supplier_id: r.supplierId || null,
              storage_location: 'Main Pharmacy Rack',
            },
            user ? { id: user.id, name: user.full_name } : undefined,
            { skipInitialMovement: true }
          );

          if (batchRes.success && batchRes.data) {
            targetBatchId = batchRes.data.id;
          }
        } else if (r.createNewBatch || !targetBatchId) {
          const batchRes = await saveBatch(
            {
              medicine_id: targetMedId,
              batch_number: r.batchNumber.trim() || `SR-${Date.now().toString().slice(-5)}`,
              expiry_date: r.expiryDate || defaultExpiry(),
              quantity: 0,
              purchase_price: m.cost,
              mrp: m.mrp,
              supplier_id: r.supplierId || null,
              storage_location: 'Main Pharmacy Rack',
            },
            user ? { id: user.id, name: user.full_name } : undefined,
            { skipInitialMovement: true }
          );
          if (batchRes.success && batchRes.data) {
            targetBatchId = batchRes.data.id;
          }
        }

        // 2. Record Stock IN (RECEIVED + FREE)
        if (m.rec > 0 || m.free > 0) {
          const inRes = await recordStockMovement({
            medicine_id: targetMedId,
            batch_id: targetBatchId,
            movement_type: 'purchase',
            quantity_change: m.rec + m.free,
            movement_date: r.entryDate,
            reason:
              r.notes.trim() ||
              `Excel Stock Entry (${monthLabelFromDate(r.entryDate)}): Rec ${m.rec}${m.free > 0 ? ` + ${m.free} Free` : ''}`,
            created_by: user?.id,
            user_name: user?.full_name || 'Staff',
            free_quantity: m.free,
            unit_cost: m.cost,
            mrp: m.mrp,
            bill_amount: m.bill,
          });
          if (!inRes.success) {
            throw new Error(inRes.error || 'Failed to save purchase entry');
          }
          savedEntries++;
        }

        // 3. Record Stock OUT (USED)
        if (m.used > 0) {
          const outRes = await recordStockMovement({
            medicine_id: targetMedId,
            batch_id: targetBatchId,
            movement_type: 'sale',
            quantity_change: -m.used,
            movement_date: r.entryDate,
            reason:
              r.notes.trim() ||
              `Excel Stock Entry Usage (${monthLabelFromDate(r.entryDate)}): Used ${m.used}`,
            created_by: user?.id,
            user_name: user?.full_name || 'Staff',
            unit_cost: m.cost,
            mrp: m.mrp,
            sell_amount: m.sell,
          });
          if (!outRes.success) {
            throw new Error(outRes.error || 'Failed to save usage entry');
          }
          savedEntries++;
        }
      }

      await loadData();
      setRows([createEmptyRow(medicines[0])]);
      setSuccessMsg(
        `Saved ${savedEntries} stock movement(s)${
          newMedsCreated > 0 ? ` and ${newMedsCreated} new medicine(s)` : ''
        } live to Supabase & Stock Register!`
      );
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to save stock entries';
      setErrorMsg(msg);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Top Banner + Quick How-To Strip */}
      <div className="rounded-2xl bg-gradient-to-br from-[#193B33] to-[#112621] text-white p-4 sm:p-6 shadow-md">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#D9F378]/15 border border-[#D9F378]/30 text-[#D9F378] text-[10px] font-bold">
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>EXCEL REGISTER COLUMN ENTRY (LIVE SUPABASE SYNC)</span>
            </div>
            <h1 className="text-lg sm:text-xl font-black tracking-tight">
              Daily &amp; Monthly Stock Entry Sheet
            </h1>
            <p className="text-xs text-[#B5C7C1] max-w-2xl">
              Enter purchases, free units, dealer cost, MRP, and usage using the exact Excel columns (
              <span className="text-white font-semibold">
                MONTH, RECEIVED, AMOUNT, MRP, FREE, USED, BILL, SELL, BALANCE, CLOSING AMOUNT
              </span>
              ). Saving updates Product Stock, Counter POS, and Analytics charts immediately.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Link
              href="/audit"
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full bg-white/10 hover:bg-white/20 text-white text-xs font-bold transition"
            >
              <Layers className="w-3.5 h-3.5 text-[#D9F378]" />
              <span>View Stock Register</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
            <button
              type="button"
              onClick={handleAddRow}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full bg-[#D9F378] hover:bg-[#CBE961] text-[#132A24] text-xs font-extrabold transition"
            >
              <Plus className="w-4 h-4" />
              <span>Add Row</span>
            </button>
          </div>
        </div>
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
            Open Analytics &amp; Register →
          </Link>
        </div>
      )}

      {/* Filter Toolbar */}
      <div className="bg-white rounded-2xl border border-gray-200/70 p-3.5 shadow-2xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <label className="text-xs font-bold text-[#132A24]">Filter Category:</label>
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="px-3.5 py-2 rounded-full border border-gray-200 bg-[#F5F7F6] text-xs font-bold text-[#132A24] focus:outline-hidden"
          >
            {categories.map((c) => (
              <option key={c} value={c}>
                {c === 'ALL' ? `All Categories (${medicines.length})` : c}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => {
              const newRow = createEmptyRow(undefined, 'new');
              newRow.showAdvanced = true;
              setRows((prev) => [...prev, newRow]);
            }}
            className="px-3.5 py-2 rounded-full bg-[#F5F7F6] hover:bg-gray-200/70 text-[#132A24] text-xs font-extrabold inline-flex items-center gap-1.5 transition"
          >
            <Sparkles className="w-3.5 h-3.5 text-emerald-700" />
            <span>+ Add Brand New Medicine Row</span>
          </button>
        </div>

        <button
          type="button"
          onClick={handleSaveAll}
          disabled={saving || loading}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#132A24] hover:bg-[#1D3E37] text-white text-xs font-extrabold shadow-sm transition disabled:opacity-50"
        >
          {saving ? (
            <RefreshCw className="w-4 h-4 animate-spin text-[#D9F378]" />
          ) : (
            <Save className="w-4 h-4 text-[#D9F378]" />
          )}
          <span>{saving ? 'Saving to Supabase...' : `Save ${rows.length} Entry Row(s) Live`}</span>
        </button>
      </div>

      {/* DESKTOP / TABLET EXCEL-COLUMN ENTRY TABLE */}
      <div className="hidden md:block bg-white rounded-2xl border border-gray-200/80 shadow-2xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#F5F7F6] border-b border-gray-200 text-[10px] font-black uppercase tracking-wider text-gray-500">
                <th className="py-3 px-3 min-w-[275px]">CATEGORY &amp; MEDICINE</th>
                <th className="py-3 px-2 min-w-[140px]">DATE / MONTH</th>
                <th className="py-3 px-2 w-20 text-right">RECEIVED</th>
                <th className="py-3 px-2 w-24 text-right">AMOUNT (₹)</th>
                <th className="py-3 px-2 w-24 text-right">MRP (₹)</th>
                <th className="py-3 px-2 w-16 text-right">FREE</th>
                <th className="py-3 px-2 w-20 text-right">USED</th>
                <th className="py-3 px-2 w-24 text-right">BILL (₹)</th>
                <th className="py-3 px-2 w-24 text-right">SELL (₹)</th>
                <th className="py-3 px-2 w-20 text-right">BALANCE</th>
                <th className="py-3 px-2 w-24 text-right">AMOUNT (₹)</th>
                <th className="py-3 px-2 w-20 text-center">ACTION</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {rows.map((r) => {
                const m = computeRowMetrics(r);
                return (
                  <React.Fragment key={r.rowId}>
                    <tr className="hover:bg-[#F5F7F6]/40 align-top">
                      {/* MEDICINE: Category -> Medicine Drop Box (or Type New) */}
                      <td className="py-2.5 px-3 space-y-1.5">
                        <div className="flex items-center justify-between gap-1.5">
                          {r.mode === 'existing' ? (
                            <span className="text-[10px] font-mono text-gray-500">
                              {m.med ? (
                                <>Cur Bal: <strong>{m.prevBal}</strong></>
                              ) : (
                                'Pick Category -> Medicine'
                              )}
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-full bg-[#D9F378] text-[#132A24] text-[10px] font-extrabold">
                              Typing New Item
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              if (r.mode === 'new') {
                                const fallbackMed =
                                  medicines.find((x) =>
                                    r.rowCategory === 'ALL' ? true : x.category === r.rowCategory
                                  ) || medicines[0];
                                handleSelectMedicine(r.rowId, fallbackMed?.id || '');
                              } else {
                                handleSelectMedicine(r.rowId, '__NEW__');
                              }
                            }}
                            className="px-2 py-0.5 rounded-full bg-gray-100 hover:bg-gray-200 text-[#132A24] text-[10px] font-extrabold"
                          >
                            {r.mode === 'new' ? '← Select Drop Box' : '+ New Medicine'}
                          </button>
                        </div>

                        {/* Step 1: Category Drop Box */}
                        <select
                          value={r.mode === 'new' ? r.newCategory : r.rowCategory}
                          onChange={(e) => handleRowCategoryChange(r.rowId, e.target.value)}
                          className="w-full px-2.5 py-1.5 rounded-lg border border-gray-200 bg-[#F5F7F6] text-[11px] font-bold text-[#132A24]"
                          aria-label="Row category"
                        >
                          {r.mode === 'existing' ? (
                            categories.map((c) => (
                              <option key={c} value={c}>
                                {c === 'ALL' ? 'Category: All Categories' : `Category: ${c}`}
                              </option>
                            ))
                          ) : (
                            CATEGORIES.map((c) => (
                              <option key={c} value={c}>
                                Category: {c}
                              </option>
                            ))
                          )}
                        </select>

                        {/* Step 2: Medicine Drop Box or Type New Name */}
                        {r.mode === 'existing' ? (
                          <select
                            value={r.medicineId}
                            onChange={(e) => handleSelectMedicine(r.rowId, e.target.value)}
                            className="w-full px-2.5 py-2 rounded-xl border border-gray-200 bg-white text-xs font-bold text-[#132A24]"
                            aria-label="Select medicine"
                          >
                            {(r.rowCategory === 'ALL'
                              ? groupedMedicines
                              : [[r.rowCategory, medicines.filter((x) => x.category === r.rowCategory)]] as Array<[string, Medicine[]]>
                            ).map(([cat, list]) => (
                              <optgroup key={cat} label={`${cat} (${list.length})`}>
                                {list.map((med) => (
                                  <option key={med.id} value={med.id}>
                                    {med.name} (Bal: {med.total_stock || 0})
                                  </option>
                                ))}
                              </optgroup>
                            ))}
                            <option value="__NEW__">+ Add New Medicine (Type Name)...</option>
                          </select>
                        ) : (
                          <div className="space-y-1.5">
                            <input
                              type="text"
                              value={r.newName}
                              onChange={(e) => updateRow(r.rowId, { newName: e.target.value })}
                              placeholder="Type new medicine name (e.g. INJ. MONOCEF 1G)"
                              className="w-full px-2.5 py-1.5 rounded-lg border border-gray-200 text-xs font-bold"
                            />
                            <input
                              type="text"
                              value={r.newStrength}
                              onChange={(e) => updateRow(r.rowId, { newStrength: e.target.value })}
                              placeholder="Strength (e.g. 500MG, 10ML)"
                              className="w-full px-2.5 py-1 rounded-lg border border-gray-200 text-[11px]"
                            />
                          </div>
                        )}
                      </td>

                      {/* MONTH / DATE */}
                      <td className="py-2.5 px-2">
                        <input
                          type="date"
                          value={r.entryDate}
                          onChange={(e) => updateRow(r.rowId, { entryDate: e.target.value })}
                          className="w-full px-2 py-2 rounded-xl border border-gray-200 text-xs font-mono"
                        />
                        <div className="text-[10px] font-bold text-gray-400 mt-1">
                          {monthLabelFromDate(r.entryDate)}
                        </div>
                      </td>

                      {/* RECEIVED */}
                      <td className="py-2.5 px-2">
                        <input
                          type="number"
                          min="0"
                          value={r.received}
                          onChange={(e) => updateRow(r.rowId, { received: e.target.value })}
                          placeholder="0"
                          className="w-full px-2 py-2 rounded-xl border border-gray-200 text-right font-mono font-bold text-emerald-700"
                        />
                      </td>

                      {/* AMOUNT (Dealer Cost) */}
                      <td className="py-2.5 px-2">
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={r.unitCost}
                          onChange={(e) => updateRow(r.rowId, { unitCost: e.target.value })}
                          placeholder="0.00"
                          className="w-full px-2 py-2 rounded-xl border border-gray-200 text-right font-mono"
                        />
                      </td>

                      {/* MRP */}
                      <td className="py-2.5 px-2">
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={r.mrp}
                          onChange={(e) => updateRow(r.rowId, { mrp: e.target.value })}
                          placeholder="0.00"
                          className="w-full px-2 py-2 rounded-xl border border-gray-200 text-right font-mono"
                        />
                      </td>

                      {/* FREE */}
                      <td className="py-2.5 px-2">
                        <input
                          type="number"
                          min="0"
                          value={r.free}
                          onChange={(e) => updateRow(r.rowId, { free: e.target.value })}
                          placeholder="0"
                          className="w-full px-2 py-2 rounded-xl border border-gray-200 text-right font-mono"
                        />
                      </td>

                      {/* USED */}
                      <td className="py-2.5 px-2">
                        <input
                          type="number"
                          min="0"
                          value={r.used}
                          onChange={(e) => updateRow(r.rowId, { used: e.target.value })}
                          placeholder="0"
                          className="w-full px-2 py-2 rounded-xl border border-gray-200 text-right font-mono font-bold text-rose-700"
                        />
                      </td>

                      {/* BILL */}
                      <td className="py-2.5 px-2">
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={r.billOverride}
                          onChange={(e) => updateRow(r.rowId, { billOverride: e.target.value })}
                          placeholder={m.bill.toFixed(2)}
                          className="w-full px-2 py-2 rounded-xl border border-gray-200 bg-[#F5F7F6] text-right font-mono"
                        />
                      </td>

                      {/* SELL */}
                      <td className="py-2.5 px-2">
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={r.sellOverride}
                          onChange={(e) => updateRow(r.rowId, { sellOverride: e.target.value })}
                          placeholder={m.sell.toFixed(2)}
                          className="w-full px-2 py-2 rounded-xl border border-gray-200 bg-[#F5F7F6] text-right font-mono"
                        />
                      </td>

                      {/* BALANCE */}
                      <td className="py-2.5 px-2 text-right font-mono font-black text-[#132A24] pt-4">
                        {m.balance}
                      </td>

                      {/* CLOSING AMOUNT */}
                      <td className="py-2.5 px-2 text-right font-mono font-black text-[#132A24] pt-4">
                        {currency}{m.closingAmount.toFixed(0)}
                      </td>

                      {/* ACTIONS */}
                      <td className="py-2.5 px-2 text-center pt-3">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => updateRow(r.rowId, { showAdvanced: !r.showAdvanced })}
                            title="Batch & Invoice Details"
                            className="p-1.5 rounded-lg border border-gray-200 text-gray-500 hover:text-[#132A24]"
                          >
                            {r.showAdvanced ? (
                              <ChevronUp className="w-3.5 h-3.5" />
                            ) : (
                              <ChevronDown className="w-3.5 h-3.5" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemoveRow(r.rowId)}
                            disabled={rows.length <= 1}
                            title="Remove row"
                            className="p-1.5 rounded-lg border border-gray-200 text-gray-400 hover:text-rose-600 disabled:opacity-40"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>

                    {/* Optional Batch / Supplier / Note Row */}
                    {r.showAdvanced && (
                      <tr className="bg-[#F5F7F6]/70">
                        <td colSpan={12} className="px-4 py-3">
                          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 items-center text-xs">
                            {r.mode === 'existing' && (
                              <label className="inline-flex items-center gap-2 font-bold text-[#132A24]">
                                <input
                                  type="checkbox"
                                  checked={r.createNewBatch}
                                  onChange={(e) =>
                                    updateRow(r.rowId, { createNewBatch: e.target.checked })
                                  }
                                  className="rounded border-gray-300"
                                />
                                <span>Create New Batch?</span>
                              </label>
                            )}
                            <div>
                              <span className="text-[10px] font-bold text-gray-500 block mb-0.5">
                                Batch No.
                              </span>
                              <input
                                type="text"
                                value={r.batchNumber}
                                onChange={(e) => updateRow(r.rowId, { batchNumber: e.target.value })}
                                placeholder="Auto or enter batch #"
                                className="w-full px-2.5 py-1.5 rounded-lg border border-gray-200 bg-white font-mono text-xs"
                              />
                            </div>
                            <div>
                              <span className="text-[10px] font-bold text-gray-500 block mb-0.5">
                                Expiry Date
                              </span>
                              <input
                                type="date"
                                value={r.expiryDate}
                                onChange={(e) => updateRow(r.rowId, { expiryDate: e.target.value })}
                                className="w-full px-2.5 py-1.5 rounded-lg border border-gray-200 bg-white font-mono text-xs"
                              />
                            </div>
                            <div>
                              <span className="text-[10px] font-bold text-gray-500 block mb-0.5">
                                Supplier
                              </span>
                              <select
                                value={r.supplierId}
                                onChange={(e) => updateRow(r.rowId, { supplierId: e.target.value })}
                                className="w-full px-2.5 py-1.5 rounded-lg border border-gray-200 bg-white text-xs"
                              >
                                <option value="">Default Supplier</option>
                                {suppliers.map((s) => (
                                  <option key={s.id} value={s.id}>
                                    {s.name}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <div>
                              <span className="text-[10px] font-bold text-gray-500 block mb-0.5">
                                Invoice # / Reason
                              </span>
                              <input
                                type="text"
                                value={r.notes}
                                onChange={(e) => updateRow(r.rowId, { notes: e.target.value })}
                                placeholder="e.g. Inv #4412 from Sun Pharma"
                                className="w-full px-2.5 py-1.5 rounded-lg border border-gray-200 bg-white text-xs"
                              />
                            </div>
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="bg-[#132A24] text-white font-black text-xs">
                <td className="py-3 px-3" colSpan={2}>
                  TOTAL ({rows.length} ROW{rows.length > 1 ? 'S' : ''})
                </td>
                <td className="py-3 px-2 text-right font-mono text-[#D9F378]">{totals.rec}</td>
                <td className="py-3 px-2" />
                <td className="py-3 px-2" />
                <td className="py-3 px-2 text-right font-mono">{totals.free}</td>
                <td className="py-3 px-2 text-right font-mono text-rose-300">{totals.used}</td>
                <td className="py-3 px-2 text-right font-mono">{currency}{totals.bill.toFixed(0)}</td>
                <td className="py-3 px-2 text-right font-mono">{currency}{totals.sell.toFixed(0)}</td>
                <td className="py-3 px-2 text-right font-mono">{totals.balance}</td>
                <td className="py-3 px-2 text-right font-mono text-[#D9F378]">
                  {currency}{totals.closingAmount.toFixed(0)}
                </td>
                <td className="py-3 px-2" />
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      {/* MOBILE EXCEL-COLUMN ENTRY CARDS */}
      <div className="md:hidden space-y-3">
        {rows.map((r, idx) => {
          const m = computeRowMetrics(r);
          return (
            <div
              key={r.rowId}
              className="bg-white rounded-2xl border border-gray-200/80 p-4 shadow-2xs space-y-3"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded-full bg-[#132A24] text-[#D9F378] text-[10px] font-black">
                    ROW {idx + 1}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      updateRow(r.rowId, {
                        mode: r.mode === 'existing' ? 'new' : 'existing',
                      })
                    }
                    className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold ${
                      r.mode === 'new'
                        ? 'bg-[#D9F378] text-[#132A24]'
                        : 'bg-[#F5F7F6] text-gray-700'
                    }`}
                  >
                    {r.mode === 'new' ? 'New Medicine' : 'Existing Medicine'}
                  </button>
                </div>
                {rows.length > 1 && (
                  <button
                    type="button"
                    onClick={() => handleRemoveRow(r.rowId)}
                    className="p-1 text-rose-500"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>

              {/* Mobile: Category -> Medicine Drop Box (or Type New) */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-[10px] font-black text-gray-500 uppercase">
                    CATEGORY &amp; MEDICINE
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      if (r.mode === 'new') {
                        const fallbackMed =
                          medicines.find((x) =>
                            r.rowCategory === 'ALL' ? true : x.category === r.rowCategory
                          ) || medicines[0];
                        handleSelectMedicine(r.rowId, fallbackMed?.id || '');
                      } else {
                        handleSelectMedicine(r.rowId, '__NEW__');
                      }
                    }}
                    className="px-2.5 py-0.5 rounded-full bg-[#F5F7F6] text-[10px] font-extrabold text-[#132A24]"
                  >
                    {r.mode === 'new' ? '← Select Drop Box' : '+ Type New Medicine'}
                  </button>
                </div>

                <select
                  value={r.mode === 'new' ? r.newCategory : r.rowCategory}
                  onChange={(e) => handleRowCategoryChange(r.rowId, e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-[#F5F7F6] text-xs font-bold text-[#132A24]"
                >
                  {r.mode === 'existing' ? (
                    categories.map((c) => (
                      <option key={c} value={c}>
                        {c === 'ALL' ? 'Category: All Categories' : `Category: ${c}`}
                      </option>
                    ))
                  ) : (
                    CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        Category: {c}
                      </option>
                    ))
                  )}
                </select>

                {r.mode === 'existing' ? (
                  <select
                    value={r.medicineId}
                    onChange={(e) => handleSelectMedicine(r.rowId, e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-gray-200 bg-white text-xs font-bold text-[#132A24]"
                  >
                    {(r.rowCategory === 'ALL'
                      ? groupedMedicines
                      : [[r.rowCategory, medicines.filter((x) => x.category === r.rowCategory)]] as Array<[string, Medicine[]]>
                    ).map(([cat, list]) => (
                      <optgroup key={cat} label={`${cat} (${list.length})`}>
                        {list.map((med) => (
                          <option key={med.id} value={med.id}>
                            {med.name} (Bal: {med.total_stock || 0})
                          </option>
                        ))}
                      </optgroup>
                    ))}
                    <option value="__NEW__">+ Add New Medicine (Type Name)...</option>
                  </select>
                ) : (
                  <div className="space-y-2">
                    <input
                      type="text"
                      value={r.newName}
                      onChange={(e) => updateRow(r.rowId, { newName: e.target.value })}
                      placeholder="Type New Medicine Name"
                      className="w-full px-3 py-2 rounded-xl border border-gray-200 text-xs font-bold"
                    />
                    <input
                      type="text"
                      value={r.newStrength}
                      onChange={(e) => updateRow(r.rowId, { newStrength: e.target.value })}
                      placeholder="Strength (e.g. 500MG, 10ML)"
                      className="w-full px-3 py-2 rounded-xl border border-gray-200 text-xs"
                    />
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2.5 text-xs">
                <div>
                  <label className="text-[10px] font-black text-gray-500 uppercase">MONTH / DATE</label>
                  <input
                    type="date"
                    value={r.entryDate}
                    onChange={(e) => updateRow(r.rowId, { entryDate: e.target.value })}
                    className="mt-1 w-full px-2.5 py-2 rounded-xl border border-gray-200 font-mono"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-black text-gray-500 uppercase">RECEIVED</label>
                  <input
                    type="number"
                    min="0"
                    value={r.received}
                    onChange={(e) => updateRow(r.rowId, { received: e.target.value })}
                    placeholder="0"
                    className="mt-1 w-full px-2.5 py-2 rounded-xl border border-gray-200 font-mono font-bold text-emerald-700"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-black text-gray-500 uppercase">AMOUNT (Cost ₹)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={r.unitCost}
                    onChange={(e) => updateRow(r.rowId, { unitCost: e.target.value })}
                    placeholder="0.00"
                    className="mt-1 w-full px-2.5 py-2 rounded-xl border border-gray-200 font-mono"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-black text-gray-500 uppercase">MRP (₹)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={r.mrp}
                    onChange={(e) => updateRow(r.rowId, { mrp: e.target.value })}
                    placeholder="0.00"
                    className="mt-1 w-full px-2.5 py-2 rounded-xl border border-gray-200 font-mono"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-black text-gray-500 uppercase">FREE</label>
                  <input
                    type="number"
                    min="0"
                    value={r.free}
                    onChange={(e) => updateRow(r.rowId, { free: e.target.value })}
                    placeholder="0"
                    className="mt-1 w-full px-2.5 py-2 rounded-xl border border-gray-200 font-mono"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-black text-gray-500 uppercase">USED</label>
                  <input
                    type="number"
                    min="0"
                    value={r.used}
                    onChange={(e) => updateRow(r.rowId, { used: e.target.value })}
                    placeholder="0"
                    className="mt-1 w-full px-2.5 py-2 rounded-xl border border-gray-200 font-mono font-bold text-rose-700"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-black text-gray-500 uppercase">BILL (₹)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={r.billOverride}
                    onChange={(e) => updateRow(r.rowId, { billOverride: e.target.value })}
                    placeholder={m.bill.toFixed(2)}
                    className="mt-1 w-full px-2.5 py-2 rounded-xl border border-gray-200 bg-[#F5F7F6] font-mono"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-black text-gray-500 uppercase">SELL (₹)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={r.sellOverride}
                    onChange={(e) => updateRow(r.rowId, { sellOverride: e.target.value })}
                    placeholder={m.sell.toFixed(2)}
                    className="mt-1 w-full px-2.5 py-2 rounded-xl border border-gray-200 bg-[#F5F7F6] font-mono"
                  />
                </div>
              </div>

              <button
                type="button"
                onClick={() => updateRow(r.rowId, { showAdvanced: !r.showAdvanced })}
                className="w-full py-1.5 px-3 rounded-xl bg-[#F5F7F6] text-[11px] font-bold text-[#132A24] flex items-center justify-between"
              >
                <span>Batch, Expiry, Supplier &amp; Invoice Details</span>
                {r.showAdvanced ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              </button>

              {r.showAdvanced && (
                <div className="space-y-2 p-3 rounded-xl bg-[#F5F7F6] text-xs">
                  {r.mode === 'existing' && (
                    <label className="inline-flex items-center gap-2 font-bold text-[#132A24]">
                      <input
                        type="checkbox"
                        checked={r.createNewBatch}
                        onChange={(e) => updateRow(r.rowId, { createNewBatch: e.target.checked })}
                        className="rounded border-gray-300"
                      />
                      <span>Create New Batch?</span>
                    </label>
                  )}
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={r.batchNumber}
                      onChange={(e) => updateRow(r.rowId, { batchNumber: e.target.value })}
                      placeholder="Batch #"
                      className="px-2.5 py-2 rounded-lg border border-gray-200 bg-white font-mono"
                    />
                    <input
                      type="date"
                      value={r.expiryDate}
                      onChange={(e) => updateRow(r.rowId, { expiryDate: e.target.value })}
                      className="px-2.5 py-2 rounded-lg border border-gray-200 bg-white font-mono"
                    />
                  </div>
                  <select
                    value={r.supplierId}
                    onChange={(e) => updateRow(r.rowId, { supplierId: e.target.value })}
                    className="w-full px-2.5 py-2 rounded-lg border border-gray-200 bg-white"
                  >
                    <option value="">Default Supplier</option>
                    {suppliers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={r.notes}
                    onChange={(e) => updateRow(r.rowId, { notes: e.target.value })}
                    placeholder="Invoice # / Reason"
                    className="w-full px-2.5 py-2 rounded-lg border border-gray-200 bg-white"
                  />
                </div>
              )}

              <div className="rounded-xl bg-[#132A24] text-white px-3.5 py-2.5 flex items-center justify-between text-xs font-bold">
                <span>BALANCE: <strong className="text-[#D9F378] font-mono">{m.balance}</strong></span>
                <span>AMOUNT: <strong className="text-[#D9F378] font-mono">{currency}{m.closingAmount.toFixed(0)}</strong></span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Recent Saved Stock Movements Feed */}
      <div className="bg-white rounded-2xl border border-gray-200/70 p-4 sm:p-5 shadow-2xs space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-sm font-extrabold text-[#132A24]">Recent Live Stock Entries</h2>
            <p className="text-[11px] text-gray-400">Latest movements synced from Stock Entry, Inventory, and Counter POS</p>
          </div>
          <Link href="/audit" className="text-xs font-bold text-[#132A24] hover:underline">
            Full Register →
          </Link>
        </div>

        <div className="divide-y divide-gray-100">
          {recentMovements.slice(0, 6).map((mv) => (
            <div key={mv.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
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
    </div>
  );
}
