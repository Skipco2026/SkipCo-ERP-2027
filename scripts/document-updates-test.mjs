import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium, expect } from '@playwright/test';

const base = process.env.TEST_BASE_URL || 'http://localhost:3000';
const created = new Set();
const now = new Date().toISOString().slice(0, 10);
const run = String(Date.now()).slice(-6);
let browser;
async function api(method, path, data, expected = 200) {
  const response = await fetch(base + path, { method, headers: data ? { 'Content-Type': 'application/json' } : undefined, body: data ? JSON.stringify(data) : undefined });
  const result = await response.json();
  assert.equal(response.status, expected, `${method} ${path}: ${JSON.stringify(result)}`);
  if (method === 'POST' && result.record) created.add(result.record.id);
  return result;
}
async function create(kind, data) { return (await api('POST', '/api/records', { kind, data }, 201)).record; }
async function waitPdf(page) {
  await expect(page.getByRole('heading', { name: 'Document preview', exact: true })).toBeVisible();
  await expect(page.locator('.pdf-pages')).toBeVisible({ timeout: 30000 });
  await expect(page.locator('.pdf-page').first()).toHaveAttribute('data-rendered', 'true', { timeout: 30000 });
  await expect(page.locator('.pdf-page-text').first()).not.toHaveText('', { timeout: 10000 });
  await expect(page.getByRole('button', { name: 'Print', exact: true })).toHaveCount(1);
  await expect(page.getByRole('button', { name: /download/i })).toHaveCount(0);
}
async function readPdf(page, path) {
  const encoded = await page.evaluate(async () => {
    const frame = document.querySelector('iframe[title="Print-ready PDF"]');
    const blob = await (await fetch(frame.src)).blob();
    return await new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result).split(',')[1]); reader.onerror = reject; reader.readAsDataURL(blob); });
  });
  const bytes = Buffer.from(encoded, 'base64');
  assert.equal(bytes.subarray(0, 4).toString(), '%PDF');
  await writeFile(path, bytes);
}
async function savePageImage(page, number, path) {
  const source = await page.locator('.pdf-page-canvas').nth(number - 1).evaluate(canvas => canvas.toDataURL('image/png'));
  await writeFile(path, Buffer.from(source.split(',')[1], 'base64'));
}
async function fallbackPrintSpy(page) {
  await page.evaluate(() => {
    window.__fallbackCalls = 0;
    Object.defineProperty(navigator, 'pdfViewerEnabled', { configurable: true, value: false });
    window.__fallbackObserver = new MutationObserver(() => {
      const fallback = document.querySelector('iframe[title="Print document"]');
      if (fallback?.contentWindow) fallback.contentWindow.print = () => { window.__fallbackCalls += 1; };
    });
    window.__fallbackObserver.observe(document.body, { childList: true, subtree: true });
  });
  await page.getByRole('button', { name: 'Print', exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.__fallbackCalls), { timeout: 30000 }).toBe(1);
  assert.ok(await page.evaluate(() => document.querySelector('iframe[title="Print document"]').contentDocument.images[0].naturalWidth >= 2400));
  await expect(page.getByRole('button', { name: 'Print', exact: true })).toBeEnabled({ timeout: 10000 });
  await page.evaluate(() => { window.__fallbackObserver.disconnect(); delete navigator.pdfViewerEnabled; document.querySelector('iframe[title="Print document"]')?.remove(); });
}
async function printSpy(page) {
  await page.waitForTimeout(700);
  const source = await page.locator('iframe[title="Print-ready PDF"]').getAttribute('src');
  await page.evaluate(() => {
    window.__printCalls = 0;
    const frame = document.querySelector('iframe[title="Print-ready PDF"]');
    frame.contentWindow.print = () => { window.__printCalls += 1; window.__printSource = frame.src; };
  });
  await page.getByRole('button', { name: 'Print', exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.__printCalls), { timeout: 10000 }).toBe(1);
  assert.equal(await page.evaluate(() => window.__printSource), source);
  await expect(page.getByRole('button', { name: 'Print', exact: true })).toBeEnabled({ timeout: 10000 });
}
async function closePreview(page) { await page.getByRole('button', { name: 'Close dialog', exact: true }).click(); await expect(page.getByRole('dialog')).toHaveCount(0); }

