'use client';

import React, { useState, useMemo } from 'react';
import { Medicine, RegisterLedgerEntry, RegisterMedicineTotal } from '@/types/database';
import ExcelRegisterTable from './ExcelRegisterTable';
import {
  TrendingUp,
  TrendingDown,
  Truck,
  ShoppingBag,
  Wallet,
  Package,
  Table2,
  Plus,
  ChevronDown,
  ChevronUp,
  Activity,
  ArrowRight,
} from 'lucide-react';

interface MedicineAnalyticsPanelProps {
  medicine: Medicine;
  entries: RegisterLedgerEntry[];
  total: RegisterMedicineTotal | null;
  currencySymbol?: string;
  onDailyUpdate?: () => void;
  defaultShowTable?: boolean;
}

export default function MedicineAnalyticsPanel({
  medicine,
  entries,
  total,
  currencySymbol = '₹',
  onDailyUpdate,
  defaultShowTable = false,
}: MedicineAnalyticsPanelProps) {
  const [chartMode, setChartMode] = useState<'financial' | 'units'>('financial');
  const [selectedMonthIdx, setSelectedMonthIdx] = useState<number | null>(null);
  const [showRawTable, setShowRawTable] = useState(defaultShowTable);

  const metrics = useMemo(() => {
    let totalDealerBill = 0;
    let totalSellRevenue = 0;
    let totalReceived = 0;
    let totalFree = 0;
    let totalUsed = 0;
    let cogsUsed = 0;
    let latestDealerRate = medicine.batches?.[0]?.purchase_price || 0;
    let firstDealerRate = 0;
    let latestMrp = medicine.mrp || 0;

    // Build month points with running balance & per-month profit
    let runningBal = 0;
    const points = entries.map((row) => {
      const rec = row.received || 0;
      const free = row.free || 0;
      const used = row.used || 0;
      const unitRate = row.unit_cost > 0 ? row.unit_cost : latestDealerRate;
      const bill =
        row.bill_amount > 0
          ? row.bill_amount
          : rec > 0 && unitRate > 0
          ? Number((rec * unitRate).toFixed(2))
          : 0;
      const sell = row.sell_amount || 0;

      if (row.unit_cost > 0) {
        if (firstDealerRate === 0) firstDealerRate = row.unit_cost;
        latestDealerRate = row.unit_cost;
      }
      if (row.mrp > 0) latestMrp = row.mrp;

      totalDealerBill += bill;
      totalSellRevenue += sell;
      totalReceived += rec;
      totalFree += free;
      totalUsed += used;

      // Exact BILL-weighted COGS for units used in this period
      cogsUsed += row.cogs_amount !== undefined ? row.cogs_amount : used * (unitRate || 0);

      runningBal = Math.max(0, runningBal + rec + free - used);
      const effectiveBal =
        row.balance_raw && row.balance_raw !== '' && !isNaN(Number(row.balance_raw))
          ? Number(row.balance_raw)
          : runningBal;

      return {
        monthLabel: (row.month || row.period || '').slice(0, 3).toUpperCase(),
        fullMonth: row.month || row.period,
        startDate: row.start_date,
        endDate: row.end_date,
        rec,
        free,
        used,
        bill,
        sell,
        unitRate,
        mrp: row.mrp || latestMrp,
        balance: effectiveBal,
        netCashDelta: Number((sell - bill).toFixed(2)),
      };
    });

    if (total?.sell && total.sell > 0) totalSellRevenue = total.sell;
    if (total?.received !== undefined) totalReceived = total.received;
    if (total?.free !== undefined) totalFree = total.free;
    if (total?.used !== undefined) totalUsed = total.used;

    const currentBalance = medicine.total_stock ?? total?.balance ?? runningBal;
    const closingValue =
      total?.closing_amount && total.closing_amount > 0
        ? total.closing_amount
        : Number((currentBalance * (latestMrp || 0)).toFixed(2));

    const avgSellPerUnit =
      totalUsed > 0 && totalSellRevenue > 0
        ? totalSellRevenue / totalUsed
        : latestMrp || 0;
    const avgCostPerUnit =
      totalReceived > 0 && totalDealerBill > 0
        ? totalDealerBill / totalReceived
        : latestDealerRate || 0;

    const grossProfitOnSold = totalSellRevenue - cogsUsed;
    const netCashProfit = totalSellRevenue - totalDealerBill;
    const marginPct =
      totalSellRevenue > 0 ? Math.round((grossProfitOnSold / totalSellRevenue) * 100) : 0;

    // Determine Growth / Downfall trend between active usage periods
    const activeUsagePoints = points.filter((p) => p.used > 0 || p.sell > 0);
    let trendPct: number | null = null;
    let trendDirection: 'up' | 'down' | 'flat' = 'flat';
    if (activeUsagePoints.length >= 2) {
      const firstVal = activeUsagePoints[0].sell || activeUsagePoints[0].used;
      const lastVal =
        activeUsagePoints[activeUsagePoints.length - 1].sell ||
        activeUsagePoints[activeUsagePoints.length - 1].used;
      if (firstVal > 0) {
        trendPct = Math.round(((lastVal - firstVal) / firstVal) * 100);
        trendDirection = trendPct > 0 ? 'up' : trendPct < 0 ? 'down' : 'flat';
      }
    }

    const rateChangePct =
      firstDealerRate > 0 && latestDealerRate > 0 && firstDealerRate !== latestDealerRate
        ? Math.round(((latestDealerRate - firstDealerRate) / firstDealerRate) * 100)
        : 0;

    return {
      points,
      totalDealerBill,
      totalSellRevenue,
      totalReceived,
      totalFree,
      totalUsed,
      cogsUsed,
      grossProfitOnSold,
      netCashProfit,
      marginPct,
      currentBalance,
      closingValue,
      firstDealerRate,
      latestDealerRate,
      latestMrp,
      avgSellPerUnit,
      avgCostPerUnit,
      trendPct,
      trendDirection,
      rateChangePct,
      activeMonthsCount: points.filter((p) => p.rec > 0 || p.used > 0 || p.free > 0).length,
    };
  }, [entries, total, medicine]);

  const activePoint =
    selectedMonthIdx !== null
      ? metrics.points[selectedMonthIdx]
      : [...metrics.points].reverse().find((p) => p.sell > 0 || p.bill > 0 || p.used > 0) ||
        metrics.points[0];

  // SVG Chart geometry
  const svgW = 640;
  const svgH = 210;
  const padX = 36;
  const padTop = 20;
  const padBottom = 32;
  const plotW = svgW - padX * 2;
  const plotH = svgH - padTop - padBottom;

  const maxFinancial = Math.max(
    10,
    ...metrics.points.map((p) => Math.max(p.sell, p.bill))
  );
  const maxUnits = Math.max(
    5,
    ...metrics.points.map((p) => Math.max(p.rec + p.free, p.used, p.balance))
  );

  const getX = (idx: number) =>
    metrics.points.length <= 1
      ? padX + plotW / 2
      : padX + (idx / (metrics.points.length - 1)) * plotW;

  const getY = (val: number, maxVal: number) =>
    padTop + plotH - Math.min(1, Math.max(0, val / maxVal)) * plotH;

  const buildPolyline = (values: number[], maxVal: number) =>
    values.map((v, i) => `${getX(i).toFixed(1)},${getY(v, maxVal).toFixed(1)}`).join(' ');

  const buildAreaPath = (values: number[], maxVal: number) => {
    if (values.length === 0) return '';
    const coords = values.map((v, i) => `${getX(i).toFixed(1)},${getY(v, maxVal).toFixed(1)}`);
    const baseRight = `${getX(values.length - 1).toFixed(1)},${(padTop + plotH).toFixed(1)}`;
    const baseLeft = `${getX(0).toFixed(1)},${(padTop + plotH).toFixed(1)}`;
    return `M ${coords[0]} L ${coords.slice(1).join(' L ')} L ${baseRight} L ${baseLeft} Z`;
  };

  const sellSeries = metrics.points.map((p) => p.sell);
  const billSeries = metrics.points.map((p) => p.bill);
  const usedSeries = metrics.points.map((p) => p.used);
  const recSeries = metrics.points.map((p) => p.rec + p.free);
  const balSeries = metrics.points.map((p) => p.balance);

  const fmtMoney = (v: number) => `${currencySymbol}${v.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

  const ratioTotal = Math.max(1, metrics.totalDealerBill + metrics.totalSellRevenue);
  const costSharePct = Math.round((metrics.totalDealerBill / ratioTotal) * 100);
  const sellSharePct = 100 - costSharePct;

  return (
    <div className="space-y-4">
      {/* 4 Visual Infographic KPI Cards */}
      <div className="flex overflow-x-auto snap-x snap-mandatory no-scrollbar gap-3 sm:grid sm:grid-cols-2 lg:grid-cols-4 sm:overflow-visible">
        {/* Card 1: Bought from Dealer (Cost) */}
        <div className="min-w-[76%] sm:min-w-0 snap-start rounded-2xl bg-gradient-to-br from-[#193B33] to-[#112621] text-white p-4 shadow-sm flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <div className="w-9 h-9 rounded-xl bg-[#D9F378] text-[#132A24] flex items-center justify-center">
              <Truck className="w-4 h-4" />
            </div>
            <span className="px-2 py-0.5 rounded-full bg-white/10 text-[#D9F378] text-[10px] font-bold">
              {metrics.totalReceived} rec{metrics.totalFree > 0 ? ` + ${metrics.totalFree} free` : ''}
            </span>
          </div>
          <div className="mt-3">
            <p className="text-[11px] text-[#B5C7C1] font-medium">Bought From Dealer</p>
            <p className="text-xl font-black font-mono mt-0.5">{fmtMoney(metrics.totalDealerBill)}</p>
            <p className="text-[10px] text-[#9EB3AC] mt-0.5">
              Avg Cost: {fmtMoney(metrics.avgCostPerUnit)}/unit
            </p>
          </div>
        </div>

        {/* Card 2: Total Sold (Revenue) */}
        <div className="min-w-[76%] sm:min-w-0 snap-start rounded-2xl bg-white border border-gray-200/80 p-4 shadow-2xs flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center">
              <ShoppingBag className="w-4 h-4" />
            </div>
            <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-bold">
              {metrics.totalUsed} sold/used
            </span>
          </div>
          <div className="mt-3">
            <p className="text-[11px] text-gray-500 font-medium">Total Sold Revenue</p>
            <p className="text-xl font-black font-mono text-[#132A24] mt-0.5">
              {fmtMoney(metrics.totalSellRevenue)}
            </p>
            <p className="text-[10px] text-gray-400 mt-0.5">
              Avg Sell: {fmtMoney(metrics.avgSellPerUnit)}/unit
            </p>
          </div>
        </div>

        {/* Card 3: Growth / Margin Infographic */}
        <div className="min-w-[76%] sm:min-w-0 snap-start rounded-2xl bg-white border border-gray-200/80 p-4 shadow-2xs flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <div
              className={`w-9 h-9 rounded-xl flex items-center justify-center ${
                metrics.grossProfitOnSold >= 0
                  ? 'bg-[#D9F378]/50 text-[#132A24]'
                  : 'bg-rose-50 text-rose-600'
              }`}
            >
              {metrics.trendDirection === 'down' ? (
                <TrendingDown className="w-4 h-4" />
              ) : (
                <TrendingUp className="w-4 h-4" />
              )}
            </div>
            {metrics.trendPct !== null ? (
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                  metrics.trendPct >= 0
                    ? 'bg-emerald-100 text-emerald-800'
                    : 'bg-rose-100 text-rose-700'
                }`}
              >
                {metrics.trendPct >= 0 ? `+${metrics.trendPct}%` : `${metrics.trendPct}%`} usage trend
              </span>
            ) : (
              <span className="px-2 py-0.5 rounded-full bg-gray-100 text-gray-600 text-[10px] font-bold">
                {metrics.marginPct}% margin
              </span>
            )}
          </div>
          <div className="mt-3">
            <p className="text-[11px] text-gray-500 font-medium">Gross Profit (Sold − COGS)</p>
            <p
              className={`text-xl font-black font-mono mt-0.5 ${
                metrics.grossProfitOnSold >= 0 ? 'text-emerald-700' : 'text-rose-600'
              }`}
            >
              {metrics.grossProfitOnSold >= 0 ? '+' : ''}
              {fmtMoney(metrics.grossProfitOnSold)}
            </p>
            <p className="text-[10px] text-gray-400 mt-0.5">
              Net Cash (Sold − Bill): {metrics.netCashProfit >= 0 ? '+' : ''}
              {fmtMoney(metrics.netCashProfit)}
            </p>
          </div>
        </div>

        {/* Card 4: Remaining Stock & Value */}
        <div className="min-w-[76%] sm:min-w-0 snap-start rounded-2xl bg-white border border-gray-200/80 p-4 shadow-2xs flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <div className="w-9 h-9 rounded-xl bg-[#F5F7F6] text-[#132A24] flex items-center justify-center">
              <Package className="w-4 h-4" />
            </div>
            <span
              className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                metrics.currentBalance <= 0
                  ? 'bg-rose-100 text-rose-700'
                  : metrics.currentBalance <= medicine.reorder_level
                  ? 'bg-amber-100 text-amber-800'
                  : 'bg-emerald-100 text-emerald-800'
              }`}
            >
              {metrics.currentBalance <= 0
                ? 'Out of Stock'
                : metrics.currentBalance <= medicine.reorder_level
                ? 'Low Stock'
                : 'Healthy'}
            </span>
          </div>
          <div className="mt-3">
            <p className="text-[11px] text-gray-500 font-medium">Current Shelf Balance</p>
            <p className="text-xl font-black font-mono text-[#132A24] mt-0.5">
              {metrics.currentBalance} <span className="text-xs font-normal text-gray-400">units</span>
            </p>
            <p className="text-[10px] text-gray-400 mt-0.5">
              Closing Stock Value: {fmtMoney(metrics.closingValue)}
            </p>
          </div>
        </div>
      </div>

      {/* Main Chart + Side Cost/Usage Breakdown Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Growth & Downfall Interactive SVG Chart */}
        <div className="lg:col-span-8 bg-white rounded-2xl border border-gray-200/80 p-4 sm:p-5 shadow-2xs space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-extrabold text-[#132A24] flex items-center gap-1.5">
                <Activity className="w-4 h-4 text-emerald-700" />
                <span>Growth &amp; Downfall Trajectory ({medicine.name})</span>
              </h3>
              <p className="text-[11px] text-gray-400">
                Click or hover any month node to inspect purchases, usage &amp; margin
              </p>
            </div>

            <div className="inline-flex rounded-full bg-[#F5F7F6] p-0.5 border border-gray-200/70 text-[11px]">
              <button
                type="button"
                onClick={() => setChartMode('financial')}
                className={`px-3 py-1 rounded-full font-bold transition ${
                  chartMode === 'financial'
                    ? 'bg-[#132A24] text-white'
                    : 'text-gray-600 hover:text-[#132A24]'
                }`}
              >
                Cost vs Sold (₹)
              </button>
              <button
                type="button"
                onClick={() => setChartMode('units')}
                className={`px-3 py-1 rounded-full font-bold transition ${
                  chartMode === 'units'
                    ? 'bg-[#132A24] text-white'
                    : 'text-gray-600 hover:text-[#132A24]'
                }`}
              >
                Stock Flow (Units)
              </button>
            </div>
          </div>

          {/* Active Month Callout Pill */}
          {activePoint && (
            <div className="flex flex-wrap items-center gap-2.5 px-3 py-2 rounded-xl bg-[#F5F7F6] border border-gray-200/70 text-xs">
              <span className="font-extrabold text-[#132A24]">{activePoint.fullMonth}:</span>
              <span className="font-mono text-amber-800 font-semibold">
                Dealer Bill: {fmtMoney(activePoint.bill)} ({activePoint.rec}
                {activePoint.free > 0 ? `+${activePoint.free}f` : ''} units)
              </span>
              <span className="text-gray-300">•</span>
              <span className="font-mono text-emerald-700 font-bold">
                Sold: {fmtMoney(activePoint.sell)} ({activePoint.used} used)
              </span>
              <span className="text-gray-300">•</span>
              <span className="font-mono text-[#132A24] font-bold">
                Bal: {activePoint.balance}
              </span>
            </div>
          )}

          {/* Responsive SVG Chart */}
          <div className="w-full overflow-x-auto no-scrollbar">
            <svg
              viewBox={`0 0 ${svgW} ${svgH}`}
              className="w-full min-w-[460px] h-52 overflow-visible"
            >
              <defs>
                <linearGradient id="sellAreaGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#132A24" stopOpacity="0.22" />
                  <stop offset="100%" stopColor="#132A24" stopOpacity="0.01" />
                </linearGradient>
                <linearGradient id="usedAreaGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#D9F378" stopOpacity="0.45" />
                  <stop offset="100%" stopColor="#D9F378" stopOpacity="0.02" />
                </linearGradient>
              </defs>

              {/* Horizontal Grid Lines */}
              {[0, 0.25, 0.5, 0.75, 1].map((t) => {
                const y = padTop + plotH * (1 - t);
                const maxVal = chartMode === 'financial' ? maxFinancial : maxUnits;
                const labelVal = Math.round(maxVal * t);
                return (
                  <g key={t}>
                    <line
                      x1={padX}
                      y1={y}
                      x2={svgW - padX}
                      y2={y}
                      stroke="#E5E7EB"
                      strokeDasharray="3 3"
                    />
                    <text
                      x={padX - 6}
                      y={y + 3}
                      textAnchor="end"
                      className="fill-gray-400 text-[9px] font-mono"
                    >
                      {chartMode === 'financial' ? `${currencySymbol}${labelVal}` : labelVal}
                    </text>
                  </g>
                );
              })}

              {metrics.points.length > 0 && chartMode === 'financial' && (
                <>
                  <path d={buildAreaPath(sellSeries, maxFinancial)} fill="url(#sellAreaGrad)" />
                  <polyline
                    fill="none"
                    stroke="#132A24"
                    strokeWidth="2.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    points={buildPolyline(sellSeries, maxFinancial)}
                  />
                  <polyline
                    fill="none"
                    stroke="#E56C38"
                    strokeWidth="2.2"
                    strokeDasharray="5 4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    points={buildPolyline(billSeries, maxFinancial)}
                  />
                </>
              )}

              {metrics.points.length > 0 && chartMode === 'units' && (
                <>
                  <path d={buildAreaPath(balSeries, maxUnits)} fill="url(#usedAreaGrad)" />
                  <polyline
                    fill="none"
                    stroke="#132A24"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    points={buildPolyline(balSeries, maxUnits)}
                  />
                  <polyline
                    fill="none"
                    stroke="#10B981"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    points={buildPolyline(recSeries, maxUnits)}
                  />
                  <polyline
                    fill="none"
                    stroke="#E11D48"
                    strokeWidth="2.2"
                    strokeDasharray="4 3"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    points={buildPolyline(usedSeries, maxUnits)}
                  />
                </>
              )}

              {/* Interactive Month Nodes & Labels */}
              {metrics.points.map((p, idx) => {
                const x = getX(idx);
                const primaryVal = chartMode === 'financial' ? p.sell : p.used;
                const secondaryVal = chartMode === 'financial' ? p.bill : p.balance;
                const maxVal = chartMode === 'financial' ? maxFinancial : maxUnits;
                const y1 = getY(primaryVal, maxVal);
                const y2 = getY(secondaryVal, maxVal);
                const isSelected = activePoint?.fullMonth === p.fullMonth;

                return (
                  <g
                    key={p.fullMonth}
                    className="cursor-pointer"
                    onClick={() => setSelectedMonthIdx(idx)}
                  >
                    <line
                      x1={x}
                      y1={padTop}
                      x2={x}
                      y2={padTop + plotH}
                      stroke={isSelected ? '#132A24' : 'transparent'}
                      strokeOpacity="0.15"
                      strokeWidth="12"
                    />
                    <circle
                      cx={x}
                      cy={y2}
                      r={isSelected ? 4.5 : 3}
                      fill={chartMode === 'financial' ? '#E56C38' : '#132A24'}
                      stroke="#FFFFFF"
                      strokeWidth="1.5"
                    />
                    <circle
                      cx={x}
                      cy={y1}
                      r={isSelected ? 5.5 : 3.5}
                      fill={chartMode === 'financial' ? '#132A24' : '#E11D48'}
                      stroke="#D9F378"
                      strokeWidth={isSelected ? 2.5 : 1.5}
                    />
                    <text
                      x={x}
                      y={svgH - 8}
                      textAnchor="middle"
                      className={`text-[10px] font-mono ${
                        isSelected ? 'fill-[#132A24] font-bold' : 'fill-gray-400'
                      }`}
                    >
                      {p.monthLabel}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>

          {/* Chart Legend */}
          <div className="flex flex-wrap items-center gap-4 text-[11px] font-semibold text-gray-600 pt-1">
            {chartMode === 'financial' ? (
              <>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 h-1 rounded-full bg-[#132A24]" /> Sold Revenue (₹)
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 h-1 rounded-full bg-[#E56C38]" /> Bought From Dealer (₹)
                </span>
              </>
            ) : (
              <>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 h-1 rounded-full bg-[#10B981]" /> Received + Free
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 h-1 rounded-full bg-[#E11D48]" /> Used / Dispensed
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 h-1 rounded-full bg-[#132A24]" /> Closing Balance
                </span>
              </>
            )}
          </div>
        </div>

        {/* Right Column: Dealer Cost vs Selling Price & Usage Pulse Infographic */}
        <div className="lg:col-span-4 space-y-4">
          {/* Cost vs Sell Proportional Infographic */}
          <div className="bg-white rounded-2xl border border-gray-200/80 p-4 shadow-2xs space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-gray-500 flex items-center gap-1.5">
                <Wallet className="w-3.5 h-3.5 text-[#132A24]" />
                Dealer Cost vs Sales Split
              </h3>
              <span className="text-[11px] font-bold text-emerald-700">
                {metrics.activeMonthsCount}/{metrics.points.length} active mos
              </span>
            </div>

            <div className="h-3.5 w-full rounded-full bg-gray-100 overflow-hidden flex">
              <div
                style={{ width: `${costSharePct}%` }}
                className="bg-[#E56C38] h-full transition-all"
                title={`Dealer Cost: ${costSharePct}%`}
              />
              <div
                style={{ width: `${sellSharePct}%` }}
                className="bg-[#132A24] h-full transition-all"
                title={`Sold Revenue: ${sellSharePct}%`}
              />
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="p-2.5 rounded-xl bg-orange-50/70 border border-orange-100">
                <span className="text-[10px] font-bold text-orange-800 uppercase block">
                  Dealer Cost
                </span>
                <span className="font-mono font-black text-sm text-[#132A24]">
                  {fmtMoney(metrics.totalDealerBill)}
                </span>
                <span className="block text-[10px] text-orange-700">{costSharePct}% of total</span>
              </div>
              <div className="p-2.5 rounded-xl bg-emerald-50/70 border border-emerald-100">
                <span className="text-[10px] font-bold text-emerald-800 uppercase block">
                  Sold Revenue
                </span>
                <span className="font-mono font-black text-sm text-[#132A24]">
                  {fmtMoney(metrics.totalSellRevenue)}
                </span>
                <span className="block text-[10px] text-emerald-700">{sellSharePct}% of total</span>
              </div>
            </div>

            {/* Dealer Rate History */}
            <div className="pt-2 border-t border-gray-100 flex items-center justify-between text-xs">
              <div>
                <span className="text-[10px] text-gray-400 font-bold uppercase block">
                  Dealer Rate Journey
                </span>
                <span className="font-mono font-bold text-[#132A24] inline-flex items-center gap-1">
                  {fmtMoney(metrics.firstDealerRate || metrics.latestDealerRate)}
                  <ArrowRight className="w-3 h-3 text-gray-400" />
                  {fmtMoney(metrics.latestDealerRate)}
                </span>
              </div>
              {metrics.rateChangePct !== 0 && (
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                    metrics.rateChangePct > 0
                      ? 'bg-rose-100 text-rose-700'
                      : 'bg-emerald-100 text-emerald-700'
                  }`}
                >
                  {metrics.rateChangePct > 0
                    ? `+${metrics.rateChangePct}% cost`
                    : `${metrics.rateChangePct}% cost`}
                </span>
              )}
            </div>
          </div>

          {/* Monthly Usage Pulse Pills */}
          <div className="bg-white rounded-2xl border border-gray-200/80 p-4 shadow-2xs space-y-2.5">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-gray-500">
              When It Was Used (Monthly Pulse)
            </h3>
            <div className="grid grid-cols-5 gap-1.5">
              {metrics.points.map((p, idx) => {
                const isActive = p.used > 0 || p.rec > 0;
                const isSelected = activePoint?.fullMonth === p.fullMonth;
                return (
                  <button
                    key={p.fullMonth}
                    type="button"
                    onClick={() => setSelectedMonthIdx(idx)}
                    className={`p-1.5 rounded-xl border text-center transition ${
                      isSelected
                        ? 'bg-[#132A24] text-white border-[#132A24]'
                        : isActive
                        ? 'bg-[#D9F378]/35 text-[#132A24] border-[#D9F378]'
                        : 'bg-gray-50 text-gray-400 border-gray-100'
                    }`}
                  >
                    <span className="text-[9px] font-bold block">{p.monthLabel}</span>
                    <span className="text-[11px] font-mono font-extrabold block">
                      {p.used > 0 ? `-${p.used}` : p.rec > 0 ? `+${p.rec}` : 'NIL'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Action Bar: Toggle 10-Column Register Table & Daily Stock Update */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <button
          type="button"
          onClick={() => setShowRawTable((v) => !v)}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white border border-gray-200 text-xs font-bold text-[#132A24] hover:bg-gray-50 transition"
        >
          <Table2 className="w-3.5 h-3.5 text-gray-500" />
          <span>{showRawTable ? 'Hide 10-Column Register Sheet' : 'View 10-Column Register Sheet'}</span>
          {showRawTable ? (
            <ChevronUp className="w-3.5 h-3.5 text-gray-400" />
          ) : (
            <ChevronDown className="w-3.5 h-3.5 text-gray-400" />
          )}
        </button>

        {onDailyUpdate && (
          <button
            type="button"
            onClick={onDailyUpdate}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#D9F378] hover:bg-[#CBE961] text-[#132A24] text-xs font-extrabold transition shadow-2xs"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Daily Stock Update</span>
          </button>
        )}
      </div>

      {showRawTable && (
        <ExcelRegisterTable entries={entries} total={total} currencySymbol={currencySymbol} />
      )}
    </div>
  );
}
