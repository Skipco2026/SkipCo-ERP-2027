import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium, expect } from '@playwright/test';

const base = process.env.TEST_BASE_URL || 'http://localhost:3000';
const now = new Date().toISOString().slice(0, 10);
const run = String(Date.now()).slice(-7);
const created = new Set();
let browser;
let baseline;
async function api(method, path, data, expected = 200) {
  const response = await fetch(base + path, { method, headers: data ? { 'Content-Type': 'application/json' } : undefined, body: data ? JSON.stringify(data) : undefined });
  const result = await response.json();
  assert.equal(response.status, expected, `${method} ${path}: ${JSON.stringify(result)}`);
  if (method === 'POST' && result.record) created.add(result.record.id);
  return result;
}
async function create(kind, data) { return (await api('POST', '/api/records', { kind, data }, 201)).record; }
async function waitPdf(page, expectedPages, description) {
  await expect(page.locator('.pdf-pages')).toBeVisible({ timeout: 30000 });
  await expect(page.locator('.pdf-page-text').first()).not.toHaveText('', { timeout: 30000 });
  const count = Number(await page.locator('.pdf-pages').getAttribute('data-page-count'));
  assert.equal(count, expectedPages, `${description}: expected ${expectedPages} A4 page(s), got ${count}`);
  await expect(page.getByRole('button', { name: 'Print', exact: true })).toHaveCount(1);
  await expect(page.getByRole('button', { name: /Download PDF/i })).toHaveCount(0);
  const texts = [];
  for (let i = 0; i < count; i++) {
    const paper = page.locator('.pdf-page').nth(i);
    await paper.scrollIntoViewIfNeeded();
    await expect(paper.locator('.pdf-page-text')).not.toHaveText('', { timeout: 30000 });
    texts.push(await paper.locator('.pdf-page-text').textContent());
  }
  return texts;
}
async function savePage(page, number, name) {
  const source = await page.locator('.pdf-page-canvas').nth(number - 1).evaluate(canvas => canvas.toDataURL('image/png'));
  await writeFile(`artifacts/${name}.png`, Buffer.from(source.split(',')[1], 'base64'));
  const encoded = await page.evaluate(async () => {
    const blob = await (await fetch(document.querySelector('iframe[title="Print-ready PDF"]').src)).blob();
    return await new Promise(resolve => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result).split(',')[1]); reader.readAsDataURL(blob); });
  });
  const bytes = Buffer.from(encoded, 'base64');
  assert.equal(bytes.subarray(0, 4).toString(), '%PDF');
  await writeFile(`artifacts/${name}.pdf`, bytes);
}
async function closePreview(page) { await page.getByRole('button', { name: 'Close dialog', exact: true }).click(); await expect(page.getByRole('dialog')).toHaveCount(0); }

