import {
  ExpenseCategory,
  JournalEntry,
  LedgerAccount,
  PurchaseBill,
  PurchaseBillItem,
  Sale,
  StockMovement,
  StoreExpense,
  Supplier,
  Batch,
} from '@/types/database';
import { INITIAL_BATCHES, INITIAL_STOCK_MOVEMENTS, INITIAL_SUPPLIERS } from './mockData';
import { notifyDataUpdated } from './data-service';

const STORAGE_KEY_SUPPLIERS = 'drrk_pharmacy_suppliers';
const STORAGE_KEY_PURCHASES = 'drrk_pharmacy_purchases';
const STORAGE_KEY_EXPENSES = 'drrk_pharmacy_expenses';
const STORAGE_KEY_JOURNALS = 'drrk_pharmacy_journals';
const STORAGE_KEY_SALES = 'drrk_pharmacy_sales';
const STORAGE_KEY_BATCHES = 'drrk_pharmacy_batches';
const STORAGE_KEY_MOVEMENTS = 'drrk_pharmacy_stock_movements';

export const EXPENSE_CATEGORY_MAP: Record<ExpenseCategory, { code: string; accountName: string }> = {
  'Store Rent': { code: '5020', accountName: 'Pharmacy Store Rent' },
  'Electricity & Cold Chain': { code: '5030', accountName: 'Electricity & Cold Chain Refrigeration' },
  'Staff Salaries': { code: '5040', accountName: 'Pharmacy Staff Salaries' },
  'Packaging & Supplies': { code: '5050', accountName: 'Packaging, Labels & Supplies' },
  'Transport & Courier': { code: '5060', accountName: 'Transport & Distributor Freight' },
  'Maintenance & Repairs': { code: '5070', accountName: 'Store Maintenance & Repairs' },
  Miscellaneous: { code: '5090', accountName: 'Miscellaneous Store Expenses' },
};

export const DEFAULT_LEDGER_ACCOUNTS: LedgerAccount[] = [
  { id: 'acc-1001', account_code: '1001', account_name: 'Cash in Hand (Counter POS)', account_type: 'asset', is_active: true },
  { id: 'acc-1002', account_code: '1002', account_name: 'Bank / UPI Current Account', account_type: 'asset', is_active: true },
  { id: 'acc-1010', account_code: '1010', account_name: 'Medicine Inventory Stock (At Cost)', account_type: 'asset', is_active: true },
  { id: 'acc-1020', account_code: '1020', account_name: 'Accounts Receivable (Patient Credit)', account_type: 'asset', is_active: true },
  { id: 'acc-2001', account_code: '2001', account_name: 'Accounts Payable (Suppliers)', account_type: 'liability', is_active: true },
  { id: 'acc-2010', account_code: '2010', account_name: 'GST Output Tax Payable', account_type: 'liability', is_active: true },
  { id: 'acc-3001', account_code: '3001', account_name: 'Owner Equity / Capital', account_type: 'equity', is_active: true },
  { id: 'acc-4001', account_code: '4001', account_name: 'Medicine Sales Revenue', account_type: 'revenue', is_active: true },
  { id: 'acc-4010', account_code: '4010', account_name: 'Sales Returns & Allowances', account_type: 'revenue', is_active: true },
  { id: 'acc-5001', account_code: '5001', account_name: 'Cost of Goods Sold (Purchases)', account_type: 'expense', is_active: true },
  { id: 'acc-5010', account_code: '5010', account_name: 'Expired / Damaged Stock Loss', account_type: 'expense', is_active: true },
  { id: 'acc-5020', account_code: '5020', account_name: 'Pharmacy Store Rent', account_type: 'expense', is_active: true },
  { id: 'acc-5030', account_code: '5030', account_name: 'Electricity & Cold Chain Refrigeration', account_type: 'expense', is_active: true },
  { id: 'acc-5040', account_code: '5040', account_name: 'Pharmacy Staff Salaries', account_type: 'expense', is_active: true },
  { id: 'acc-5050', account_code: '5050', account_name: 'Packaging, Labels & Supplies', account_type: 'expense', is_active: true },
  { id: 'acc-5060', account_code: '5060', account_name: 'Transport & Distributor Freight', account_type: 'expense', is_active: true },
  { id: 'acc-5070', account_code: '5070', account_name: 'Store Maintenance & Repairs', account_type: 'expense', is_active: true },
  { id: 'acc-5090', account_code: '5090', account_name: 'Miscellaneous Store Expenses', account_type: 'expense', is_active: true },
];

