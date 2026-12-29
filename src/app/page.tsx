'use client';

import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import {
  Medicine,
  Supplier,
  Batch,
  StockMovement,
  Sale,
  RegisterLedgerEntry,
} from '@/types/database';
import {
  fetchMedicines,
  fetchSuppliers,
  fetchStockMovements,
  fetchSales,
  fetchAllRegisterEntries,
  saveMedicine,
  softDeleteMedicine,
  saveBatch,
  softDeleteBatch,
  subscribeToRealtimeUpdates,
} from '@/lib/data-service';
import { useAuth } from '@/lib/auth-context';
import MedicineDetailModal from '@/components/inventory/MedicineDetailModal';
import AddEditMedicineModal from '@/components/inventory/AddEditMedicineModal';
import {
  TrendingUp,
  Package,
  ShoppingCart,
  ArrowUpRight,
  Eye,
  MoreVertical,
  ChevronLeft,
  ChevronRight,
  Wallet,
  RefreshCw,
} from 'lucide-react';

const MONTHS = [
  { key: '2026-03', label: '03', name: 'March' },
  { key: '2026-04', label: '04', name: 'April' },
  { key: '2026-05', label: '05', name: 'May' },
  { key: '2026-06', label: '06', name: 'June' },
  { key: '2026-07', label: '07', name: 'July' },
  { key: '2026-08', label: '08', name: 'August' },
  { key: '2026-09', label: '09', name: 'September' },
  { key: '2026-10', label: '10', name: 'October' },
  { key: '2026-11', label: '11', name: 'November' },
  { key: '2026-12', label: '12', name: 'December' },
];