try {
  baseline = await api('GET', '/api/workspace');
  const customer = await create('customers', { name: `A4 Layout QA ${run}`, contact: 'Layout Reviewer', email: `layout-${run}@example.com`, phone: '051 555 0170', address: '25 Recycling Road\nPellissier\nBloemfontein\n9301', status: 'Active' });
  const product = await create('products', { name: 'Skip collection', type: 'Service', unit: 'Load', cost: 100, selling: 250, vat: true });
  const items = count => Array.from({ length: count }, (_, i) => ({ id: `line-${i}`, productId: product.id, description: `Collection service line ${String(i + 1).padStart(3, '0')}`, quantity: i + 1, unit: 'Load', rate: 250 }));
  const common = { customerId: customer.id, date: now, site: 'Pellissier collection site', orderNumber: 'QA-ORDER-170', status: 'Pending', vat: true };
  const cases = [];
  for (const [kind, count, pages] of [['invoices', 1, 1], ['invoices', 10, 1], ['invoices', 20, 1], ['invoices', 50, 2], ['invoices', 80, 2], ['quotes', 5, 1], ['quotes', 20, 1], ['quotes', 60, 2]]) {
    const record = await create(kind, { ...common, site: `A4 ${kind} ${count} lines`, status: kind === 'quotes' ? 'Sent' : 'Pending', items: items(count), notes: 'Thank you for choosing SkipCo Solutions.' });
    cases.push({ record, count, pages, label: `${kind} with ${count} lines` });
  }
  const sourceInvoices = [];
  for (let i = 0; i < 50; i++) sourceInvoices.push(await create('invoices', { ...common, site: `Statement source ${i + 1}`, items: items(1) }));
  for (const [count, pages] of [[5, 1], [20, 1], [50, 2]]) {
    const record = await create('statements', { customerId: customer.id, date: now, selectionMode: 'individual', selectedIds: sourceInvoices.slice(0, count).map(r => r.id) });
    cases.push({ record, count, pages, label: `Invoice statement with ${count} invoices`, sourceIds: sourceInvoices.slice(0, count).map(r => r.code) });
  }
  const kickbacks = [];
  for (let i = 0; i < 15; i++) kickbacks.push(await create('kickbacks', { ...common, site: `Recycling site ${i + 1}`, items: [{ id: `kb-${i}`, description: 'Cardboard recycling', quantity: 60, unit: 'Kg', rate: 0.35 }] }));
  const kbStatement = await create('kickback-statements', { customerId: customer.id, date: now, selectionMode: 'individual', selectedIds: kickbacks.map(r => r.id) });
  cases.push({ record: kbStatement, count: 15, pages: 1, label: 'Kickback statement with 15 rows', sourceIds: kickbacks.map(r => r.code) });
  const longNote = ('Please retain the collection records and follow the agreed site safety procedures. ').repeat(45) + 'FINAL_SPECIAL_INSTRUCTION_ACKNOWLEDGED';
  const noteInvoice = await create('invoices', { ...common, items: items(4), notes: longNote });
  cases.push({ record: noteInvoice, count: 4, pages: 2, label: 'Invoice with lengthy additional notes', noteMarker: 'FINAL_SPECIAL_INSTRUCTION_ACKNOWLEDGED' });

  await mkdir('artifacts', { recursive: true });
  browser = await chromium.launch({ headless: true, channel: 'chromium' });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1080 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('response', async response => { if (response.url().endsWith('/api/records') && response.request().method() === 'POST' && response.status() === 201) { const result = await response.json().catch(() => ({})); if (result.record) created.add(result.record.id); } });
  await page.goto(base + '/?view=invoices', { waitUntil: 'networkidle' });
  await expect(page.locator('.sidebar').getByRole('link', { name: 'Invoice statements', exact: true })).toHaveCount(0);
  await expect(page.getByRole('tab', { name: 'Invoices', exact: true })).toHaveAttribute('aria-selected', 'true');
  await page.getByRole('tab', { name: 'Statements', exact: true }).click();
  await expect(page.getByRole('tab', { name: 'Statements', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('link', { name: /^Invoices/ })).toHaveAttribute('aria-current', 'page');
  await expect(page.getByRole('button', { name: 'Create statement', exact: true })).toBeVisible();
  await page.reload({ waitUntil: 'networkidle' });
  await expect(page.getByRole('tab', { name: 'Statements', exact: true })).toHaveAttribute('aria-selected', 'true');
  await page.getByRole('tab', { name: 'Statements', exact: true }).focus();
  await page.keyboard.press('ArrowLeft');
  await expect(page.getByRole('tab', { name: 'Invoices', exact: true })).toHaveAttribute('aria-selected', 'true');
  await page.goBack();
  await expect(page.getByRole('tab', { name: 'Statements', exact: true })).toHaveAttribute('aria-selected', 'true');
  console.log('PASS: invoice statements are in Invoices tabs, with active sidebar state, keyboard navigation, reload, and browser history.');

  await page.getByLabel('Search invoice statements', { exact: true }).fill(cases.find(c => c.record.kind === 'statements').record.code);
  await page.screenshot({ path: 'artifacts/invoice-statements-tab.png', animations: 'disabled' });

  for (const test of cases) {
    const kind = test.record.kind;
    const root = kind === 'statements' ? 'invoices' : kind === 'kickback-statements' ? 'kickbacks' : kind;
    await page.goto(base + '/?view=' + root, { waitUntil: 'networkidle' });
    if (kind === 'statements' || kind === 'kickback-statements') await page.getByRole('tab', { name: 'Statements', exact: true }).click();
    const title = kind === 'statements' ? 'invoice statements' : kind === 'kickback-statements' ? 'kickback statements' : kind;
    await page.getByLabel('Search ' + title, { exact: true }).fill(test.record.code);
    await page.getByRole('button', { name: `Preview ${test.record.code}`, exact: true }).click();
    const texts = await waitPdf(page, test.pages, test.label);
    const all = texts.join(' ');
    assert.ok(all.includes('TOTAL'), `${test.label} is missing its final total`);
    if (!test.noteMarker) assert.ok(texts[texts.length - 1].includes('TOTAL'), `${test.label} total is not on its final page`);
    if (test.sourceIds) for (const code of test.sourceIds) assert.ok(all.includes(code), `${test.label} lost ${code}`);
    else for (let i = 0; i < test.count; i++) assert.ok(all.includes(`Collection service line ${String(i + 1).padStart(3, '0')}`), `${test.label} lost an item`);
    if (test.noteMarker) assert.ok(all.includes(test.noteMarker), 'Long notes were truncated.');
    if (kind === 'invoices' && test.count === 10) await savePage(page, 1, 'compact-invoice-one-page');
    if (kind === 'invoices' && test.count === 80) { await savePage(page, 1, 'compact-invoice-two-pages'); await savePage(page, 2, 'compact-invoice-two-pages-last'); }
    if (kind === 'quotes' && test.count === 20) await savePage(page, 1, 'compact-quote-one-page');
    if (kind === 'statements' && test.count === 20) await savePage(page, 1, 'compact-statement-one-page');
    await closePreview(page);
    console.log(`PASS: ${test.label} uses ${test.pages} A4 page(s), with all content preserved.`);
  }

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(base + '/?view=invoices', { waitUntil: 'networkidle' });
  await page.getByRole('tab', { name: 'Statements', exact: true }).click();
  await expect(page.getByRole('heading', { name: /^Invoice statements/ })).toBeVisible();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.getByRole('button', { name: 'Open navigation', exact: true }).click();
  await expect(page.locator('.sidebar').getByRole('link', { name: 'Invoice statements', exact: true })).toHaveCount(0);
  await expect(page.locator('.sidebar').getByRole('link', { name: /^Invoices/ })).toHaveAttribute('aria-current', 'page');
  assert.deepEqual(errors, [], `Browser errors: ${errors.join('\n')}`);
  console.log('PASS: mobile statements tab and no browser runtime errors.');
  console.log('ALL COMPACT DOCUMENT TESTS PASSED');
} finally {
  if (browser) await browser.close();
  for (const id of [...created].reverse()) await fetch(base + '/api/records/' + id, { method: 'DELETE' }).catch(() => {});
  if (baseline) {
    const current = await api('GET', '/api/workspace');
    const ids = new Set(current.records.map(r => r.id));
    assert.ok(baseline.records.every(r => ids.has(r.id)), 'A pre-existing workspace record was removed.');
    console.log('Pre-existing workspace records preserved.');
  }
}
