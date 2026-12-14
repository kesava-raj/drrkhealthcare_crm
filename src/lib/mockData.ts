import { Medicine, Batch, Supplier, Profile, AuditLogEntry, StockMovement, RegisterLedgerEntry, RegisterMedicineTotal } from '@/types/database';
import stockRegisterData from './stockRegisterData.json';

export const INITIAL_SUPPLIERS: Supplier[] = [
  {
    id: '11111111-1111-1111-1111-111111111111',
    name: 'Sun Pharma Distributors',
    contact_person: 'Ramesh Kumar',
    phone: '+91 98765 43210',
    email: 'orders@sunpharma-dist.com',
    gstin: '33AAACS1234A1Z1',
    address: '12 Industrial Estate, Guindy, Chennai',
    dl_number: 'DL-20B-112233',
    is_active: true,
    created_at: new Date().toISOString(),
  },
  {
    id: '22222222-2222-2222-2222-222222222222',
    name: 'Cipla Medline Agencies',
    contact_person: 'Suresh Reddy',
    phone: '+91 98450 11223',
    email: 'contact@medlineagencies.in',
    gstin: '33AACCC5678B2Z4',
    address: '45 North Usman Road, T. Nagar, Chennai',
    dl_number: 'DL-20B-445566',
    is_active: true,
    created_at: new Date().toISOString(),
  },
  {
    id: '33333333-3333-3333-3333-333333333333',
    name: 'Apollo Pharma Logistics',
    contact_person: 'Kavitha Mohan',
    phone: '+91 94440 99887',
    email: 'supply@apollopharma.com',
    gstin: '33AABCA9012C1Z8',
    address: '88 Poonamallee High Road, Chennai',
    dl_number: 'DL-21B-778899',
    is_active: true,
    created_at: new Date().toISOString(),
  },
  {
    id: '44444444-4444-4444-4444-444444444444',
    name: 'Torrent Pharma Wholesalers',
    contact_person: 'Anand Verma',
    phone: '+91 97890 55443',
    email: 'orders@torrentwholesale.com',
    gstin: '33AAACT3456D1Z2',
    address: '102 Mount Road, Anna Salai, Chennai',
    dl_number: 'DL-20B-990011',
    is_active: true,
    created_at: new Date().toISOString(),
  },
];

export const INITIAL_TEST_PROFILES: Profile[] = [
  {
    id: 'admin-user-001',
    email: 'admin@pharmacy.com',
    full_name: 'Dr. R. Rajesh (Admin)',
    role: 'admin',
    phone: '+91 98000 11111',
    is_active: true,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  },
  {
    id: 'pharmacist-user-002',
    email: 'pharmacist@pharmacy.com',
    full_name: 'S. Priya (Chief Pharmacist)',
    role: 'pharmacist',
    phone: '+91 98000 22222',
    is_active: true,
    created_at: '2026-01-02T00:00:00Z',
    updated_at: '2026-01-02T00:00:00Z',
  },
  {
    id: 'accountant-user-003',
    email: 'accountant@pharmacy.com',
    full_name: 'M. Venkatesh (Accountant)',
    role: 'accountant',
    phone: '+91 98000 33333',
    is_active: true,
    created_at: '2026-01-03T00:00:00Z',
    updated_at: '2026-01-03T00:00:00Z',
  },
];

export const INITIAL_MEDICINES: Medicine[] = stockRegisterData.medicines as Medicine[];

export const INITIAL_BATCHES: Batch[] = stockRegisterData.batches as Batch[];

export const INITIAL_STOCK_MOVEMENTS: StockMovement[] =
  stockRegisterData.stockMovements as StockMovement[];

export const INITIAL_REGISTER_LEDGER: RegisterLedgerEntry[] =
  (stockRegisterData.registerEntries || []) as RegisterLedgerEntry[];

export const INITIAL_REGISTER_TOTALS: RegisterMedicineTotal[] =
  (stockRegisterData.registerTotals || []) as RegisterMedicineTotal[];

export const INITIAL_AUDIT_LOGS: AuditLogEntry[] = [
  {
    id: 'aud-001',
    table_name: 'medicines',
    record_id: INITIAL_MEDICINES[0]?.id || 'stock-register',
    action: 'INSERT',
    new_data: {
      source: 'reference/STOCK REGISTER (1).xlsx',
      imported_items: INITIAL_MEDICINES.length,
    },
    changed_by_name: 'Stock Register Import',
    changed_at: new Date().toISOString(),
  },
];
