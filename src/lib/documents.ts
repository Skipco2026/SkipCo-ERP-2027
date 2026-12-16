import { BusinessRecord, customerName, dateLabel, money, recordTotal, statementRecords, subtotal, today, WorkspaceData } from './types';

export interface CertificateSignoff {
  date: string;
  site: string;
  name: string;
  signature: string;
}
export interface DisposalCertificate {
  jobNumber: string;
  orderNumber: string;
  customer: string;
  assignedTo: string;
  packing: string;
  quantityVolume: string;
  materials: string[];
  collection: CertificateSignoff;
  disposal: CertificateSignoff & { method: string };
}
export interface DocumentModel {
  title: string;
  filename: string;
  code: string;
  meta: { label: string; value: string }[];
  party: { label: string; name: string; lines: string };
  fromLabel: string;
  details: { label: string; value: string }[];
  columns: string[];
  rows: string[][];
  totals: { label: string; value: string; grand?: boolean }[];
  notes: string;
  terms: string;
  certificate?: DisposalCertificate;
}
const clean = (values: (string | undefined)[]) => values.filter(Boolean).join('\n');
export const disposalDeclaration = 'This is to certify that all materials received for waste disposal were processed and disposed of in accordance with the disposal method mentioned below. We further confirm that all reasonable precautions and controls were implemented throughout handling, transportation, and the disposal process to prevent any unauthorized access, loss, or compromise of the materials while under our custody, from collection through to final disposal.';

export function buildDocument(record: BusinessRecord, workspace: WorkspaceData): DocumentModel {
  const { data, kind } = record;
  const company = workspace.settings;
  const customer = workspace.records.find(r => r.id === data.customerId);
  const model: DocumentModel = {
    title: kind === 'invoices' ? data.vat ? 'TAX INVOICE' : 'INVOICE' : kind === 'quotes' ? 'QUOTATION' : kind === 'jobs' ? 'Certificate of Disposal' : kind === 'statements' ? 'CUSTOMER\nSTATEMENT' : kind === 'kickback-statements' ? 'KICKBACK\nSTATEMENT' : 'KICKBACK\nREPORT',
    filename: `SkipCo-${record.code}.pdf`, code: record.code,
    meta: [{ label: kind === 'jobs' ? 'Job number' : kind === 'quotes' ? 'Quote number' : kind === 'invoices' ? 'Invoice number' : 'Reference', value: record.code }, { label: kind === 'quotes' ? 'Quote date' : kind === 'invoices' ? 'Invoice date' : 'Date', value: dateLabel(data.date) }],
    party: { label: kind === 'quotes' ? 'Quote to' : kind === 'statements' || kind === 'kickback-statements' ? 'Statement for' : kind === 'invoices' ? 'Invoice to' : 'Customer', name: customerName(record, workspace.records), lines: clean([customer?.data.contact, customer?.data.phone, customer?.data.email, customer?.data.address]) },
    fromLabel: kind === 'quotes' ? 'Quote from' : kind === 'invoices' ? 'Invoice from' : 'Service provider',
    details: [], columns: [], rows: [], totals: [], notes: data.notes || '', terms: company.terms,
  };
  if (data.dueDate && ['invoices', 'quotes'].includes(kind)) model.meta.push({ label: kind === 'quotes' ? 'Valid until' : 'Due date', value: dateLabel(data.dueDate) });
  if (data.site) model.details.push({ label: 'Site', value: data.site });
  if (data.orderNumber && kind !== 'quotes') model.details.push({ label: 'Order number', value: data.orderNumber });
  if (kind === 'jobs') {
    if (data.orderNumber) model.meta.push({ label: 'Order number', value: data.orderNumber });
    const quantityByUnit = new Map<string, number>();
    for (const item of data.items || []) quantityByUnit.set(item.unit, (quantityByUnit.get(item.unit) || 0) + item.quantity);
    model.columns = ['#', 'Description / material', 'Qty / volume / weight', 'Unit'];
    model.rows = (data.items || []).map((item, i) => [String(i + 1), item.description, String(item.quantity), item.unit]);
    model.certificate = {
      jobNumber: record.code,
      orderNumber: data.orderNumber || '',
      customer: customerName(record, workspace.records),
      assignedTo: clean([data.assignedTo, data.assignedType]),
      packing: data.packing || '',
      quantityVolume: [...quantityByUnit].map(([unit, quantity]) => `${Number(quantity.toFixed(3)).toLocaleString('en-ZA')} ${unit}`).join(' / '),
      materials: (data.items || []).map(item => `${item.description} — ${item.quantity} ${item.unit}`),
      collection: { date: dateLabel(data.collectionDate || data.date, { day: '2-digit', month: '2-digit', year: 'numeric' }), site: data.collectionAddress || data.site || '', name: data.collectionName || '', signature: data.collectionSignature || '' },
      disposal: { date: dateLabel(data.disposalDate || data.date, { day: '2-digit', month: '2-digit', year: 'numeric' }), site: data.disposalAddress || '', method: data.disposalMethod || '', name: data.disposalName || '', signature: data.disposalSignature || '' },
    };
    model.terms = disposalDeclaration;
    return model;
  }
  if (kind === 'statements' || kind === 'kickback-statements') {
    const matches = statementRecords(record, workspace.records);
    model.meta.push({ label: 'From date', value: dateLabel(data.fromDate) }, { label: 'To date', value: dateLabel(data.toDate) });
    model.details = [{ label: 'Statement period', value: `${dateLabel(data.fromDate)} — ${dateLabel(data.toDate)}` }, { label: kind === 'statements' ? 'Invoices included' : 'Kickbacks included', value: String(matches.length) }];
    if (kind === 'statements') { model.columns = ['Transaction', 'Date', 'Type', 'Amount']; model.rows = matches.map(r => [r.code, dateLabel(r.data.date), 'Invoice', money(recordTotal(r))]); }
    else { model.columns = ['#', 'Reference', 'Date', 'Site', 'Description', 'Amount']; model.rows = matches.map((r, i) => [String(i + 1), r.code, dateLabel(r.data.date), r.data.site || '—', (r.data.items || []).map(item => item.description).join(', '), money(recordTotal(r))]); }
    model.totals = [{ label: kind === 'statements' ? 'TOTAL INVOICED' : 'TOTAL KICKBACKS', value: money(matches.reduce((sum, r) => sum + recordTotal(r), 0)), grand: true }];
    const individuallySelected = data.selectionMode === 'individual' || Boolean(data.selectedIds?.length);
    model.notes ||= kind === 'statements' ? individuallySelected ? 'This statement contains only the individually selected invoices listed above. For payment queries, please contact us using the details above.' : 'This statement lists invoices issued during the selected period. For payment queries, please contact us using the details above.' : 'A consolidated record of the customer kickbacks listed above. Amounts include VAT where applied on each original kickback.';
    return model;
  }
  if (kind === 'kickbacks' && data.jobNumber) model.details.push({ label: 'Job number', value: data.jobNumber });
  model.columns = ['#', 'Description', kind === 'kickbacks' ? 'Weight (kg)' : 'Qty', kind === 'kickbacks' ? 'Rate / kg' : 'Unit price', 'Total'];
  model.rows = (data.items || []).map((item, i) => [String(i + 1), item.description, String(item.quantity), money(item.rate), money(item.quantity * item.rate)]);
  model.totals = [{ label: 'Subtotal', value: money(subtotal(data)) }, { label: data.vat ? 'VAT (15%)' : 'VAT (not applied)', value: money(data.vat ? Math.round(subtotal(data) * 15) / 100 : 0) }, { label: 'TOTAL', value: money(recordTotal(record)), grand: true }];
  if (company.bankName && kind === 'invoices') model.notes = clean([model.notes, `Bank: ${company.bankName}`, company.accountNumber ? `Account: ${company.accountNumber}` : '', company.branchCode ? `Branch: ${company.branchCode}` : '']);
  return model;
}

