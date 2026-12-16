import { db } from '@/db';
import { businessRecords, codeCounters, companySettings } from '@/db/schema';
import { and, eq, inArray, like, sql } from 'drizzle-orm';
import { randomInt, randomUUID } from 'node:crypto';
import { z } from 'zod';
import { BusinessRecord, CompanySettings, defaultSettings, EntityKind, entityKinds, labels, RecordData, WorkspaceData } from './types';
import { makeSampleRecords } from './seed';

export class InputError extends Error {}
let initialized: Promise<void> | undefined;
export async function ensureWorkspace() {
  if (!initialized) initialized = db.transaction(async tx => {
    await tx.execute(sql`select pg_advisory_xact_lock(8210147)`);
    const [settings] = await tx.select().from(companySettings).where(eq(companySettings.id, 'main'));
    if (settings) return;
    await tx.insert(companySettings).values({ id: 'main', data: defaultSettings });
    const sample = makeSampleRecords();
    await tx.insert(businessRecords).values(sample.map(r => ({ ...r, createdAt: new Date(r.createdAt), updatedAt: new Date(r.updatedAt) })));
    await tx.insert(codeCounters).values([{ kind: 'customers', value: 8 }, { kind: 'products', value: 8 }, { kind: 'categories', value: 4 }]);
  }).catch(error => { initialized = undefined; throw error; });
  return initialized;
}

const asRecord = (r: typeof businessRecords.$inferSelect): BusinessRecord => ({ ...r, createdAt: r.createdAt.toISOString(), updatedAt: r.updatedAt.toISOString() });
export async function getWorkspace(): Promise<WorkspaceData> {
  await ensureWorkspace();
  const [records, settings] = await Promise.all([db.select().from(businessRecords), db.select().from(companySettings).where(eq(companySettings.id, 'main'))]);
  return { records: records.map(asRecord), settings: settings[0]?.data || defaultSettings };
}

const text = z.string().max(5000).optional();
const date = z.string().refine(v => !v || (/^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v), 'Enter a valid date.').optional();
const amount = z.number().finite().min(0).max(999999999).optional();
const image = z.string().max(600000).refine(v => !v || /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(v), 'Use a valid signature image.').optional();
const dataSchema = z.object({
  name: text, contact: text, email: z.string().max(320).refine(v => !v || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), 'Enter a valid email address.').optional(), phone: text, address: text,
  categoryId: text, category: text, type: text, unit: text, cost: amount, selling: amount, vat: z.boolean().optional(),
  customerId: text, customerName: text, date, dueDate: date, site: text, orderNumber: text, status: text,
  items: z.array(z.object({ id: z.string().max(200), productId: z.string().max(200).optional(), description: z.string().trim().min(1, 'Each item needs a description.').max(1000), quantity: z.number().finite().positive('Quantity must be greater than zero.').max(99999999), unit: z.string().max(60), rate: z.number().finite().min(0).max(99999999) })).max(100).optional(),
  notes: text, amount, reference: text, expenseType: text, fromDate: date, toDate: date,
  selectedIds: z.array(z.string()).max(1000).optional(), selectionMode: z.enum(['date-range', 'individual']).optional(),
  packing: text, assignedType: text, assignedTo: text, jobNumber: text,
  collectionName: text, collectionAddress: text, collectionDate: date, collectionSignature: image,
  disposalName: text, disposalAddress: text, disposalDate: date, disposalMethod: text, disposalSignature: image,
});

function validate(kind: EntityKind, input: unknown): RecordData {
  const parsed = dataSchema.safeParse(input);
  if (!parsed.success) throw new InputError(parsed.error.issues[0].message);
  const data = parsed.data;
  const require = (key: keyof RecordData, label: string) => { if (data[key] === undefined || data[key] === '' || (typeof data[key] === 'string' && !(data[key] as string).trim())) throw new InputError(`${label} is required.`); };
  if (['customers', 'products', 'categories'].includes(kind)) require('name', 'Name');
  if (kind === 'customers') { require('contact', 'Contact person'); require('email', 'Email'); require('phone', 'Phone'); require('address', 'Address'); }
  if (kind === 'products') { require('unit', 'Unit'); require('selling', 'Selling price'); require('cost', 'Cost'); if (!['Product', 'Service'].includes(data.type || '')) throw new InputError('Choose Product or Service.'); }
  if (['invoices', 'quotes', 'jobs', 'income', 'kickbacks', 'statements', 'kickback-statements'].includes(kind)) require('customerId', 'Customer');
  if (!['customers', 'products', 'categories'].includes(kind)) require('date', 'Date');
  if (['invoices', 'quotes', 'jobs', 'kickbacks'].includes(kind) && !data.items?.length) throw new InputError('Add at least one item.');
  if (['invoices', 'quotes', 'jobs', 'kickbacks'].includes(kind)) require('site', 'Site');
  if (kind === 'jobs') { require('assignedTo', 'Assigned person'); require('packing', 'Packing'); if (!['Employee', 'Contractor'].includes(data.assignedType || '')) throw new InputError('Choose an employee or contractor.'); }
  if (['income', 'expenses'].includes(kind)) { require('reference', 'Reference'); if (!data.amount || data.amount <= 0) throw new InputError('Amount must be greater than zero.'); }
  if (kind === 'income' && !['Paid', 'Partial payment'].includes(data.status || '')) throw new InputError('Choose a valid payment status.');
  if (kind === 'expenses') require('expenseType', 'Expense type');
  if (['statements', 'kickback-statements'].includes(kind)) {
    const individual = data.selectionMode === 'individual' || (data.selectionMode !== 'date-range' && Boolean(data.selectedIds?.length));
    if (individual) {
      if (!data.selectedIds?.length) throw new InputError(`Select at least one ${kind === 'statements' ? 'invoice' : 'kickback'} for this statement.`);
      data.selectionMode = 'individual';
    } else {
      require('fromDate', 'From date'); require('toDate', 'To date');
      if (data.fromDate! > data.toDate!) throw new InputError('The end date must be after the start date.');
      data.selectionMode = 'date-range'; data.selectedIds = [];
    }
  }
  if (data.dueDate && data.date && data.dueDate < data.date) throw new InputError('The due or valid-until date cannot be before the document date.');
  return data;
}

