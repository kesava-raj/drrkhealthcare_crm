'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { useAuth } from '@/lib/auth-context';
import {
  ExpenseCategory,
  JournalEntry,
  LedgerAccount,
  Medicine,
  PurchaseBill,
  Sale,
  StockMovement,
  StoreExpense,
} from '@/types/database';
import {
  fetchMedicines,
  fetchSales,
  fetchStockMovements,
  fetchAllRegisterEntries,
  subscribeToRealtimeUpdates,
} from '@/lib/data-service';
import {
  EXPENSE_CATEGORY_MAP,
  fetchAccountingData,
  fetchPurchaseBills,
  recordManualJournalEntry,
  recordStoreExpense,
} from '@/lib/erp-service';
import {
  Lock,
  TrendingUp,
  Wallet,
  CreditCard,
  Search,
  Plus,
  Download,
  Printer,
  BookOpen,
  Receipt,
  CheckCircle2,
  AlertTriangle,
  X,
  RefreshCw,
} from 'lucide-react';

export default function AccountsRegisterPage() {
  const { user, canViewAccounts, switchTestRole } = useAuth();
  const currencySymbol = process.env.NEXT_PUBLIC_CURRENCY_SYMBOL || '₹';

  const [activeTab, setActiveTab] = useState<'statements' | 'expenses' | 'journal' | 'coa'>('statements');
  const [loading, setLoading] = useState(true);

  const [medicines, setMedicines] = useState<Medicine[]>([]);
  const [sales, setSales] = useState<Sale[]>([]);
  const [purchases, setPurchases] = useState<PurchaseBill[]>([]);
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [accounts, setAccounts] = useState<LedgerAccount[]>([]);
  const [expenses, setExpenses] = useState<StoreExpense[]>([]);
  const [journals, setJournals] = useState<JournalEntry[]>([]);

  const [txSearch, setTxSearch] = useState('');
  const [selectedSheetMonth, setSelectedSheetMonth] = useState<string>('2026-03');
  const [expenseModalOpen, setExpenseModalOpen] = useState(false);
  const [journalModalOpen, setJournalModalOpen] = useState(false);

  // Expense Form State
  const [expDate, setExpDate] = useState('');
  const [expCategory, setExpCategory] = useState<ExpenseCategory>('Electricity & Cold Chain');
  const [expVendor, setExpVendor] = useState('');
  const [expDesc, setExpDesc] = useState('');
  const [expAmount, setExpAmount] = useState('');
  const [expMethod, setExpMethod] = useState<'cash' | 'upi' | 'bank'>('cash');
  const [expRef, setExpRef] = useState('');

  // Manual Journal Form State
  const [jeDate, setJeDate] = useState('');
  const [jeDesc, setJeDesc] = useState('');
  const [jeDebitCode, setJeDebitCode] = useState('5020');
  const [jeCreditCode, setJeCreditCode] = useState('1001');
  const [jeAmount, setJeAmount] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const loadAll = async () => {
    setLoading(true);
    try {
      const [meds, s, po, movRes, accData] = await Promise.all([
        fetchMedicines(),
        fetchSales(),
        fetchPurchaseBills(),
        fetchStockMovements(),
        fetchAccountingData(),
      ]);
      setMedicines(meds);
      setSales(s);
      setPurchases(po);
      setMovements(movRes.movements);
      setAccounts(accData.accounts);
      setExpenses(accData.expenses);
      setJournals(accData.journals);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const today = new Date().toISOString().slice(0, 10);
    setExpDate((prev) => prev || today);
    setJeDate((prev) => prev || today);
    loadAll();
    return subscribeToRealtimeUpdates(loadAll);
  }, []);

  const financials = useMemo(() => {
    const medSheetMap = new Map<string, string>();
    const batchCostMap = new Map<string, number>();
    const medCostFallbackMap = new Map<string, number>();
    let costValue = 0;
    let retailValue = 0;
    for (const m of medicines) {
      const qty = m.total_stock || 0;
      const unitCost = m.batches?.[0]?.purchase_price || 0;
      costValue += qty * unitCost;
      retailValue += qty * (m.mrp || 0);
      medSheetMap.set(m.id, m.batches?.[0]?.storage_location || m.category || 'Other');
      medCostFallbackMap.set(m.id, unitCost || Number(((m.mrp || 0) * 0.72).toFixed(2)));
      for (const b of m.batches || []) {
        batchCostMap.set(b.id, b.purchase_price || unitCost);
      }
    }

    const MONTH_LABEL = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const ensureMonthBucket = (map: Map<string, {
      key: string;
      label: string;
      registerSales: number;
      registerBills: number;
      registerCogs: number;
      registerUsed: number;
      posSalesNet: number;
      posCollected: number;
      posUnits: number;
      posCogs: number;
      poBilled: number;
      poPaid: number;
      expenses: number;
    }>, moKey: string) => {
      if (!moKey || moKey.length < 7) return null;
      let b = map.get(moKey);
      if (!b) {
        const [yr, mo] = moKey.split('-');
        const moNum = Number(mo) - 1;
        b = {
          key: moKey,
          label: moNum >= 0 && moNum < 12 ? `${MONTH_LABEL[moNum]} ${yr}` : moKey,
          registerSales: 0,
          registerBills: 0,
          registerCogs: 0,
          registerUsed: 0,
          posSalesNet: 0,
          posCollected: 0,
          posUnits: 0,
          posCogs: 0,
          poBilled: 0,
          poPaid: 0,
          expenses: 0,
        };
        map.set(moKey, b);
      }
      return b;
    };

    const monthMap = new Map<string, {
      key: string;
      label: string;
      registerSales: number;
      registerBills: number;
      registerCogs: number;
      registerUsed: number;
      posSalesNet: number;
      posCollected: number;
      posUnits: number;
      posCogs: number;
      poBilled: number;
      poPaid: number;
      expenses: number;
    }>();

    const regEntries = fetchAllRegisterEntries();
    let registerPurchaseTotal = 0;
    let registerSalesTotal = 0;
    let registerCogsTotal = 0;
    let registerUsedTotal = 0;
    const sheetMap = new Map<string, { sheet: string; sell: number; bill: number; cogs: number; used: number }>();

    for (const r of regEntries) {
      const sell = r.sell_amount || 0;
      const bill = r.bill_amount || 0;
      const used = r.used || 0;
      const cogs = r.cogs_amount !== undefined ? r.cogs_amount : used * (r.unit_cost || 0);
      registerSalesTotal += sell;
      registerPurchaseTotal += bill;
      registerUsedTotal += used;
      registerCogsTotal += cogs;

      const moKey = (r.start_date || '').slice(0, 7);
      const bucket = ensureMonthBucket(monthMap, moKey);
      if (bucket) {
        bucket.registerSales += sell;
        bucket.registerBills += bill;
        bucket.registerCogs += cogs;
        bucket.registerUsed += used;
      }

      if (selectedSheetMonth === 'ALL' || moKey === selectedSheetMonth) {
        const sheetName = medSheetMap.get(r.medicine_id) || 'Other';
        const sb = sheetMap.get(sheetName) || { sheet: sheetName, sell: 0, bill: 0, cogs: 0, used: 0 };
        sb.sell += sell;
        sb.bill += bill;
        sb.cogs += cogs;
        sb.used += used;
        sheetMap.set(sheetName, sb);
      }
    }

    const sheetBreakdown = Array.from(sheetMap.values()).sort((a, b) => a.sheet.localeCompare(b.sheet));

    let posGrossRevenue = 0;
    let posReturns = 0;
    let posTax = 0;
    let posCollected = 0;
    let posCogsTotal = 0;
    let posUnitsTotal = 0;
    let cashPos = 0;
    let bankPos = 0;
    let receivablesDue = 0;

    for (const s of sales) {
      const net = s.net_amount || 0;
      const ret = s.returned_amount || 0;
      const netAfterReturn = Math.max(0, net - ret);
      const paid = s.paid_amount ?? (s.payment_method === 'credit' ? 0 : net);
      const effectivePaid = Math.min(paid, netAfterReturn);
      const due = Math.max(0, netAfterReturn - effectivePaid);

      let saleUnits = 0;
      let saleCogs = 0;
      for (const it of s.items || []) {
        const qty = it.quantity || 0;
        const unitCost = batchCostMap.get(it.batch_id) ?? medCostFallbackMap.get(it.medicine_id) ?? 0;
        saleUnits += qty;
        saleCogs += qty * unitCost;
      }
      // Proportionally reduce COGS if items were partially returned
      if (ret > 0 && net > 0) {
        const keepRatio = Math.max(0, netAfterReturn / net);
        saleCogs = Number((saleCogs * keepRatio).toFixed(2));
      }

      posGrossRevenue += net;
      posReturns += ret;
      posTax += s.tax_amount || 0;
      posCollected += effectivePaid;
      posCogsTotal += saleCogs;
      posUnitsTotal += saleUnits;
      receivablesDue += due;
      if (s.payment_method === 'cash') cashPos += effectivePaid;
      else if (s.payment_method === 'upi' || s.payment_method === 'card') bankPos += effectivePaid;

      const bucket = ensureMonthBucket(monthMap, (s.created_at || '').slice(0, 7));
      if (bucket) {
        bucket.posSalesNet += netAfterReturn;
        bucket.posCollected += effectivePaid;
        bucket.posUnits += saleUnits;
        bucket.posCogs += saleCogs;
      }
    }

    let livePurchaseTotal = 0;
    let livePurchasePaid = 0;
    let livePurchasePaidCash = 0;
    let livePurchasePaidBank = 0;
    let inputGst = 0;
    let payablesDue = 0;

    for (const p of purchases) {
      const tot = p.total_amount || 0;
      const pd = p.paid_amount || 0;
      livePurchaseTotal += tot;
      livePurchasePaid += pd;
      inputGst += p.tax_amount || 0;
      payablesDue += Math.max(0, tot - pd);
      if (p.payment_method === 'cash') livePurchasePaidCash += pd;
      else livePurchasePaidBank += pd;

      const bucket = ensureMonthBucket(monthMap, (p.invoice_date || '').slice(0, 7));
      if (bucket) {
        bucket.poBilled += tot;
        bucket.poPaid += pd;
      }
    }

    let operatingExpensesTotal = 0;
    let expCash = 0;
    let expBank = 0;
    for (const e of expenses) {
      const amt = e.amount || 0;
      operatingExpensesTotal += amt;
      if (e.payment_method === 'cash') expCash += amt;
      else expBank += amt;

      const bucket = ensureMonthBucket(monthMap, (e.expense_date || '').slice(0, 7));
      if (bucket) {
        bucket.expenses += amt;
      }
    }

    const disposalWriteOff = movements
      .filter((m) => m.movement_type === 'expired_disposal')
      .reduce((s, m) => s + Math.abs(m.quantity_change || 0) * (m.unit_cost || 0), 0);

    const posNetSales = Math.max(0, posGrossRevenue - posReturns);
    const totalRevenue = registerSalesTotal + posNetSales;
    const totalCogs = registerCogsTotal + posCogsTotal;
    const grossProfit = totalRevenue - totalCogs;
    const netProfit = grossProfit - operatingExpensesTotal - disposalWriteOff;
    const netMarginPct = totalRevenue > 0 ? (netProfit / totalRevenue) * 100 : 0;

    // Cash / Money Income reconciliation across Register + Live POS/PO/Expenses
    const collectedMoneyIncome = registerSalesTotal + posCollected;
    const totalMoneyPaidOut = registerPurchaseTotal + livePurchasePaid + operatingExpensesTotal;
    const registerNetCashSurplus = registerSalesTotal - registerPurchaseTotal;
    const netCashSurplus = collectedMoneyIncome - totalMoneyPaidOut;

    const netCash = cashPos - expCash - livePurchasePaidCash;
    const netBank = bankPos - expBank - livePurchasePaidBank;
    const netGstPayable = posTax - inputGst;

    const monthlyBreakdown = Array.from(monthMap.values())
      .sort((a, b) => a.key.localeCompare(b.key))
      .map((m) => {
        const salesRev = m.registerSales + m.posSalesNet;
        const dispensed = m.registerUsed + m.posUnits;
        const dealerBills = m.registerBills + m.poBilled;
        const dealerPaid = m.registerBills + m.poPaid;
        const cogs = m.registerCogs + m.posCogs;
        const monthGross = salesRev - cogs;
        const moneyIn = m.registerSales + m.posCollected;
        const monthCashIncome = moneyIn - dealerPaid - m.expenses;
        return {
          ...m,
          salesRev,
          dispensed,
          dealerBills,
          dealerPaid,
          cogs,
          monthGross,
          moneyIn,
          monthCashIncome,
        };
      });

    return {
      costValue,
      retailValue,
      registerPurchaseTotal,
      livePurchaseTotal,
      livePurchasePaid,
      registerSalesTotal,
      registerCogsTotal,
      registerUsedTotal,
      posGrossRevenue,
      posNetSales,
      posReturns,
      posTax,
      posCollected,
      posCogsTotal,
      posUnitsTotal,
      inputGst,
      netGstPayable,
      cashPos: netCash,
      bankPos: netBank,
      registerNetCashSurplus,
      collectedMoneyIncome,
      totalMoneyPaidOut,
      netCashSurplus,
      receivablesDue,
      payablesDue,
      operatingExpensesTotal,
      disposalWriteOff,
      totalRevenue,
      totalCogs,
      grossProfit,
      netProfit,
      netMarginPct,
      monthlyBreakdown,
      sheetBreakdown,
    };
  }, [medicines, sales, purchases, expenses, movements, selectedSheetMonth]);

  if (!canViewAccounts) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 text-center space-y-4">
        <div className="w-14 h-14 bg-rose-100 text-rose-600 rounded-2xl flex items-center justify-center mx-auto">
          <Lock className="w-7 h-7" />
        </div>
        <h2 className="text-xl font-bold text-[#132A24]">Access Restricted (Pharmacist)</h2>
        <p className="text-sm text-gray-500">
          Financial Statements, General Ledger, Expenses, and Payment Registers are restricted to Admin and Accountant roles.
        </p>
        <button
          type="button"
          onClick={() => switchTestRole('accountant')}
          className="px-5 py-2.5 rounded-full bg-[#D9F378] text-[#132A24] text-xs font-extrabold hover:bg-[#CBE961] transition"
        >
          Switch to Ruba (Accountant)
        </button>
      </div>
    );
  }

  const fmt = (n: number) => `${currencySymbol}${Math.round(n).toLocaleString('en-IN')}`;
  const fmt2 = (n: number) => `${currencySymbol}${Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  const chartOfAccounts = [
    { code: '1000', name: 'Register Cash Surplus (Sales − Dealer Bills)', type: 'Asset', balance: fmt(financials.registerNetCashSurplus) },
    { code: '1001', name: 'Live POS Cash in Hand (Net)', type: 'Asset', balance: fmt(financials.cashPos) },
    { code: '1002', name: 'Live Bank / UPI Account (Net)', type: 'Asset', balance: fmt(financials.bankPos) },
    { code: '1010', name: 'Medicine Inventory Stock (At Cost)', type: 'Asset', balance: fmt(financials.costValue) },
    { code: '1020', name: 'Accounts Receivable (Patient Credit)', type: 'Asset', balance: fmt(financials.receivablesDue) },
    { code: '2001', name: 'Accounts Payable (Dealers)', type: 'Liability', balance: fmt(financials.payablesDue) },
    { code: '2010', name: 'Net GST Tax Payable', type: 'Liability', balance: fmt(financials.netGstPayable) },
    { code: '4001', name: 'Medicine Sales Revenue (Register + POS)', type: 'Revenue', balance: fmt(financials.registerSalesTotal + financials.posGrossRevenue) },
    { code: '4010', name: 'Sales Returns & Allowances', type: 'Contra-Rev', balance: fmt(financials.posReturns) },
    { code: '5001', name: 'Cost of Goods Sold (Dispensed Med Cost)', type: 'Expense', balance: fmt(financials.totalCogs) },
    { code: '5010', name: 'Expired / Damaged Stock Write-Off', type: 'Expense', balance: fmt(financials.disposalWriteOff) },
    { code: '5020+', name: 'Store Operating Expenses', type: 'Expense', balance: fmt(financials.operatingExpensesTotal) },
  ];

  const handleSaveExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = parseFloat(expAmount) || 0;
    if (amt <= 0 || !expDesc.trim()) return;
    setSubmitting(true);
    setNotice(null);
    const res = await recordStoreExpense({
      expense_date: expDate,
      category: expCategory,
      vendor_name: expVendor || undefined,
      description: expDesc,
      amount: amt,
      payment_method: expMethod,
      reference_no: expRef || undefined,
      user: user ? { id: user.id, name: user.full_name } : undefined,
    });
    setSubmitting(false);
    if (res.success) {
      setExpenseModalOpen(false);
      setExpVendor('');
      setExpDesc('');
      setExpAmount('');
      setExpRef('');
      setNotice({ type: 'ok', text: `Recorded expense (${expCategory}) and posted double-entry journal.` });
      loadAll();
    } else {
      setNotice({ type: 'err', text: res.error || 'Failed to save expense' });
    }
  };

  const handleSaveJournal = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = parseFloat(jeAmount) || 0;
    if (amt <= 0 || !jeDesc.trim() || jeDebitCode === jeCreditCode) {
      setNotice({ type: 'err', text: 'Select two distinct accounts, description, and positive amount.' });
      return;
    }
    const debitAcc = accounts.find((a) => a.account_code === jeDebitCode);
    const creditAcc = accounts.find((a) => a.account_code === jeCreditCode);
    setSubmitting(true);
    const res = await recordManualJournalEntry({
      entry_date: jeDate,
      description: jeDesc,
      lines: [
        { account_code: jeDebitCode, account_name: debitAcc?.account_name || jeDebitCode, debit: amt, credit: 0 },
        { account_code: jeCreditCode, account_name: creditAcc?.account_name || jeCreditCode, debit: 0, credit: amt },
      ],
      user: user ? { id: user.id, name: user.full_name } : undefined,
    });
    setSubmitting(false);
    if (res.success) {
      setJournalModalOpen(false);
      setJeDesc('');
      setJeAmount('');
      setNotice({ type: 'ok', text: 'Balanced manual journal entry posted.' });
      loadAll();
    } else {
      setNotice({ type: 'err', text: res.error || 'Failed to post journal entry' });
    }
  };

  const handleExportStatements = () => {
    const lines = [
      ['DRRK HEALTHCARE PHARMACY - FINANCIAL STATEMENTS', `Generated ${new Date().toISOString().slice(0, 10)}`],
      ['PROFIT & LOSS (INCOME STATEMENT)', 'Amount (INR)'],
      ['Stock Register Sales (Mar-Dec 2026)', financials.registerSalesTotal.toFixed(2)],
      ['POS Counter Sales (Gross)', financials.posGrossRevenue.toFixed(2)],
      ['Less: Sales Returns & Refunds', (-financials.posReturns).toFixed(2)],
      ['Net Sales Revenue', financials.totalRevenue.toFixed(2)],
      ['Less: Cost of Medicines Dispensed (COGS)', financials.totalCogs.toFixed(2)],
      ['Gross Profit', financials.grossProfit.toFixed(2)],
      ['Less: Store Operating Expenses', financials.operatingExpensesTotal.toFixed(2)],
      ['Less: Expired Stock Write-Off', financials.disposalWriteOff.toFixed(2)],
      ['Net Profit / Surplus', financials.netProfit.toFixed(2)],
      [],
      ['BALANCE SHEET SNAPSHOT', 'Amount (INR)'],
      ['Asset: Cash in Hand', financials.cashPos.toFixed(2)],
      ['Asset: Bank & UPI Balance', financials.bankPos.toFixed(2)],
      ['Asset: Closing Inventory at Cost', financials.costValue.toFixed(2)],
      ['Asset: Patient Credit Receivables', financials.receivablesDue.toFixed(2)],
      ['Liability: Dealer Payables (AP)', financials.payablesDue.toFixed(2)],
      ['Liability: Net GST Output Payable', financials.netGstPayable.toFixed(2)],
    ];
    const csv = lines.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `DRRK-Financial-Statements-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const filteredSales = sales.filter(
    (s) =>
      !txSearch ||
      s.bill_number.toLowerCase().includes(txSearch.toLowerCase()) ||
      (s.customer_name || '').toLowerCase().includes(txSearch.toLowerCase())
  );

  return (
    <div className="space-y-4 sm:space-y-5">
      {notice && (
        <div
          className={`p-3 rounded-xl border text-xs font-semibold flex items-center justify-between ${
            notice.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <span className="flex items-center gap-2">
            {notice.type === 'ok' ? <CheckCircle2 className="w-4 h-4" /> : <AlertTriangle className="w-4 h-4" />}
            {notice.text}
          </span>
          <button type="button" onClick={() => setNotice(null)}>
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* KPI Cards */}
      <div className="flex overflow-x-auto snap-x snap-mandatory no-scrollbar gap-3 sm:grid sm:grid-cols-2 lg:grid-cols-4 sm:overflow-visible">
        <div className="min-w-[74%] sm:min-w-0 snap-start rounded-2xl bg-gradient-to-br from-[#193B33] to-[#112621] text-white p-5 shadow-md flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <div className="w-10 h-10 rounded-xl bg-[#D9F378] text-[#132A24] flex items-center justify-center">
              <TrendingUp className="w-5 h-5" />
            </div>
            <span className="px-2 py-0.5 rounded-full bg-white/15 text-[#D9F378] text-[10px] font-bold">
              {financials.netMarginPct.toFixed(1)}% Margin
            </span>
          </div>
          <div className="mt-4">
            <p className="text-xs text-[#B5C7C1]">Net Operating Profit</p>
            <p className="text-2xl font-black font-mono mt-0.5">{fmt(financials.netProfit)}</p>
            <p className="text-[11px] text-[#9EB3AC] mt-1">
              Gross Margin: {fmt(financials.grossProfit)}
            </p>
          </div>
        </div>

        <div className="min-w-[74%] sm:min-w-0 snap-start rounded-2xl bg-white border border-gray-200/70 p-5 shadow-2xs flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center">
              <Wallet className="w-5 h-5" />
            </div>
            <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-bold">
              Asset Cost
            </span>
          </div>
          <div className="mt-4">
            <p className="text-xs text-gray-500">Inventory Value (Cost)</p>
            <p className="text-2xl font-black font-mono text-[#132A24] mt-0.5">{fmt(financials.costValue)}</p>
            <p className="text-[11px] text-gray-400 mt-1">Retail MRP: {fmt(financials.retailValue)}</p>
          </div>
        </div>

        <div className="min-w-[74%] sm:min-w-0 snap-start rounded-2xl bg-white border border-gray-200/70 p-5 shadow-2xs flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center">
              <CreditCard className="w-5 h-5" />
            </div>
            <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 text-[10px] font-bold">
              AR / AP
            </span>
          </div>
          <div className="mt-4">
            <p className="text-xs text-gray-500">Receivable / Dealer Due</p>
            <p className="text-xl font-black text-[#132A24] font-mono mt-0.5">
              {fmt(financials.receivablesDue)} / {fmt(financials.payablesDue)}
            </p>
            <p className="text-[11px] text-gray-400 mt-1">Patient AR vs Supplier AP</p>
          </div>
        </div>

        <div className="min-w-[74%] sm:min-w-0 snap-start rounded-2xl bg-white border border-gray-200/70 p-5 shadow-2xs flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <div className="w-10 h-10 rounded-xl bg-rose-50 text-rose-700 flex items-center justify-center">
              <Receipt className="w-5 h-5" />
            </div>
            <span className="px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 text-[10px] font-bold">
              Expenses
            </span>
          </div>
          <div className="mt-4">
            <p className="text-xs text-gray-500">Store Expenses &amp; Write-Offs</p>
            <p className="text-2xl font-black text-[#132A24] font-mono mt-0.5">
              {fmt(financials.operatingExpensesTotal + financials.disposalWriteOff)}
            </p>
            <p className="text-[11px] text-gray-400 mt-1">
              {expenses.length} vouchers logged
            </p>
          </div>
        </div>
      </div>

      {/* Navigation Tabs + Quick ERP Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap rounded-2xl bg-white p-1 border border-gray-200/80 shadow-2xs text-xs">
          {[
            { id: 'statements', label: 'P&L, Balance Sheet & GST' },
            { id: 'expenses', label: `Store Expenses (${expenses.length})` },
            { id: 'journal', label: `Journal Entries (${journals.length})` },
            { id: 'coa', label: 'Chart of Accounts & POS' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id as any)}
              className={`px-3.5 py-2 rounded-xl font-bold transition ${
                activeTab === t.id ? 'bg-[#132A24] text-[#D9F378]' : 'text-gray-600 hover:text-[#132A24]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportStatements}
            className="px-3.5 py-2 rounded-full border border-gray-200 bg-white text-xs font-bold text-[#132A24] hover:bg-gray-50 inline-flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="px-3.5 py-2 rounded-full border border-gray-200 bg-white text-xs font-bold text-[#132A24] hover:bg-gray-50 inline-flex items-center gap-1.5"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print</span>
          </button>
          <button
            type="button"
            onClick={() => setExpenseModalOpen(true)}
            className="px-3.5 py-2 rounded-full bg-[#D9F378] hover:bg-[#CBE961] text-[#132A24] text-xs font-extrabold inline-flex items-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Expense</span>
          </button>
          <button
            type="button"
            onClick={() => setJournalModalOpen(true)}
            className="px-3.5 py-2 rounded-full bg-[#132A24] text-white text-xs font-bold inline-flex items-center gap-1.5"
          >
            <BookOpen className="w-3.5 h-3.5 text-[#D9F378]" />
            <span>Journal Entry</span>
          </button>
        </div>
      </div>

      {/* TAB 1: FINANCIAL STATEMENTS (P&L + CASH INCOME + BALANCE SHEET + MONTHLY BREAKDOWN) */}
      {activeTab === 'statements' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Profit & Loss Statement */}
            <div className="bg-white rounded-2xl border border-gray-200/70 p-5 shadow-2xs space-y-3">
              <div className="flex items-center justify-between border-b border-gray-100 pb-3">
                <div>
                  <h2 className="text-base font-extrabold text-[#132A24]">Profit &amp; Loss (Income Statement)</h2>
                  <p className="text-xs text-gray-400">Accrual Revenue minus Cost of Medicines Dispensed (COGS)</p>
                </div>
                <span className="px-2.5 py-1 rounded-full bg-[#D9F378] text-[#132A24] text-[10px] font-extrabold">
                  FY 2026
                </span>
              </div>

              <div className="space-y-2 text-xs">
                <div className="flex justify-between py-1.5">
                  <span className="text-gray-600">Stock Register Sales (Mar–Dec 2026)</span>
                  <span className="font-mono font-bold text-[#132A24]">{fmt2(financials.registerSalesTotal)}</span>
                </div>
                <div className="flex justify-between py-1.5">
                  <span className="text-gray-600">Live Counter POS Sales (Gross)</span>
                  <span className="font-mono font-bold text-[#132A24]">{fmt2(financials.posGrossRevenue)}</span>
                </div>
                <div className="flex justify-between py-1.5 text-rose-600">
                  <span>Less: Medicine Returns &amp; Refunds</span>
                  <span className="font-mono font-bold">-{fmt2(financials.posReturns)}</span>
                </div>
                <div className="flex justify-between py-2 border-y border-gray-200 font-extrabold text-[#132A24] bg-[#F5F7F6] px-2.5 rounded-lg">
                  <span>Net Sales Revenue</span>
                  <span className="font-mono">{fmt2(financials.totalRevenue)}</span>
                </div>
                <div className="flex justify-between py-1.5 text-amber-700">
                  <span>Less: Cost of Medicines Dispensed (COGS)</span>
                  <span className="font-mono font-bold">-{fmt2(financials.totalCogs)}</span>
                </div>
                <div className="flex justify-between py-2 border-y border-gray-100 font-bold text-emerald-700 px-2.5">
                  <span>Gross Profit (Accrual)</span>
                  <span className="font-mono">{fmt2(financials.grossProfit)}</span>
                </div>
                <div className="flex justify-between py-1.5 text-rose-600">
                  <span>Less: Operating Store Expenses</span>
                  <span className="font-mono font-semibold">-{fmt2(financials.operatingExpensesTotal)}</span>
                </div>
                <div className="flex justify-between py-1.5 text-rose-600">
                  <span>Less: Expired / Damaged Stock Disposal</span>
                  <span className="font-mono font-semibold">-{fmt2(financials.disposalWriteOff)}</span>
                </div>
                <div className="flex justify-between py-2.5 bg-[#132A24] text-white px-3 rounded-xl font-black text-sm">
                  <span>Net Profit</span>
                  <span className="font-mono text-[#D9F378]">{fmt2(financials.netProfit)}</span>
                </div>
              </div>
            </div>

            {/* Money Income vs Invoice Cash Reconciliation + Balance Sheet */}
            <div className="space-y-4">
              <div className="bg-white rounded-2xl border border-gray-200/70 p-5 shadow-2xs space-y-3">
                <div className="border-b border-gray-100 pb-3">
                  <h2 className="text-base font-extrabold text-[#132A24]">Money Income vs Invoice Reconciliation</h2>
                  <p className="text-xs text-gray-400">
                    Why Net Cash Income ({fmt(financials.netCashSurplus)}) differs from Accrual Profit ({fmt(financials.netProfit)})
                  </p>
                </div>
                <div className="space-y-1.5 text-xs">
                  <div className="flex justify-between">
                    <span className="text-gray-600">Money Collected (Register Sales + Paid POS)</span>
                    <span className="font-mono font-bold text-emerald-700">{fmt2(financials.collectedMoneyIncome)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-600">Pending Patient Credit (Uncollected AR)</span>
                    <span className="font-mono font-semibold text-amber-700">{fmt2(financials.receivablesDue)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-600">Less: Dealer Bills Paid (Register + PO Paid)</span>
                    <span className="font-mono font-bold text-sky-700">
                      -{fmt2(financials.registerPurchaseTotal + financials.livePurchasePaid)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-600">Less: Store Expenses Paid</span>
                    <span className="font-mono font-semibold text-rose-600">-{fmt2(financials.operatingExpensesTotal)}</span>
                  </div>
                  <div className="flex justify-between py-2 border-t border-gray-200 font-black text-[#132A24]">
                    <span>Net Cash Income (Money In − Money Out)</span>
                    <span className="font-mono text-emerald-700">{fmt2(financials.netCashSurplus)}</span>
                  </div>
                  <p className="text-[11px] text-gray-500 bg-[#F5F7F6] p-2.5 rounded-xl leading-relaxed">
                    Note: Dealer purchase bills ({fmt(financials.registerPurchaseTotal + financials.livePurchaseTotal)}) exceed dispensed COGS ({fmt(financials.totalCogs)}) because un-sold medicine stock ({fmt(financials.costValue)} at cost) remains on your shelf as Inventory Asset.
                  </p>
                </div>
              </div>

              <div className="bg-white rounded-2xl border border-gray-200/70 p-5 shadow-2xs space-y-3">
                <div className="border-b border-gray-100 pb-2">
                  <h2 className="text-sm font-extrabold text-[#132A24]">Balance Sheet &amp; GST Snapshot</h2>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="space-y-1.5 bg-[#F5F7F6] p-3 rounded-xl">
                    <p className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-700">Assets</p>
                    <div className="flex justify-between"><span>Net Cash &amp; Bank</span><span className="font-mono font-bold">{fmt(financials.netCashSurplus)}</span></div>
                    <div className="flex justify-between"><span>Stock at Cost</span><span className="font-mono font-bold">{fmt(financials.costValue)}</span></div>
                    <div className="flex justify-between"><span>Patient Credit AR</span><span className="font-mono font-bold">{fmt(financials.receivablesDue)}</span></div>
                    <div className="flex justify-between pt-1.5 border-t border-gray-200 font-black text-[#132A24]">
                      <span>Total Assets</span>
                      <span className="font-mono">{fmt(financials.netCashSurplus + financials.costValue + financials.receivablesDue)}</span>
                    </div>
                  </div>
                  <div className="space-y-1.5 bg-[#F5F7F6] p-3 rounded-xl">
                    <p className="text-[10px] font-extrabold uppercase tracking-wider text-rose-600">Liabilities &amp; GST</p>
                    <div className="flex justify-between"><span>Dealer Payables (AP)</span><span className="font-mono font-bold">{fmt(financials.payablesDue)}</span></div>
                    <div className="flex justify-between"><span>Output GST (POS)</span><span className="font-mono font-bold">{fmt(financials.posTax)}</span></div>
                    <div className="flex justify-between"><span>Input ITC</span><span className="font-mono font-bold text-emerald-700">-{fmt(financials.inputGst)}</span></div>
                    <div className="flex justify-between pt-1.5 border-t border-gray-200 font-black text-[#132A24]">
                      <span>Net GST Payable</span>
                      <span className="font-mono">{fmt(financials.netGstPayable)}</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Monthly Sales, Dispensing, Dealer Invoices & Net Cash Income Table */}
          <div className="bg-white rounded-2xl border border-gray-200/70 shadow-2xs overflow-hidden">
            <div className="px-5 py-4 border-b border-gray-100 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-extrabold text-[#132A24]">
                  Month-by-Month Sales, Dispensing, Invoices &amp; Money Income
                </h2>
                <p className="text-xs text-gray-400">
                  Exact monthly reconciliation of Stock Register + Counter POS + Dealer Bills + Store Expenses
                </p>
              </div>
              <span className="px-3 py-1 rounded-full bg-[#EFF2F1] text-[#132A24] text-[11px] font-bold">
                {financials.monthlyBreakdown.length} Months Tracked
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-[#EFF2F1] text-gray-600 font-bold uppercase text-[11px]">
                  <tr>
                    <th className="px-4 py-3">Month</th>
                    <th className="px-4 py-3 text-right">Dispensed</th>
                    <th className="px-4 py-3 text-right">Sales Revenue</th>
                    <th className="px-4 py-3 text-right">Dealer Invoices</th>
                    <th className="px-4 py-3 text-right">Med Cost (COGS)</th>
                    <th className="px-4 py-3 text-right">Gross Profit</th>
                    <th className="px-4 py-3 text-right">Expenses</th>
                    <th className="px-4 py-3 text-right">Net Cash Income</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 font-mono">
                  {financials.monthlyBreakdown.map((m) => (
                    <tr
                      key={m.key}
                      onClick={() => setSelectedSheetMonth(m.key)}
                      className={`cursor-pointer transition ${
                        selectedSheetMonth === m.key ? 'bg-[#D9F378]/25 font-bold' : 'hover:bg-[#F5F7F6]/70'
                      }`}
                    >
                      <td className="px-4 py-2.5 font-sans font-bold text-[#132A24] whitespace-nowrap">{m.label}</td>
                      <td className="px-4 py-2.5 text-right text-[#132A24]">{m.dispensed.toLocaleString('en-IN')}</td>
                      <td className="px-4 py-2.5 text-right font-bold text-emerald-700">{fmt(m.salesRev)}</td>
                      <td className="px-4 py-2.5 text-right text-sky-700 font-semibold">{fmt(m.dealerBills)}</td>
                      <td className="px-4 py-2.5 text-right text-amber-700">{fmt(m.cogs)}</td>
                      <td className="px-4 py-2.5 text-right font-bold text-[#132A24]">{fmt(m.monthGross)}</td>
                      <td className="px-4 py-2.5 text-right text-rose-600">{fmt(m.expenses)}</td>
                      <td className={`px-4 py-2.5 text-right font-extrabold ${m.monthCashIncome >= 0 ? 'text-emerald-700' : 'text-rose-600'}`}>
                        {fmt(m.monthCashIncome)}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="bg-[#F5F7F6] font-mono font-black text-[#132A24] border-t border-gray-200">
                  <tr>
                    <td className="px-4 py-3 font-sans">TOTAL</td>
                    <td className="px-4 py-3 text-right">
                      {(financials.registerUsedTotal + financials.posUnitsTotal).toLocaleString('en-IN')}
                    </td>
                    <td className="px-4 py-3 text-right text-emerald-800">{fmt(financials.totalRevenue)}</td>
                    <td className="px-4 py-3 text-right text-sky-800">
                      {fmt(financials.registerPurchaseTotal + financials.livePurchaseTotal)}
                    </td>
                    <td className="px-4 py-3 text-right text-amber-800">{fmt(financials.totalCogs)}</td>
                    <td className="px-4 py-3 text-right">{fmt(financials.grossProfit)}</td>
                    <td className="px-4 py-3 text-right text-rose-700">{fmt(financials.operatingExpensesTotal)}</td>
                    <td className="px-4 py-3 text-right text-emerald-800">{fmt(financials.netCashSurplus)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>

          {/* Sheet-by-Sheet Register Breakdown for Selected Month */}
          <div className="bg-white rounded-2xl border border-gray-200/70 shadow-2xs overflow-hidden">
            <div className="px-5 py-4 border-b border-gray-100 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-extrabold text-[#132A24]">
                  Excel Sheet-by-Sheet Proof ({selectedSheetMonth === 'ALL' ? 'All Months' : selectedSheetMonth})
                </h2>
                <p className="text-xs text-gray-400">
                  Click any month above or choose here to inspect how Sheets 1–6 sum to that month&apos;s total
                </p>
              </div>
              <select
                value={selectedSheetMonth}
                onChange={(e) => setSelectedSheetMonth(e.target.value)}
                className="px-3 py-1.5 rounded-full bg-[#F5F7F6] border border-gray-200 text-xs font-bold text-[#132A24]"
              >
                <option value="ALL">All Months (Mar–Dec 2026)</option>
                {financials.monthlyBreakdown.map((m) => (
                  <option key={m.key} value={m.key}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-[#EFF2F1] text-gray-600 font-bold uppercase text-[11px]">
                  <tr>
                    <th className="px-4 py-3">Excel Workbook Sheet</th>
                    <th className="px-4 py-3 text-right">Dispensed</th>
                    <th className="px-4 py-3 text-right">Sales (SELL)</th>
                    <th className="px-4 py-3 text-right">Dealer Paid (BILL)</th>
                    <th className="px-4 py-3 text-right">Med Cost (COGS)</th>
                    <th className="px-4 py-3 text-right">Gross Profit (P&amp;L)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 font-mono">
                  {financials.sheetBreakdown.map((s) => (
                    <tr key={s.sheet} className="hover:bg-[#F5F7F6]/70">
                      <td className="px-4 py-2.5 font-sans font-bold text-[#132A24]">{s.sheet}</td>
                      <td className="px-4 py-2.5 text-right">{s.used.toLocaleString('en-IN')}</td>
                      <td className="px-4 py-2.5 text-right font-bold text-emerald-700">{fmt(s.sell)}</td>
                      <td className="px-4 py-2.5 text-right font-semibold text-sky-700">{fmt(s.bill)}</td>
                      <td className="px-4 py-2.5 text-right text-amber-700">{fmt(s.cogs)}</td>
                      <td className="px-4 py-2.5 text-right font-bold text-[#132A24]">{fmt(s.sell - s.cogs)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="bg-[#F5F7F6] font-mono font-black text-[#132A24] border-t border-gray-200">
                  <tr>
                    <td className="px-4 py-3 font-sans">COMBINED SHEETS TOTAL</td>
                    <td className="px-4 py-3 text-right">
                      {financials.sheetBreakdown.reduce((a, s) => a + s.used, 0).toLocaleString('en-IN')}
                    </td>
                    <td className="px-4 py-3 text-right text-emerald-800">
                      {fmt(financials.sheetBreakdown.reduce((a, s) => a + s.sell, 0))}
                    </td>
                    <td className="px-4 py-3 text-right text-sky-800">
                      {fmt(financials.sheetBreakdown.reduce((a, s) => a + s.bill, 0))}
                    </td>
                    <td className="px-4 py-3 text-right text-amber-800">
                      {fmt(financials.sheetBreakdown.reduce((a, s) => a + s.cogs, 0))}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {fmt(financials.sheetBreakdown.reduce((a, s) => a + (s.sell - s.cogs), 0))}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: STORE EXPENSES CASHBOOK */}
      {activeTab === 'expenses' && (
        <div className="bg-white rounded-2xl border border-gray-200/70 shadow-2xs overflow-hidden">
          <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between">
            <div>
              <h2 className="text-base font-extrabold text-[#132A24]">Store Operating Expenses</h2>
              <p className="text-xs text-gray-400">Rent, cold-chain electricity, staff salaries &amp; packaging vouchers</p>
            </div>
            <button
              type="button"
              onClick={() => setExpenseModalOpen(true)}
              className="px-3.5 py-1.5 rounded-full bg-[#D9F378] text-[#132A24] text-xs font-extrabold inline-flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" /> Add Expense
            </button>
          </div>
          {expenses.length === 0 ? (
            <div className="p-10 text-center text-xs text-gray-400">
              No store expenses logged yet. Click <strong>Add Expense</strong> to record rent, electricity, salaries, or supplies.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-[#EFF2F1] text-gray-600 font-bold uppercase text-[11px]">
                  <tr>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3">Category (GL)</th>
                    <th className="px-4 py-3">Description &amp; Payee</th>
                    <th className="px-4 py-3">Mode</th>
                    <th className="px-4 py-3 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {expenses.map((ex) => (
                    <tr key={ex.id} className="hover:bg-[#F5F7F6]/70">
                      <td className="px-4 py-3 font-mono text-gray-500">{ex.expense_date}</td>
                      <td className="px-4 py-3 font-bold text-[#132A24]">
                        {ex.category} <span className="font-mono text-[10px] text-gray-400">({ex.account_code})</span>
                      </td>
                      <td className="px-4 py-3">
                        <span className="font-semibold block">{ex.description}</span>
                        {ex.vendor_name && <span className="text-[10px] text-gray-400">{ex.vendor_name}</span>}
                      </td>
                      <td className="px-4 py-3 uppercase font-bold text-gray-600">{ex.payment_method}</td>
                      <td className="px-4 py-3 text-right font-mono font-bold text-rose-600">{fmt2(ex.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: DOUBLE-ENTRY JOURNAL LEDGER */}
      {activeTab === 'journal' && (
        <div className="bg-white rounded-2xl border border-gray-200/70 shadow-2xs overflow-hidden">
          <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between">
            <div>
              <h2 className="text-base font-extrabold text-[#132A24]">Double-Entry General Journal</h2>
              <p className="text-xs text-gray-400">Auto-posted from POS Sales, Purchase Bills, Expenses &amp; Manual Entries</p>
            </div>
            <button
              type="button"
              onClick={loadAll}
              className="p-2 rounded-full border border-gray-200 text-gray-600 hover:bg-gray-50"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
          {journals.length === 0 ? (
            <div className="p-10 text-center text-xs text-gray-400">
              No journal entries posted yet. Complete a POS sale, purchase bill, expense, or manual journal to inspect balanced Debit/Credit lines.
            </div>
          ) : (
            <div className="divide-y divide-gray-100">
              {journals.map((je) => (
                <div key={je.id} className="p-4 space-y-2 hover:bg-[#F5F7F6]/40">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-gray-500">{je.entry_date}</span>
                      <span className="px-2 py-0.5 rounded-full bg-[#EFF2F1] text-[#132A24] text-[10px] font-bold uppercase">
                        {je.reference_type}
                      </span>
                      <span className="font-bold text-[#132A24]">{je.description}</span>
                    </div>
                    <span className="font-mono font-extrabold text-[#132A24]">{fmt2(je.total_amount)}</span>
                  </div>
                  {je.lines && je.lines.length > 0 && (
                    <div className="bg-[#F5F7F6] rounded-xl p-2.5 text-[11px] font-mono space-y-1">
                      {je.lines.map((l) => (
                        <div key={l.id} className="grid grid-cols-12">
                          <span className="col-span-6 font-sans font-semibold text-gray-700">
                            {l.account_code ? `${l.account_code} • ` : ''}{l.account_name}
                          </span>
                          <span className="col-span-3 text-right text-emerald-700">
                            {l.debit > 0 ? `Dr ${fmt2(l.debit)}` : ''}
                          </span>
                          <span className="col-span-3 text-right text-rose-600">
                            {l.credit > 0 ? `Cr ${fmt2(l.credit)}` : ''}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 4: CHART OF ACCOUNTS & POS TRANSACTIONS */}
      {activeTab === 'coa' && (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-gray-200/70 shadow-2xs overflow-hidden">
            <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between">
              <div>
                <h2 className="text-base font-extrabold text-[#132A24]">Pharmacy Chart of Accounts</h2>
                <p className="text-xs text-gray-400">Live valuation computed from Stock Register, POS, Purchases &amp; Expenses</p>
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
      )}

      {/* MODAL: ADD EXPENSE */}
      {expenseModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <h3 className="text-base font-extrabold text-[#132A24]">Record Store Expense Voucher</h3>
              <button type="button" onClick={() => setExpenseModalOpen(false)}>
                <X className="w-5 h-5 text-gray-400" />
              </button>
            </div>
            <form onSubmit={handleSaveExpense} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-gray-700 mb-1">Expense Date *</label>
                  <input
                    type="date"
                    required
                    value={expDate}
                    onChange={(e) => setExpDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-[#F5F7F6] border border-gray-200 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold text-gray-700 mb-1">Amount ({currencySymbol}) *</label>
                  <input
                    type="number"
                    step="0.01"
                    min="1"
                    required
                    value={expAmount}
                    onChange={(e) => setExpAmount(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-[#F5F7F6] border border-gray-200 font-mono font-bold"
                  />
                </div>
              </div>
              <div>
                <label className="block font-bold text-gray-700 mb-1">Expense Category *</label>
                <select
                  value={expCategory}
                  onChange={(e) => setExpCategory(e.target.value as ExpenseCategory)}
                  className="w-full px-3 py-2 rounded-xl bg-[#F5F7F6] border border-gray-200 font-bold"
                >
                  {(Object.keys(EXPENSE_CATEGORY_MAP) as ExpenseCategory[]).map((cat) => (
                    <option key={cat} value={cat}>
                      {cat} ({EXPENSE_CATEGORY_MAP[cat].code})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-bold text-gray-700 mb-1">Description *</label>
                <input
                  type="text"
                  required
                  value={expDesc}
                  onChange={(e) => setExpDesc(e.target.value)}
                  placeholder="e.g. December EB Bill / Shop Rent"
                  className="w-full px-3 py-2 rounded-xl bg-[#F5F7F6] border border-gray-200"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-gray-700 mb-1">Paid To (Vendor)</label>
                  <input
                    type="text"
                    value={expVendor}
                    onChange={(e) => setExpVendor(e.target.value)}
                    placeholder="Optional payee"
                    className="w-full px-3 py-2 rounded-xl bg-[#F5F7F6] border border-gray-200"
                  />
                </div>
                <div>
                  <label className="block font-bold text-gray-700 mb-1">Payment Mode</label>
                  <select
                    value={expMethod}
                    onChange={(e) => setExpMethod(e.target.value as any)}
                    className="w-full px-3 py-2 rounded-xl bg-[#F5F7F6] border border-gray-200 font-bold"
                  >
                    <option value="cash">Cash</option>
                    <option value="upi">UPI</option>
                    <option value="bank">Bank Transfer</option>
                  </select>
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => setExpenseModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-gray-200 font-bold text-gray-600"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2 rounded-xl bg-[#132A24] text-[#D9F378] font-extrabold"
                >
                  {submitting ? 'Saving...' : 'Save & Post Entry'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: NEW MANUAL JOURNAL ENTRY */}
      {journalModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <h3 className="text-base font-extrabold text-[#132A24]">New Double-Entry Journal</h3>
              <button type="button" onClick={() => setJournalModalOpen(false)}>
                <X className="w-5 h-5 text-gray-400" />
              </button>
            </div>
            <form onSubmit={handleSaveJournal} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-gray-700 mb-1">Entry Date *</label>
                  <input
                    type="date"
                    required
                    value={jeDate}
                    onChange={(e) => setJeDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-[#F5F7F6] border border-gray-200 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold text-gray-700 mb-1">Amount ({currencySymbol}) *</label>
                  <input
                    type="number"
                    step="0.01"
                    min="1"
                    required
                    value={jeAmount}
                    onChange={(e) => setJeAmount(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-[#F5F7F6] border border-gray-200 font-mono font-bold"
                  />
                </div>
              </div>
              <div>
                <label className="block font-bold text-gray-700 mb-1">Debit Account (Dr) *</label>
                <select
                  value={jeDebitCode}
                  onChange={(e) => setJeDebitCode(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[#F5F7F6] border border-gray-200 font-bold"
                >
                  {accounts.map((a) => (
                    <option key={a.account_code} value={a.account_code}>
                      {a.account_code} — {a.account_name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-bold text-gray-700 mb-1">Credit Account (Cr) *</label>
                <select
                  value={jeCreditCode}
                  onChange={(e) => setJeCreditCode(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[#F5F7F6] border border-gray-200 font-bold"
                >
                  {accounts.map((a) => (
                    <option key={a.account_code} value={a.account_code}>
                      {a.account_code} — {a.account_name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-bold text-gray-700 mb-1">Narration *</label>
                <input
                  type="text"
                  required
                  value={jeDesc}
                  onChange={(e) => setJeDesc(e.target.value)}
                  placeholder="e.g. Owner cash deposit to bank"
                  className="w-full px-3 py-2 rounded-xl bg-[#F5F7F6] border border-gray-200"
                />
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => setJournalModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-gray-200 font-bold text-gray-600"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2 rounded-xl bg-[#D9F378] text-[#132A24] font-extrabold"
                >
                  {submitting ? 'Posting...' : 'Post Balanced Entry'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
