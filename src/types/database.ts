export type AppRole = 'admin' | 'pharmacist' | 'accountant';

export interface Profile {
  id: string;
  email: string;
  full_name: string;
  role: AppRole;
  phone?: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Supplier {
  id: string;
  name: string;
  contact_person?: string | null;
  phone?: string | null;
  email?: string | null;
  gstin?: string | null;
  address?: string | null;
  dl_number?: string | null;
  is_active: boolean;
  created_at: string;
}

export interface Medicine {
  id: string;
  name: string;
  generic_name: string;
  manufacturer: string;
  category: string; // 'Tablet', 'Capsule', 'Syrup', 'Injection', 'Ointment', 'Drops', 'Inhaler', etc.
  strength: string;
  unit_pack_size: string;
  hsn_code: string;
  tax_gst_percentage: number;
  mrp: number;
  default_supplier_id?: string | null;
  reorder_level: number;
  prescription_required: boolean;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  // Computed / joined fields
  batches?: Batch[];
  total_stock?: number;
  has_expired?: boolean;
  has_expiring_soon?: boolean;
  is_low_stock?: boolean;
}

export interface Batch {
  id: string;
  medicine_id: string;
  batch_number: string;
  expiry_date: string; // YYYY-MM-DD
  quantity: number;
  purchase_price: number;
  mrp: number;
  supplier_id?: string | null;
  storage_location?: string | null;
  is_active: boolean;
  created_at: string;
  updated_at?: string;
  // Computed helpers
  days_to_expiry?: number;
  expiry_status?: 'expired' | 'expiring_soon' | 'healthy';
}

export interface StockMovement {
  id: string;
  medicine_id: string;
  batch_id?: string | null;
  movement_type: 'initial' | 'purchase' | 'sale' | 'adjustment' | 'return' | 'expired_disposal';
  quantity_change: number;
  balance_after: number;
  reason?: string | null;
  reference_id?: string | null;
  created_by?: string | null;
  created_at: string;
  // Joined display fields
  medicine_name?: string;
  batch_number?: string;
  created_by_name?: string;
  // Optional daily register breakdown fields
  free_quantity?: number;
  unit_cost?: number;
  mrp?: number;
  bill_amount?: number;
  sell_amount?: number;
}

export interface RegisterLedgerEntry {
  medicine_id: string;
  month?: string;
  period: string;
  start_date: string;
  end_date: string;
  opening_balance: number;
  received_raw?: string;
  received: number;
  raw_amount?: number;
  raw_mrp?: number;
  free_raw?: string;
  free: number;
  used_raw?: string;
  used: number;
  unit_cost: number;
  cogs_amount?: number;
  mrp: number;
  bill_raw?: string;
  bill_amount: number;
  sell_raw?: string;
  sell_amount: number;
  balance_raw?: string;
  closing_balance: number;
  closing_value_raw?: string;
  closing_value: number;
}

export interface RegisterMedicineTotal {
  medicine_id: string;
  received: number;
  free: number;
  used: number;
  bill: number;
  sell: number;
  balance: number;
  balance_display: string;
  closing_amount: number;
}

export interface AuditLogEntry {
  id: string;
  table_name: string;
  record_id: string;
  action: 'INSERT' | 'UPDATE' | 'DELETE' | 'SOFT_DELETE';
  old_data?: Record<string, unknown> | null;
  new_data?: Record<string, unknown> | null;
  changed_by?: string | null;
  changed_by_name?: string | null;
  changed_at: string;
}

export interface AppSetting {
  key: string;
  value: string;
  description?: string;
}

export interface Sale {
  id: string;
  bill_number: string;
  customer_name?: string | null;
  customer_phone?: string | null;
  doctor_name?: string | null;
  total_amount: number;
  discount_amount: number;
  tax_amount: number;
  net_amount: number;
  paid_amount?: number;
  returned_amount?: number;
  payment_status?: 'paid' | 'partial' | 'credit';
  payment_method: 'cash' | 'card' | 'upi' | 'credit';
  created_by?: string | null;
  is_active: boolean;
  created_at: string;
  updated_at?: string;
  // joined fields
  items?: SaleItem[];
  created_by_name?: string;
}

export interface PurchaseBillItem {
  id?: string;
  purchase_id?: string;
  medicine_id?: string | null;
  medicine_name: string;
  batch_number?: string;
  expiry_date?: string;
  quantity: number;
  free_quantity?: number;
  unit_cost: number;
  mrp?: number;
  tax_percentage: number;
  total_amount: number;
}

export interface PurchaseBill {
  id: string;
  invoice_number: string;
  supplier_id: string;
  supplier_name?: string;
  invoice_date: string;
  due_date?: string | null;
  total_amount: number;
  tax_amount: number;
  paid_amount: number;
  payment_status: 'pending' | 'partial' | 'paid';
  payment_method?: 'cash' | 'bank' | 'upi' | 'credit';
  notes?: string | null;
  items?: PurchaseBillItem[];
  created_by?: string | null;
  created_by_name?: string;
  is_active: boolean;
  created_at: string;
}

export type ExpenseCategory =
  | 'Store Rent'
  | 'Electricity & Cold Chain'
  | 'Staff Salaries'
  | 'Packaging & Supplies'
  | 'Transport & Courier'
  | 'Maintenance & Repairs'
  | 'Miscellaneous';

export interface StoreExpense {
  id: string;
  expense_date: string;
  category: ExpenseCategory;
  account_code: string;
  vendor_name?: string | null;
  description: string;
  amount: number;
  payment_method: 'cash' | 'upi' | 'bank';
  reference_no?: string | null;
  created_by?: string | null;
  created_by_name?: string;
  is_active: boolean;
  created_at: string;
}

export interface SaleItem {
  id: string;
  sale_id: string;
  medicine_id: string;
  batch_id: string;
  quantity: number;
  unit_price: number;
  mrp: number;
  tax_percentage: number;
  total_amount: number;
  created_at?: string;
  // joined fields
  medicine_name?: string;
  batch_number?: string;
  expiry_date?: string;
}

export interface LedgerAccount {
  id: string;
  account_code: string;
  account_name: string;
  account_type: 'asset' | 'liability' | 'equity' | 'revenue' | 'expense';
  description?: string | null;
  is_active: boolean;
  created_at?: string;
  current_balance?: number;
}

export interface JournalEntry {
  id: string;
  entry_date: string;
  reference_type: 'sale' | 'purchase' | 'manual' | 'expense' | 'payment' | 'reversal' | 'return' | 'adjustment' | 'disposal';
  reference_id?: string | null;
  description: string;
  total_amount: number;
  is_reversed: boolean;
  reversed_by_id?: string | null;
  created_by?: string | null;
  created_at?: string;
  lines?: JournalEntryLine[];
}

export interface JournalEntryLine {
  id: string;
  entry_id: string;
  account_id: string;
  debit: number;
  credit: number;
  created_at?: string;
  account_code?: string;
  account_name?: string;
}

