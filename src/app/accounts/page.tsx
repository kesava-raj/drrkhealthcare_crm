'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { useAuth } from '@/lib/auth-context';
import { Medicine, Sale } from '@/types/database';
import { fetchMedicines, fetchSales, fetchAllRegisterEntries } from '@/lib/data-service';
import { Lock, TrendingUp, Wallet, CreditCard, MoreVertical, Search } from 'lucide-react';

export default function AccountsRegisterPage() {
  const { canViewAccounts, switchTestRole } = useAuth();
  const currencySymbol = process.env.NEXT_PUBLIC_CURRENCY_SYMBOL || '₹';

  const [medicines, setMedicines] = useState<Medicine[]>([]);
  const [sales, setSales] = useState<Sale[]>([]);
  const [txSearch, setTxSearch] = useState('');

  useEffect(() => {
    Promise.all([fetchMedicines(), fetchSales()]).then(([meds, s]) => {
      setMedicines(meds);
      setSales(s);
    });
  }, []);

  const valuation = useMemo(() => {
    let costValue = 0;
    let retailValue = 0;
    for (const m of medicines) {
      const qty = m.total_stock || 0;
      const unitCost = m.batches?.[0]?.purchase_price || 0;
      costValue += qty * unitCost;
      retailValue += qty * (m.mrp || 0);
    }

    const regEntries = fetchAllRegisterEntries();
    const registerPurchaseTotal = regEntries.reduce((s, r) => s + (r.bill_amount || 0), 0);
    const registerSalesTotal = regEntries.reduce((s, r) => s + (r.sell_amount || 0), 0);
    const posRevenue = sales.reduce((s, o) => s + (o.net_amount || 0), 0);
    const posTax = sales.reduce((s, o) => s + (o.tax_amount || 0), 0);
    const cashPos = sales
      .filter((s) => s.payment_method === 'cash')
      .reduce((sum, o) => sum + o.net_amount, 0);
    const bankPos = sales
      .filter((s) => s.payment_method === 'upi' || s.payment_method === 'card')
      .reduce((sum, o) => sum + o.net_amount, 0);

    return {
      costValue,
      retailValue,
      registerPurchaseTotal,
      registerSalesTotal,
      posRevenue,
      posTax,
      cashPos,
      bankPos,
    };
  }, [medicines, sales]);

  if (!canViewAccounts) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 text-center space-y-4">
        <div className="w-14 h-14 bg-rose-100 text-rose-600 rounded-2xl flex items-center justify-center mx-auto">
          <Lock className="w-7 h-7" />
        </div>
        <h2 className="text-xl font-bold text-[#132A24]">Access Restricted (Pharmacist)</h2>
        <p className="text-sm text-gray-500">
          Financial Accounts, Ledger Valuations, and Payment Registers are restricted to Admin and Accountant roles.
        </p>
        <button
          type="button"
          onClick={() => switchTestRole('accountant')}
          className="px-5 py-2.5 rounded-full bg-[#D9F378] text-[#132A24] text-xs font-extrabold hover:bg-[#CBE961] transition"
        >
          Switch to M. Venkatesh (Accountant)
        </button>
      </div>
    );
  }

  const fmt = (n: number) => `${currencySymbol}${Math.round(n).toLocaleString('en-IN')}`;

  const chartOfAccounts = [
    { code: '1001', name: 'Cash in Hand (Counter POS)', type: 'Asset', balance: fmt(valuation.cashPos) },
    { code: '1002', name: 'Bank / UPI Current Account', type: 'Asset', balance: fmt(valuation.bankPos) },
    { code: '1010', name: 'Medicine Inventory Stock (At Cost)', type: 'Asset', balance: fmt(valuation.costValue) },
    { code: '1011', name: 'Inventory Retail Value (At MRP)', type: 'Asset', balance: fmt(valuation.retailValue) },
    { code: '2010', name: 'GST Output Tax Payable (POS)', type: 'Liability', balance: fmt(valuation.posTax) },
    { code: '4001', name: 'Medicine Sales Revenue (Register + POS)', type: 'Revenue', balance: fmt(valuation.registerSalesTotal + valuation.posRevenue) },
    { code: '5001', name: 'Supplier Purchases (Stock Register Bills)', type: 'Expense', balance: fmt(valuation.registerPurchaseTotal) },
  ];

  const filteredSales = sales.filter(
    (s) =>
      !txSearch ||
      s.bill_number.toLowerCase().includes(txSearch.toLowerCase()) ||
      (s.customer_name || '').toLowerCase().includes(txSearch.toLowerCase())
  );

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* KPI Cards (Image 6 style, mobile snap-scroll) */}
      <div className="flex overflow-x-auto snap-x snap-mandatory no-scrollbar gap-3 sm:grid sm:grid-cols-3 sm:overflow-visible">
        <div className="min-w-[76%] sm:min-w-0 snap-start rounded-2xl bg-gradient-to-br from-[#193B33] to-[#112621] text-white p-5 shadow-md flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <div className="w-10 h-10 rounded-xl bg-[#D9F378] text-[#132A24] flex items-center justify-center">
              <Wallet className="w-5 h-5" />
            </div>
            <MoreVertical className="w-4 h-4 text-white/50" />
          </div>
          <div className="mt-4">
            <p className="text-xs text-[#B5C7C1]">Inventory Value (Cost)</p>
            <p className="text-2xl font-black font-mono mt-0.5">{fmt(valuation.costValue)}</p>
            <p className="text-[11px] text-[#9EB3AC] mt-1">
              Retail MRP: {fmt(valuation.retailValue)}
            </p>
          </div>
        </div>

        <div className="min-w-[76%] sm:min-w-0 snap-start rounded-2xl bg-white border border-gray-200/70 p-5 shadow-2xs flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center">
              <TrendingUp className="w-5 h-5" />
            </div>
            <MoreVertical className="w-4 h-4 text-gray-300" />
          </div>
          <div className="mt-4">
            <p className="text-xs text-gray-500">Total Sales (Register + POS)</p>
            <p className="text-2xl font-black text-[#132A24] font-mono mt-0.5">
              {fmt(valuation.registerSalesTotal + valuation.posRevenue)}
            </p>
            <p className="text-[11px] text-gray-400 mt-1">
              POS Today: {fmt(valuation.posRevenue)}
            </p>
          </div>
        </div>

        <div className="min-w-[76%] sm:min-w-0 snap-start rounded-2xl bg-white border border-gray-200/70 p-5 shadow-2xs flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center">
              <CreditCard className="w-5 h-5" />
            </div>
            <MoreVertical className="w-4 h-4 text-gray-300" />
          </div>
          <div className="mt-4">
            <p className="text-xs text-gray-500">Register Purchase Bills</p>
            <p className="text-2xl font-black text-[#132A24] font-mono mt-0.5">
              {fmt(valuation.registerPurchaseTotal)}
            </p>
            <p className="text-[11px] text-gray-400 mt-1">March – December 2026</p>
          </div>
        </div>
      </div>

      {/* Chart of Accounts Table */}
      <div className="bg-white rounded-2xl border border-gray-200/70 shadow-2xs overflow-hidden">
        <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between">
          <div>
            <h2 className="text-base font-extrabold text-[#132A24]">Pharmacy Chart of Accounts</h2>
            <p className="text-xs text-gray-400">Live valuation computed from Stock Register &amp; POS</p>
          </div>
          <span className="px-3 py-1 rounded-full bg-[#D9F378] text-[#132A24] text-[11px] font-bold">
            INR (₹)
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-[#EFF2F1] text-gray-600 font-bold uppercase text-[11px] tracking-wider">
              <tr>
                <th className="px-4 py-3">Code</th>
                <th className="px-4 py-3">Account Name</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3 text-right">Balance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {chartOfAccounts.map((acc) => (
                <tr key={acc.code} className="hover:bg-[#F5F7F6]/70">
                  <td className="px-4 py-3 font-mono font-bold text-gray-600">{acc.code}</td>
                  <td className="px-4 py-3 font-bold text-[#132A24]">{acc.name}</td>
                  <td className="px-4 py-3">
                    <span className="px-2.5 py-0.5 rounded-full bg-[#F5F7F6] text-gray-700 text-[10px] font-bold">
                      {acc.type}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right font-mono font-black text-[#132A24]">
                    {acc.balance}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Payment Transactions Table (Image 6) */}
      <div className="bg-white rounded-2xl border border-gray-200/70 shadow-2xs overflow-hidden">
        <div className="p-4 border-b border-gray-100 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-extrabold text-[#132A24]">POS Payment Transactions</h2>
          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={txSearch}
              onChange={(e) => setTxSearch(e.target.value)}
              placeholder="Search bill or customer..."
              className="w-full pl-9 pr-3 py-1.5 rounded-full bg-[#F5F7F6] border border-gray-200/70 text-xs"
            />
          </div>
        </div>

        {filteredSales.length === 0 ? (
          <div className="p-10 text-center text-xs text-gray-400">
            No POS payment transactions yet. Bills created in Counter POS appear here automatically.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-[#EFF2F1] text-gray-600 font-bold uppercase text-[11px] tracking-wider">
                <tr>
                  <th className="px-4 py-3">Transaction / Bill</th>
                  <th className="px-4 py-3">Customer</th>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Method</th>
                  <th className="px-4 py-3 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {filteredSales.map((s) => (
                  <tr key={s.id} className="hover:bg-[#F5F7F6]/70">
                    <td className="px-4 py-3 font-mono font-bold text-[#132A24]">{s.bill_number}</td>
                    <td className="px-4 py-3 font-semibold">{s.customer_name || 'Counter Patient'}</td>
                    <td className="px-4 py-3 font-mono text-gray-500">{s.created_at.slice(0, 10)}</td>
                    <td className="px-4 py-3 uppercase font-bold text-emerald-700">{s.payment_method}</td>
                    <td className="px-4 py-3 text-right font-mono font-bold text-[#132A24]">
                      {currencySymbol}{s.net_amount.toFixed(2)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