try {
  await api('GET', '/api/workspace');
  const customer = await create('customers', { name: `Document QA ${run}`, contact: 'Quality Reviewer', email: `document-${run}@example.com`, phone: '051 555 0140', address: '25 Recycling Road, Bloemfontein', status: 'Active' });
  const otherCustomer = await create('customers', { name: `Other QA ${run}`, contact: 'Other Reviewer', email: `other-${run}@example.com`, phone: '051 555 0141', address: 'Other test address', status: 'Active' });
  const product = await create('products', { name: 'Recyclable material', type: 'Service', unit: 'Kg', cost: 1, selling: 2.5, vat: true });
  const line = { id: 'test-material', productId: product.id, description: product.data.name, quantity: 60, unit: 'Kg', rate: 2.5 };
  const dates = ['2026-10-03', '2026-11-05', '2026-12-01'];
  const invoices = [];
  for (let i = 0; i < dates.length; i++) invoices.push(await create('invoices', { customerId: customer.id, date: dates[i], site: `QA Site ${i + 1}`, orderNumber: `QA-PO-${i + 1}`, items: [{ ...line, quantity: 10 + i * 10 }], vat: true, status: 'Pending' }));
  const otherInvoice = await create('invoices', { customerId: otherCustomer.id, date: now, site: 'Other site', items: [line], vat: true, status: 'Pending' });
  const job = await create('jobs', { customerId: customer.id, date: now, site: '25 Recycling Road, Bloemfontein', orderNumber: 'PO-4321', items: [line], packing: 'Sealed skip container', assignedType: 'Employee', assignedTo: 'David Mokoena', status: 'Completed', collectionAddress: '25 Recycling Road, Bloemfontein', collectionDate: now, collectionName: 'Lerato Mokoena', disposalAddress: 'Northern Recycling Facility, Bloemfontein', disposalDate: now, disposalName: 'Thabo Molefe', disposalMethod: 'Recycling and material recovery' });
  const quote = await create('quotes', { customerId: customer.id, date: now, site: 'QA quote site', items: [line], vat: true, status: 'Sent' });
  const kickbacks = [];
  for (let i = 0; i < 3; i++) kickbacks.push(await create('kickbacks', { customerId: customer.id, date: dates[i], site: `QA rebate site ${i + 1}`, items: [{ id: 'rebate', description: 'Cardboard recycling', quantity: 60 + i, unit: 'Kg', rate: 0.35 }], vat: true }));
  await api('POST', '/api/records', { kind: 'statements', data: { customerId: customer.id, date: now, selectionMode: 'individual', selectedIds: [] } }, 400);
  await api('POST', '/api/records', { kind: 'statements', data: { customerId: customer.id, date: now, selectionMode: 'individual', selectedIds: [invoices[0].id, otherInvoice.id] } }, 400);
  await api('POST', '/api/records', { kind: 'statements', data: { customerId: customer.id, date: now, selectionMode: 'individual', selectedIds: ['missing-invoice'] } }, 400);
  console.log('PASS: disposal method persistence and server-side selection safeguards.');

  await mkdir('artifacts', { recursive: true });
  browser = await chromium.launch({ headless: true, channel: 'chromium' });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1080 }, deviceScaleFactor: 1 });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('response', async response => { if (response.url().includes('/api/records') && response.request().method() === 'POST' && response.status() === 201) { const result = await response.json().catch(() => ({})); if (result.record) created.add(result.record.id); } });

  await page.goto(base + '/?view=jobs', { waitUntil: 'networkidle' });
  await page.getByLabel('Search jobs', { exact: true }).fill(job.code);
  await page.getByRole('button', { name: `Edit ${job.code}`, exact: true }).click();
  await page.getByRole('button', { name: 'Disposal certificate', exact: true }).click();
  await expect(page.getByLabel('Disposal method', { exact: false })).toHaveValue('Recycling and material recovery');
  await page.getByLabel('Disposal method', { exact: false }).fill('Materials recycling');
  for (const [index, offset] of [[0, 0], [1, 12]]) {
    const canvas = page.locator('canvas').nth(index); await canvas.scrollIntoViewIfNeeded();
    const b = await canvas.boundingBox();
    await page.mouse.move(b.x + 15, b.y + 45); await page.mouse.down();
    await page.mouse.move(b.x + 70, b.y + 20 + offset, { steps: 8 }); await page.mouse.move(b.x + 110, b.y + 60 - offset, { steps: 8 }); await page.mouse.move(b.x + 170, b.y + 28, { steps: 8 }); await page.mouse.up();
  }
  await page.getByRole('button', { name: 'Save & preview', exact: true }).click();
  await waitPdf(page);
  const certificateText = page.locator('.pdf-page-text').first();
  for (const expected of ['Certificate of Disposal', 'JOB NUMBER', 'ORDER NUMBER', 'PO-4321', 'COLLECTION DETAILS', 'DISPOSAL DETAILS', 'DISPOSAL METHOD', 'Materials recycling', 'Lerato Mokoena', 'Thabo Molefe', '60 Kg']) await expect(certificateText).toContainText(expected);
  await readPdf(page, 'artifacts/disposal-certificate.pdf');
  await savePageImage(page, 1, 'artifacts/disposal-certificate.png');
  await printSpy(page);
  await fallbackPrintSpy(page);
  await closePreview(page);
  const savedJob = (await api('GET', '/api/workspace')).records.find(r => r.id === job.id);
  assert.equal(savedJob.data.disposalMethod, 'Materials recycling');
  assert.ok(savedJob.data.collectionSignature?.startsWith('data:image/png;base64,'));
  assert.ok(savedJob.data.disposalSignature?.startsWith('data:image/png;base64,'));
  console.log('PASS: reference certificate layout, both signatures, saved method, and single Print action.');

  await page.getByRole('link', { name: /^Invoices/ }).click();
  await page.getByLabel('Search invoices', { exact: true }).fill(customer.data.name);
  await page.getByRole('checkbox', { name: `Select ${invoices[0].code}`, exact: true }).check();
  await page.getByRole('checkbox', { name: `Select ${invoices[2].code}`, exact: true }).check();
  await page.getByRole('button', { name: 'Create selected statement', exact: false }).click();
  await expect(page.getByLabel('Select individually')).toBeChecked();
  await expect(page.getByRole('checkbox', { name: `Include ${invoices[0].code}`, exact: true })).toBeChecked();
  await expect(page.getByRole('checkbox', { name: `Include ${invoices[1].code}`, exact: true })).not.toBeChecked();
  await expect(page.getByRole('checkbox', { name: `Include ${invoices[2].code}`, exact: true })).toBeChecked();
  await expect(page.getByLabel('From date')).toHaveValue(dates[0]);
  await expect(page.getByLabel('To date')).toHaveValue(dates[2]);
  await expect(page.getByLabel('From date')).toBeDisabled();
  await page.screenshot({ path: 'artifacts/invoice-selection.png', animations: 'disabled' });
  const statementResponse = page.waitForResponse(r => r.url().endsWith('/api/records') && r.request().method() === 'POST' && r.status() === 201);
  await page.getByRole('button', { name: 'Save & preview', exact: true }).click();
  const statement = (await (await statementResponse).json()).record;
  assert.deepEqual(new Set(statement.data.selectedIds), new Set([invoices[0].id, invoices[2].id]));
  assert.equal(statement.data.selectionMode, 'individual');
  await waitPdf(page);
  await expect(page.locator('.pdf-page-text').first()).toContainText(invoices[0].code);
  await expect(page.locator('.pdf-page-text').first()).toContainText(invoices[2].code);
  await expect(page.locator('.pdf-page-text').first()).not.toContainText(invoices[1].code);
  await readPdf(page, 'artifacts/selected-invoice-statement.pdf');
  await savePageImage(page, 1, 'artifacts/selected-invoice-statement.png');
  await closePreview(page);
  console.log('PASS: individually selected invoices are included, unselected invoices between their dates are excluded.');

  await page.getByRole('link', { name: /^Invoices/ }).click();
  await page.getByRole('tab', { name: 'Statements', exact: true }).click();
  await page.getByLabel('Search invoice statements', { exact: true }).fill(statement.code);
  await page.getByRole('button', { name: `Edit ${statement.code}`, exact: true }).click();
  await expect(page.getByLabel('Select individually')).toBeChecked();
  await page.getByRole('button', { name: 'Clear selection', exact: true }).click();
  await page.getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText('Select at least one');
  await page.getByRole('checkbox', { name: `Include ${invoices[1].code}`, exact: true }).check();
  await page.getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const updatedStatement = (await api('GET', '/api/workspace')).records.find(r => r.id === statement.id);
  assert.deepEqual(updatedStatement.data.selectedIds, [invoices[1].id]);
  assert.equal(updatedStatement.data.fromDate, dates[1]); assert.equal(updatedStatement.data.toDate, dates[1]);

  await page.getByRole('button', { name: 'Create statement', exact: true }).click();
  await page.getByLabel('Customer', { exact: false }).selectOption(customer.id);
  await expect(page.getByLabel('Select individually')).not.toBeChecked();
  await page.getByLabel('From date').fill('2026-10-01'); await page.getByLabel('To date').fill('2026-12-31');
  await page.getByRole('button', { name: 'Save & preview', exact: true }).click();
  await waitPdf(page);
  for (const invoice of invoices) await expect(page.locator('.pdf-page-text').first()).toContainText(invoice.code);
  await closePreview(page);
  console.log('PASS: saved selections can be edited, empty selections are rejected, and date-range mode still includes all matching invoices.');

  await page.getByRole('link', { name: 'Kickbacks', exact: true }).click();
  await page.getByLabel('Search kickbacks', { exact: true }).fill(customer.data.name);
  await page.getByRole('checkbox', { name: `Select ${kickbacks[0].code}`, exact: true }).check();
  await page.getByRole('checkbox', { name: `Select ${kickbacks[2].code}`, exact: true }).check();
  await page.getByRole('button', { name: 'Create selected statement', exact: false }).click();
  await page.getByRole('button', { name: 'Save & preview', exact: true }).click();
  await waitPdf(page);
  await expect(page.locator('.pdf-page-text').first()).toContainText(kickbacks[0].code);
  await expect(page.locator('.pdf-page-text').first()).toContainText(kickbacks[2].code);
  await expect(page.locator('.pdf-page-text').first()).not.toContainText(kickbacks[1].code);
  await closePreview(page);
  console.log('PASS: kickback statement selection remains working.');

  await page.getByRole('link', { name: 'Quotes', exact: true }).click();
  await page.getByLabel('Search quotes', { exact: true }).fill(quote.code);
  await page.getByRole('button', { name: `Preview ${quote.code}`, exact: true }).click();
  await waitPdf(page); await expect(page.locator('.pdf-page-text').first()).toContainText('QUOTATION'); await closePreview(page);
  await page.getByRole('link', { name: 'Financial balance', exact: true }).click();
  await page.getByRole('button', { name: 'Preview report', exact: true }).click();
  await waitPdf(page); await expect(page.locator('.pdf-page-text').first()).toContainText('FINANCIAL'); await closePreview(page);

  const longInvoice = await create('invoices', { customerId: customer.id, date: now, site: 'Multi-page verification', status: 'Pending', vat: true, items: Array.from({ length: 80 }, (_, i) => ({ ...line, id: `long-${i}`, description: `Waste material batch ${String(i + 1).padStart(3, '0')}`, quantity: i + 1 })) });
  await page.goto(base + '/?view=invoices', { waitUntil: 'networkidle' });
  await page.getByLabel('Search invoices', { exact: true }).fill(longInvoice.code);
  await page.getByRole('button', { name: `Preview ${longInvoice.code}`, exact: true }).click();
  await waitPdf(page);
  const count = Number(await page.locator('.pdf-pages').getAttribute('data-page-count')); assert.equal(count, 2, 'A lengthy 80-line invoice should fit on two A4 pages.');
  const allText = [];
  for (let i = 0; i < count; i++) { const paper = page.locator('.pdf-page').nth(i); await paper.scrollIntoViewIfNeeded(); await expect(paper).toHaveAttribute('data-rendered', 'true', { timeout: 30000 }); await expect(paper.locator('.pdf-page-text')).not.toHaveText(''); allText.push(await paper.locator('.pdf-page-text').textContent()); }
  assert.ok(allText.join(' ').includes('Waste material batch 001')); assert.ok(allText.join(' ').includes('Waste material batch 080')); assert.ok(allText.join(' ').includes('TOTAL'));
  await readPdf(page, 'artifacts/multi-page-invoice.pdf');
  await page.locator('.preview-toolbar').scrollIntoViewIfNeeded();
  await printSpy(page); await closePreview(page);
  console.log(`PASS: all ${count} PDF pages preview correctly and Print uses the same multi-page PDF.`);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(base + '/?view=jobs', { waitUntil: 'networkidle' });
  await page.getByLabel('Search jobs', { exact: true }).fill(job.code);
  await page.getByRole('button', { name: `Preview disposal certificate ${job.code}`, exact: true }).click();
  await waitPdf(page);
  await page.screenshot({ path: 'artifacts/disposal-certificate-mobile.png', animations: 'disabled' });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await closePreview(page);
  assert.deepEqual(errors, [], `Browser errors: ${errors.join('\n')}`);
  console.log('PASS: mobile preview and no browser runtime errors.');
  console.log('ALL DOCUMENT UPDATE TESTS PASSED');
} finally {
  if (browser) await browser.close();
  for (const id of [...created].reverse()) await fetch(base + '/api/records/' + id, { method: 'DELETE' }).catch(() => {});
}