function getLocal<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function setLocal<T>(key: string, val: T) {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(key, JSON.stringify(val));
  } catch (err) {
    console.warn('LocalStorage write failed:', err);
  }
}

// ============================================================================
// SUPPLIERS CRUD
// ============================================================================

export async function saveSupplier(
  data: Partial<Supplier>,
  user?: { id: string; name: string }
): Promise<{ success: boolean; supplier?: Supplier; error?: string }> {
  try {
    const res = await fetch('/api/suppliers', {
      method: data.id ? 'PATCH' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...data, user_id: user?.id, user_name: user?.name }),
    });
    const json = await res.json();
    if (res.ok && json.success && json.supplier) {
      notifyDataUpdated();
      return { success: true, supplier: json.supplier };
    }
    if (res.status >= 400 && res.status < 500) {
      return { success: false, error: json.error || 'Invalid supplier payload' };
    }
  } catch {
    // fallback below
  }

  const list = [...getLocal<Supplier[]>(STORAGE_KEY_SUPPLIERS, INITIAL_SUPPLIERS)];
  const now = new Date().toISOString();
  const supplier: Supplier = {
    id: data.id || `sup-${Date.now()}`,
    name: (data.name || 'Distributor').trim(),
    contact_person: data.contact_person || null,
    phone: data.phone || null,
    email: data.email || null,
    gstin: data.gstin || null,
    address: data.address || null,
    dl_number: data.dl_number || null,
    is_active: true,
    created_at: data.created_at || now,
  };
  const idx = list.findIndex((s) => s.id === supplier.id);
  if (idx >= 0) list[idx] = supplier;
  else list.unshift(supplier);
  setLocal(STORAGE_KEY_SUPPLIERS, list);
  notifyDataUpdated();
  return { success: true, supplier };
}

