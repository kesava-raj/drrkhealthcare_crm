-- ==============================================================================
-- DRRK HEALTHCARE CRM - ERP UPGRADE MIGRATION (PURCHASES AP, AR/RETURNS, EXPENSES)
-- Safe to run multiple times in Supabase SQL Editor.
-- ==============================================================================

-- 1. Extend PURCHASES & PURCHASE_ITEMS with Dealer Payment & Free Qty tracking
ALTER TABLE public.purchases ADD COLUMN IF NOT EXISTS paid_amount NUMERIC(12, 2) NOT NULL DEFAULT 0.00;
ALTER TABLE public.purchases ADD COLUMN IF NOT EXISTS due_date DATE;
ALTER TABLE public.purchases ADD COLUMN IF NOT EXISTS payment_method TEXT DEFAULT 'credit';
ALTER TABLE public.purchase_items ADD COLUMN IF NOT EXISTS free_quantity INTEGER NOT NULL DEFAULT 0;

-- 2. Extend SALES with Credit Collection & Return tracking
ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS paid_amount NUMERIC(12, 2) NOT NULL DEFAULT 0.00;
ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS returned_amount NUMERIC(12, 2) NOT NULL DEFAULT 0.00;
ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS payment_status TEXT NOT NULL DEFAULT 'paid';

-- 3. Expand JOURNAL_ENTRIES reference_type allowed values & reversal flags
ALTER TABLE public.journal_entries ADD COLUMN IF NOT EXISTS is_reversed BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE public.journal_entries ADD COLUMN IF NOT EXISTS reversed_by_id UUID;
DO $$
BEGIN
  ALTER TABLE public.journal_entries DROP CONSTRAINT IF EXISTS journal_entries_reference_type_check;
  ALTER TABLE public.journal_entries
    ADD CONSTRAINT journal_entries_reference_type_check
    CHECK (reference_type IN ('sale', 'purchase', 'manual', 'expense', 'payment', 'reversal', 'return', 'adjustment', 'disposal'));
EXCEPTION WHEN OTHERS THEN
  NULL;
END $$;

-- 4. STORE EXPENSES TABLE (Rent, Cold Chain Electricity, Salaries, Supplies)
CREATE TABLE IF NOT EXISTS public.store_expenses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  expense_date DATE NOT NULL DEFAULT CURRENT_DATE,
  category TEXT NOT NULL,
  account_code TEXT NOT NULL DEFAULT '5090',
  vendor_name TEXT,
  description TEXT NOT NULL,
  amount NUMERIC(12, 2) NOT NULL CHECK (amount >= 0),
  payment_method TEXT NOT NULL DEFAULT 'cash' CHECK (payment_method IN ('cash', 'upi', 'bank')),
  reference_no TEXT,
  created_by UUID REFERENCES public.profiles(id),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_store_expenses_date ON public.store_expenses(expense_date DESC);

ALTER TABLE public.store_expenses ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "store_expenses_read" ON public.store_expenses;
CREATE POLICY "store_expenses_read" ON public.store_expenses
FOR SELECT TO authenticated
USING (public.get_user_role(auth.uid()) IN ('admin', 'accountant'));

DROP POLICY IF EXISTS "store_expenses_write" ON public.store_expenses;
CREATE POLICY "store_expenses_write" ON public.store_expenses
FOR ALL TO authenticated
USING (public.get_user_role(auth.uid()) IN ('admin', 'accountant'))
WITH CHECK (public.get_user_role(auth.uid()) IN ('admin', 'accountant'));

-- 5. Complete Chart of Accounts for Double-Entry Pharmacy ERP
INSERT INTO public.ledger_accounts (account_code, account_name, account_type, description)
VALUES
  ('1020', 'Accounts Receivable (Patient Credit)', 'asset', 'Uncollected POS credit bills from patients'),
  ('4010', 'Sales Returns & Allowances', 'revenue', 'Contra-revenue account for medicine refunds'),
  ('5040', 'Pharmacy Staff Salaries', 'expense', 'Monthly pharmacist and support staff salaries'),
  ('5050', 'Packaging, Labels & Supplies', 'expense', 'Carry bags, thermal printer rolls, and cold packs'),
  ('5060', 'Transport & Distributor Freight', 'expense', 'Delivery and courier charges'),
  ('5070', 'Store Maintenance & Repairs', 'expense', 'AC servicing, shelving, and general upkeep'),
  ('5090', 'Miscellaneous Store Expenses', 'expense', 'Other day-to-day operational expenses')
ON CONFLICT (account_code) DO NOTHING;

-- 6. Enable Realtime on ERP tables if publication exists
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.purchases, public.store_expenses, public.journal_entries;
    EXCEPTION WHEN duplicate_object THEN
      NULL;
    END;
  END IF;
END $$;