export async function saveRecord(kindInput: string, input: unknown, id?: string): Promise<BusinessRecord> {
  if (!entityKinds.includes(kindInput as EntityKind)) throw new InputError('Unknown record type.');
  const kind = kindInput as EntityKind;
  const data = validate(kind, input);
  await ensureWorkspace();
  return db.transaction(async tx => {
    const [existing] = id ? await tx.select().from(businessRecords).where(and(eq(businessRecords.id, id), eq(businessRecords.kind, kind))) : [];
    if (id && !existing) throw new InputError('This record no longer exists. Refresh and try again.');
    if (data.customerId) {
      const [customer] = await tx.select().from(businessRecords).where(and(eq(businessRecords.id, data.customerId), eq(businessRecords.kind, 'customers')));
      if (!customer && existing?.data.customerId !== data.customerId) throw new InputError('Select an existing customer.');
      data.customerName = customer?.data.name || existing?.data.customerName;
    }
    if (['statements', 'kickback-statements'].includes(kind) && data.selectionMode === 'individual') {
      const selectedIds = [...new Set(data.selectedIds || [])];
      const sourceKind = kind === 'statements' ? 'invoices' : 'kickbacks';
      const selected = await tx.select().from(businessRecords).where(and(eq(businessRecords.kind, sourceKind), inArray(businessRecords.id, selectedIds)));
      if (selected.length !== selectedIds.length || selected.some(r => r.data.customerId !== data.customerId)) throw new InputError(`Select existing ${sourceKind} belonging to the same customer.`);
      const dates = selected.map(r => r.data.date || '').sort();
      data.selectedIds = selectedIds; data.fromDate = dates[0]; data.toDate = dates[dates.length - 1];
    }
    if (kind === 'products' && data.categoryId) {
      const [category] = await tx.select().from(businessRecords).where(and(eq(businessRecords.id, data.categoryId), eq(businessRecords.kind, 'categories')));
      if (!category) throw new InputError('This category no longer exists.');
      data.category = category.data.name;
    }
    if (kind === 'jobs') {
      data.collectionAddress ||= data.site;
      data.collectionDate ||= data.date;
      data.disposalDate ||= data.date;
    }
    if (existing) {
      const [result] = await tx.update(businessRecords).set({ data, updatedAt: new Date() }).where(eq(businessRecords.id, existing.id)).returning();
      return asRecord(result);
    }
    const sequential = ['customers', 'products', 'categories'].includes(kind);
    let code = '';
    if (sequential) {
      const [counter] = await tx.insert(codeCounters).values({ kind, value: 1 }).onConflictDoUpdate({ target: codeCounters.kind, set: { value: sql`${codeCounters.value} + 1` } }).returning();
      code = `${labels[kind].prefix}-${String(counter.value).padStart(3, '0')}`;
    }
    for (let attempt = 0; attempt < 12; attempt++) {
      if (!sequential) code = `${labels[kind].prefix}-${String(randomInt(0, 1000000)).padStart(6, '0')}`;
      const [result] = await tx.insert(businessRecords).values({ id: randomUUID(), kind, code, data }).onConflictDoNothing().returning();
      if (result) return asRecord(result);
    }
    throw new Error('Could not generate a unique record number. Please try again.');
  });
}

export async function deleteRecord(id: string) {
  await ensureWorkspace();
  await db.transaction(async tx => {
    const [record] = await tx.select().from(businessRecords).where(eq(businessRecords.id, id));
    if (!record) throw new InputError('Record not found.');
    if (record.kind === 'categories') {
      const products = await tx.select().from(businessRecords).where(eq(businessRecords.kind, 'products'));
      for (const product of products.filter(p => p.data.categoryId === id)) await tx.update(businessRecords).set({ data: { ...product.data, categoryId: '', category: 'Uncategorised' }, updatedAt: new Date() }).where(eq(businessRecords.id, product.id));
    }
    await tx.delete(businessRecords).where(eq(businessRecords.id, id));
  });
}

export async function updateSettings(input: unknown) {
  const schema = z.object({
    legalName: z.string().trim().min(1).max(300), name: z.string().trim().min(1).max(150), tagline: z.string().max(300), address: z.string().max(2000), email: z.string().email(), phone: z.string().max(60), vatNumber: z.string().max(100), registrationNumber: z.string().max(100), bankName: z.string().max(100), accountNumber: z.string().max(100), branchCode: z.string().max(100), terms: z.string().max(5000), currency: z.literal('ZAR'), logo: z.string().max(3000000).refine(v => !v || /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(v), 'Upload a PNG, JPEG, or WebP logo.'),
  });
  const result = schema.safeParse(input);
  if (!result.success) throw new InputError(result.error.issues[0].message);
  await ensureWorkspace();
  await db.update(companySettings).set({ data: result.data as CompanySettings }).where(eq(companySettings.id, 'main'));
  return result.data;
}

export async function clearSampleData() {
  await ensureWorkspace();
  await db.delete(businessRecords).where(like(businessRecords.id, 'seed-%'));
}