export async function softDeleteSupplier(
  id: string,
  user?: { id: string; name: string }
): Promise<{ success: boolean; error?: string }> {
  try {
    const res = await fetch(`/api/suppliers?id=${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ user_id: user?.id, user_name: user?.name }),
    });
    const json = await res.json();
    if (res.ok && json.success) {
      notifyDataUpdated();
      return { success: true };
    }
  } catch {
    // fallback
  }
  const list = getLocal<Supplier[]>(STORAGE_KEY_SUPPLIERS, INITIAL_SUPPLIERS).filter((s) => s.id !== id);
  setLocal(STORAGE_KEY_SUPPLIERS, list);
  notifyDataUpdated();
  return { success: true };
}

// ============================================================================
// PURCHASE BILLS & DEALER PAYMENTS (ACCOUNTS PAYABLE)
// ============================================================================

export async function fetchPurchaseBills(): Promise<PurchaseBill[]> {
  try {
    const res = await fetch('/api/purchases', { cache: 'no-store' });
    const json = await res.json();
    if (res.ok && json.success && Array.isArray(json.purchases)) {
      return json.purchases;
    }
  } catch {
    // fallback
  }
  return getLocal<PurchaseBill[]>(STORAGE_KEY_PURCHASES, []);
}

export async function recordPurchaseBill(payload: {
  invoice_number: string;
  supplier_id: string;
  supplier_name?: string;
  invoice_date: string;
  due_date?: string;
  tax_amount?: number;
  total_amount: number;
  paid_amount?: number;
  payment_method?: 'cash' | 'bank' | 'upi' | 'credit';
  notes?: string;
  items?: PurchaseBillItem[];
  update_stock?: boolean;
  user?: { id: string; name: string };
}): Promise<{ success: boolean; purchase?: PurchaseBill; error?: string }> {
  try {
    const res = await fetch('/api/purchases', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...payload,
        created_by: payload.user?.id || null,
        user_name: payload.user?.name || 'Pharmacy Staff',
      }),
    });
    const json = await res.json();
    if (res.ok && json.success && json.purchase) {
      notifyDataUpdated();
      return { success: true, purchase: json.purchase };
    }
    if (res.status >= 400 && res.status < 500) {
      return { success: false, error: json.error || 'Invalid purchase bill' };
    }
  } catch {
    // fallback
  }

  const list = [...getLocal<PurchaseBill[]>(STORAGE_KEY_PURCHASES, [])];
  const paid = Math.min(payload.total_amount, Math.max(0, payload.paid_amount || 0));
  const status: PurchaseBill['payment_status'] =
    paid >= payload.total_amount ? 'paid' : paid > 0 ? 'partial' : 'pending';

  const bill: PurchaseBill = {
    id: `po-${Date.now()}`,
    invoice_number: payload.invoice_number.trim(),
    supplier_id: payload.supplier_id,
    supplier_name: payload.supplier_name || 'Distributor',
    invoice_date: payload.invoice_date,
    due_date: payload.due_date || null,
    total_amount: Number(payload.total_amount.toFixed(2)),
    tax_amount: Number((payload.tax_amount || 0).toFixed(2)),
    paid_amount: Number(paid.toFixed(2)),
    payment_status: status,
    payment_method: payload.payment_method || (paid > 0 ? 'bank' : 'credit'),
    notes: payload.notes || null,
    items: payload.items || [],
    created_by: payload.user?.id || null,
    created_by_name: payload.user?.name || 'Staff',
    is_active: true,
    created_at: new Date().toISOString(),
  };

  list.unshift(bill);
  setLocal(STORAGE_KEY_PURCHASES, list);
  notifyDataUpdated();
  return { success: true, purchase: bill };
}

export async function recordPurchasePayment(payload: {
  purchase_id: string;
  amount: number;
  payment_method: 'cash' | 'bank' | 'upi';
  user?: { id: string; name: string };
}): Promise<{ success: boolean; error?: string }> {
  try {
    const res = await fetch('/api/purchases', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...payload,
        user_id: payload.user?.id,
        user_name: payload.user?.name,
      }),
    });
    const json = await res.json();
    if (res.ok && json.success) {
      notifyDataUpdated();
      return { success: true };
    }
    if (res.status >= 400 && res.status < 500) {
      return { success: false, error: json.error || 'Failed to apply payment' };
    }
  } catch {
    // fallback
  }

  const list = [...getLocal<PurchaseBill[]>(STORAGE_KEY_PURCHASES, [])];
  const idx = list.findIndex((b) => b.id === payload.purchase_id);
  if (idx >= 0) {
    const b = list[idx];
    const nextPaid = Math.min(b.total_amount, Number((b.paid_amount + payload.amount).toFixed(2)));
    list[idx] = {
      ...b,
      paid_amount: nextPaid,
      payment_status: nextPaid >= b.total_amount ? 'paid' : nextPaid > 0 ? 'partial' : 'pending',
      payment_method: payload.payment_method,
    };
    setLocal(STORAGE_KEY_PURCHASES, list);
    notifyDataUpdated();
    return { success: true };
  }
  return { success: false, error: 'Purchase bill not found' };
}

// ============================================================================
// POS CREDIT COLLECTION (AR) & MEDICINE RETURNS
// ============================================================================

export async function collectSalePayment(payload: {
  sale_id: string;
  amount: number;
  payment_method: 'cash' | 'upi' | 'card';
  user?: { id: string; name: string };
}): Promise<{ success: boolean; error?: string }> {
  try {
    const res = await fetch('/api/sales', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'collect_payment',
        sale_id: payload.sale_id,
        amount: payload.amount,
        payment_method: payload.payment_method,
        user_id: payload.user?.id,
        user_name: payload.user?.name,
      }),
    });
    const json = await res.json();
    if (res.ok && json.success) {
      notifyDataUpdated();
      return { success: true };
    }
    if (res.status >= 400 && res.status < 500) {
      return { success: false, error: json.error || 'Payment collection failed' };
    }
  } catch {
    // fallback
  }

  const sales = [...getLocal<Sale[]>(STORAGE_KEY_SALES, [])];
  const idx = sales.findIndex((s) => s.id === payload.sale_id);
  if (idx >= 0) {
    const sale = sales[idx];
    const currentPaid = sale.paid_amount ?? (sale.payment_method === 'credit' ? 0 : sale.net_amount);
    const maxPayable = Math.max(0, sale.net_amount - (sale.returned_amount || 0));
    const nextPaid = Math.min(maxPayable, Number((currentPaid + payload.amount).toFixed(2)));
    sales[idx] = {
      ...sale,
      paid_amount: nextPaid,
      payment_status: nextPaid >= maxPayable ? 'paid' : nextPaid > 0 ? 'partial' : 'credit',
      payment_method: nextPaid >= maxPayable ? payload.payment_method : sale.payment_method,
    };
    setLocal(STORAGE_KEY_SALES, sales);
    notifyDataUpdated();
    return { success: true };
  }
  return { success: false, error: 'Bill not found' };
}

export async function recordSaleReturn(payload: {
  sale_id: string;
  reason?: string;
  items: Array<{
    medicine_id: string;
    batch_id: string;
    quantity: number;
    unit_price: number;
    tax_percentage: number;
    medicine_name?: string;
  }>;
  user?: { id: string; name: string };
}): Promise<{ success: boolean; refunded_amount?: number; error?: string }> {
  try {
    const res = await fetch('/api/sales', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'return_items',
        sale_id: payload.sale_id,
        reason: payload.reason,
        items: payload.items,
        user_id: payload.user?.id,
        user_name: payload.user?.name,
      }),
    });
    const json = await res.json();
    if (res.ok && json.success) {
      notifyDataUpdated();
      return { success: true, refunded_amount: json.refunded_amount };
    }
    if (res.status >= 400 && res.status < 500) {
      return { success: false, error: json.error || 'Return failed' };
    }
  } catch {
    // fallback
  }

  const sales = [...getLocal<Sale[]>(STORAGE_KEY_SALES, [])];
  const allBatches = [...getLocal<Batch[]>(STORAGE_KEY_BATCHES, INITIAL_BATCHES)];
  const allMovements = [...getLocal<StockMovement[]>(STORAGE_KEY_MOVEMENTS, INITIAL_STOCK_MOVEMENTS)];

  const idx = sales.findIndex((s) => s.id === payload.sale_id);
  if (idx < 0) return { success: false, error: 'Bill not found' };

  const sale = sales[idx];
  let refundSum = 0;
  for (const item of payload.items) {
    if (item.quantity <= 0) continue;
    const itemTotal = item.quantity * item.unit_price;
    const itemTax = (itemTotal * (item.tax_percentage || 0)) / 100;
    refundSum += itemTotal + itemTax;

    const batch = allBatches.find((b) => b.id === item.batch_id);
    if (batch) {
      batch.quantity = (batch.quantity || 0) + item.quantity;
      allMovements.unshift({
        id: `sm-ret-${Date.now()}-${item.medicine_id.slice(0, 6)}`,
        medicine_id: item.medicine_id,
        batch_id: item.batch_id,
        movement_type: 'return',
        quantity_change: item.quantity,
        balance_after: batch.quantity,
        reason: payload.reason || `Return on Bill #${sale.bill_number}`,
        created_at: new Date().toISOString(),
        medicine_name: item.medicine_name || 'Medicine',
        batch_number: batch.batch_number,
        created_by_name: payload.user?.name || 'Counter Staff',
        sell_amount: -Number((itemTotal + itemTax).toFixed(2)),
      });
    }
  }

  const roundedRefund = Number(refundSum.toFixed(2));
  sales[idx] = {
    ...sale,
    returned_amount: Number(((sale.returned_amount || 0) + roundedRefund).toFixed(2)),
  };
  setLocal(STORAGE_KEY_SALES, sales);
  setLocal(STORAGE_KEY_BATCHES, allBatches);
  setLocal(STORAGE_KEY_MOVEMENTS, allMovements);
  notifyDataUpdated();
  return { success: true, refunded_amount: roundedRefund };
}

