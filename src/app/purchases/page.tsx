'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Medicine, PurchaseBill, Supplier } from '@/types/database';
import { fetchMedicines, fetchSuppliers, fetchAllRegisterEntries, subscribeToRealtimeUpdates } from '@/lib/data-service';
import {
  fetchPurchaseBills,
  recordPurchaseBill,
  recordPurchasePayment,
  saveSupplier,
  softDeleteSupplier,
} from '@/lib/erp-service';
import { useAuth } from '@/lib/auth-context';
import {
  Truck,
  Plus,
  Search,
  CheckCircle2,
  AlertTriangle,
  Wallet,
  Building2,
  Phone,
  Edit,
  Trash2,
  X,
  Download,
  CreditCard,
  Banknote,
  Smartphone,
  ClipboardList,
  RefreshCw,
} from 'lucide-react';

export default function PurchasesAndSuppliersPage() {
  const { user, canEditInventory, canDelete } = useAuth();
  const currency = process.env.NEXT_PUBLIC_CURRENCY_SYMBOL || '₹';

  const [activeTab, setActiveTab] = useState<'bills' | 'suppliers' | 'reorder'>('bills');
  const [loading, setLoading] = useState(true);

  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [bills, setBills] = useState<PurchaseBill[]>([]);
  const [medicines, setMedicines] = useState<Medicine[]>([]);

  const [billSearch, setBillSearch] = useState('');
  const [billStatusFilter, setBillStatusFilter] = useState<'ALL' | 'UNPAID' | 'PAID'>('ALL');
  const [reorderFilter, setReorderFilter] = useState<'ALL' | 'OUT' | 'LOW'>('ALL');
  const [selectedReorderIds, setSelectedReorderIds] = useState<Record<string, boolean>>({});

  // Modals
  const [billModalOpen, setBillModalOpen] = useState(false);
  const [supplierModalOpen, setSupplierModalOpen] = useState(false);
  const [editingSupplier, setEditingSupplier] = useState<Supplier | null>(null);
  const [payingBill, setPayingBill] = useState<PurchaseBill | null>(null);

  // New Purchase Bill Form
  const [billSupId, setBillSupId] = useState('');
  const [billInvNo, setBillInvNo] = useState('');
  const [billDate, setBillDate] = useState('');
  const [billDueDate, setBillDueDate] = useState('');
  const [billAmount, setBillAmount] = useState('');
  const [billTax, setBillTax] = useState('0');
  const [billPaid, setBillPaid] = useState('0');
  const [billMethod, setBillMethod] = useState<'credit' | 'bank' | 'upi' | 'cash'>('credit');
  const [billNotes, setBillNotes] = useState('');

  // Payment Modal Form
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState<'bank' | 'upi' | 'cash'>('bank');

  // Supplier Form
  const [supName, setSupName] = useState('');
  const [supContact, setSupContact] = useState('');
  const [supPhone, setSupPhone] = useState('');
  const [supEmail, setSupEmail] = useState('');
  const [supGstin, setSupGstin] = useState('');
  const [supDl, setSupDl] = useState('');
  const [supAddress, setSupAddress] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const loadAll = async () => {
    setLoading(true);
    try {
      const [sups, poBills, meds] = await Promise.all([
        fetchSuppliers(),
        fetchPurchaseBills(),
        fetchMedicines(),
      ]);
      setSuppliers(sups);
      setBills(poBills);
      setMedicines(meds);
      if (sups.length > 0 && !billSupId) {
        setBillSupId(sups[0].id);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setBillDate((prev) => prev || new Date().toISOString().slice(0, 10));
    loadAll();
    return subscribeToRealtimeUpdates(loadAll);
  }, []);

  const registerBillTotal = useMemo(() => {
    const entries = fetchAllRegisterEntries();
    return entries.reduce((s, r) => s + (r.bill_amount || 0), 0);
  }, []);

  const metrics = useMemo(() => {
    const totalBilled = bills.reduce((s, b) => s + (b.total_amount || 0), 0);
    const totalPaid = bills.reduce((s, b) => s + (b.paid_amount || 0), 0);
    const totalDue = Math.max(0, totalBilled - totalPaid);
    const unpaidCount = bills.filter((b) => b.payment_status !== 'paid').length;
    const lowStockList = medicines.filter((m) => (m.total_stock || 0) <= m.reorder_level);
    return { totalBilled, totalPaid, totalDue, unpaidCount, lowStockCount: lowStockList.length };
  }, [bills, medicines]);

  const filteredBills = useMemo(() => {
    const q = billSearch.toLowerCase().trim();
    return bills.filter((b) => {
      if (billStatusFilter === 'UNPAID' && b.payment_status === 'paid') return false;
      if (billStatusFilter === 'PAID' && b.payment_status !== 'paid') return false;
      if (!q) return true;
      return (
        b.invoice_number.toLowerCase().includes(q) ||
        (b.supplier_name || '').toLowerCase().includes(q) ||
        (b.notes || '').toLowerCase().includes(q)
      );
    });
  }, [bills, billSearch, billStatusFilter]);

  const reorderItems = useMemo(() => {
    return medicines
      .filter((m) => {
        const stock = m.total_stock || 0;
        if (stock > m.reorder_level) return false;
        if (reorderFilter === 'OUT') return stock <= 0;
        if (reorderFilter === 'LOW') return stock > 0;
        return true;
      })
      .map((m) => {
        const stock = m.total_stock || 0;
        const suggestedQty = Math.max(m.reorder_level * 2 - stock, 10);
        const unitCost = m.batches?.[0]?.purchase_price || Number((m.mrp * 0.72).toFixed(2));
        const supplier = suppliers.find((s) => s.id === m.default_supplier_id) || suppliers[0];
        return {
          medicine: m,
          stock,
          suggestedQty,
          unitCost,
          estCost: Number((suggestedQty * unitCost).toFixed(2)),
          supplierName: supplier?.name || 'Primary Distributor',
          supplierId: supplier?.id || '',
        };
      })
      .sort((a, b) => a.stock - b.stock);
  }, [medicines, reorderFilter, suppliers]);

  const supplierPayables = useMemo(() => {
    const map = new Map<string, { billed: number; paid: number; due: number; count: number }>();
    for (const b of bills) {
      const cur = map.get(b.supplier_id) || { billed: 0, paid: 0, due: 0, count: 0 };
      cur.billed += b.total_amount || 0;
      cur.paid += b.paid_amount || 0;
      cur.due += Math.max(0, (b.total_amount || 0) - (b.paid_amount || 0));
      cur.count += 1;
      map.set(b.supplier_id, cur);
    }
    return map;
  }, [bills]);

  const openSupplierModal = (sup?: Supplier) => {
    if (sup) {
      setEditingSupplier(sup);
      setSupName(sup.name);
      setSupContact(sup.contact_person || '');
      setSupPhone(sup.phone || '');
      setSupEmail(sup.email || '');
      setSupGstin(sup.gstin || '');
      setSupDl(sup.dl_number || '');
      setSupAddress(sup.address || '');
    } else {
      setEditingSupplier(null);
      setSupName('');
      setSupContact('');
      setSupPhone('');
      setSupEmail('');
      setSupGstin('');
      setSupDl('');
      setSupAddress('');
    }
    setSupplierModalOpen(true);
  };

  const handleSaveSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supName.trim()) return;
    setSubmitting(true);
    setMsg(null);
    const res = await saveSupplier(
      {
        id: editingSupplier?.id,
        name: supName,
        contact_person: supContact || null,
        phone: supPhone || null,
        email: supEmail || null,
        gstin: supGstin || null,
        dl_number: supDl || null,
        address: supAddress || null,
      },
      user ? { id: user.id, name: user.full_name } : undefined
    );
    setSubmitting(false);
    if (res.success) {
      setSupplierModalOpen(false);
      setMsg({ type: 'ok', text: `Saved distributor "${supName}".` });
      loadAll();
    } else {
      setMsg({ type: 'err', text: res.error || 'Failed to save supplier.' });
    }
  };

  const handleDeleteSupplier = async (sup: Supplier) => {
    if (!canDelete) return;
    if (!confirm(`Remove distributor "${sup.name}" from active suppliers?`)) return;
    const res = await softDeleteSupplier(sup.id, user ? { id: user.id, name: user.full_name } : undefined);
    if (res.success) {
      setMsg({ type: 'ok', text: `Removed "${sup.name}".` });
      loadAll();
    }
  };

  const handleSavePurchaseBill = async (e: React.FormEvent) => {
    e.preventDefault();
    const total = parseFloat(billAmount) || 0;
    const tax = parseFloat(billTax) || 0;
    const paid = parseFloat(billPaid) || 0;
    if (!billSupId || !billInvNo.trim() || total <= 0) {
      setMsg({ type: 'err', text: 'Select a supplier, invoice number, and positive bill amount.' });
      return;
    }

    const sup = suppliers.find((s) => s.id === billSupId);
    setSubmitting(true);
    setMsg(null);
    const res = await recordPurchaseBill({
      invoice_number: billInvNo,
      supplier_id: billSupId,
      supplier_name: sup?.name || 'Distributor',
      invoice_date: billDate,
      due_date: billDueDate || undefined,
      total_amount: total,
      tax_amount: tax,
      paid_amount: billMethod === 'credit' ? paid : paid || total,
      payment_method: billMethod,
      notes: billNotes || undefined,
      user: user ? { id: user.id, name: user.full_name } : undefined,
    });
    setSubmitting(false);
    if (res.success) {
      setBillModalOpen(false);
      setBillInvNo('');
      setBillAmount('');
      setBillTax('0');
      setBillPaid('0');
      setBillNotes('');
      setMsg({ type: 'ok', text: `Recorded Dealer Bill #${billInvNo}.` });
      loadAll();
    } else {
      setMsg({ type: 'err', text: res.error || 'Failed to record purchase bill.' });
    }
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payingBill) return;
    const amt = parseFloat(payAmount) || 0;
    if (amt <= 0) return;

    setSubmitting(true);
    const res = await recordPurchasePayment({
      purchase_id: payingBill.id,
      amount: amt,
      payment_method: payMethod,
      user: user ? { id: user.id, name: user.full_name } : undefined,
    });
    setSubmitting(false);
    if (res.success) {
      setPayingBill(null);
      setPayAmount('');
      setMsg({ type: 'ok', text: `Applied ${currency}${amt.toFixed(2)} payment to Bill #${payingBill.invoice_number}.` });
      loadAll();
    } else {
      setMsg({ type: 'err', text: res.error || 'Payment failed' });
    }
  };

  const handleCreateDraftFromReorder = () => {
    const selected = reorderItems.filter((r) => selectedReorderIds[r.medicine.id]);
    const list = selected.length > 0 ? selected : reorderItems.slice(0, 15);
    if (list.length === 0) return;

    const totalEst = list.reduce((s, r) => s + r.estCost, 0);
    setBillSupId(list[0].supplierId || suppliers[0]?.id || '');
    setBillInvNo(`PO-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}`);
    setBillAmount(totalEst.toFixed(2));
    setBillPaid('0');
    setBillMethod('credit');
    setBillNotes(
      `Reorder PO (${list.length} SKUs): ` +
        list
          .slice(0, 6)
          .map((r) => `${r.medicine.name} x${r.suggestedQty}`)
          .join(', ') +
        (list.length > 6 ? ` +${list.length - 6} more` : '')
    );
    setBillModalOpen(true);
  };

  const handleExportReorderCsv = () => {
    const rows = [
      ['Medicine Name', 'Category', 'Current Stock', 'Reorder Level', 'Suggested Order Qty', 'Est Unit Cost', 'Est Total', 'Distributor'],
      ...reorderItems.map((r) => [
        r.medicine.name,
        r.medicine.category,
        r.stock,
        r.medicine.reorder_level,
        r.suggestedQty,
        r.unitCost.toFixed(2),
        r.estCost.toFixed(2),
        r.supplierName,
      ]),
    ];
    const csv = rows.map((row) => row.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `DRRK-Reorder-List-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const fmt = (n: number) => `${currency}${Math.round(n).toLocaleString('en-IN')}`;

  return (
    <div className="space-y-4 sm:space-y-5">
      {msg && (
        <div
          className={`p-3 rounded-xl border text-xs font-semibold flex items-center justify-between ${
            msg.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <span className="flex items-center gap-2">
            {msg.type === 'ok' ? <CheckCircle2 className="w-4 h-4" /> : <AlertTriangle className="w-4 h-4" />}
            {msg.text}
          </span>
          <button type="button" onClick={() => setMsg(null)}>
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* 4 KPI Cards */}
      <div className="flex overflow-x-auto snap-x snap-mandatory no-scrollbar gap-3 sm:grid sm:grid-cols-2 lg:grid-cols-4 sm:overflow-visible">
        <div className="min-w-[74%] sm:min-w-0 snap-start rounded-2xl bg-gradient-to-br from-[#193B33] to-[#112621] text-white p-5 shadow-md">
          <div className="flex items-center justify-between">
            <div className="w-10 h-10 rounded-xl bg-[#D9F378] text-[#132A24] flex items-center justify-center">
              <Wallet className="w-5 h-5" />
            </div>
            <span className="px-2.5 py-0.5 rounded-full bg-white/15 text-[#D9F378] text-[11px] font-bold">
              Accounts Payable
            </span>
          </div>
          <div className="mt-4">
            <p className="text-xs text-[#B5C7C1]">Pending Dealer Dues</p>
            <p className="text-2xl font-black font-mono mt-0.5">{fmt(metrics.totalDue)}</p>
            <p className="text-[11px] text-[#9EB3AC] mt-1">{metrics.unpaidCount} open invoices</p>
          </div>
        </div>

        <div className="min-w-[74%] sm:min-w-0 snap-start rounded-2xl bg-white border border-gray-200/70 p-5 shadow-2xs">
          <div className="flex items-center justify-between">
            <div className="w-10 h-10 rounded-xl bg-[#F5F7F6] text-[#132A24] flex items-center justify-center">
              <Truck className="w-5 h-5" />
            </div>
            <span className="px-2 py-0.5 rounded-full bg-sky-50 text-sky-700 text-[11px] font-bold">
              Bills Recorded
            </span>
          </div>
          <div className="mt-4">
            <p className="text-xs text-gray-500">Purchase Bills (Live / Register)</p>
            <p className="text-2xl font-black font-mono text-[#132A24] mt-0.5">
              {fmt(metrics.totalBilled > 0 ? metrics.totalBilled : registerBillTotal)}
            </p>
            <p className="text-[11px] text-gray-400 mt-1">
              Register Total: {fmt(registerBillTotal)}
            </p>
          </div>
        </div>

        <div className="min-w-[74%] sm:min-w-0 snap-start rounded-2xl bg-white border border-gray-200/70 p-5 shadow-2xs">
          <div className="flex items-center justify-between">
            <div className="w-10 h-10 rounded-xl bg-[#F5F7F6] text-[#132A24] flex items-center justify-center">
              <Building2 className="w-5 h-5" />
            </div>
            <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[11px] font-bold">
              Verified
            </span>
          </div>
          <div className="mt-4">
            <p className="text-xs text-gray-500">Active Distributors</p>
            <p className="text-2xl font-black font-mono text-[#132A24] mt-0.5">{suppliers.length}</p>
            <p className="text-[11px] text-gray-400 mt-1">DL &amp; GSTIN mapped vendors</p>
          </div>
        </div>

        <div className="min-w-[74%] sm:min-w-0 snap-start rounded-2xl bg-white border border-gray-200/70 p-5 shadow-2xs">
          <div className="flex items-center justify-between">
            <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center">
              <ClipboardList className="w-5 h-5" />
            </div>
            <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[11px] font-bold">
              Reorder Alert
            </span>
          </div>
          <div className="mt-4">
            <p className="text-xs text-gray-500">SKUs Below Reorder Level</p>
            <p className="text-2xl font-black font-mono text-[#132A24] mt-0.5">{metrics.lowStockCount}</p>
            <p className="text-[11px] text-gray-400 mt-1">Ready for purchase order</p>
          </div>
        </div>
      </div>

      {/* Tab Header & Primary Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap rounded-2xl bg-white p-1 border border-gray-200/80 shadow-2xs text-xs">
          {[
            { id: 'bills', label: `Dealer Bills (${bills.length})` },
            { id: 'suppliers', label: `Distributors (${suppliers.length})` },
            { id: 'reorder', label: `Reorder Workbench (${reorderItems.length})` },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id as any)}
              className={`px-4 py-2 rounded-xl font-bold transition ${
                activeTab === t.id ? 'bg-[#132A24] text-[#D9F378]' : 'text-gray-600 hover:text-[#132A24]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <Link
            href="/stock-entry"
            className="px-3.5 py-2 rounded-full border border-gray-200 bg-white text-xs font-bold text-[#132A24] hover:bg-gray-50 transition"
          >
            Open Stock Entry
          </Link>
          {canEditInventory && (
            <>
              <button
                type="button"
                onClick={() => openSupplierModal()}
                className="px-3.5 py-2 rounded-full border border-gray-200 bg-white text-xs font-bold text-[#132A24] hover:bg-gray-50 inline-flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Distributor</span>
              </button>
              <button
                type="button"
                onClick={() => setBillModalOpen(true)}
                className="px-4 py-2 rounded-full bg-[#D9F378] hover:bg-[#CBE961] text-[#132A24] text-xs font-extrabold inline-flex items-center gap-1.5 shadow-xs"
              >
                <Plus className="w-4 h-4" />
                <span>Record Dealer Bill</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* TAB 1: DEALER BILLS & AP */}
      {activeTab === 'bills' && (
        <div className="bg-white rounded-2xl border border-gray-200/70 shadow-2xs overflow-hidden">
          <div className="p-4 border-b border-gray-100 flex flex-wrap items-center justify-between gap-2">
            <div className="relative flex-1 min-w-[200px] max-w-sm">
              <Search className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={billSearch}
                onChange={(e) => setBillSearch(e.target.value)}
                placeholder="Search invoice # or supplier..."
                className="w-full pl-9 pr-3 py-2 rounded-full bg-[#F5F7F6] border border-gray-200/70 text-xs"
              />
            </div>

            <div className="inline-flex rounded-full bg-[#F5F7F6] p-0.5 border border-gray-200/70 text-xs">
              {(['ALL', 'UNPAID', 'PAID'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setBillStatusFilter(st)}
                  className={`px-3 py-1 rounded-full font-bold transition ${
                    billStatusFilter === st ? 'bg-[#132A24] text-white' : 'text-gray-500 hover:text-[#132A24]'
                  }`}
                >
                  {st === 'ALL' ? 'All Bills' : st === 'UNPAID' ? 'Due / Pending' : 'Paid'}
                </button>
              ))}
            </div>
          </div>

          {loading ? (
            <div className="p-10 text-center text-xs text-gray-400">
              <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-2 text-[#132A24]" />
              Loading purchase ledger...
            </div>
          ) : filteredBills.length === 0 ? (
            <div className="p-12 text-center text-xs text-gray-400 space-y-2">
              <p>No separate dealer bills logged yet. Click <strong>Record Dealer Bill</strong> to track distributor invoices and credit dues.</p>
              <p className="text-[11px]">Historical March–December purchases ({fmt(registerBillTotal)}) remain synced from Stock Register.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-[#EFF2F1] text-gray-600 font-bold uppercase text-[11px] tracking-wider">
                  <tr>
                    <th className="px-4 py-3">Invoice #</th>
                    <th className="px-4 py-3">Distributor</th>
                    <th className="px-4 py-3">Bill Date</th>
                    <th className="px-4 py-3 text-right">Bill Total</th>
                    <th className="px-4 py-3 text-right">Paid</th>
                    <th className="px-4 py-3 text-right">Balance Due</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {filteredBills.map((b) => {
                    const due = Math.max(0, (b.total_amount || 0) - (b.paid_amount || 0));
                    return (
                      <tr key={b.id} className="hover:bg-[#F5F7F6]/70">
                        <td className="px-4 py-3 font-mono font-bold text-[#132A24]">{b.invoice_number}</td>
                        <td className="px-4 py-3 font-semibold">{b.supplier_name || 'Distributor'}</td>
                        <td className="px-4 py-3 font-mono text-gray-500">
                          {b.invoice_date}
                          {b.due_date ? <span className="block text-[10px] text-amber-600">Due: {b.due_date}</span> : null}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-bold">{fmt(b.total_amount)}</td>
                        <td className="px-4 py-3 text-right font-mono text-emerald-700">{fmt(b.paid_amount)}</td>
                        <td className="px-4 py-3 text-right font-mono font-bold text-rose-600">{fmt(due)}</td>
                        <td className="px-4 py-3">
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                              b.payment_status === 'paid'
                                ? 'bg-emerald-100 text-emerald-800'
                                : b.payment_status === 'partial'
                                ? 'bg-sky-100 text-sky-800'
                                : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {b.payment_status}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          {due > 0 && canEditInventory ? (
                            <button
                              type="button"
                              onClick={() => {
                                setPayingBill(b);
                                setPayAmount(due.toFixed(2));
                              }}
                              className="px-3 py-1 rounded-full bg-[#132A24] text-[#D9F378] text-[11px] font-bold hover:opacity-90"
                            >
                              Pay Due
                            </button>
                          ) : (
                            <span className="text-[11px] text-emerald-700 font-bold">Settled</span>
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
      )}

      {/* TAB 2: DISTRIBUTORS DIRECTORY */}
      {activeTab === 'suppliers' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {suppliers.map((sup) => {
            const stats = supplierPayables.get(sup.id) || { billed: 0, paid: 0, due: 0, count: 0 };
            return (
              <div
                key={sup.id}
                className="bg-white rounded-2xl border border-gray-200/70 p-5 shadow-2xs flex flex-col justify-between gap-4"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-extrabold text-[#132A24]">{sup.name}</h3>
                    <p className="text-xs text-gray-500 mt-0.5">
                      Contact: {sup.contact_person || 'Not specified'}
                    </p>
                  </div>
                  <div className="flex items-center gap-1">
                    {canEditInventory && (
                      <button
                        type="button"
                        onClick={() => openSupplierModal(sup)}
                        className="p-1.5 rounded-lg text-gray-400 hover:text-[#132A24] hover:bg-gray-100"
                        title="Edit Supplier"
                      >
                        <Edit className="w-4 h-4" />
                      </button>
                    )}
                    {canDelete && (
                      <button
                        type="button"
                        onClick={() => handleDeleteSupplier(sup)}
                        className="p-1.5 rounded-lg text-gray-400 hover:text-rose-600 hover:bg-rose-50"
                        title="Remove Supplier"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs bg-[#F5F7F6] rounded-xl p-3">
                  <div>
                    <span className="text-[10px] uppercase font-bold text-gray-400 block">Phone</span>
                    <span className="font-mono font-semibold text-[#132A24] flex items-center gap-1">
                      <Phone className="w-3 h-3" /> {sup.phone || '—'}
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] uppercase font-bold text-gray-400 block">DL Number</span>
                    <span className="font-mono font-semibold text-[#132A24]">{sup.dl_number || '—'}</span>
                  </div>
                  <div>
                    <span className="text-[10px] uppercase font-bold text-gray-400 block">GSTIN</span>
                    <span className="font-mono text-gray-600">{sup.gstin || '—'}</span>
                  </div>
                  <div>
                    <span className="text-[10px] uppercase font-bold text-gray-400 block">Open Payable Due</span>
                    <span className={`font-mono font-bold ${stats.due > 0 ? 'text-rose-600' : 'text-emerald-700'}`}>
                      {fmt(stats.due)} ({stats.count} bills)
                    </span>
                  </div>
                </div>

                {sup.address && <p className="text-[11px] text-gray-500">{sup.address}</p>}
              </div>
            );
          })}
        </div>
      )}

      {/* TAB 3: REORDER WORKBENCH */}
      {activeTab === 'reorder' && (
        <div className="bg-white rounded-2xl border border-gray-200/70 shadow-2xs overflow-hidden">
          <div className="p-4 border-b border-gray-100 flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex rounded-full bg-[#F5F7F6] p-0.5 border border-gray-200/70 text-xs">
              {[
                { key: 'ALL', label: `All Below Reorder (${reorderItems.length})` },
                { key: 'OUT', label: 'Out of Stock Only' },
                { key: 'LOW', label: 'Low Stock Only' },
              ].map((f) => (
                <button
                  key={f.key}
                  type="button"
                  onClick={() => setReorderFilter(f.key as any)}
                  className={`px-3 py-1 rounded-full font-bold transition ${
                    reorderFilter === f.key ? 'bg-[#132A24] text-white' : 'text-gray-500 hover:text-[#132A24]'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleExportReorderCsv}
                className="px-3.5 py-1.5 rounded-full border border-gray-200 text-xs font-bold text-gray-700 hover:bg-gray-50 inline-flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export Order Sheet</span>
              </button>
              {canEditInventory && reorderItems.length > 0 && (
                <button
                  type="button"
                  onClick={handleCreateDraftFromReorder}
                  className="px-3.5 py-1.5 rounded-full bg-[#D9F378] hover:bg-[#CBE961] text-[#132A24] text-xs font-extrabold inline-flex items-center gap-1.5"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Convert Selected to Purchase Bill</span>
                </button>
              )}
            </div>
          </div>

          <div className="overflow-x-auto max-h-[540px]">
            <table className="w-full text-xs text-left">
              <thead className="bg-[#EFF2F1] text-gray-600 font-bold uppercase text-[11px] sticky top-0">
                <tr>
                  <th className="px-3 py-3 w-8">Pick</th>
                  <th className="px-4 py-3">Medicine</th>
                  <th className="px-4 py-3 text-right">On Shelf</th>
                  <th className="px-4 py-3 text-right">Reorder Lvl</th>
                  <th className="px-4 py-3 text-right">Suggested Order</th>
                  <th className="px-4 py-3 text-right">Est Cost</th>
                  <th className="px-4 py-3">Distributor</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {reorderItems.slice(0, 120).map((item) => (
                  <tr key={item.medicine.id} className="hover:bg-[#F5F7F6]/70">
                    <td className="px-3 py-2.5">
                      <input
                        type="checkbox"
                        checked={Boolean(selectedReorderIds[item.medicine.id])}
                        onChange={(e) =>
                          setSelectedReorderIds((prev) => ({ ...prev, [item.medicine.id]: e.target.checked }))
                        }
                        className="rounded border-gray-300"
                      />
                    </td>
                    <td className="px-4 py-2.5">
                      <span className="font-bold text-[#132A24] block">{item.medicine.name}</span>
                      <span className="text-[10px] text-gray-400">{item.medicine.category}</span>
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono font-bold">
                      <span className={item.stock <= 0 ? 'text-rose-600' : 'text-amber-600'}>{item.stock}</span>
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-gray-500">{item.medicine.reorder_level}</td>
                    <td className="px-4 py-2.5 text-right font-mono font-extrabold text-teal-700">
                      +{item.suggestedQty}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono font-bold">{fmt(item.estCost)}</td>
                    <td className="px-4 py-2.5 text-gray-600">{item.supplierName}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* MODAL: RECORD DEALER BILL */}
      {billModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <div className="bg-white rounded-2xl shadow-2xl max-w-lg w-full p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <h3 className="text-base font-extrabold text-[#132A24]">Record Dealer Purchase Bill</h3>
              <button type="button" onClick={() => setBillModalOpen(false)}>
                <X className="w-5 h-5 text-gray-400" />
              </button>
            </div>
            <form onSubmit={handleSavePurchaseBill} className="space-y-3 text-xs">
              <div>
                <label className="block font-bold text-gray-700 mb-1">Distributor *</label>
                <select
                  value={billSupId}
                  onChange={(e) => setBillSupId(e.target.value)}
                  required
                  className="w-full px-3 py-2 rounded-xl bg-[#F5F7F6] border border-gray-200 font-bold"
                >
                  {suppliers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-gray-700 mb-1">Supplier Invoice # *</label>
                  <input
                    type="text"
                    required
                    value={billInvNo}
                    onChange={(e) => setBillInvNo(e.target.value)}
                    placeholder="INV-2026-..."
                    className="w-full px-3 py-2 rounded-xl bg-[#F5F7F6] border border-gray-200 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold text-gray-700 mb-1">Invoice Date *</label>
                  <input
                    type="date"
                    required
                    value={billDate}
                    onChange={(e) => setBillDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-[#F5F7F6] border border-gray-200 font-mono"
                  />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="block font-bold text-gray-700 mb-1">Bill Total ({currency}) *</label>
                  <input
                    type="number"
                    step="0.01"
                    min="1"
                    required
                    value={billAmount}
                    onChange={(e) => setBillAmount(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-[#F5F7F6] border border-gray-200 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold text-gray-700 mb-1">Input GST ({currency})</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={billTax}
                    onChange={(e) => setBillTax(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-[#F5F7F6] border border-gray-200 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold text-gray-700 mb-1">Paid Upfront ({currency})</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={billPaid}
                    onChange={(e) => setBillPaid(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-[#F5F7F6] border border-gray-200 font-mono"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-gray-700 mb-1">Payment Mode</label>
                  <select
                    value={billMethod}
                    onChange={(e) => setBillMethod(e.target.value as any)}
                    className="w-full px-3 py-2 rounded-xl bg-[#F5F7F6] border border-gray-200 font-bold"
                  >
                    <option value="credit">Credit (Pay Later)</option>
                    <option value="bank">Bank Transfer / NEFT</option>
                    <option value="upi">UPI</option>
                    <option value="cash">Cash</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-gray-700 mb-1">Due Date (Optional)</label>
                  <input
                    type="date"
                    value={billDueDate}
                    onChange={(e) => setBillDueDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-[#F5F7F6] border border-gray-200 font-mono"
                  />
                </div>
              </div>
              <div>
                <label className="block font-bold text-gray-700 mb-1">Notes / Items Summary</label>
                <textarea
                  rows={2}
                  value={billNotes}
                  onChange={(e) => setBillNotes(e.target.value)}
                  placeholder="Optional reference notes..."
                  className="w-full px-3 py-2 rounded-xl bg-[#F5F7F6] border border-gray-200"
                />
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => setBillModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-gray-200 font-bold text-gray-600"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2 rounded-xl bg-[#132A24] text-[#D9F378] font-extrabold"
                >
                  {submitting ? 'Saving...' : 'Save Purchase Bill'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: PAY DEALER DUE */}
      {payingBill && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <div>
                <h3 className="text-base font-extrabold text-[#132A24]">Pay Dealer Invoice</h3>
                <p className="text-xs text-gray-500">
                  #{payingBill.invoice_number} • {payingBill.supplier_name}
                </p>
              </div>
              <button type="button" onClick={() => setPayingBill(null)}>
                <X className="w-5 h-5 text-gray-400" />
              </button>
            </div>
            <form onSubmit={handleRecordPayment} className="space-y-3 text-xs">
              <div>
                <label className="block font-bold text-gray-700 mb-1">Payment Amount ({currency})</label>
                <input
                  type="number"
                  step="0.01"
                  min="1"
                  required
                  value={payAmount}
                  onChange={(e) => setPayAmount(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[#F5F7F6] border border-gray-200 font-mono text-sm font-bold"
                />
              </div>
              <div className="grid grid-cols-3 gap-2">
                {[
                  { id: 'bank', label: 'Bank / NEFT', icon: CreditCard },
                  { id: 'upi', label: 'UPI', icon: Smartphone },
                  { id: 'cash', label: 'Cash', icon: Banknote },
                ].map((m) => {
                  const Icon = m.icon;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setPayMethod(m.id as any)}
                      className={`py-2 rounded-xl border flex flex-col items-center gap-1 font-bold ${
                        payMethod === m.id
                          ? 'bg-[#132A24] text-[#D9F378] border-[#132A24]'
                          : 'bg-white text-gray-600 border-gray-200'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                      <span>{m.label}</span>
                    </button>
                  );
                })}
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => setPayingBill(null)}
                  className="px-4 py-2 rounded-xl border border-gray-200 font-bold text-gray-600"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2 rounded-xl bg-[#D9F378] text-[#132A24] font-extrabold"
                >
                  {submitting ? 'Applying...' : 'Confirm Payment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: ADD / EDIT SUPPLIER */}
      {supplierModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <div className="bg-white rounded-2xl shadow-2xl max-w-lg w-full p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <h3 className="text-base font-extrabold text-[#132A24]">
                {editingSupplier ? 'Edit Distributor' : 'Add Pharmaceutical Distributor'}
              </h3>
              <button type="button" onClick={() => setSupplierModalOpen(false)}>
                <X className="w-5 h-5 text-gray-400" />
              </button>
            </div>
            <form onSubmit={handleSaveSupplier} className="space-y-3 text-xs">
              <div>
                <label className="block font-bold text-gray-700 mb-1">Agency / Distributor Name *</label>
                <input
                  type="text"
                  required
                  value={supName}
                  onChange={(e) => setSupName(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[#F5F7F6] border border-gray-200 font-bold"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-gray-700 mb-1">Contact Person</label>
                  <input
                    type="text"
                    value={supContact}
                    onChange={(e) => setSupContact(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-[#F5F7F6] border border-gray-200"
                  />
                </div>
                <div>
                  <label className="block font-bold text-gray-700 mb-1">Phone</label>
                  <input
                    type="text"
                    value={supPhone}
                    onChange={(e) => setSupPhone(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-[#F5F7F6] border border-gray-200 font-mono"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-gray-700 mb-1">Drug License (DL No.)</label>
                  <input
                    type="text"
                    value={supDl}
                    onChange={(e) => setSupDl(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-[#F5F7F6] border border-gray-200 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold text-gray-700 mb-1">GSTIN</label>
                  <input
                    type="text"
                    value={supGstin}
                    onChange={(e) => setSupGstin(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-[#F5F7F6] border border-gray-200 font-mono"
                  />
                </div>
              </div>
              <div>
                <label className="block font-bold text-gray-700 mb-1">Address</label>
                <input
                  type="text"
                  value={supAddress}
                  onChange={(e) => setSupAddress(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[#F5F7F6] border border-gray-200"
                />
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => setSupplierModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-gray-200 font-bold text-gray-600"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2 rounded-xl bg-[#132A24] text-[#D9F378] font-extrabold"
                >
                  {submitting ? 'Saving...' : 'Save Distributor'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
