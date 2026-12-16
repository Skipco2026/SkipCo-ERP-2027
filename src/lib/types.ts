export const entityKinds = ['customers', 'products', 'categories', 'invoices', 'quotes', 'statements', 'jobs', 'income', 'expenses', 'kickbacks', 'kickback-statements'] as const;
export type EntityKind = typeof entityKinds[number];
export type View = 'overview' | EntityKind | 'balance' | 'settings';

export interface LineItem {
  id: string;
  productId?: string;
  description: string;
  quantity: number;
  unit: string;
  rate: number;
}

export interface RecordData {
  name?: string;
  contact?: string;
  email?: string;
  phone?: string;
  address?: string;
  categoryId?: string;
  category?: string;
  type?: string;
  unit?: string;
  cost?: number;
  selling?: number;
  vat?: boolean;
  customerId?: string;
  customerName?: string;
  date?: string;
  dueDate?: string;
  site?: string;
  orderNumber?: string;
  status?: string;
  items?: LineItem[];
  notes?: string;
  amount?: number;
  reference?: string;
  expenseType?: string;
  fromDate?: string;
  toDate?: string;
  selectedIds?: string[];
  selectionMode?: 'date-range' | 'individual';
  packing?: string;
  assignedType?: string;
  assignedTo?: string;
  jobNumber?: string;
  collectionName?: string;
  collectionAddress?: string;
  collectionDate?: string;
  collectionSignature?: string;
  disposalName?: string;
  disposalAddress?: string;
  disposalDate?: string;
  disposalMethod?: string;
  disposalSignature?: string;
}

export interface BusinessRecord {
  id: string;
  kind: EntityKind;
  code: string;
  data: RecordData;
  createdAt: string;
  updatedAt: string;
}

export interface CompanySettings {
  legalName: string;
  name: string;
  tagline: string;
  address: string;
  email: string;
  phone: string;
  vatNumber: string;
  registrationNumber: string;
  bankName: string;
  accountNumber: string;
  branchCode: string;
  terms: string;
  logo: string;
  currency: string;
}

export interface WorkspaceData {
  records: BusinessRecord[];
  settings: CompanySettings;
}

export const defaultSettings: CompanySettings = {
  legalName: 'DDW Consolidate (Pty) Ltd t/a SkipCo Solutions',
  name: 'SkipCo Solutions',
  tagline: 'Skip Hire & Waste Removal',
  address: 'Pellissier, Bloemfontein',
  email: 'ddw.trading@outlook.com',
  phone: '062 737 9728',
  vatNumber: '',
  registrationNumber: '',
  bankName: '',
  accountNumber: '',
  branchCode: '',
  terms: 'Payment terms are as agreed with the customer. All prices are in ZAR. Quotations are valid for 30 days from the date of issue.',
  logo: '',
  currency: 'ZAR',
};

export const labels: Record<EntityKind, { title: string; singular: string; description: string; prefix: string }> = {
  customers: { title: 'Customers', singular: 'customer', description: 'Good relationships start with keeping the details in one place.', prefix: 'Cos' },
  products: { title: 'Products & services', singular: 'product', description: 'Your products, services, and pricing. All in one place.', prefix: 'PRD' },
  categories: { title: 'Categories', singular: 'category', description: 'Keep your products and services organised.', prefix: 'CAT' },
  invoices: { title: 'Invoices', singular: 'invoice', description: 'From work well done to payments received.', prefix: 'INV' },
  quotes: { title: 'Quotes', singular: 'quote', description: 'Turn new opportunities into your next job.', prefix: 'QUOTE' },
  statements: { title: 'Invoice statements', singular: 'statement', description: 'A clear picture of every customer account.', prefix: 'STMT' },
  jobs: { title: 'Jobs', singular: 'job', description: 'Keep every collection, delivery, and disposal on track.', prefix: 'JOB' },
  income: { title: 'Income', singular: 'income', description: 'Track the payments coming into your business.', prefix: 'INC' },
  expenses: { title: 'Expenses', singular: 'expense', description: 'Stay on top of the cost of doing business.', prefix: 'EXP' },
  kickbacks: { title: 'Kickbacks', singular: 'kickback', description: 'Manage recycling rebates and customer kickbacks.', prefix: 'KB' },
  'kickback-statements': { title: 'Kickback statements', singular: 'kickback statement', description: 'Bring your customer rebates together in one statement.', prefix: 'KBS' },
};

export function money(value: number): string {
  return 'R ' + (Number.isFinite(value) ? value : 0).toLocaleString('en-ZA', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).replaceAll('\u00a0', ' ');
}
export function shortMoney(value: number): string {
  return 'R ' + (Math.abs(value) >= 1000 ? (value / 1000).toFixed(value % 1000 === 0 ? 0 : 1) + 'k' : value.toFixed(0));
}
export function dateLabel(value?: string, options?: Intl.DateTimeFormatOptions): string {
  if (!value) return '—';
  const date = new Date(value.slice(0, 10) + 'T12:00:00');
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleDateString('en-GB', options || { day: '2-digit', month: 'short', year: 'numeric' });
}
export function today(): string { return new Date().toISOString().slice(0, 10); }
export function subtotal(data: RecordData): number { return Math.round((data.items || []).reduce((sum, item) => sum + item.quantity * item.rate, 0) * 100) / 100; }
export function recordTotal(record: Pick<BusinessRecord, 'kind' | 'data'>): number {
  if (record.kind === 'income' || record.kind === 'expenses') return record.data.amount || 0;
  const base = subtotal(record.data);
  return Math.round(base * (record.data.vat ? 1.15 : 1) * 100) / 100;
}
export function customerName(record: BusinessRecord, records: BusinessRecord[]): string {
  return records.find(r => r.id === record.data.customerId)?.data.name || record.data.customerName || '—';
}
export function statementRecords(record: BusinessRecord, records: BusinessRecord[]): BusinessRecord[] {
  const kind = record.kind === 'kickback-statements' ? 'kickbacks' : 'invoices';
  const individual = record.data.selectionMode === 'individual' || (!record.data.selectionMode && Boolean(record.data.selectedIds?.length));
  return records.filter(r => r.kind === kind && r.data.customerId === record.data.customerId && (individual ? Boolean(record.data.selectedIds?.includes(r.id)) : (!record.data.fromDate || (r.data.date || '') >= record.data.fromDate) && (!record.data.toDate || (r.data.date || '') <= record.data.toDate))).sort((a, b) => (a.data.date || '').localeCompare(b.data.date || ''));
}
export function initials(name: string): string { return name.split(/\s+/).filter(Boolean).slice(0, 2).map(p => p[0]).join('').toUpperCase(); }