export function balanceRows(month: string, workspace: WorkspaceData) {
  let running = 0;
  return workspace.records.filter(r => ['income', 'expenses'].includes(r.kind) && r.data.date?.startsWith(month)).sort((a, b) => (a.data.date || '').localeCompare(b.data.date || '') || a.kind.localeCompare(b.kind)).map(r => { running = Math.round((running + (r.kind === 'income' ? 1 : -1) * (r.data.amount || 0)) * 100) / 100; return { record: r, balance: running }; });
}
export function buildBalanceDocument(month: string, workspace: WorkspaceData): DocumentModel {
  const label = new Date(month + '-01T12:00:00').toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
  const rows = balanceRows(month, workspace);
  const total = (kind: string) => rows.filter(r => r.record.kind === kind).reduce((s, r) => s + (r.record.data.amount || 0), 0);
  return {
    title: 'FINANCIAL\nBALANCE', filename: `SkipCo-Financial-Balance-${month}.pdf`, code: `BAL-${month}`,
    meta: [{ label: 'Period', value: label }, { label: 'Report date', value: dateLabel(today()) }], fromLabel: 'Prepared for',
    party: { label: 'Statement period', name: label, lines: 'Cash-basis financial summary\nCurrency: South African Rand (ZAR)' }, details: [],
    columns: ['Date', 'Reference', 'Type', 'Income', 'Expenses', 'Balance'],
    rows: rows.map(({ record: r, balance }) => [dateLabel(r.data.date), r.data.reference || r.code, r.kind === 'income' ? 'Income' : 'Expense', r.kind === 'income' ? money(r.data.amount || 0) : '—', r.kind === 'expenses' ? money(r.data.amount || 0) : '—', money(balance)]),
    totals: [{ label: 'Total income', value: money(total('income')) }, { label: 'Total expenses', value: money(total('expenses')) }, { label: 'NET BALANCE', value: money(total('income') - total('expenses')), grand: true }],
    notes: 'Income reflects actual payments recorded. Unpaid invoices, quotations, and non-cash transactions are not included in this cash-basis report.', terms: `${rows.length} transactions recorded for ${label}. This report is generated from the income and expense entries in your workspace.`,
  };
}
