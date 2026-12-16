import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium, expect } from '@playwright/test';

const base = process.env.TEST_BASE_URL || 'http://localhost:3000';
const created = new Set();
const now = new Date().toISOString().slice(0, 10);
let originalSettings;
let browser;
const cash = value => 'R ' + value.toLocaleString('en-ZA', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).replaceAll('\u00a0', ' ');
async function readyPdf(page) {
  await expect(page.locator('.pdf-pages')).toBeVisible({ timeout: 30000 });
  await expect(page.locator('.pdf-page-text').first()).not.toHaveText('', { timeout: 30000 });
  await expect(page.getByRole('button', { name: 'Print', exact: true })).toHaveCount(1);
  await expect(page.getByRole('button', { name: /Download PDF/i })).toHaveCount(0);
}

async function api(method, path, body, status = 200) {
  const response = await fetch(base + path, { method, headers: body ? { 'Content-Type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined });
  const result = await response.json();
  assert.equal(response.status, status, `${method} ${path}: ${JSON.stringify(result)}`);
  if (method === 'POST' && result.record) created.add(result.record.id);
  return result;
}
async function create(kind, data) { return (await api('POST', '/api/records', { kind, data }, 201)).record; }
async function cleanup() { for (const id of [...created].reverse()) { await fetch(base + '/api/records/' + id, { method: 'DELETE' }).catch(() => {}); } created.clear(); }

try {
  const workspace = await api('GET', '/api/workspace');
  originalSettings = workspace.settings;
  assert.ok(workspace.settings.name);
  assert.ok(workspace.records.length >= 1);
  const customer = await create('customers', { name: 'API Test Customer', contact: 'Test Contact', email: 'test@example.com', phone: '051 555 0199', address: '12 Test Street, Bloemfontein', status: 'Active' });
  assert.match(customer.code, /^Cos-\d{3,}$/);
  const edited = (await api('PUT', '/api/records/' + customer.id, { kind: 'customers', data: { ...customer.data, contact: 'Updated Test Contact' } })).record;
  assert.equal(edited.data.contact, 'Updated Test Contact');
  const category = await create('categories', { name: 'API Test Category' });
  const product = await create('products', { name: 'API Test Service', type: 'Service', categoryId: category.id, unit: 'Load', cost: 100, selling: 250, vat: true });
  assert.match(product.code, /^PRD-\d{3,}$/);
  assert.equal(product.data.category, category.data.name);
  const items = [{ id: 'test-line', productId: product.id, description: product.data.name, quantity: 2, unit: 'Load', rate: 250 }];
  const common = { customerId: customer.id, date: now, site: 'Test Site', items, vat: true, status: 'Pending' };
  const invoice = await create('invoices', { ...common, orderNumber: 'TEST-PO' });
  assert.match(invoice.code, /^INV-\d{6}$/);
  assert.equal(invoice.data.customerName, customer.data.name);
  const invoice2 = await create('invoices', common);
  assert.notEqual(invoice.code, invoice2.code);
  const quote = await create('quotes', { ...common, status: 'Draft' }); assert.match(quote.code, /^QUOTE-\d{6}$/);
  const job = await create('jobs', { ...common, status: 'Scheduled', packing: 'Bagged', assignedType: 'Employee', assignedTo: 'Test Driver', disposalAddress: 'Test Landfill' });
  assert.match(job.code, /^JOB-\d{6}$/); assert.equal(job.data.collectionAddress, 'Test Site');
  const kickback = await create('kickbacks', { ...common, status: 'Approved', items: [{ id: 'kb-1', description: 'Test cardboard', quantity: 60, rate: 0.35, unit: 'Kg' }] }); assert.match(kickback.code, /^KB-\d{6}$/);
  await create('statements', { customerId: customer.id, date: now, fromDate: now.slice(0, 7) + '-01', toDate: now });
  await create('kickback-statements', { customerId: customer.id, date: now, fromDate: now, toDate: now, selectedIds: [kickback.id] });
  await create('income', { customerId: customer.id, date: now, reference: 'API test receipt', amount: 575, status: 'Paid' });
  await create('expenses', { date: now, reference: 'API test cost', expenseType: 'Maintenance', amount: 50 });
  await api('POST', '/api/records', { kind: 'income', data: { customerId: customer.id, date: now, reference: 'Invalid', amount: -5, status: 'Paid' } }, 400);
  await api('POST', '/api/records', { kind: 'invoices', data: { ...common, date: '2026-02-31' } }, 400);
  await api('POST', '/api/records', { kind: 'statements', data: { customerId: customer.id, date: now, fromDate: '2026-12-31', toDate: '2026-01-01' } }, 400);
  await api('DELETE', '/api/records/' + category.id);
  const afterDelete = await api('GET', '/api/workspace');
  assert.equal(afterDelete.records.find(r => r.id === product.id).data.category, 'Uncategorised');
  assert.equal(afterDelete.records.find(r => r.id === product.id).data.categoryId, '');
  await cleanup();
  console.log('PASS: all module CRUD, generated codes, snapshots, category deletion, and server validation.');

  await mkdir('artifacts', { recursive: true });
  browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1080 }, deviceScaleFactor: 1 });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('response', async response => {
    if (response.url().includes('/api/records') && response.request().method() === 'POST' && response.status() === 201) {
      const result = await response.json().catch(() => ({})); if (result.record) created.add(result.record.id);
    }
  });
  await page.goto(base, { waitUntil: 'networkidle' });
  await page.evaluate(async () => { await document.fonts.ready; });
  await expect(page.getByRole('heading', { name: /Business overview/ })).toBeVisible();
  await expect(page.locator('.metric-amount').first()).toContainText(cash(workspace.records.filter(r => r.kind === 'income' && r.data.date?.startsWith(now.slice(0, 7))).reduce((sum, r) => sum + (r.data.amount || 0), 0)));
  await page.screenshot({ path: 'artifacts/dashboard-desktop.png', fullPage: true });
  console.log('PASS: dashboard renders live metrics and charts.');

  await page.getByRole('link', { name: 'Customers', exact: true }).click();
  await page.getByRole('button', { name: 'Add customer', exact: true }).click();
  await page.getByLabel('Company name', { exact: false }).fill('UI Workflow Customer');
  await page.getByLabel('Contact person', { exact: false }).fill('Workflow Tester');
  await page.getByLabel('Email address', { exact: false }).fill('workflow@example.com');
  await page.getByLabel('Phone number', { exact: false }).fill('051 555 0111');
  await page.getByLabel(/^Address/).fill('1 Test Road, Bloemfontein');
  await page.getByRole('dialog').getByRole('button', { name: 'Add customer', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByLabel('Search customers', { exact: true }).fill('UI Workflow');
  await expect(page.getByText('UI Workflow Customer', { exact: true })).toBeVisible();
  const current = await api('GET', '/api/workspace');
  const uiCustomer = current.records.find(r => r.data.name === 'UI Workflow Customer'); assert.ok(uiCustomer);
  await page.getByRole('button', { name: `Edit ${uiCustomer.code}`, exact: true }).click();
  await page.getByLabel('Contact person', { exact: false }).fill('Workflow Tester Updated');
  await page.getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByText('Workflow Tester Updated', { exact: true })).toBeVisible();
  console.log('PASS: customer creation, editing, and searching in the browser.');

  await page.getByRole('link', { name: 'Products & services', exact: true }).click();
  await page.getByRole('button', { name: 'Add product', exact: true }).click();
  await page.getByLabel('Product or service name').fill('UI Recycled Material');
  await page.getByLabel('Type', { exact: false }).selectOption('Product');
  await page.getByLabel('Unit', { exact: false }).selectOption('Kg');
  await page.getByLabel('Cost price (R)').fill('1.25');
  await page.getByLabel('Selling price (R)').fill('2.50');
  await page.getByRole('button', { name: 'Choose a category', exact: true }).click();
  await page.getByRole('button', { name: 'Add category', exact: true }).click();
  await page.getByPlaceholder('New category name').fill('UI Materials');
  await page.getByRole('button', { name: 'Save category', exact: true }).click();
  await expect(page.getByRole('button', { name: 'UI Materials', exact: true })).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: 'Add product', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const withProduct = await api('GET', '/api/workspace');
  const uiProduct = withProduct.records.find(r => r.data.name === 'UI Recycled Material'); assert.ok(uiProduct);
  console.log('PASS: product pricing and inline category creation.');

  await page.getByRole('link', { name: /^Invoices/ }).click();
  await page.getByRole('button', { name: 'Create invoice', exact: true }).click();
  await page.getByLabel('Customer', { exact: false }).selectOption(uiCustomer.id);
  await page.getByLabel('Site / collection address').fill('UI Collection Yard');
  await page.getByLabel('Order number', { exact: false }).fill('UI-PO-123');
  await page.getByLabel('Item 1 product', { exact: true }).selectOption(uiProduct.id);
  await page.getByLabel('Item 1 quantity', { exact: true }).fill('4');
  await expect(page.locator('.grand-total')).toContainText(/11[.,]50/);
  await page.getByRole('switch', { name: 'Apply 15% VAT' }).click();
  await expect(page.locator('.grand-total')).toContainText(/10[.,]00/);
  await page.getByRole('switch', { name: 'Apply 15% VAT' }).click();
  await page.getByRole('button', { name: 'Save & preview', exact: true }).click();
  await readyPdf(page);
  await expect(page.getByRole('heading', { name: 'Document preview', exact: true })).toBeVisible();
  await expect(page.locator('.pdf-document-title')).toHaveText('TAX INVOICE');
  await expect(page.locator('.pdf-page-text').first()).toContainText('UI Recycled Material');
  await page.screenshot({ path: 'artifacts/invoice-preview.png', fullPage: true });
  const encodedPdf = await page.evaluate(async () => {
    const blob = await (await fetch(document.querySelector('iframe[title="Print-ready PDF"]').src)).blob();
    return await new Promise(resolve => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result).split(',')[1]); reader.readAsDataURL(blob); });
  });
  const pdfBytes = Buffer.from(encodedPdf, 'base64');
  assert.equal(pdfBytes.subarray(0, 4).toString(), '%PDF');
  await writeFile('artifacts/invoice-test.pdf', pdfBytes);
  await page.getByRole('button', { name: 'Close dialog', exact: true }).click();
  console.log('PASS: invoice calculations, VAT switch, exact PDF preview, and print-only controls.');

  await page.getByRole('link', { name: /^Jobs/ }).click();
  await page.getByRole('button', { name: 'Add job', exact: true }).click();
  await page.getByLabel('Customer', { exact: false }).selectOption(uiCustomer.id);
  await page.getByLabel('Site / collection address').fill('UI Job Collection');
  await page.getByLabel('Order number', { exact: false }).fill('UI-JOB-PO');
  await page.getByLabel('Packing', { exact: false }).fill('Bagged materials');
  await page.getByLabel('Employee name').fill('UI Driver');
  await page.getByLabel('Item 1 product', { exact: true }).selectOption(uiProduct.id);
  await page.getByLabel('Item 1 quantity', { exact: true }).fill('60');
  await page.getByRole('button', { name: 'Disposal certificate', exact: true }).click();
  await page.getByLabel('Collection address', { exact: true }).fill('UI Yard, Bloemfontein');
  await page.getByLabel('Collected by / sign-off name').fill('Collection Signer');
  await page.getByLabel('Disposal facility / drop-off point').fill('UI Recycling Facility');
  await page.getByLabel('Received by / sign-off name').fill('Disposal Signer');
  const canvas = page.locator('canvas').first(); await canvas.scrollIntoViewIfNeeded();
  const box = await canvas.boundingBox();
  await page.mouse.move(box.x + 20, box.y + 35); await page.mouse.down(); await page.mouse.move(box.x + 80, box.y + 15, { steps: 6 }); await page.mouse.move(box.x + 150, box.y + 50, { steps: 6 }); await page.mouse.up();
  await page.getByRole('button', { name: 'Save & preview', exact: true }).click();
  await readyPdf(page);
  await expect(page.locator('.pdf-document-title')).toContainText('Disposal');
  await expect(page.locator('.pdf-page-text').first()).toContainText('Collection Signer');
  assert.ok((await api('GET', '/api/workspace')).records.find(r => r.kind === 'jobs' && r.data.site === 'UI Job Collection')?.data.collectionSignature?.startsWith('data:image/png;base64,'));
  await expect(page.locator('.pdf-page-text').first()).toContainText('UI Recycling Facility');
  await page.getByRole('button', { name: 'Close dialog', exact: true }).click();
  console.log('PASS: job assignment, editable disposal details, and signature persistence.');

  await page.getByRole('link', { name: 'Quotes', exact: true }).click();
  await page.getByRole('button', { name: 'Create quote', exact: true }).click();
  await expect(page.getByLabel('Order number')).toHaveCount(0);
  await page.getByLabel('Customer', { exact: false }).selectOption(uiCustomer.id);
  await page.getByLabel('Site / collection address').fill('UI Quote Site');
  await page.getByLabel('Item 1 product', { exact: true }).selectOption(uiProduct.id);
  await page.getByRole('button', { name: 'Save & preview', exact: true }).click();
  await readyPdf(page);
  await expect(page.locator('.pdf-document-title')).toHaveText('QUOTATION');
  await expect(page.locator('.pdf-page-text').first()).toContainText('QUOTE-');
  await page.getByRole('button', { name: 'Close dialog', exact: true }).click();

  await page.getByRole('link', { name: /^Invoices/ }).click();
  await page.getByRole('tab', { name: 'Statements', exact: true }).click();
  await page.getByRole('button', { name: 'Create statement', exact: true }).click();
  await page.getByLabel('Customer', { exact: false }).selectOption(uiCustomer.id);
  await expect(page.locator('.statement-matches')).toContainText('INV-');
  await page.getByRole('button', { name: 'Save & preview', exact: true }).click();
  await readyPdf(page);
  await expect(page.locator('.pdf-document-title')).toContainText('CUSTOMER');
  assert.equal(((await page.locator('.pdf-page-text').first().textContent()).match(/INV-\d{6}/g) || []).length, 1);
  await page.getByRole('button', { name: 'Close dialog', exact: true }).click();

  const browserKickbacks = [];
  for (let i = 0; i < 2; i++) browserKickbacks.push(await create('kickbacks', { customerId: uiCustomer.id, date: now, site: 'UI rebate site', items: [{ id: 'ui-kb', description: 'Cardboard', quantity: 60, rate: 0.35, unit: 'Kg' }], vat: true }));
  await page.goto(base + '/?view=kickbacks', { waitUntil: 'networkidle' });
  await page.getByLabel('Search kickbacks', { exact: true }).fill('UI Workflow Customer');
  await page.getByRole('checkbox', { name: `Select ${browserKickbacks[0].code}`, exact: true }).check();
  await page.getByRole('checkbox', { name: `Select ${browserKickbacks[1].code}`, exact: true }).check();
  await page.getByRole('button', { name: 'Create selected statement', exact: false }).click();
  await expect(page.getByLabel('Select individually')).toBeChecked();
  await page.getByRole('button', { name: 'Save & preview', exact: true }).click();
  await readyPdf(page);
  await expect(page.locator('.pdf-document-title')).toContainText('KICKBACK');
  assert.equal(((await page.locator('.pdf-page-text').first().textContent()).match(/KB-\d{6}/g) || []).length, 2);
  await page.getByRole('button', { name: 'Close dialog', exact: true }).click();
  console.log('PASS: quotes, invoice statements, and selected kickback statements.');

  await page.getByRole('link', { name: 'Financial balance', exact: true }).click();
  await expect(page.getByRole('heading', { name: /Financial balance/ })).toBeVisible();
  await expect(page.locator('.balance-table tfoot')).toContainText(cash(workspace.records.filter(r => ['income', 'expenses'].includes(r.kind) && r.data.date?.startsWith(now.slice(0, 7))).reduce((sum, r) => sum + (r.kind === 'income' ? 1 : -1) * (r.data.amount || 0), 0)));
  await page.getByRole('button', { name: 'Preview report', exact: true }).click();
  await readyPdf(page);
  await expect(page.locator('.pdf-document-title')).toContainText('FINANCIAL');
  await page.getByRole('button', { name: 'Close dialog', exact: true }).click();
  await page.keyboard.press('Control+k');
  await page.getByLabel('Search all records').fill('UI Workflow Customer');
  await expect(page.locator('.global-results')).toContainText('UI Workflow Customer');
  await page.keyboard.press('Escape');

  await page.getByRole('link', { name: 'Settings', exact: true }).click();
  await page.getByLabel('Company tagline').fill('UI Test Tagline');
  await page.getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect(page.getByText('All changes saved', { exact: true })).toBeVisible();
  const savedSettings = await api('GET', '/api/workspace'); assert.equal(savedSettings.settings.tagline, 'UI Test Tagline');
  await api('PUT', '/api/workspace', originalSettings);
  console.log('PASS: monthly reports, global search, and persistent settings.');

  await cleanup();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(base, { waitUntil: 'networkidle' });
  await page.screenshot({ path: 'artifacts/dashboard-mobile.png', fullPage: true });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, 'Mobile page has horizontal overflow');
  await page.getByRole('button', { name: 'Open navigation', exact: true }).click();
  await page.getByRole('link', { name: 'Customers', exact: true }).click();
  await expect(page.getByRole('heading', { name: /^Customers/ })).toBeVisible();
  await expect(page.locator('.sidebar')).not.toHaveClass(/mobile-open/);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, 'Mobile table causes body overflow');
  assert.deepEqual(errors, [], `Browser errors: ${errors.join('\n')}`);
  console.log('PASS: mobile navigation, responsive tables, and no browser runtime errors.');
  console.log('ALL WORKFLOW TESTS PASSED');
} finally {
  if (browser) await browser.close();
  await cleanup();
  if (originalSettings) await fetch(base + '/api/workspace', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(originalSettings) }).catch(() => {});
}