export default function OverviewPage() {
  const { user } = useAuth();
  const currencySymbol = process.env.NEXT_PUBLIC_CURRENCY_SYMBOL || '₹';

  const [medicines, setMedicines] = useState<Medicine[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [sales, setSales] = useState<Sale[]>([]);
  const [registerEntries, setRegisterEntries] = useState<RegisterLedgerEntry[]>([]);
  const [loading, setLoading] = useState(true);

  const [chartMetric, setChartMetric] = useState<'sell' | 'bill' | 'cogs' | 'used'>('sell');
  const [activeMonthIdx, setActiveMonthIdx] = useState<number>(0); // March peak default
  const [showMonthlyTable, setShowMonthlyTable] = useState<boolean>(true);
  const [selectedMedicineForDetail, setSelectedMedicineForDetail] = useState<Medicine | null>(null);
  const [isAddEditModalOpen, setIsAddEditModalOpen] = useState(false);
  const [selectedMedicineForEdit, setSelectedMedicineForEdit] = useState<Medicine | null>(null);

  const loadOverview = async () => {
    setLoading(true);
    try {
      const [medsData, supsData, movRes, salesData] = await Promise.all([
        fetchMedicines(),
        fetchSuppliers(),
        fetchStockMovements(),
        fetchSales(),
      ]);
      setMedicines(medsData);
      setSuppliers(supsData);
      setMovements(movRes.movements);
      setSales(salesData);
      setRegisterEntries(fetchAllRegisterEntries());

      if (selectedMedicineForDetail) {
        const updated = medsData.find((m) => m.id === selectedMedicineForDetail.id);
        if (updated) setSelectedMedicineForDetail(updated);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadOverview();
    return subscribeToRealtimeUpdates(loadOverview);
  }, []);

  // Aggregate real Stock Register analytics
  const analytics = useMemo(() => {
    let totalClosingMrpValue = 0;
    let totalUnitsInStock = 0;
    let inStockItems = 0;
    let lowStockItems = 0;

    for (const m of medicines) {
      const stock = m.total_stock || 0;
      totalUnitsInStock += stock;
      totalClosingMrpValue += stock * (m.mrp || 0);
      if (stock > 0) inStockItems++;
      if (m.is_low_stock) lowStockItems++;
    }

    let registerSellTotal = 0;
    let registerUsedTotal = 0;
    let registerBillTotal = 0;
    let registerCogsTotal = 0;
    let registerReceivedTotal = 0;
    let registerFreeTotal = 0;
    const byMonth = MONTHS.map((mo) => ({
      ...mo,
      sell: 0,
      bill: 0,
      cogs: 0,
      used: 0,
      received: 0,
      free: 0,
    }));

    const medSellMap = new Map<string, { sell: number; used: number }>();

    for (const r of registerEntries) {
      const rowCogs = r.cogs_amount !== undefined ? r.cogs_amount : (r.used || 0) * (r.unit_cost || 0);
      registerSellTotal += r.sell_amount || 0;
      registerUsedTotal += r.used || 0;
      registerBillTotal += r.bill_amount || 0;
      registerCogsTotal += rowCogs;
      registerReceivedTotal += r.received || 0;
      registerFreeTotal += r.free || 0;

      const moKey = (r.start_date || '').slice(0, 7);
      const bucket = byMonth.find((b) => b.key === moKey);
      if (bucket) {
        bucket.sell += r.sell_amount || 0;
        bucket.bill += r.bill_amount || 0;
        bucket.cogs += rowCogs;
        bucket.used += r.used || 0;
        bucket.received += r.received || 0;
        bucket.free += r.free || 0;
      }

      const prev = medSellMap.get(r.medicine_id) || { sell: 0, used: 0 };
      prev.sell += r.sell_amount || 0;
      prev.used += r.used || 0;
      medSellMap.set(r.medicine_id, prev);
    }

    const batchCostMap = new Map<string, number>();
    const medCostFallbackMap = new Map<string, number>();
    for (const m of medicines) {
      const unitCost = m.batches?.[0]?.purchase_price || 0;
      medCostFallbackMap.set(m.id, unitCost || Number(((m.mrp || 0) * 0.72).toFixed(2)));
      for (const b of m.batches || []) {
        batchCostMap.set(b.id, b.purchase_price || unitCost);
      }
    }

    let posTotal = 0;
    for (const sale of sales) {
      const net = sale.net_amount || 0;
      const ret = sale.returned_amount || 0;
      const netAfterReturn = Math.max(0, net - ret);
      posTotal += netAfterReturn;

      let saleUnits = 0;
      let saleCogs = 0;
      for (const it of sale.items || []) {
        const qty = it.quantity || 0;
        const unitCost = batchCostMap.get(it.batch_id) ?? medCostFallbackMap.get(it.medicine_id) ?? 0;
        saleUnits += qty;
        saleCogs += qty * unitCost;

        const prev = medSellMap.get(it.medicine_id) || { sell: 0, used: 0 };
        prev.sell += it.total_amount || 0;
        prev.used += qty;
        medSellMap.set(it.medicine_id, prev);
      }
      if (ret > 0 && net > 0) {
        saleCogs = Number((saleCogs * Math.max(0, netAfterReturn / net)).toFixed(2));
      }

      registerUsedTotal += saleUnits;
      registerCogsTotal += saleCogs;

      const moKey = (sale.created_at || '').slice(0, 7);
      const bucket = byMonth.find((b) => b.key === moKey);
      if (bucket) {
        bucket.sell += netAfterReturn;
        bucket.used += saleUnits;
        bucket.cogs += saleCogs;
      }
    }
    const totalSalesRevenue = registerSellTotal + posTotal;

    const topMedicines = medicines
      .map((m) => {
        const agg = medSellMap.get(m.id) || { sell: 0, used: 0 };
        return { medicine: m, sell: agg.sell, used: agg.used };
      })
      .sort((a, b) => b.sell - a.sell)
      .slice(0, 5);

    const maxMonthSell = Math.max(1, ...byMonth.map((b) => b.sell));
    const maxMonthBill = Math.max(1, ...byMonth.map((b) => b.bill));
    const maxMonthCogs = Math.max(1, ...byMonth.map((b) => b.cogs));
    const maxMonthUsed = Math.max(1, ...byMonth.map((b) => b.used));

    // Find peak month automatically if initial
    let peakIdx = 0;
    byMonth.forEach((b, idx) => {
      if (b.sell > byMonth[peakIdx].sell) peakIdx = idx;
    });

    return {
      totalClosingMrpValue,
      totalUnitsInStock,
      inStockItems,
      lowStockItems,
      totalSalesRevenue,
      registerUsedTotal,
      registerBillTotal,
      registerCogsTotal,
      registerReceivedTotal,
      registerFreeTotal,
      byMonth,
      maxMonthSell,
      maxMonthBill,
      maxMonthCogs,
      maxMonthUsed,
      peakIdx,
      topMedicines,
    };
  }, [medicines, registerEntries, sales]);

  useEffect(() => {
    if (analytics.byMonth.length > 0) {
      setActiveMonthIdx(analytics.peakIdx);
    }
  }, [analytics.peakIdx]);

  const activeMonth = analytics.byMonth[activeMonthIdx] || analytics.byMonth[0];

  const handleSaveMedicine = async (data: Partial<Medicine>) => {
    const res = await saveMedicine(data, { id: user?.id || 'unknown', name: user?.full_name || 'Staff' });
    if (res.success) await loadOverview();
    return res;
  };

  const handleDeleteMedicine = async (id: string) => {
    await softDeleteMedicine(id, { id: user?.id || 'unknown', name: user?.full_name || 'Staff' });
    await loadOverview();
  };

  const handleSaveBatch = async (data: Partial<Batch>) => {
    const res = await saveBatch(data, { id: user?.id || 'unknown', name: user?.full_name || 'Staff' });
    if (res.success) await loadOverview();
    return res;
  };

  const handleDeleteBatch = async (id: string) => {
    await softDeleteBatch(id, { id: user?.id || 'unknown', name: user?.full_name || 'Staff' });
    await loadOverview();
  };

  const formatCompactCurrency = (num: number) =>
    `${currencySymbol}${Math.round(num).toLocaleString('en-IN')}`;

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Top Row: 4 Real-Data KPI Cards (4 Cols on Desktop; Horizontal Snap Carousel on Mobile) */}
      <div className="flex overflow-x-auto snap-x snap-mandatory no-scrollbar gap-3 sm:grid sm:grid-cols-2 xl:grid-cols-4 sm:overflow-visible">
        {/* KPI Card 1: Featured Forest Green */}
        <div className="min-w-[78%] sm:min-w-0 snap-start rounded-2xl bg-gradient-to-br from-[#193B33] to-[#112621] text-white p-5 shadow-md flex flex-col justify-between relative overflow-hidden">
          <div className="flex items-center justify-between">
            <div className="w-10 h-10 rounded-xl bg-[#D9F378] text-[#132A24] flex items-center justify-center shadow-xs">
              <TrendingUp className="w-5 h-5" />
            </div>
            <div className="flex items-center gap-1.5">
              <span className="px-2 py-0.5 rounded-full bg-white/15 text-[#D9F378] text-[11px] font-bold">
                {analytics.inStockItems} active
              </span>
              <MoreVertical className="w-4 h-4 text-white/50" />
            </div>
          </div>
          <div className="mt-5">
            <p className="text-xs text-[#B5C7C1] font-medium">Stock Valuation (MRP)</p>
            <p className="text-2xl sm:text-3xl font-black tracking-tight mt-0.5 font-mono">
              {loading ? '...' : formatCompactCurrency(analytics.totalClosingMrpValue)}
            </p>
            <p className="text-[11px] text-[#9EB3AC] mt-1">
              {analytics.totalUnitsInStock.toLocaleString('en-IN')} units on shelf
            </p>
          </div>
        </div>

        {/* KPI Card 2 */}
        <div className="min-w-[78%] sm:min-w-0 snap-start rounded-2xl bg-white border border-gray-200/70 p-5 shadow-2xs flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <div className="w-10 h-10 rounded-xl bg-[#F5F7F6] text-[#132A24] flex items-center justify-center">
              <Package className="w-5 h-5" />
            </div>
            <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[11px] font-bold">
              Live Stock
            </span>
          </div>
          <div className="mt-5">
            <p className="text-xs text-gray-500 font-medium">Total Medicines</p>
            <p className="text-2xl sm:text-3xl font-black text-[#132A24] tracking-tight mt-0.5 font-mono">
              {loading ? '...' : medicines.length}
            </p>
            <p className="text-[11px] text-gray-400 mt-1">
              {analytics.lowStockItems} items below reorder level
            </p>
          </div>
        </div>

        {/* KPI Card 3 */}
        <div className="min-w-[78%] sm:min-w-0 snap-start rounded-2xl bg-white border border-gray-200/70 p-5 shadow-2xs flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <div className="w-10 h-10 rounded-xl bg-[#F5F7F6] text-[#132A24] flex items-center justify-center">
              <ShoppingCart className="w-5 h-5" />
            </div>
            <span className="px-2 py-0.5 rounded-full bg-[#D9F378]/40 text-[#132A24] text-[11px] font-bold">
              Mar – Dec
            </span>
          </div>
          <div className="mt-5">
            <p className="text-xs text-gray-500 font-medium">Register Sales Value</p>
            <p className="text-2xl sm:text-3xl font-black text-[#132A24] tracking-tight mt-0.5 font-mono">
              {loading ? '...' : formatCompactCurrency(analytics.totalSalesRevenue)}
            </p>
            <p className="text-[11px] text-gray-400 mt-1">
              {analytics.registerUsedTotal.toLocaleString('en-IN')} units dispensed
            </p>
          </div>
        </div>

        {/* KPI Card 4: Real Dealer Purchase Bills */}
        <div className="min-w-[78%] sm:min-w-0 snap-start rounded-2xl bg-white border border-gray-200/70 p-5 shadow-2xs flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <div className="w-10 h-10 rounded-xl bg-[#F5F7F6] text-[#132A24] flex items-center justify-center">
              <Wallet className="w-5 h-5" />
            </div>
            <span className="px-2 py-0.5 rounded-full bg-sky-50 text-sky-700 text-[11px] font-bold">
              Dealer Cost
            </span>
          </div>
          <div className="mt-5">
            <p className="text-xs text-gray-500 font-medium">Purchase Bills Paid</p>
            <p className="text-2xl sm:text-3xl font-black text-[#132A24] tracking-tight mt-0.5 font-mono">
              {loading ? '...' : formatCompactCurrency(analytics.registerBillTotal)}
            </p>
            <p className="text-[11px] text-gray-400 mt-1">
              {analytics.registerReceivedTotal.toLocaleString('en-IN')} rec + {analytics.registerFreeTotal.toLocaleString('en-IN')} free units
            </p>
          </div>
        </div>
      </div>

      {/* Middle Row: Capsule Sales Analytics Chart + Top Selling Medicines */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        {/* Monthly Analytics Bar Chart */}
        <div className="xl:col-span-8 bg-white rounded-2xl border border-gray-200/70 p-5 shadow-2xs flex flex-col justify-between">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="text-base font-extrabold text-[#132A24]">
                Sales &amp; Dispensing Analytics
              </h2>
              <p className="text-xs text-gray-400">
                Click any month bar to inspect exact register totals
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex flex-wrap rounded-full bg-[#F5F7F6] p-0.5 border border-gray-200/70 text-[11px] sm:text-xs">
                {(
                  [
                    { key: 'sell', label: 'Sales (₹)' },
                    { key: 'bill', label: 'Dealer Paid (₹)' },
                    { key: 'cogs', label: 'Med Cost (₹)' },
                    { key: 'used', label: 'Units Used' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setChartMetric(tab.key)}
                    className={`px-2.5 sm:px-3 py-1 rounded-full font-bold transition ${
                      chartMetric === tab.key
                        ? 'bg-[#132A24] text-white'
                        : 'text-gray-500 hover:text-[#132A24]'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => setShowMonthlyTable((v) => !v)}
                className="px-3 py-1 rounded-full border border-gray-200/80 bg-[#F5F7F6] hover:bg-[#D9F378]/50 text-[#132A24] text-[11px] font-bold transition"
              >
                {showMonthlyTable ? 'Hide Monthly Table' : 'Monthly Table'}
              </button>

              <button
                type="button"
                onClick={() => setActiveMonthIdx((i) => Math.max(0, i - 1))}
                className="w-7 h-7 rounded-full border border-gray-200 flex items-center justify-center text-gray-500 hover:bg-gray-100"
                aria-label="Previous month"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() =>
                  setActiveMonthIdx((i) => Math.min(analytics.byMonth.length - 1, i + 1))
                }
                className="w-7 h-7 rounded-full border border-gray-200 flex items-center justify-center text-gray-500 hover:bg-gray-100"
                aria-label="Next month"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Active Month Callout */}
          {activeMonth && (
            <div className="mb-3 inline-flex flex-wrap items-center gap-x-3 gap-y-1.5 px-3.5 py-2 rounded-xl bg-[#F5F7F6] border border-gray-200/70 text-xs self-start">
              <span className="font-extrabold text-[#132A24]">{activeMonth.name} 2026:</span>
              <span className="font-mono font-bold text-emerald-700">
                {formatCompactCurrency(activeMonth.sell)} sales
              </span>
              <span className="text-gray-300">•</span>
              <span className="font-mono font-bold text-sky-700">
                {formatCompactCurrency(activeMonth.bill)} dealer paid
              </span>
              <span className="text-gray-300">•</span>
              <span className="font-mono font-semibold text-amber-700">
                {formatCompactCurrency(activeMonth.cogs)} med cost
              </span>
              <span className="text-gray-300">•</span>
              <span className="font-mono font-bold text-[#132A24]">
                {formatCompactCurrency(activeMonth.sell - activeMonth.cogs)} profit
              </span>
              <span className="text-gray-300">•</span>
              <span className="font-mono font-semibold text-gray-700">
                {activeMonth.used.toLocaleString('en-IN')} used
              </span>
              <span className="text-gray-300">•</span>
              <span className="font-mono font-semibold text-teal-700">
                +{activeMonth.received.toLocaleString('en-IN')} rec
                {activeMonth.free > 0 ? ` (+${Math.round(activeMonth.free).toLocaleString('en-IN')} free)` : ''}
              </span>
            </div>
          )}

          {/* Capsule Track Bar Chart */}
          <div className="overflow-x-auto no-scrollbar pt-2">
            <div className="min-w-[500px] grid grid-cols-10 gap-3 items-end h-52">
              {analytics.byMonth.map((b, idx) => {
                const val =
                  chartMetric === 'sell'
                    ? b.sell
                    : chartMetric === 'bill'
                    ? b.bill
                    : chartMetric === 'cogs'
                    ? b.cogs
                    : b.used;
                const max =
                  chartMetric === 'sell'
                    ? analytics.maxMonthSell
                    : chartMetric === 'bill'
                    ? analytics.maxMonthBill
                    : chartMetric === 'cogs'
                    ? analytics.maxMonthCogs
                    : analytics.maxMonthUsed;
                const pct = val <= 0 ? 6 : Math.max(12, Math.round((val / max) * 100));
                const isSelected = idx === activeMonthIdx;

                return (
                  <button
                    key={b.key}
                    type="button"
                    onClick={() => setActiveMonthIdx(idx)}
                    className="flex flex-col items-center gap-2 h-full group focus:outline-hidden"
                  >
                    <div className="w-8 sm:w-9 flex-1 rounded-full bg-[#F3F5F4] p-0.5 flex items-end overflow-hidden relative">
                      <div
                        style={{ height: `${pct}%` }}
                        className={`w-full rounded-full transition-all duration-300 ${
                          isSelected
                            ? 'chart-bar-striped shadow-sm'
                            : 'bg-[#1D3E37] group-hover:bg-[#132A24]'
                        }`}
                      />
                    </div>
                    <span
                      className={`text-[11px] font-mono font-bold ${
                        isSelected ? 'text-[#132A24]' : 'text-gray-400'
                      }`}
                    >
                      {b.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Month-by-Month Register Breakdown (Excel-verified Mar-Dec 2026) */}
          {showMonthlyTable && (
            <div className="mt-4 pt-4 border-t border-gray-100 overflow-x-auto">
              <div className="flex items-center justify-between mb-2">
                <p className="text-[11px] font-bold uppercase tracking-wider text-gray-500">
                  Month-by-Month Register Summary (Sheets 1–5)
                </p>
                <span className="text-[11px] text-gray-400">Click row to highlight chart</span>
              </div>
              <table className="w-full text-[11px] text-left">
                <thead className="bg-[#EFF2F1] text-gray-600 font-bold uppercase">
                  <tr>
                    <th className="px-2.5 py-2 rounded-l-lg">Month</th>
                    <th className="px-2.5 py-2 text-right">Sales (SELL)</th>
                    <th className="px-2.5 py-2 text-right">Dealer Paid (BILL)</th>
                    <th className="px-2.5 py-2 text-right">Med Cost (COGS)</th>
                    <th className="px-2.5 py-2 text-right">Profit (P&amp;L)</th>
                    <th className="px-2.5 py-2 text-right hidden sm:table-cell">Rec + Free</th>
                    <th className="px-2.5 py-2 text-right rounded-r-lg">Used</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 font-mono">
                  {analytics.byMonth.map((b, idx) => {
                    const isSelected = idx === activeMonthIdx;
                    return (
                      <tr
                        key={b.key}
                        onClick={() => setActiveMonthIdx(idx)}
                        className={`cursor-pointer transition ${
                          isSelected ? 'bg-[#D9F378]/25 font-bold' : 'hover:bg-[#F5F7F6]'
                        }`}
                      >
                        <td className="px-2.5 py-1.5 font-sans font-bold text-[#132A24]">{b.name}</td>
                        <td className="px-2.5 py-1.5 text-right text-emerald-700 font-bold">
                          {formatCompactCurrency(b.sell)}
                        </td>
                        <td className="px-2.5 py-1.5 text-right text-sky-700 font-semibold">
                          {formatCompactCurrency(b.bill)}
                        </td>
                        <td className="px-2.5 py-1.5 text-right text-amber-700">
                          {formatCompactCurrency(b.cogs)}
                        </td>
                        <td className="px-2.5 py-1.5 text-right font-bold text-[#132A24]">
                          {formatCompactCurrency(b.sell - b.cogs)}
                        </td>
                        <td className="px-2.5 py-1.5 text-right text-gray-600 hidden sm:table-cell">
                          {b.received.toLocaleString('en-IN')} + {Math.round(b.free).toLocaleString('en-IN')}
                        </td>
                        <td className="px-2.5 py-1.5 text-right text-[#132A24]">
                          {b.used.toLocaleString('en-IN')}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot className="bg-[#F5F7F6] font-mono font-extrabold text-[#132A24] border-t border-gray-200">
                  <tr>
                    <td className="px-2.5 py-2 font-sans">TOTAL (Mar–Dec)</td>
                    <td className="px-2.5 py-2 text-right text-emerald-800">
                      {formatCompactCurrency(analytics.totalSalesRevenue)}
                    </td>
                    <td className="px-2.5 py-2 text-right text-sky-800">
                      {formatCompactCurrency(analytics.registerBillTotal)}
                    </td>
                    <td className="px-2.5 py-2 text-right text-amber-800">
                      {formatCompactCurrency(analytics.registerCogsTotal)}
                    </td>
                    <td className="px-2.5 py-2 text-right text-[#132A24]">
                      {formatCompactCurrency(analytics.totalSalesRevenue - analytics.registerCogsTotal)}
                    </td>
                    <td className="px-2.5 py-2 text-right hidden sm:table-cell">
                      {analytics.registerReceivedTotal.toLocaleString('en-IN')} + {Math.round(analytics.registerFreeTotal).toLocaleString('en-IN')}
                    </td>
                    <td className="px-2.5 py-2 text-right">
                      {analytics.registerUsedTotal.toLocaleString('en-IN')}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </div>

        {/* Top Selling Medicines (Vertical Capsule Comparison + Rank List) */}
        <div className="xl:col-span-4 bg-white rounded-2xl border border-gray-200/70 p-5 shadow-2xs flex flex-col justify-between">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h2 className="text-base font-extrabold text-[#132A24]">Top Moving Medicines</h2>
              <p className="text-xs text-gray-400">By Stock Register sales value</p>
            </div>
            <Link
              href="/inventory"
              className="text-xs font-bold text-[#132A24] bg-[#F5F7F6] hover:bg-[#D9F378] px-3 py-1 rounded-full transition"
            >
              All 318
            </Link>
          </div>

          {analytics.topMedicines.length >= 3 && (
            <div className="grid grid-cols-3 gap-3 items-end h-44 pt-2 pb-1">
              {[
                { item: analytics.topMedicines[0], bg: 'bg-[#E56C38]', text: 'text-white', h: 'h-36' },
                { item: analytics.topMedicines[1], bg: 'bg-[#132A24]', text: 'text-white', h: 'h-28' },
                { item: analytics.topMedicines[2], bg: 'bg-[#AEE539]', text: 'text-[#132A24]', h: 'h-24' },
              ].map((col, idx) => (
                <button
                  key={col.item.medicine.id}
                  type="button"
                  onClick={() => setSelectedMedicineForDetail(col.item.medicine)}
                  className="flex flex-col items-center gap-1.5 group text-left"
                >
                  <div
                    className={`w-full max-w-[74px] ${col.h} ${col.bg} ${col.text} rounded-full p-2.5 flex flex-col items-center justify-between shadow-xs group-hover:scale-[1.03] transition`}
                  >
                    <span className="text-[10px] font-bold text-center leading-tight line-clamp-2 pt-1">
                      {col.item.medicine.name}
                    </span>
                    <span className="w-7 h-7 rounded-full bg-white text-[#132A24] flex items-center justify-center text-[10px] font-black shadow-xs">
                      #{idx + 1}
                    </span>
                  </div>
                  <span className="text-xs font-extrabold font-mono text-[#132A24]">
                    {formatCompactCurrency(col.item.sell)}
                  </span>
                </button>
              ))}
            </div>
          )}

          <div className="mt-3 pt-3 border-t border-gray-100 space-y-2">
            {analytics.topMedicines.slice(3, 5).map((t) => (
              <button
                key={t.medicine.id}
                type="button"
                onClick={() => setSelectedMedicineForDetail(t.medicine)}
                className="w-full flex items-center justify-between text-xs hover:bg-[#F5F7F6] px-2 py-1.5 rounded-xl transition"
              >
                <span className="font-semibold text-gray-800 truncate pr-2">
                  {t.medicine.name}
                </span>
                <span className="font-mono font-bold text-[#132A24] shrink-0">
                  {formatCompactCurrency(t.sell)}
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Bottom Row: Latest Stock Movements / Activity Table */}
      <div className="bg-white rounded-2xl border border-gray-200/70 shadow-2xs overflow-hidden">
        <div className="px-5 py-4 flex items-center justify-between border-b border-gray-100">
          <div>
            <h2 className="text-base font-extrabold text-[#132A24]">
              Latest Stock Register Activity
            </h2>
            <p className="text-xs text-gray-400">
              Recent date-wise arrivals &amp; dispensing across inventory
            </p>
          </div>
          <Link
            href="/audit"
            className="text-xs font-bold text-[#132A24] hover:underline flex items-center gap-1"
          >
            <span>View All</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        {loading ? (
          <div className="p-10 text-center text-gray-400 text-xs">
            <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-2 text-[#132A24]" />
            Loading pharmacy activity...
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-[#EFF2F1] text-gray-600 font-bold uppercase text-[11px] tracking-wider">
                <tr>
                  <th className="px-4 py-3">Batch</th>
                  <th className="px-4 py-3">Medicine Name</th>
                  <th className="px-4 py-3 hidden sm:table-cell">Date</th>
                  <th className="px-4 py-3 text-right">Qty Change</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {movements.slice(0, 6).map((mv) => {
                  const med = medicines.find((m) => m.id === mv.medicine_id);
                  const isIn = mv.quantity_change > 0;
                  return (
                    <tr key={mv.id} className="hover:bg-[#F5F7F6]/70 transition">
                      <td className="px-4 py-3 font-mono font-semibold text-gray-700 whitespace-nowrap">
                        {mv.batch_number || 'SR-BATCH'}
                      </td>
                      <td className="px-4 py-3 font-bold text-[#132A24]">
                        {mv.medicine_name || med?.name || 'Medicine'}
                      </td>
                      <td className="px-4 py-3 text-gray-500 font-mono hidden sm:table-cell whitespace-nowrap">
                        {(mv.created_at || '').slice(0, 10)}
                      </td>
                      <td
                        className={`px-4 py-3 text-right font-mono font-bold whitespace-nowrap ${
                          isIn ? 'text-emerald-700' : 'text-rose-600'
                        }`}
                      >
                        {isIn ? `+${mv.quantity_change}` : mv.quantity_change}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                            isIn
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {isIn ? 'Stock In' : 'Dispensed'}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        {med && (
                          <button
                            type="button"
                            onClick={() => setSelectedMedicineForDetail(med)}
                            className="p-1.5 rounded-lg text-gray-500 hover:text-[#132A24] hover:bg-gray-100 transition"
                            title="Inspect Ledger & Batches"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modals */}
      {isAddEditModalOpen && (
        <AddEditMedicineModal
          isOpen={isAddEditModalOpen}
          onClose={() => setIsAddEditModalOpen(false)}
          onSaved={() => {
            loadOverview();
            setIsAddEditModalOpen(false);
          }}
          medicine={selectedMedicineForEdit}
          suppliers={suppliers}
          onSaveMedicine={handleSaveMedicine}
        />
      )}

      {selectedMedicineForDetail && (
        <MedicineDetailModal
          isOpen={Boolean(selectedMedicineForDetail)}
          onClose={() => setSelectedMedicineForDetail(null)}
          medicine={selectedMedicineForDetail}
          suppliers={suppliers}
          onRefresh={loadOverview}
          onEditMedicine={(med) => {
            setSelectedMedicineForDetail(null);
            setSelectedMedicineForEdit(med);
            setIsAddEditModalOpen(true);
          }}
          onDeleteMedicine={handleDeleteMedicine}
          onSaveBatch={handleSaveBatch}
          onDeleteBatch={handleDeleteBatch}
        />
      )}
    </div>
  );
}
