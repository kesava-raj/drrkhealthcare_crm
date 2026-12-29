'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { useAuth } from '@/lib/auth-context';
import { Medicine, Batch, Sale } from '@/types/database';
import { fetchMedicines, fetchSales, recordSale, subscribeToRealtimeUpdates } from '@/lib/data-service';
import { collectSalePayment, recordSaleReturn } from '@/lib/erp-service';
import ReceiptModal from '@/components/billing/ReceiptModal';
import {
  ShoppingCart,
  Search,
  Plus,
  Minus,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  Receipt,
  User,
  Phone,
  Stethoscope,
  CreditCard,
  Banknote,
  Smartphone,
  BookOpen,
  Sparkles,
  RefreshCw,
  Package,
  X,
  History,
  Eye,
  Printer,
  MoreVertical,
  Download,
  RotateCcw,
} from 'lucide-react';

interface CartItem {
  medicine: Medicine;
  batch: Batch;
  quantity: number;
  unit_price: number;
  mrp: number;
  tax_percentage: number;
}

export default function BillingPOSPage() {
  const { user } = useAuth();
  const currencySymbol = process.env.NEXT_PUBLIC_CURRENCY_SYMBOL || '₹';

  const [medicines, setMedicines] = useState<Medicine[]>([]);
  const [recentSales, setRecentSales] = useState<Sale[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeView, setActiveView] = useState<'pos' | 'orders' | 'dues'>('pos');
  const [collectingSale, setCollectingSale] = useState<Sale | null>(null);
  const [collectAmt, setCollectAmt] = useState('');
  const [collectMethod, setCollectMethod] = useState<'cash' | 'upi' | 'card'>('cash');
  const [returningSale, setReturningSale] = useState<Sale | null>(null);
  const [returnQtys, setReturnQtys] = useState<Record<string, number>>({});
  const [returnReason, setReturnReason] = useState('');

  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [quickCategory, setQuickCategory] = useState('All');
  const [quickMedicineId, setQuickMedicineId] = useState('');
  const [ordersSearch, setOrdersSearch] = useState('');

  // Cart state
  const [cart, setCart] = useState<CartItem[]>([]);
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [doctorName, setDoctorName] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'cash' | 'card' | 'upi' | 'credit'>('cash');
  const [discountAmount, setDiscountAmount] = useState<number>(0);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [completedSale, setCompletedSale] = useState<Sale | null>(null);
  const [receiptOpen, setReceiptOpen] = useState(false);

  const loadAll = async () => {
    try {
      setLoading(true);
      const [meds, sales] = await Promise.all([fetchMedicines(), fetchSales()]);
      setMedicines(meds);
      setRecentSales(sales);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
    return subscribeToRealtimeUpdates(loadAll);
  }, []);

  const categories = useMemo(() => {
    const set = new Set<string>();
    medicines.forEach((m) => {
      if (m.category) set.add(m.category);
    });
    return ['All', ...Array.from(set)];
  }, [medicines]);

  const filteredMedicines = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return medicines
      .filter((m) => {
        const matchesSearch =
          !q ||
          m.name.toLowerCase().includes(q) ||
          m.generic_name.toLowerCase().includes(q) ||
          m.category.toLowerCase().includes(q);
        const matchesCat = categoryFilter === 'All' || m.category === categoryFilter;
        return matchesSearch && matchesCat;
      })
      .sort((a, b) => {
        const aIn = (a.total_stock || 0) > 0 ? 1 : 0;
        const bIn = (b.total_stock || 0) > 0 ? 1 : 0;
        if (aIn !== bIn) return bIn - aIn;
        return a.name.localeCompare(b.name);
      })
      .slice(0, q ? 120 : 80);
  }, [medicines, searchQuery, categoryFilter]);

  const quickAddMedicines = useMemo(() => {
    return medicines
      .filter((m) => (m.total_stock || 0) > 0 && (quickCategory === 'All' || m.category === quickCategory))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [medicines, quickCategory]);

  const filteredSales = useMemo(() => {
    const q = ordersSearch.toLowerCase().trim();
    if (!q) return recentSales;
    return recentSales.filter(
      (s) =>
        s.bill_number.toLowerCase().includes(q) ||
        (s.customer_name || '').toLowerCase().includes(q) ||
        (s.customer_phone || '').toLowerCase().includes(q)
    );
  }, [recentSales, ordersSearch]);

  const orderMetrics = useMemo(() => {
    const totalOrders = recentSales.length;
    const totalRevenue = recentSales.reduce((s, o) => s + (o.net_amount || 0) - (o.returned_amount || 0), 0);
    const getPaid = (o: Sale) => o.paid_amount ?? (o.payment_method === 'credit' ? 0 : o.net_amount);
    const getDue = (o: Sale) => Math.max(0, (o.net_amount || 0) - (o.returned_amount || 0) - getPaid(o));
    const paidOrders = recentSales.filter((o) => getDue(o) <= 0.01).length;
    const creditOrders = recentSales.filter((o) => getDue(o) > 0.01).length;
    const totalCreditDue = recentSales.reduce((s, o) => s + getDue(o), 0);
    const availableSkus = medicines.filter((m) => (m.total_stock || 0) > 0).length;
    return { totalOrders, totalRevenue, paidOrders, creditOrders, totalCreditDue, availableSkus };
  }, [recentSales, medicines]);

  const customerLedger = useMemo(() => {
    const map = new Map<
      string,
      { key: string; name: string; phone: string; bills: number; billed: number; paid: number; due: number; lastDate: string }
    >();
    for (const s of recentSales) {
      const name = (s.customer_name || 'Counter Patient').trim();
      const phone = (s.customer_phone || '').trim();
      const key = `${name.toLowerCase()}::${phone}`;
      const netAfterReturn = Math.max(0, (s.net_amount || 0) - (s.returned_amount || 0));
      const paid = s.paid_amount ?? (s.payment_method === 'credit' ? 0 : s.net_amount);
      const due = Math.max(0, netAfterReturn - paid);
      const cur = map.get(key) || {
        key,
        name,
        phone,
        bills: 0,
        billed: 0,
        paid: 0,
        due: 0,
        lastDate: s.created_at.slice(0, 10),
      };
      cur.bills += 1;
      cur.billed += netAfterReturn;
      cur.paid += Math.min(paid, netAfterReturn);
      cur.due += due;
      if (s.created_at.slice(0, 10) > cur.lastDate) cur.lastDate = s.created_at.slice(0, 10);
      map.set(key, cur);
    }
    return Array.from(map.values()).sort((a, b) => b.due - a.due || b.billed - a.billed);
  }, [recentSales]);

  const getFefoBatch = (medicine: Medicine): Batch | null => {
    if (!medicine.batches || medicine.batches.length === 0) return null;
    const availableBatches = medicine.batches
      .filter((b) => (b.quantity || 0) > 0 && b.expiry_status !== 'expired')
      .sort((a, b) => new Date(a.expiry_date).getTime() - new Date(b.expiry_date).getTime());
    return availableBatches[0] || null;
  };

  const handleAddToCart = (medicine: Medicine, specificBatch?: Batch) => {
    const targetBatch = specificBatch || getFefoBatch(medicine);
    if (!targetBatch) {
      setErrorMsg(`No active in-stock batches available for ${medicine.name}.`);
      return;
    }
    if (targetBatch.expiry_status === 'expired') {
      setErrorMsg(`Cannot dispense Batch ${targetBatch.batch_number} because it has expired.`);
      return;
    }

    setCart((prev) => {
      const existingIdx = prev.findIndex(
        (item) => item.medicine.id === medicine.id && item.batch.id === targetBatch.id
      );
      if (existingIdx >= 0) {
        const item = prev[existingIdx];
        if (item.quantity + 1 > targetBatch.quantity) {
          setErrorMsg(
            `Cannot add more. Only ${targetBatch.quantity} units available in Batch ${targetBatch.batch_number}.`
          );
          return prev;
        }
        const updated = [...prev];
        updated[existingIdx] = { ...item, quantity: item.quantity + 1 };
        return updated;
      }
      return [
        ...prev,
        {
          medicine,
          batch: targetBatch,
          quantity: 1,
          unit_price: Number(medicine.mrp || targetBatch.mrp || 0),
          mrp: Number(medicine.mrp || targetBatch.mrp || 0),
          tax_percentage: Number(medicine.tax_gst_percentage || 0),
        },
      ];
    });
    setErrorMsg(null);
  };

  const handleUpdateQuantity = (idx: number, newQty: number) => {
    if (newQty <= 0) {
      setCart((prev) => prev.filter((_, i) => i !== idx));
      return;
    }
    const item = cart[idx];
    if (newQty > item.batch.quantity) {
      setErrorMsg(
        `Cannot exceed batch stock of ${item.batch.quantity} units for Batch ${item.batch.batch_number}.`
      );
      return;
    }
    setCart((prev) => {
      const updated = [...prev];
      updated[idx] = { ...updated[idx], quantity: newQty };
      return updated;
    });
    setErrorMsg(null);
  };

  const { subtotal, totalTax, grandTotal } = useMemo(() => {
    let sub = 0;
    let tax = 0;
    cart.forEach((item) => {
      const itemSub = item.quantity * item.unit_price;
      const itemTax = (itemSub * item.tax_percentage) / 100;
      sub += itemSub;
      tax += itemTax;
    });
    return {
      subtotal: sub,
      totalTax: tax,
      grandTotal: Math.max(0, sub + tax - (discountAmount || 0)),
    };
  }, [cart, discountAmount]);

  const handleGenerateBill = async () => {
    if (cart.length === 0) {
      setErrorMsg('Please add at least one medicine to the bill cart.');
      return;
    }

    setIsSubmitting(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      const res = await recordSale({
        customer_name: customerName.trim() || 'Counter Patient',
        customer_phone: customerPhone.trim() || undefined,
        doctor_name: doctorName.trim() || undefined,
        payment_method: paymentMethod,
        discount_amount: discountAmount,
        items: cart.map((item) => ({
          medicine_id: item.medicine.id,
          batch_id: item.batch.id,
          quantity: item.quantity,
          unit_price: item.unit_price,
          mrp: item.mrp,
          tax_percentage: item.tax_percentage,
          medicine_name: item.medicine.name,
        })),
        user: {
          id: user?.id || 'counter-user',
          name: user?.full_name || 'Counter Pharmacist',
        },
      });

      if (!res.success || !res.sale) {
        setErrorMsg(res.error || 'Failed to complete sale bill.');
        return;
      }

      setCompletedSale(res.sale);
      setReceiptOpen(true);
      setSuccessMsg(`Bill #${res.bill_number} generated successfully! Stock updated.`);

      setCart([]);
      setCustomerName('');
      setCustomerPhone('');
      setDoctorName('');
      setDiscountAmount(0);
      loadAll();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Error generating bill');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCollectDue = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!collectingSale) return;
    const amt = parseFloat(collectAmt) || 0;
    if (amt <= 0) return;

    setIsSubmitting(true);
    const res = await collectSalePayment({
      sale_id: collectingSale.id,
      amount: amt,
      payment_method: collectMethod,
      user: user ? { id: user.id, name: user.full_name } : undefined,
    });
    setIsSubmitting(false);
    if (res.success) {
      setSuccessMsg(`Collected ${currencySymbol}${amt.toFixed(2)} against Bill #${collectingSale.bill_number}.`);
      setCollectingSale(null);
      setCollectAmt('');
      loadAll();
    } else {
      setErrorMsg(res.error || 'Failed to collect payment');
    }
  };

  const handleConfirmReturn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!returningSale) return;
    const returnItems = (returningSale.items || [])
      .map((it) => ({
        medicine_id: it.medicine_id,
        batch_id: it.batch_id,
        quantity: Math.min(it.quantity, Math.max(0, returnQtys[it.id] || 0)),
        unit_price: it.unit_price,
        tax_percentage: it.tax_percentage,
        medicine_name: it.medicine_name,
      }))
      .filter((it) => it.quantity > 0);

    if (returnItems.length === 0) {
      setErrorMsg('Enter at least 1 unit to return.');
      return;
    }

    setIsSubmitting(true);
    const res = await recordSaleReturn({
      sale_id: returningSale.id,
      reason: returnReason.trim() || `Medicine return on Bill #${returningSale.bill_number}`,
      items: returnItems,
      user: user ? { id: user.id, name: user.full_name } : undefined,
    });
    setIsSubmitting(false);
    if (res.success) {
      setSuccessMsg(
        `Processed return of ${currencySymbol}${(res.refunded_amount || 0).toFixed(2)} on Bill #${returningSale.bill_number}. Stock restored to batch.`
      );
      setReturningSale(null);
      setReturnQtys({});
      setReturnReason('');
      loadAll();
    } else {
      setErrorMsg(res.error || 'Failed to process return');
    }
  };

  const handleExportBills = () => {
    const header = ['Bill Number', 'Customer', 'Date', 'Payment', 'Net Amount'];
    const rows = filteredSales.map((s) =>
      [
        `"${s.bill_number}"`,
        `"${(s.customer_name || 'Counter Patient').replace(/"/g, '""')}"`,
        `"${s.created_at.slice(0, 10)}"`,
        `"${s.payment_method.toUpperCase()}"`,
        s.net_amount.toFixed(2),
      ].join(',')
    );
    const blob = new Blob([[header.join(','), ...rows].join('\n')], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `drrk_bills_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Row 1: 4 Order / POS KPIs (Horizontal Carousel on Mobile, 4 Cols on Desktop - Image 3) */}
      <div className="flex overflow-x-auto snap-x snap-mandatory no-scrollbar gap-3 sm:grid sm:grid-cols-2 xl:grid-cols-4 sm:overflow-visible">
        <div className="min-w-[74%] sm:min-w-0 snap-start rounded-2xl bg-gradient-to-br from-[#193B33] to-[#112621] text-white p-4 sm:p-5 shadow-md flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs text-[#B5C7C1] font-semibold">Total POS Bills</span>
            <MoreVertical className="w-4 h-4 text-white/50" />
          </div>
          <div className="mt-3 flex items-end justify-between">
            <div>
              <p className="text-2xl font-black font-mono">{orderMetrics.totalOrders}</p>
              <p className="text-[11px] text-[#9EB3AC] mt-1">
                Revenue: {currencySymbol}{orderMetrics.totalRevenue.toFixed(0)}
              </p>
            </div>
            <span className="px-2 py-0.5 rounded-full bg-[#D9F378] text-[#132A24] text-[10px] font-bold">
              FEFO Live
            </span>
          </div>
        </div>

        <div className="min-w-[74%] sm:min-w-0 snap-start rounded-2xl bg-white border border-gray-200/70 p-4 sm:p-5 shadow-2xs flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs text-gray-500 font-semibold">Paid Counter Bills</span>
            <MoreVertical className="w-4 h-4 text-gray-300" />
          </div>
          <div className="mt-3 flex items-end justify-between">
            <div>
              <p className="text-2xl font-black text-[#132A24] font-mono">
                {orderMetrics.paidOrders}
              </p>
              <p className="text-[11px] text-gray-400 mt-1">Cash / UPI / Card</p>
            </div>
            <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-bold">
              Settled
            </span>
          </div>
        </div>

        <div className="min-w-[74%] sm:min-w-0 snap-start rounded-2xl bg-white border border-gray-200/70 p-4 sm:p-5 shadow-2xs flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs text-gray-500 font-semibold">Credit Bills</span>
            <MoreVertical className="w-4 h-4 text-gray-300" />
          </div>
          <div className="mt-3 flex items-end justify-between">
            <div>
              <p className="text-2xl font-black text-[#132A24] font-mono">
                {orderMetrics.creditOrders}
              </p>
              <p className="text-[11px] text-gray-400 mt-1">Due / Pending account</p>
            </div>
            <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 text-[10px] font-bold">
              Credit
            </span>
          </div>
        </div>

        <div className="min-w-[74%] sm:min-w-0 snap-start rounded-2xl bg-white border border-gray-200/70 p-4 sm:p-5 shadow-2xs flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs text-gray-500 font-semibold">Ready to Dispense</span>
            <MoreVertical className="w-4 h-4 text-gray-300" />
          </div>
          <div className="mt-3 flex items-end justify-between">
            <div>
              <p className="text-2xl font-black text-[#132A24] font-mono">
                {orderMetrics.availableSkus}
              </p>
              <p className="text-[11px] text-gray-400 mt-1">In-stock SKUs available</p>
            </div>
            <span className="px-2 py-0.5 rounded-full bg-[#F5F7F6] text-[#132A24] text-[10px] font-bold">
              Active
            </span>
          </div>
        </div>
      </div>

      {/* Mode Switcher Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white rounded-2xl border border-gray-200/70 p-3 shadow-2xs">
        <div className="inline-flex rounded-xl bg-[#F5F7F6] p-1 border border-gray-200/60">
          <button
            type="button"
            onClick={() => setActiveView('pos')}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-extrabold transition ${
              activeView === 'pos'
                ? 'bg-[#132A24] text-white shadow-xs'
                : 'text-gray-600 hover:text-[#132A24]'
            }`}
          >
            <ShoppingCart className="w-3.5 h-3.5" />
            <span>Counter POS Billing</span>
            {cart.length > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-[#D9F378] text-[#132A24] text-[10px]">
                {cart.length}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setActiveView('orders')}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-extrabold transition ${
              activeView === 'orders'
                ? 'bg-[#132A24] text-white shadow-xs'
                : 'text-gray-600 hover:text-[#132A24]'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            <span>Order &amp; Bill List ({recentSales.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveView('dues')}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-extrabold transition ${
              activeView === 'dues'
                ? 'bg-[#132A24] text-white shadow-xs'
                : 'text-gray-600 hover:text-[#132A24]'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>Patients &amp; Credit Dues ({orderMetrics.creditOrders})</span>
          </button>
        </div>

        <button
          type="button"
          onClick={loadAll}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-full border border-gray-200 text-xs font-bold text-gray-700 hover:bg-gray-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Alerts */}
      {errorMsg && (
        <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-2xl flex items-center justify-between text-rose-800 text-xs">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
            <span className="font-semibold">{errorMsg}</span>
          </div>
          <button type="button" onClick={() => setErrorMsg(null)}>
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {successMsg && (
        <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-2xl flex items-center justify-between text-emerald-800 text-xs">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span className="font-semibold">{successMsg}</span>
          </div>
          <button type="button" onClick={() => setSuccessMsg(null)}>
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {activeView === 'pos' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left: Medicine Catalogue */}
          <div className="lg:col-span-7 space-y-3">
            <div className="bg-white rounded-2xl border border-gray-200/70 p-4 shadow-2xs space-y-3">
              <div className="relative">
                <Search className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search medicine by name or category..."
                  className="w-full pl-10 pr-4 py-2.5 rounded-full bg-[#F5F7F6] border border-gray-200/70 text-xs text-[#132A24] focus:outline-hidden focus:ring-2 focus:ring-[#D9F378]"
                />
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
                {categories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategoryFilter(cat)}
                    className={`px-3 py-1 rounded-full text-[11px] font-bold whitespace-nowrap transition ${
                      categoryFilter === cat
                        ? 'bg-[#132A24] text-white'
                        : 'bg-[#F5F7F6] text-gray-600 hover:bg-gray-200/70'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2.5 max-h-[60vh] lg:max-h-[700px] overflow-y-auto pr-1">
              {loading ? (
                <div className="bg-white rounded-2xl border border-gray-200/70 p-10 text-center text-xs text-gray-400">
                  <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-2 text-[#132A24]" />
                  Loading catalogue...
                </div>
              ) : filteredMedicines.length === 0 ? (
                <div className="bg-white rounded-2xl border border-gray-200/70 p-10 text-center text-xs text-gray-400">
                  <Package className="w-8 h-8 mx-auto mb-2 text-gray-300" />
                  No matching medicines found.
                </div>
              ) : (
                filteredMedicines.map((med) => {
                  const fefoBatch = getFefoBatch(med);
                  const isOut = (med.total_stock || 0) <= 0 || !fefoBatch;
                  return (
                    <div
                      key={med.id}
                      className={`bg-white rounded-2xl border border-gray-200/70 p-4 shadow-2xs transition ${
                        isOut ? 'opacity-60' : 'hover:border-[#132A24]/40'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <h3 className="text-sm font-extrabold text-[#132A24]">{med.name}</h3>
                            <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-[#F5F7F6] text-gray-600">
                              {med.category}
                            </span>
                          </div>
                          <p className="text-[11px] text-gray-400 mt-0.5">{med.unit_pack_size}</p>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="text-sm font-black font-mono text-[#132A24]">
                            {currencySymbol}{(med.mrp || 0).toFixed(2)}
                          </div>
                          <div className="text-[10px] text-gray-400">
                            GST {med.tax_gst_percentage || 0}%
                          </div>
                        </div>
                      </div>

                      <div className="mt-3 pt-2.5 border-t border-gray-100 flex flex-wrap items-center justify-between gap-2 text-xs">
                        {fefoBatch ? (
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-[10px] font-bold text-gray-400 flex items-center gap-1">
                              <Sparkles className="w-3 h-3 text-emerald-600" />
                              FEFO:
                            </span>
                            <span className="font-mono text-[11px] font-bold bg-[#F5F7F6] px-2 py-0.5 rounded-md">
                              {fefoBatch.batch_number}
                            </span>
                            <span className="text-[11px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full">
                              {fefoBatch.quantity} in stock
                            </span>
                          </div>
                        ) : (
                          <span className="text-xs font-bold text-rose-600">Out of Stock</span>
                        )}

                        <button
                          type="button"
                          disabled={isOut}
                          onClick={() => handleAddToCart(med)}
                          className={`inline-flex items-center gap-1 px-3.5 py-1.5 rounded-full text-xs font-extrabold transition ${
                            isOut
                              ? 'bg-gray-100 text-gray-400 cursor-not-allowed'
                              : 'bg-[#D9F378] hover:bg-[#CBE961] text-[#132A24]'
                          }`}
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Add to Bill</span>
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Right on Desktop, Top on Mobile: POS Cart & Checkout */}
          <div
            id="current-bill-panel"
            className="order-first lg:order-last lg:col-span-5 bg-white rounded-2xl border border-gray-200/70 shadow-sm overflow-hidden lg:sticky lg:top-24"
          >
            <div className="bg-[#132A24] text-white px-5 py-4 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-[#D9F378] text-[#132A24] flex items-center justify-center">
                  <Receipt className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-sm font-extrabold">Current Bill</h2>
                  <p className="text-[10px] text-[#9EB3AC]">{cart.length} item(s) in cart</p>
                </div>
              </div>
              {cart.length > 0 && (
                <button
                  type="button"
                  onClick={() => setCart([])}
                  className="text-xs font-bold text-[#D9F378] hover:underline"
                >
                  Clear
                </button>
              )}
            </div>

            {/* Patient Details */}
            <div className="p-4 border-b border-gray-100 grid grid-cols-1 sm:grid-cols-3 gap-2">
              <div className="relative">
                <User className="w-3.5 h-3.5 text-gray-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="Patient Name"
                  className="w-full pl-8 pr-2 py-2 rounded-xl bg-[#F5F7F6] border border-gray-200/70 text-xs focus:outline-hidden"
                />
              </div>
              <div className="relative">
                <Phone className="w-3.5 h-3.5 text-gray-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  placeholder="Phone"
                  className="w-full pl-8 pr-2 py-2 rounded-xl bg-[#F5F7F6] border border-gray-200/70 text-xs focus:outline-hidden"
                />
              </div>
              <div className="relative">
                <Stethoscope className="w-3.5 h-3.5 text-gray-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={doctorName}
                  onChange={(e) => setDoctorName(e.target.value)}
                  placeholder="Doctor"
                  className="w-full pl-8 pr-2 py-2 rounded-xl bg-[#F5F7F6] border border-gray-200/70 text-xs focus:outline-hidden"
                />
              </div>
            </div>

            {/* Quick Add Medicine Directly Inside Current Bill */}
            <div className="p-3.5 bg-[#FAFBFA] border-b border-gray-100 space-y-2">
              <div className="flex items-center justify-between text-[10px] font-extrabold text-gray-500 uppercase tracking-wider">
                <span>Quick Add Medicine</span>
                <span>{quickAddMedicines.length} in stock</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                <select
                  value={quickCategory}
                  onChange={(e) => {
                    setQuickCategory(e.target.value);
                    setQuickMedicineId('');
                  }}
                  aria-label="Filter bill medicine by category"
                  className="sm:col-span-4 px-2.5 py-2 rounded-xl bg-white border border-gray-200 text-xs font-bold text-[#132A24]"
                >
                  {categories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat === 'All' ? 'All Categories' : cat}
                    </option>
                  ))}
                </select>
                <select
                  value={quickMedicineId || quickAddMedicines[0]?.id || ''}
                  onChange={(e) => setQuickMedicineId(e.target.value)}
                  aria-label="Choose medicine to add to bill"
                  className="sm:col-span-5 px-2.5 py-2 rounded-xl bg-white border border-gray-200 text-xs font-bold text-[#132A24]"
                >
                  {quickAddMedicines.length === 0 ? (
                    <option value="">No in-stock medicine</option>
                  ) : (
                    quickAddMedicines.map((med) => (
                      <option key={med.id} value={med.id}>
                        {med.name} (Bal: {med.total_stock})
                      </option>
                    ))
                  )}
                </select>
                <button
                  type="button"
                  disabled={quickAddMedicines.length === 0}
                  onClick={() => {
                    const target =
                      quickAddMedicines.find((m) => m.id === (quickMedicineId || quickAddMedicines[0]?.id)) ||
                      quickAddMedicines[0];
                    if (target) handleAddToCart(target);
                  }}
                  className="sm:col-span-3 inline-flex items-center justify-center gap-1 px-3 py-2 rounded-xl bg-[#D9F378] hover:bg-[#CBE961] text-[#132A24] text-xs font-extrabold disabled:opacity-50 transition"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add to Bill</span>
                </button>
              </div>
            </div>

            {/* Cart Items */}
            <div className="max-h-72 overflow-y-auto divide-y divide-gray-100">
              {cart.length === 0 ? (
                <div className="py-6 sm:py-8 text-center text-xs text-gray-400 px-4">
                  <ShoppingCart className="w-8 h-8 mx-auto mb-2 text-gray-300" />
                  Use the drop box above or tap &ldquo;+ Add to Bill&rdquo; on any medicine card to build a bill.
                </div>
              ) : (
                cart.map((item, idx) => (
                  <div
                    key={`${item.medicine.id}-${item.batch.id}`}
                    className="px-4 py-3 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-bold text-[#132A24] truncate">
                        {item.medicine.name}
                      </p>
                      <p className="text-[10px] font-mono text-gray-400">
                        {item.batch.batch_number} • {currencySymbol}{item.unit_price.toFixed(2)}
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleUpdateQuantity(idx, item.quantity - 1)}
                        className="w-6 h-6 rounded-lg bg-[#F5F7F6] hover:bg-gray-200 flex items-center justify-center"
                      >
                        <Minus className="w-3 h-3" />
                      </button>
                      <span className="w-7 text-center font-mono font-bold text-xs">
                        {item.quantity}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleUpdateQuantity(idx, item.quantity + 1)}
                        className="w-6 h-6 rounded-lg bg-[#D9F378]/50 hover:bg-[#D9F378] flex items-center justify-center"
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                    </div>

                    <div className="text-right shrink-0">
                      <p className="text-xs font-bold font-mono text-[#132A24]">
                        {currencySymbol}{(item.quantity * item.unit_price).toFixed(2)}
                      </p>
                      <button
                        type="button"
                        onClick={() => setCart((p) => p.filter((_, i) => i !== idx))}
                        className="text-gray-400 hover:text-rose-600"
                      >
                        <Trash2 className="w-3 h-3 ml-auto" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>

            {cart.length > 0 && (
              <div className="p-4 border-t border-gray-100 bg-[#F5F7F6]/60 space-y-3">
                <div className="grid grid-cols-4 gap-1.5">
                  {[
                    { id: 'cash', label: 'Cash', icon: Banknote },
                    { id: 'upi', label: 'UPI', icon: Smartphone },
                    { id: 'card', label: 'Card', icon: CreditCard },
                    { id: 'credit', label: 'Credit', icon: BookOpen },
                  ].map((p) => {
                    const Icon = p.icon;
                    const active = paymentMethod === p.id;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setPaymentMethod(p.id as any)}
                        className={`py-2 rounded-xl flex flex-col items-center gap-1 text-[11px] font-bold border transition ${
                          active
                            ? 'bg-[#132A24] text-[#D9F378] border-[#132A24]'
                            : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'
                        }`}
                      >
                        <Icon className="w-4 h-4" />
                        <span>{p.label}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="flex items-center justify-between text-xs">
                  <span className="text-gray-600 font-medium">Discount ({currencySymbol}):</span>
                  <input
                    type="number"
                    min="0"
                    value={discountAmount || ''}
                    onChange={(e) =>
                      setDiscountAmount(Math.max(0, parseFloat(e.target.value) || 0))
                    }
                    placeholder="0.00"
                    className="w-24 px-2 py-1 bg-white border border-gray-200 rounded-lg text-right font-mono text-xs"
                  />
                </div>

                <div className="space-y-1 text-xs border-t border-gray-200 pt-2">
                  <div className="flex justify-between text-gray-500">
                    <span>Subtotal</span>
                    <span className="font-mono">{currencySymbol}{subtotal.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between text-gray-500">
                    <span>GST Tax</span>
                    <span className="font-mono">+{currencySymbol}{totalTax.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between text-sm font-black text-[#132A24] pt-1 border-t border-gray-200">
                    <span>Net Payable</span>
                    <span className="font-mono">{currencySymbol}{grandTotal.toFixed(2)}</span>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={handleGenerateBill}
                  className="w-full py-3 rounded-xl bg-[#D9F378] hover:bg-[#CBE961] text-[#132A24] text-xs font-black transition flex items-center justify-center gap-2 shadow-sm disabled:opacity-50"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>
                    {isSubmitting
                      ? 'Generating Bill...'
                      : `Complete & Print Bill (${currencySymbol}${grandTotal.toFixed(2)})`}
                  </span>
                </button>
              </div>
            )}
          </div>
        </div>
      ) : (
        /* Order & Bill List Table (Image 3 layout) */
        <div className="bg-white rounded-2xl border border-gray-200/70 shadow-2xs overflow-hidden">
          <div className="p-4 flex flex-wrap items-center justify-between gap-2 border-b border-gray-100">
            <div className="relative flex-1 min-w-[160px] max-w-sm">
              <Search className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={ordersSearch}
                onChange={(e) => setOrdersSearch(e.target.value)}
                placeholder="Search bill number or patient..."
                className="w-full pl-9 pr-3 py-2 rounded-full bg-[#F5F7F6] border border-gray-200/70 text-xs"
              />
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setActiveView('pos')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[#D9F378] hover:bg-[#CBE961] text-[#132A24] text-xs font-extrabold"
              >
                <Plus className="w-4 h-4" />
                <span>Add New Bill</span>
              </button>
              <button
                type="button"
                onClick={handleExportBills}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-full border border-gray-200 text-xs font-bold text-gray-700 hover:bg-gray-50"
              >
                <Download className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Export</span>
              </button>
            </div>
          </div>

          {filteredSales.length === 0 ? (
            <div className="p-12 text-center text-xs text-gray-400">
              No bills recorded yet. Create a bill in Counter POS Billing.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-[#EFF2F1] text-gray-600 font-bold uppercase text-[11px] tracking-wider">
                  <tr>
                    <th className="px-4 py-3">Bill ID</th>
                    <th className="px-4 py-3">Customer Name</th>
                    <th className="px-4 py-3 hidden sm:table-cell">Bill Date</th>
                    <th className="px-4 py-3 hidden md:table-cell">Items Ordered</th>
                    <th className="px-4 py-3">Total Amount</th>
                    <th className="px-4 py-3">Payment</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {filteredSales.map((s) => {
                    const paidAmt = s.paid_amount ?? (s.payment_method === 'credit' ? 0 : s.net_amount);
                    const netAfterReturn = Math.max(0, s.net_amount - (s.returned_amount || 0));
                    const dueAmt = Math.max(0, netAfterReturn - paidAmt);

                    return (
                      <tr key={s.id} className="hover:bg-[#F5F7F6]/70">
                        <td className="px-4 py-3 font-mono font-bold text-[#132A24] whitespace-nowrap">
                          {s.bill_number}
                          {(s.returned_amount || 0) > 0 && (
                            <span className="block text-[10px] font-bold text-rose-600">
                              Returned: -{currencySymbol}{(s.returned_amount || 0).toFixed(2)}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 font-semibold text-gray-800">
                          {s.customer_name || 'Counter Patient'}
                        </td>
                        <td className="px-4 py-3 font-mono text-gray-500 hidden sm:table-cell whitespace-nowrap">
                          {s.created_at.slice(0, 10)}
                        </td>
                        <td className="px-4 py-3 text-gray-600 hidden md:table-cell">
                          {(s.items || [])
                            .map((it) => `${it.medicine_name} (${it.quantity})`)
                            .join(', ') || '-'}
                        </td>
                        <td className="px-4 py-3 font-mono font-bold text-[#132A24] whitespace-nowrap">
                          {currencySymbol}{netAfterReturn.toFixed(2)}
                          {dueAmt > 0.01 && (
                            <span className="block text-[10px] text-amber-700">
                              Due: {currencySymbol}{dueAmt.toFixed(2)}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                              dueAmt > 0.01
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-emerald-100 text-emerald-800'
                            }`}
                          >
                            {dueAmt > 0.01 ? (paidAmt > 0 ? 'Partial Due' : 'Credit Due') : s.payment_method}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap space-x-1">
                          {dueAmt > 0.01 && (
                            <button
                              type="button"
                              onClick={() => {
                                setCollectingSale(s);
                                setCollectAmt(dueAmt.toFixed(2));
                              }}
                              className="px-2.5 py-1 rounded-full bg-[#D9F378] hover:bg-[#CBE961] text-[#132A24] text-[10px] font-extrabold inline-flex items-center"
                            >
                              Collect
                            </button>
                          )}
                          {(s.items || []).length > 0 && (
                            <button
                              type="button"
                              onClick={() => {
                                setReturningSale(s);
                                setReturnQtys({});
                                setReturnReason('');
                              }}
                              className="p-1.5 rounded-lg text-gray-500 hover:text-rose-600 hover:bg-rose-50 inline-flex items-center"
                              title="Process Medicine Return"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setCompletedSale(s);
                              setReceiptOpen(true);
                            }}
                            className="p-1.5 rounded-lg text-gray-500 hover:text-[#132A24] hover:bg-gray-100 inline-flex items-center gap-1"
                            title="View / Print Receipt"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <Printer className="w-3.5 h-3.5" />
                          </button>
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

      {/* PATIENTS & CREDIT DUES VIEW */}
      {activeView === 'dues' && (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-gray-200/70 shadow-2xs overflow-hidden">
            <div className="p-4 border-b border-gray-100 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-extrabold text-[#132A24]">Patient Directory &amp; Outstanding Credit</h2>
                <p className="text-xs text-gray-400">Track repeat patients and collect pending credit bills</p>
              </div>
              <span className="px-3 py-1 rounded-full bg-amber-50 text-amber-800 font-mono text-xs font-extrabold">
                Total Credit Due: {currencySymbol}{orderMetrics.totalCreditDue.toFixed(2)}
              </span>
            </div>

            {customerLedger.length === 0 ? (
              <div className="p-10 text-center text-xs text-gray-400">
                No patient billing history yet. Bills generated in Counter POS build this ledger automatically.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-[#EFF2F1] text-gray-600 font-bold uppercase text-[11px]">
                    <tr>
                      <th className="px-4 py-3">Patient Name</th>
                      <th className="px-4 py-3">Phone</th>
                      <th className="px-4 py-3 text-right">Bills</th>
                      <th className="px-4 py-3 text-right">Total Billed</th>
                      <th className="px-4 py-3 text-right">Collected</th>
                      <th className="px-4 py-3 text-right">Credit Due</th>
                      <th className="px-4 py-3 text-right">Last Visit</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {customerLedger.map((c) => (
                      <tr key={c.key} className="hover:bg-[#F5F7F6]/70">
                        <td className="px-4 py-3 font-bold text-[#132A24]">{c.name}</td>
                        <td className="px-4 py-3 font-mono text-gray-500">{c.phone || '—'}</td>
                        <td className="px-4 py-3 text-right font-mono">{c.bills}</td>
                        <td className="px-4 py-3 text-right font-mono font-semibold">{currencySymbol}{c.billed.toFixed(2)}</td>
                        <td className="px-4 py-3 text-right font-mono text-emerald-700">{currencySymbol}{c.paid.toFixed(2)}</td>
                        <td className="px-4 py-3 text-right font-mono font-bold text-amber-700">{currencySymbol}{c.due.toFixed(2)}</td>
                        <td className="px-4 py-3 text-right font-mono text-gray-400">{c.lastDate}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* COLLECT CREDIT PAYMENT MODAL */}
      {collectingSale && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <div>
                <h3 className="text-base font-extrabold text-[#132A24]">Collect Credit Payment</h3>
                <p className="text-xs text-gray-500">
                  {collectingSale.bill_number} • {collectingSale.customer_name || 'Patient'}
                </p>
              </div>
              <button type="button" onClick={() => setCollectingSale(null)}>
                <X className="w-5 h-5 text-gray-400" />
              </button>
            </div>
            <form onSubmit={handleCollectDue} className="space-y-3 text-xs">
              <div>
                <label className="block font-bold text-gray-700 mb-1">Amount Received ({currencySymbol})</label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={collectAmt}
                  onChange={(e) => setCollectAmt(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[#F5F7F6] border border-gray-200 font-mono text-sm font-bold"
                />
              </div>
              <div className="grid grid-cols-3 gap-2">
                {(['cash', 'upi', 'card'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setCollectMethod(m)}
                    className={`py-2 rounded-xl border font-bold uppercase ${
                      collectMethod === m
                        ? 'bg-[#132A24] text-[#D9F378] border-[#132A24]'
                        : 'bg-white text-gray-600 border-gray-200'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => setCollectingSale(null)}
                  className="px-4 py-2 rounded-xl border border-gray-200 font-bold text-gray-600"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-5 py-2 rounded-xl bg-[#D9F378] text-[#132A24] font-extrabold"
                >
                  {isSubmitting ? 'Saving...' : 'Confirm Receipt'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* RETURN / REFUND ITEMS MODAL */}
      {returningSale && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <div className="bg-white rounded-2xl shadow-2xl max-w-lg w-full p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <div>
                <h3 className="text-base font-extrabold text-[#132A24]">Return Medicines &amp; Refund</h3>
                <p className="text-xs text-gray-500">
                  {returningSale.bill_number} • Stock returns automatically to original FEFO batch
                </p>
              </div>
              <button type="button" onClick={() => setReturningSale(null)}>
                <X className="w-5 h-5 text-gray-400" />
              </button>
            </div>
            <form onSubmit={handleConfirmReturn} className="space-y-3 text-xs">
              <div className="max-h-60 overflow-y-auto divide-y divide-gray-100 border border-gray-100 rounded-xl">
                {(returningSale.items || []).map((it) => (
                  <div key={it.id} className="p-3 flex items-center justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="font-bold text-[#132A24] truncate">{it.medicine_name}</p>
                      <p className="text-[11px] text-gray-400 font-mono">
                        Sold: {it.quantity} × {currencySymbol}{it.unit_price.toFixed(2)} (Batch {it.batch_number})
                      </p>
                    </div>
                    <input
                      type="number"
                      min="0"
                      max={it.quantity}
                      value={returnQtys[it.id] || ''}
                      onChange={(e) =>
                        setReturnQtys((prev) => ({
                          ...prev,
                          [it.id]: Math.min(it.quantity, Math.max(0, parseInt(e.target.value, 10) || 0)),
                        }))
                      }
                      placeholder="0"
                      className="w-20 px-2.5 py-1.5 rounded-lg bg-[#F5F7F6] border border-gray-200 text-right font-mono font-bold"
                    />
                  </div>
                ))}
              </div>
              <div>
                <label className="block font-bold text-gray-700 mb-1">Return Reason</label>
                <input
                  type="text"
                  value={returnReason}
                  onChange={(e) => setReturnReason(e.target.value)}
                  placeholder="e.g. Doctor changed prescription"
                  className="w-full px-3 py-2 rounded-xl bg-[#F5F7F6] border border-gray-200"
                />
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => setReturningSale(null)}
                  className="px-4 py-2 rounded-xl border border-gray-200 font-bold text-gray-600"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-extrabold"
                >
                  {isSubmitting ? 'Processing...' : 'Process Return & Restore Stock'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {activeView === 'pos' && cart.length > 0 && (
        <div className="fixed bottom-4 inset-x-4 z-40 lg:hidden">
          <button
            type="button"
            onClick={() => {
              document.getElementById('current-bill-panel')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }}
            className="w-full py-3 px-4 rounded-2xl bg-[#132A24] text-white shadow-xl border border-[#23483E] flex items-center justify-between text-xs font-extrabold"
          >
            <span className="flex items-center gap-2">
              <span className="px-2 py-0.5 rounded-full bg-[#D9F378] text-[#132A24] font-black">
                {cart.length}
              </span>
              <span>Current Bill</span>
            </span>
            <span className="text-[#D9F378] font-mono">
              {currencySymbol}{grandTotal.toFixed(2)} • View Top ↑
            </span>
          </button>
        </div>
      )}

      <ReceiptModal
        isOpen={receiptOpen}
        onClose={() => setReceiptOpen(false)}
        sale={completedSale}
        onNewSale={() => {
          setCart([]);
          setCompletedSale(null);
        }}
      />
    </div>
  );
}
