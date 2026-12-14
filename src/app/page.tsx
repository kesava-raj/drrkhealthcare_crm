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
  Sparkles,
  ExternalLink,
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

  const [chartMetric, setChartMetric] = useState<'sell' | 'used'>('sell');
  const [activeMonthIdx, setActiveMonthIdx] = useState<number>(6); // September default or peak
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
    const byMonth = MONTHS.map((mo) => ({
      ...mo,
      sell: 0,
      used: 0,
      received: 0,
    }));

    const medSellMap = new Map<string, { sell: number; used: number }>();

    for (const r of registerEntries) {
      registerSellTotal += r.sell_amount || 0;
      registerUsedTotal += r.used || 0;

      const moKey = (r.start_date || '').slice(0, 7);
      const bucket = byMonth.find((b) => b.key === moKey);
      if (bucket) {
        bucket.sell += r.sell_amount || 0;
        bucket.used += r.used || 0;
        bucket.received += (r.received || 0) + (r.free || 0);
      }

      const prev = medSellMap.get(r.medicine_id) || { sell: 0, used: 0 };
      prev.sell += r.sell_amount || 0;
      prev.used += r.used || 0;
      medSellMap.set(r.medicine_id, prev);
    }

    const posTotal = sales.reduce((s, sale) => s + (sale.net_amount || 0), 0);
    const totalSalesRevenue = registerSellTotal + posTotal;

    const topMedicines = medicines
      .map((m) => {
        const agg = medSellMap.get(m.id) || { sell: 0, used: 0 };
        return { medicine: m, sell: agg.sell, used: agg.used };
      })
      .sort((a, b) => b.sell - a.sell)
      .slice(0, 5);

    const maxMonthSell = Math.max(1, ...byMonth.map((b) => b.sell));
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
      byMonth,
      maxMonthSell,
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
      {/* Top Grid: 3 KPI Cards + Promo Card (Laptop 12 cols; Mobile Horizontal Snap Carousel) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <div className="xl:col-span-9 flex overflow-x-auto snap-x snap-mandatory no-scrollbar gap-3 sm:grid sm:grid-cols-3 sm:overflow-visible">
          {/* Featured Hero Card (Forest Green) */}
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
                6 sheets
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
        </div>

        {/* Right Highlight Card (Pharmly Pharmacist Banner) */}
        <div className="xl:col-span-3 rounded-2xl bg-gradient-to-br from-[#214A40] to-[#132A24] text-white p-5 shadow-sm flex flex-col justify-between relative overflow-hidden">
          <div className="space-y-1.5">
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white/10 text-[#D9F378] text-[10px] font-bold uppercase tracking-wider">
              <Sparkles className="w-3 h-3" />
              FEFO &amp; POS Ready
            </span>
            <h2 className="text-base font-extrabold leading-snug pt-1">
              Maximize Your Pharmacy&apos;s Efficiency
            </h2>
            <p className="text-xs text-[#B5C7C1]">
              Dispense nearest-expiry batches automatically &amp; track every date-wise movement.
            </p>
          </div>
          <div className="flex items-center gap-2 mt-4">
            <Link
              href="/billing"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#D9F378] hover:bg-[#CBE961] text-[#132A24] text-xs font-extrabold transition"
            >
              <span>Open POS</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </Link>
            <Link
              href="/inventory"
              className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold transition"
            >
              <span>Products</span>
            </Link>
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

            <div className="flex items-center gap-2">
              <div className="inline-flex rounded-full bg-[#F5F7F6] p-0.5 border border-gray-200/70 text-xs">
                <button
                  type="button"
                  onClick={() => setChartMetric('sell')}
                  className={`px-3 py-1 rounded-full font-bold transition ${
                    chartMetric === 'sell'
                      ? 'bg-[#132A24] text-white'
                      : 'text-gray-500 hover:text-[#132A24]'
                  }`}
                >
                  Sales (₹)
                </button>
                <button
                  type="button"
                  onClick={() => setChartMetric('used')}
                  className={`px-3 py-1 rounded-full font-bold transition ${
                    chartMetric === 'used'
                      ? 'bg-[#132A24] text-white'
                      : 'text-gray-500 hover:text-[#132A24]'
                  }`}
                >
                  Units Used
                </button>
              </div>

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
            <div className="mb-3 inline-flex flex-wrap items-center gap-3 px-3.5 py-2 rounded-xl bg-[#F5F7F6] border border-gray-200/70 text-xs self-start">
              <span className="font-extrabold text-[#132A24]">{activeMonth.name} 2026:</span>
              <span className="font-mono font-bold text-emerald-700">
                {formatCompactCurrency(activeMonth.sell)} sales
              </span>
              <span className="text-gray-300">•</span>
              <span className="font-mono font-semibold text-gray-700">
                {activeMonth.used.toLocaleString('en-IN')} used
              </span>
              <span className="text-gray-300">•</span>
              <span className="font-mono font-semibold text-teal-700">
                +{activeMonth.received.toLocaleString('en-IN')} received
              </span>
            </div>
          )}

          {/* Capsule Track Bar Chart */}
          <div className="overflow-x-auto no-scrollbar pt-2">
            <div className="min-w-[500px] grid grid-cols-10 gap-3 items-end h-52">
              {analytics.byMonth.map((b, idx) => {
                const val = chartMetric === 'sell' ? b.sell : b.used;
                const max = chartMetric === 'sell' ? analytics.maxMonthSell : analytics.maxMonthUsed;
                const pct = Math.max(12, Math.round((val / max) * 100));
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
              Recent date-wise arrivals &amp; dispensing across all 6 sheets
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