// ============================================================================
// DOUBLE-ENTRY ACCOUNTING & STORE EXPENSES
// ============================================================================

export async function fetchAccountingData(): Promise<{
  accounts: LedgerAccount[];
  expenses: StoreExpense[];
  journals: JournalEntry[];
}> {
  try {
    const res = await fetch('/api/accounting', { cache: 'no-store' });
    const json = await res.json();
    if (res.ok && json.success) {
      return {
        accounts: json.accounts?.length ? json.accounts : DEFAULT_LEDGER_ACCOUNTS,
        expenses: json.expenses || [],
        journals: json.journals || [],
      };
    }
  } catch {
    // fallback
  }
  return {
    accounts: DEFAULT_LEDGER_ACCOUNTS,
    expenses: getLocal<StoreExpense[]>(STORAGE_KEY_EXPENSES, []),
    journals: getLocal<JournalEntry[]>(STORAGE_KEY_JOURNALS, []),
  };
}

export async function recordStoreExpense(payload: {
  expense_date: string;
  category: ExpenseCategory;
  vendor_name?: string;
  description: string;
  amount: number;
  payment_method: 'cash' | 'upi' | 'bank';
  reference_no?: string;
  user?: { id: string; name: string };
}): Promise<{ success: boolean; expense?: StoreExpense; error?: string }> {
  const catMeta = EXPENSE_CATEGORY_MAP[payload.category] || EXPENSE_CATEGORY_MAP.Miscellaneous;

  try {
    const res = await fetch('/api/accounting', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'expense',
        ...payload,
        account_code: catMeta.code,
        user_id: payload.user?.id,
        user_name: payload.user?.name,
      }),
    });
    const json = await res.json();
    if (res.ok && json.success && json.expense) {
      notifyDataUpdated();
      return { success: true, expense: json.expense };
    }
    if (res.status >= 400 && res.status < 500) {
      return { success: false, error: json.error || 'Failed to record expense' };
    }
  } catch {
    // fallback
  }

  const expenses = [...getLocal<StoreExpense[]>(STORAGE_KEY_EXPENSES, [])];
  const journals = [...getLocal<JournalEntry[]>(STORAGE_KEY_JOURNALS, [])];
  const expense: StoreExpense = {
    id: `exp-${Date.now()}`,
    expense_date: payload.expense_date,
    category: payload.category,
    account_code: catMeta.code,
    vendor_name: payload.vendor_name || null,
    description: payload.description.trim(),
    amount: Number(payload.amount.toFixed(2)),
    payment_method: payload.payment_method,
    reference_no: payload.reference_no || null,
    created_by: payload.user?.id || null,
    created_by_name: payload.user?.name || 'Accountant',
    is_active: true,
    created_at: new Date().toISOString(),
  };
  expenses.unshift(expense);
  setLocal(STORAGE_KEY_EXPENSES, expenses);

  const payCode = payload.payment_method === 'cash' ? '1001' : '1002';
  const payName = payload.payment_method === 'cash' ? 'Cash in Hand (Counter POS)' : 'Bank / UPI Current Account';
  journals.unshift({
    id: `je-${Date.now()}`,
    entry_date: payload.expense_date,
    reference_type: 'expense',
    reference_id: expense.id,
    description: `${payload.category}: ${payload.description}`,
    total_amount: expense.amount,
    is_reversed: false,
    created_by: payload.user?.id || null,
    created_at: new Date().toISOString(),
    lines: [
      { id: `jl-1-${Date.now()}`, entry_id: '', account_id: catMeta.code, account_code: catMeta.code, account_name: catMeta.accountName, debit: expense.amount, credit: 0 },
      { id: `jl-2-${Date.now()}`, entry_id: '', account_id: payCode, account_code: payCode, account_name: payName, debit: 0, credit: expense.amount },
    ],
  });
  setLocal(STORAGE_KEY_JOURNALS, journals);
  notifyDataUpdated();
  return { success: true, expense };
}

