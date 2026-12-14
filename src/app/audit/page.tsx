'use client';

import React, { useState, useEffect, useMemo } from 'react';
import * as XLSX from 'xlsx';
import { AuditLogEntry, StockMovement, Medicine, Supplier, Batch, RegisterLedgerEntry, RegisterMedicineTotal } from '@/types/database';
import {
  fetchAuditLogs,
  fetchStockMovements,
  fetchMedicines,
  fetchSuppliers,
  fetchAllRegisterEntries,
  fetchAllRegisterTotals,
  saveMedicine,
  softDeleteMedicine,
  saveBatch,
  softDeleteBatch,
  subscribeToRealtimeUpdates,
} from '@/lib/data-service';
import { useAuth } from '@/lib/auth-context';
import MedicineAnalyticsPanel from '@/components/inventory/MedicineAnalyticsPanel';
import MedicineDetailModal from '@/components/inventory/MedicineDetailModal';
import { 
  History, 
  Lock, 
  CheckCircle2, 
  RefreshCw, 
  Clock, 
  User, 
  FileText,
  ChevronDown,
  ChevronUp,
  ArrowDownLeft,
  ArrowUpRight,
  Search,
  Package,
  Layers,
  Filter,
  Table2,
  Download,
  Plus
} from 'lucide-react';