export async function recordManualJournalEntry(payload: {
  entry_date: string;
  description: string;
  lines: Array<{ account_code: string; account_name: string; debit: number; credit: number }>;
  user?: { id: string; name: string };
}): Promise<{ success: boolean; entry?: JournalEntry; error?: string }> {
  const totalDebit = payload.lines.reduce((s, l) => s + (l.debit || 0), 0);
  const totalCredit = payload.lines.reduce((s, l) => s + (l.credit || 0), 0);
  if (totalDebit <= 0 || Math.abs(totalDebit - totalCredit) > 0.01) {
    return { success: false, error: 'Double-entry journal must balance (Total Debit must equal Total Credit and be > 0).' };
  }

  try {
    const res = await fetch('/api/accounting', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'journal',
        ...payload,
        user_id: payload.user?.id,
        user_name: payload.user?.name,
      }),
    });
    const json = await res.json();
    if (res.ok && json.success && json.entry) {
      notifyDataUpdated();
      return { success: true, entry: json.entry };
    }
    if (res.status >= 400 && res.status < 500) {
      return { success: false, error: json.error || 'Failed to post journal entry' };
    }
  } catch {
    // fallback
  }

  const journals = [...getLocal<JournalEntry[]>(STORAGE_KEY_JOURNALS, [])];
  const entry: JournalEntry = {
    id: `je-${Date.now()}`,
    entry_date: payload.entry_date,
    reference_type: 'manual',
    description: payload.description.trim(),
    total_amount: Number(totalDebit.toFixed(2)),
    is_reversed: false,
    created_by: payload.user?.id || null,
    created_at: new Date().toISOString(),
    lines: payload.lines.map((l, idx) => ({
      id: `jl-${Date.now()}-${idx}`,
      entry_id: `je-${Date.now()}`,
      account_id: l.account_code,
      account_code: l.account_code,
      account_name: l.account_name,
      debit: Number((l.debit || 0).toFixed(2)),
      credit: Number((l.credit || 0).toFixed(2)),
    })),
  };
  journals.unshift(entry);
  setLocal(STORAGE_KEY_JOURNALS, journals);
  notifyDataUpdated();
  return { success: true, entry };
}