export default function AuditLogPage() {
  const { canViewAudit, switchTestRole, user } = useAuth();
  
  // Tab state: 'register' (full 10-column Excel register), 'movements', 'system'
  const [activeTab, setActiveTab] = useState<'register' | 'movements' | 'system'>('register');

  // Excel Register state
  const [medicines, setMedicines] = useState<Medicine[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [registerEntries, setRegisterEntries] = useState<RegisterLedgerEntry[]>([]);
  const [registerTotals, setRegisterTotals] = useState<RegisterMedicineTotal[]>([]);
  const [regSearch, setRegSearch] = useState('');
  const [regCategory, setRegCategory] = useState('ALL');
  const [selectedRegMedId, setSelectedRegMedId] = useState<string>('bbbbbbbb-0000-4000-8000-000000000001');
  const [selectedMedicineForDetail, setSelectedMedicineForDetail] = useState<Medicine | null>(null);

  // System audit logs
  const [logs, setLogs] = useState<AuditLogEntry[]>([]);
  const [loadingLogs, setLoadingLogs] = useState(true);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  // Stock movements audit
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [loadingMovements, setLoadingMovements] = useState(true);
  const [movementSearch, setMovementSearch] = useState('');
  const [movementFilterType, setMovementFilterType] = useState('ALL');
  const [selectedMonth, setSelectedMonth] = useState('ALL');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [showAllMovements, setShowAllMovements] = useState(false);

  const handleMonthChange = (monthVal: string) => {
    setSelectedMonth(monthVal);
    if (monthVal === 'ALL') {
      setDateFrom('');
      setDateTo('');
    } else {
      const [y, m] = monthVal.split('-').map(Number);
      const lastDay = new Date(y, m, 0).getDate();
      setDateFrom(`${monthVal}-01`);
      setDateTo(`${monthVal}-${String(lastDay).padStart(2, '0')}`);
    }
  };

  const loadAll = async () => {
    setLoadingLogs(true);
    setLoadingMovements(true);

    const [auditData, movementsData, medsData, supsData] = await Promise.all([
      fetchAuditLogs(),
      fetchStockMovements(),
      fetchMedicines(),
      fetchSuppliers(),
    ]);

    setLogs(auditData);
    setLoadingLogs(false);

    setMovements(movementsData.movements);
    setLoadingMovements(false);

    setMedicines(medsData);
    setSuppliers(supsData);
    setRegisterEntries(fetchAllRegisterEntries());
    setRegisterTotals(fetchAllRegisterTotals());

    if (selectedMedicineForDetail) {
      const updated = medsData.find((m) => m.id === selectedMedicineForDetail.id);
      if (updated) setSelectedMedicineForDetail(updated);
    }
  };

  useEffect(() => {
    loadAll();
    return subscribeToRealtimeUpdates(loadAll);
  }, []);

  const handleExportRegisterXlsx = () => {
    const rows: Array<Record<string, string | number>> = [];
    filteredRegisterMeds.forEach((med) => {
      const entries = registerByMed.entriesMap.get(med.id) || [];
      const total = registerByMed.totalsMap.get(med.id);
      entries.forEach((e) => {
        rows.push({
          MEDICINE: med.name,
          CATEGORY: med.category,
          MONTH: e.month || e.period,
          RECEIVED: e.received_raw || (e.received > 0 ? e.received : ''),
          AMOUNT: e.raw_amount || e.unit_cost || '',
          MRP: e.raw_mrp || e.mrp || '',
          FREE: e.free_raw || (e.free > 0 ? e.free : ''),
          USED: e.used_raw || (e.used > 0 ? e.used : ''),
          BILL: e.bill_raw || (e.bill_amount > 0 ? e.bill_amount : ''),
          SELL: e.sell_raw || (e.sell_amount > 0 ? e.sell_amount : ''),
          BALANCE: e.balance_raw || '',
          CLOSING_AMOUNT: e.closing_value_raw || (e.closing_value > 0 ? e.closing_value : ''),
        });
      });
      if (total) {
        rows.push({
          MEDICINE: med.name,
          CATEGORY: med.category,
          MONTH: 'TOTAL',
          RECEIVED: total.received,
          AMOUNT: '',
          MRP: '',
          FREE: total.free || '',
          USED: total.used,
          BILL: total.bill || '',
          SELL: total.sell || '',
          BALANCE: total.balance_display,
          CLOSING_AMOUNT: total.closing_amount || '',
        });
      }
    });
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Live Stock Register');
    XLSX.writeFile(wb, `DRRK_Live_Stock_Register_${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  // Filtered movements
  const filteredMovements = useMemo(() => {
    return movements.filter((m) => {
      const q = movementSearch.toLowerCase().trim();
      const matchesSearch =
        !q ||
        (m.medicine_name && m.medicine_name.toLowerCase().includes(q)) ||
        (m.batch_number && m.batch_number.toLowerCase().includes(q)) ||
        (m.reason && m.reason.toLowerCase().includes(q));

      if (!matchesSearch) return false;

      if (movementFilterType !== 'ALL' && m.movement_type !== movementFilterType) {
        return false;
      }

      const d = (m.created_at || '').slice(0, 10);
      if (dateFrom && d < dateFrom) return false;
      if (dateTo && d > dateTo) return false;

      return true;
    });
  }, [movements, movementSearch, movementFilterType, dateFrom, dateTo]);

  // Movement metrics (computed for active date/type filter)
  const movementStats = useMemo(() => {
    let inQty = 0;
    let outQty = 0;
    filteredMovements.forEach((m) => {
      if (m.quantity_change > 0) inQty += m.quantity_change;
      else outQty += Math.abs(m.quantity_change);
    });
    return { inQty, outQty, count: filteredMovements.length };
  }, [filteredMovements]);

  const visibleMovements = useMemo(() => {
    return showAllMovements ? filteredMovements : filteredMovements.slice(0, 100);
  }, [filteredMovements, showAllMovements]);

  const registerByMed = useMemo(() => {
    const entriesMap = new Map<string, RegisterLedgerEntry[]>();
    registerEntries.forEach((e) => {
      const arr = entriesMap.get(e.medicine_id) || [];
      arr.push(e);
      entriesMap.set(e.medicine_id, arr);
    });
    const totalsMap = new Map<string, RegisterMedicineTotal>();
    registerTotals.forEach((t) => totalsMap.set(t.medicine_id, t));
    return { entriesMap, totalsMap };
  }, [registerEntries, registerTotals]);

  const regCategories = useMemo(() => {
    const set = new Set(medicines.map((m) => m.category).filter(Boolean));
    return ['ALL', ...Array.from(set).sort()];
  }, [medicines]);

  const filteredRegisterMeds = useMemo(() => {
    const q = regSearch.toLowerCase().trim();
    return medicines.filter((m) => {
      if (regCategory !== 'ALL' && m.category !== regCategory) return false;
      if (!q) return true;
      return (
        m.name.toLowerCase().includes(q) ||
        m.category.toLowerCase().includes(q) ||
        (m.batches?.[0]?.batch_number || '').toLowerCase().includes(q)
      );
    });
  }, [medicines, regSearch, regCategory]);

  const groupedRegisterMeds = useMemo(() => {
    const map = new Map<string, Medicine[]>();
    filteredRegisterMeds.forEach((m) => {
      const cat = m.category || 'Other';
      const arr = map.get(cat) || [];
      arr.push(m);
      map.set(cat, arr);
    });
    return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [filteredRegisterMeds]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (filteredRegisterMeds.length > 0) {
      setSelectedRegMedId(filteredRegisterMeds[0].id);
    }
  };

  const activeRegMedicine = useMemo(() => {
    return (
      filteredRegisterMeds.find((m) => m.id === selectedRegMedId) ||
      filteredRegisterMeds[0] ||
      medicines[0] ||
      null
    );
  }, [filteredRegisterMeds, selectedRegMedId, medicines]);

  if (!canViewAudit) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 text-center space-y-4">
        <div className="w-14 h-14 bg-rose-100 text-rose-600 rounded-2xl flex items-center justify-center mx-auto shadow-md">
          <Lock className="w-7 h-7" />
        </div>
        <h2 className="text-xl font-bold text-gray-900">Access Restricted</h2>
        <p className="text-sm text-gray-500">
          Audit logs are restricted to <strong>Admin</strong> and <strong>Accountant</strong>. Pharmacists do not have audit viewing permissions.
        </p>
        <div className="pt-2">
          <button
            type="button"
            onClick={() => switchTestRole('admin')}
            className="px-5 py-2.5 rounded-xl bg-purple-600 text-white text-xs font-bold hover:bg-purple-700 shadow-md shadow-purple-200 transition"
          >
            Switch to Admin to View Audit Trail
          </button>
        </div>
      </div>
    );
  }

  const actionBadges: Record<string, { bg: string; text: string }> = {
    INSERT: { bg: 'bg-emerald-100 border-emerald-200', text: 'text-emerald-800' },
    UPDATE: { bg: 'bg-amber-100 border-amber-200', text: 'text-amber-800' },
    SOFT_DELETE: { bg: 'bg-rose-100 border-rose-200', text: 'text-rose-800' },
    DELETE: { bg: 'bg-red-100 border-red-200', text: 'text-red-800' },
  };

  return (
    <div className="space-y-4 sm:space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {/* Tab Switcher: Excel Register vs Date-Wise Movements vs System Audit */}
        <div className="inline-flex flex-wrap rounded-xl bg-white p-1 border border-gray-200/70 shadow-2xs gap-1">
          <button
            type="button"
            onClick={() => setActiveTab('register')}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-extrabold transition ${
              activeTab === 'register'
                ? 'bg-[#132A24] text-white'
                : 'text-gray-600 hover:text-[#132A24]'
            }`}
          >
            <Table2 className="w-4 h-4" />
            <span>Excel Stock Register</span>
            <span
              className={`px-1.5 py-0.5 rounded-full text-[10px] ${
                activeTab === 'register' ? 'bg-[#D9F378] text-[#132A24]' : 'bg-gray-100 text-gray-700'
              }`}
            >
              {medicines.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('movements')}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-extrabold transition ${
              activeTab === 'movements'
                ? 'bg-[#132A24] text-white'
                : 'text-gray-600 hover:text-[#132A24]'
            }`}
          >
            <Layers className="w-4 h-4" />
            <span>Date-Wise Movements</span>
            <span
              className={`px-1.5 py-0.5 rounded-full text-[10px] ${
                activeTab === 'movements' ? 'bg-[#D9F378] text-[#132A24]' : 'bg-gray-100 text-gray-700'
              }`}
            >
              {movements.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('system')}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-extrabold transition ${
              activeTab === 'system'
                ? 'bg-[#132A24] text-white'
                : 'text-gray-600 hover:text-[#132A24]'
            }`}
          >
            <FileText className="w-4 h-4" />
            <span>System Audit</span>
            <span
              className={`px-1.5 py-0.5 rounded-full text-[10px] ${
                activeTab === 'system' ? 'bg-[#D9F378] text-[#132A24]' : 'bg-gray-100 text-gray-700'
              }`}
            >
              {logs.length}
            </span>
          </button>
        </div>

        <button
          type="button"
          onClick={loadAll}
          className="px-3.5 py-2 rounded-full bg-white border border-gray-200 text-xs font-bold text-[#132A24] hover:bg-gray-50 flex items-center gap-1.5 shadow-2xs transition"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loadingLogs || loadingMovements ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {/* TAB 0: INTERACTIVE MEDICINE ANALYTICS & REGISTER */}
      {activeTab === 'register' && (
        <div className="space-y-4">
          {/* Toolbar: Categories -> Categorized Medicine Drop Box -> Export -> Search + Search Button */}
          <div className="bg-white p-4 rounded-2xl border border-gray-200/70 shadow-2xs">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5 items-center">
              {/* 1. Categories Filter */}
              <div className="lg:col-span-2">
                <select
                  value={regCategory}
                  onChange={(e) => setRegCategory(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-xs font-bold border border-gray-200 rounded-full bg-[#F5F7F6] text-[#132A24] focus:outline-hidden focus:ring-2 focus:ring-[#D9F378]"
                  aria-label="Filter by category"
                >
                  {regCategories.map((c) => (
                    <option key={c} value={c}>
                      {c === 'ALL' ? 'All Categories' : c}
                    </option>
                  ))}
                </select>
              </div>

              {/* 2. Categorized Medicine Drop Box */}
              <div className="lg:col-span-4">
                <select
                  value={activeRegMedicine?.id || ''}
                  onChange={(e) => setSelectedRegMedId(e.target.value)}
                  className="w-full px-4 py-2.5 text-xs font-extrabold border border-gray-200 rounded-full bg-[#132A24] text-white focus:outline-hidden focus:ring-2 focus:ring-[#D9F378]"
                  aria-label="Select medicine"
                >
                  {groupedRegisterMeds.map(([catName, catMeds]) => (
                    <optgroup key={catName} label={`${catName} (${catMeds.length})`} className="bg-white text-[#132A24]">
                      {catMeds.map((m) => {
                        const tot = registerByMed.totalsMap.get(m.id);
                        return (
                          <option key={m.id} value={m.id} className="bg-white text-[#132A24]">
                            {m.name} — Bal: {tot?.balance_display ?? m.total_stock ?? 0}
                          </option>
                        );
                      })}
                    </optgroup>
                  ))}
                </select>
              </div>

              {/* 3. Export Button */}
              <div className="lg:col-span-2">
                <button
                  type="button"
                  onClick={handleExportRegisterXlsx}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-full bg-[#D9F378] hover:bg-[#CBE961] text-[#132A24] text-xs font-extrabold transition"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export .xlsx</span>
                </button>
              </div>

              {/* 4. Search Input + Search Button */}
              <form
                onSubmit={handleSearchSubmit}
                className="lg:col-span-4 flex items-center gap-2"
              >
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={regSearch}
                    onChange={(e) => setRegSearch(e.target.value)}
                    placeholder="Search medicine..."
                    className="w-full pl-9 pr-3 py-2.5 text-xs border border-gray-200 rounded-full bg-[#F5F7F6] text-[#132A24] focus:outline-hidden focus:ring-2 focus:ring-[#D9F378]"
                  />
                </div>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full bg-[#132A24] hover:bg-[#1D3E37] text-white text-xs font-extrabold transition shrink-0"
                >
                  <Search className="w-3.5 h-3.5" />
                  <span>Search</span>
                </button>
              </form>
            </div>
          </div>

          {/* Rich Visual Infographics & Growth/Downfall Chart for Selected Medicine */}
          {activeRegMedicine ? (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                <div className="flex items-center gap-2.5">
                  <span className="px-2.5 py-0.5 rounded-full bg-[#132A24] text-[#D9F378] text-[10px] font-bold font-mono">
                    {activeRegMedicine.batches?.[0]?.batch_number || 'SR'}
                  </span>
                  <h2 className="text-base font-extrabold text-[#132A24]">
                    {activeRegMedicine.name}
                  </h2>
                  <span className="text-xs text-gray-500">
                    ({activeRegMedicine.category} • {activeRegMedicine.unit_pack_size})
                  </span>
                </div>
              </div>

              <MedicineAnalyticsPanel
                medicine={activeRegMedicine}
                entries={registerByMed.entriesMap.get(activeRegMedicine.id) || []}
                total={registerByMed.totalsMap.get(activeRegMedicine.id) || null}
                onDailyUpdate={() => setSelectedMedicineForDetail(activeRegMedicine)}
              />
            </div>
          ) : (
            <div className="bg-white p-12 rounded-2xl border border-gray-200/70 text-center text-xs text-gray-400">
              No medicines match your search filter.
            </div>
          )}
        </div>
      )}

        {/* TAB A: STOCK MOVEMENTS AUDIT */}
        {activeTab === 'movements' && (
          <div className="space-y-4">
            
            {/* Quick Stat Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="p-4 bg-emerald-50/70 border border-emerald-200 rounded-2xl">
                <span className="text-xs font-bold text-emerald-800 uppercase tracking-wider flex items-center gap-1.5">
                  <ArrowDownLeft className="w-4 h-4 text-emerald-600" />
                  <span>Total Stock In (Received)</span>
                </span>
                <p className="text-2xl font-black text-emerald-700 mt-1 font-mono">
                  +{movementStats.inQty} <span className="text-xs font-normal">packs</span>
                </p>
                <p className="text-[11px] text-emerald-600 mt-0.5">Purchases &amp; opening arrivals</p>
              </div>

              <div className="p-4 bg-rose-50/70 border border-rose-200 rounded-2xl">
                <span className="text-xs font-bold text-rose-800 uppercase tracking-wider flex items-center gap-1.5">
                  <ArrowUpRight className="w-4 h-4 text-rose-600" />
                  <span>Total Stock Out (Dispensed)</span>
                </span>
                <p className="text-2xl font-black text-rose-700 mt-1 font-mono">
                  -{movementStats.outQty} <span className="text-xs font-normal">packs</span>
                </p>
                <p className="text-[11px] text-rose-600 mt-0.5">Sales &amp; adjustments</p>
              </div>

              <div className="p-4 bg-teal-50/70 border border-teal-200 rounded-2xl">
                <span className="text-xs font-bold text-teal-800 uppercase tracking-wider flex items-center gap-1.5">
                  <Package className="w-4 h-4 text-teal-600" />
                  <span>Net Recorded Movements</span>
                </span>
                <p className="text-2xl font-black text-teal-700 mt-1 font-mono">
                  {movementStats.count} <span className="text-xs font-normal">entries</span>
                </p>
                <p className="text-[11px] text-teal-600 mt-0.5">Immutable inventory ledger</p>
              </div>
            </div>

            {/* Filter Bar */}
            <div className="bg-white p-3.5 rounded-2xl border border-gray-200 shadow-xs space-y-2.5">
              <div className="flex flex-col sm:flex-row gap-3">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={movementSearch}
                    onChange={(e) => setMovementSearch(e.target.value)}
                    placeholder="Filter by medicine name, batch number, or reason..."
                    className="w-full pl-9 pr-3 py-1.5 text-xs border border-gray-300 rounded-xl focus:ring-2 focus:ring-teal-500 focus:outline-hidden text-gray-900 bg-white"
                  />
                </div>

                <div className="flex items-center gap-2">
                  <Filter className="w-3.5 h-3.5 text-gray-400" />
                  <select
                    value={movementFilterType}
                    onChange={(e) => setMovementFilterType(e.target.value)}
                    className="px-2.5 py-1.5 text-xs border border-gray-300 rounded-xl font-medium text-gray-700 bg-white focus:ring-2 focus:ring-teal-500 focus:outline-hidden"
                  >
                    <option value="ALL">All Types</option>
                    <option value="initial">Initial Opening Stock</option>
                    <option value="purchase">Supplier Purchase (In)</option>
                    <option value="sale">Sales Dispensing (Out)</option>
                    <option value="adjustment">Stock Adjustment</option>
                    <option value="return">Return (In / Returned)</option>
                    <option value="expired_disposal">Expired Disposal (Out)</option>
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-gray-100 text-xs">
                <span className="font-semibold text-gray-500">Date-Wise Filter:</span>
                <select
                  value={selectedMonth}
                  onChange={(e) => handleMonthChange(e.target.value)}
                  className="px-2.5 py-1 text-xs border border-gray-300 rounded-lg font-medium text-gray-700 bg-white"
                >
                  <option value="ALL">All Months (Mar – Dec 2026)</option>
                  <option value="2026-03">March 2026</option>
                  <option value="2026-04">April 2026</option>
                  <option value="2026-05">May 2026</option>
                  <option value="2026-06">June 2026</option>
                  <option value="2026-07">July 2026</option>
                  <option value="2026-08">August 2026</option>
                  <option value="2026-09">September 2026</option>
                  <option value="2026-10">October 2026</option>
                  <option value="2026-11">November 2026</option>
                  <option value="2026-12">December 2026</option>
                </select>

                <label className="flex items-center gap-1 text-gray-500">
                  <span>From:</span>
                  <input
                    type="date"
                    value={dateFrom}
                    onChange={(e) => {
                      setSelectedMonth('CUSTOM');
                      setDateFrom(e.target.value);
                    }}
                    className="px-2 py-1 border border-gray-300 rounded-lg bg-white text-gray-800 font-mono text-xs"
                  />
                </label>

                <label className="flex items-center gap-1 text-gray-500">
                  <span>To:</span>
                  <input
                    type="date"
                    value={dateTo}
                    onChange={(e) => {
                      setSelectedMonth('CUSTOM');
                      setDateTo(e.target.value);
                    }}
                    className="px-2 py-1 border border-gray-300 rounded-lg bg-white text-gray-800 font-mono text-xs"
                  />
                </label>

                {(dateFrom || dateTo || selectedMonth !== 'ALL') && (
                  <button
                    type="button"
                    onClick={() => handleMonthChange('ALL')}
                    className="px-2.5 py-1 rounded-lg bg-gray-100 hover:bg-gray-200 text-gray-700 font-semibold"
                  >
                    Clear Dates
                  </button>
                )}
              </div>
            </div>

            {/* Movement Feed Table */}
            <div className="bg-white rounded-2xl border border-gray-200 shadow-xs overflow-hidden">
              <div className="px-6 py-3.5 border-b border-gray-100 bg-gray-50/50 flex items-center justify-between">
                <h2 className="text-xs font-bold text-gray-500 uppercase tracking-wider">
                  Date-Wise Stock Movements ({visibleMovements.length} of {filteredMovements.length})
                </h2>
                <span className="text-xs text-gray-400">Sorted newest first</span>
              </div>

              {loadingMovements ? (
                <div className="p-12 text-center text-xs text-gray-400">Loading stock movements...</div>
              ) : filteredMovements.length === 0 ? (
                <div className="p-12 text-center text-xs text-gray-400">No stock movements match your search.</div>
              ) : (
                <div className="divide-y divide-gray-100">
                  {visibleMovements.map((m) => {
                    const isPositive = m.quantity_change > 0;
                    return (
                      <div key={m.id} className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-gray-50/60 transition">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-sm font-bold text-gray-900">{m.medicine_name}</h3>
                            <span className="font-mono text-xs bg-gray-100 px-2 py-0.5 rounded text-gray-700">
                              Batch: {m.batch_number}
                            </span>
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                isPositive
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : 'bg-rose-100 text-rose-800'
                              }`}
                            >
                              {isPositive ? <ArrowDownLeft className="w-3 h-3 text-emerald-600" /> : <ArrowUpRight className="w-3 h-3 text-rose-600" />}
                              <span className="capitalize">{m.movement_type.replace('_', ' ')}</span>
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center gap-4 text-xs text-gray-500 pt-0.5">
                            {m.reason && (
                              <span className="text-gray-700 font-medium">Note: {m.reason}</span>
                            )}
                            <span className="flex items-center gap-1">
                              <User className="w-3 h-3 text-gray-400" />
                              <span>{m.created_by_name || 'Staff Member'}</span>
                            </span>
                            <span className="flex items-center gap-1 text-gray-600 font-mono">
                              <Clock className="w-3 h-3 text-teal-600" />
                              <span>{new Date(m.created_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}</span>
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center justify-between sm:justify-end gap-6 shrink-0 border-t sm:border-t-0 pt-2 sm:pt-0">
                          <div className="text-left sm:text-right">
                            <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">Change</p>
                            <p className={`text-base font-black font-mono ${isPositive ? 'text-emerald-600' : 'text-rose-600'}`}>
                              {isPositive ? `+${m.quantity_change}` : m.quantity_change} <span className="text-xs font-normal">packs</span>
                            </p>
                          </div>

                          <div className="text-right">
                            <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">Balance After</p>
                            <p className="text-base font-bold font-mono text-gray-900">
                              {m.balance_after} <span className="text-xs font-normal text-gray-400">packs</span>
                            </p>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                  {filteredMovements.length > 100 && (
                    <div className="p-4 text-center bg-gray-50">
                      <button
                        type="button"
                        onClick={() => setShowAllMovements((v) => !v)}
                        className="px-4 py-1.5 rounded-xl bg-white border border-gray-300 text-xs font-bold text-teal-700 hover:bg-teal-50 transition"
                      >
                        {showAllMovements
                          ? 'Show Latest 100 Entries'
                          : `Show All ${filteredMovements.length} Entries`}
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB B: DATABASE MUTATIONS AUDIT */}
        {activeTab === 'system' && (
          <div className="space-y-4">
            <div className="p-3.5 bg-teal-50/60 border border-teal-200 rounded-xl flex items-center gap-2.5 text-xs text-teal-900">
              <CheckCircle2 className="w-4 h-4 text-teal-600 shrink-0" />
              <span>
                <strong>Database Enforced:</strong> The audit table captures before-and-after JSON diffs on every update to medicines, batches, suppliers, and profiles.
              </span>
            </div>

            <div className="bg-white rounded-2xl border border-gray-200 shadow-xs overflow-hidden">
              <div className="px-6 py-4 border-b border-gray-100 bg-gray-50/50 flex items-center justify-between">
                <h2 className="text-xs font-bold text-gray-500 uppercase tracking-wider">
                  Database Modifications ({logs.length})
                </h2>
                <span className="text-xs text-gray-400">Click entry to inspect before/after diff</span>
              </div>

              {loadingLogs ? (
                <div className="p-12 text-center text-gray-400 text-sm">Loading audit records...</div>
              ) : logs.length === 0 ? (
                <div className="p-12 text-center text-gray-400 text-sm">No audit entries recorded yet.</div>
              ) : (
                <div className="divide-y divide-gray-100">
                  {logs.map((entry) => {
                    const isExpanded = expandedId === entry.id;
                    const badge = actionBadges[entry.action] || { bg: 'bg-gray-100 border-gray-200', text: 'text-gray-800' };

                    return (
                      <div key={entry.id} className="p-4 sm:p-5 hover:bg-gray-50/60 transition">
                        <div
                          className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 cursor-pointer"
                          onClick={() => setExpandedId(isExpanded ? null : entry.id)}
                        >
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className={`px-2.5 py-0.5 rounded text-xs font-bold border ${badge.bg} ${badge.text}`}>
                                {entry.action}
                              </span>
                              <span className="text-xs font-bold font-mono text-gray-700 bg-gray-100 px-2 py-0.5 rounded">
                                {entry.table_name}
                              </span>
                              <span className="text-xs text-gray-400">
                                ID: <code className="font-mono text-[11px]">{entry.record_id.slice(0, 12)}...</code>
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-4 text-xs text-gray-500 pt-1">
                              <span className="flex items-center gap-1 font-medium text-gray-800">
                                <User className="w-3.5 h-3.5 text-teal-600" />
                                <span>{entry.changed_by_name || 'System'}</span>
                              </span>
                              <span className="flex items-center gap-1 text-gray-400">
                                <Clock className="w-3.5 h-3.5" />
                                <span>{new Date(entry.changed_at).toLocaleString()}</span>
                              </span>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 text-xs text-gray-400">
                            <span>{isExpanded ? 'Hide Diff' : 'View Changes'}</span>
                            {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                          </div>
                        </div>

                        {/* Collapsible JSON Diff Box */}
                        {isExpanded && (
                          <div className="mt-4 pt-4 border-t border-gray-100 grid grid-cols-1 md:grid-cols-2 gap-4 animate-in fade-in duration-150">
                            <div className="bg-rose-50/40 p-3 rounded-xl border border-rose-100">
                              <p className="text-[11px] font-bold text-rose-800 uppercase tracking-wider mb-1">
                                Previous State (Before)
                              </p>
                              <pre className="text-[11px] text-gray-700 font-mono overflow-x-auto whitespace-pre-wrap p-2 bg-white rounded border border-rose-200 max-h-48">
                                {entry.old_data ? JSON.stringify(entry.old_data, null, 2) : '(None - New Record)'}
                              </pre>
                            </div>

                            <div className="bg-emerald-50/40 p-3 rounded-xl border border-emerald-100">
                              <p className="text-[11px] font-bold text-emerald-800 uppercase tracking-wider mb-1">
                                Updated State (After)
                              </p>
                              <pre className="text-[11px] text-gray-700 font-mono overflow-x-auto whitespace-pre-wrap p-2 bg-white rounded border border-emerald-200 max-h-48">
                                {entry.new_data ? JSON.stringify(entry.new_data, null, 2) : '(None - Deleted)'}
                              </pre>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

      {selectedMedicineForDetail && (
        <MedicineDetailModal
          isOpen={Boolean(selectedMedicineForDetail)}
          onClose={() => setSelectedMedicineForDetail(null)}
          medicine={selectedMedicineForDetail}
          suppliers={suppliers}
          onRefresh={loadAll}
          onEditMedicine={async () => {}}
          onDeleteMedicine={async (id) => {
            await softDeleteMedicine(id, { id: user?.id || 'unknown', name: user?.full_name || 'Staff' });
            await loadAll();
          }}
          onSaveBatch={async (data) => {
            const res = await saveBatch(data, { id: user?.id || 'unknown', name: user?.full_name || 'Staff' });
            if (res.success) await loadAll();
            return res;
          }}
          onDeleteBatch={async (id) => {
            await softDeleteBatch(id, { id: user?.id || 'unknown', name: user?.full_name || 'Staff' });
            await loadAll();
          }}
        />
      )}
    </div>
  );
}
