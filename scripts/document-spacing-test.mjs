import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium, expect } from '@playwright/test';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';

const base = process.env.TEST_BASE_URL || 'http://localhost:3000';
const created = new Set();
const now = new Date().toISOString().slice(0, 10);
const run = String(Date.now()).slice(-7);
let baseline;
let browser;
async function api(method, path, data, expected = 200) {
  const response = await fetch(base + path, { method, headers: data ? { 'Content-Type': 'application/json' } : undefined, body: data ? JSON.stringify(data) : undefined });
  const result = await response.json();
  assert.equal(response.status, expected, `${method} ${path}: ${JSON.stringify(result)}`);
  if (method === 'POST' && result.record) created.add(result.record.id);
  return result;
}
async function create(kind, data) { return (await api('POST', '/api/records', { kind, data }, 201)).record; }
async function pdfBytes(page) {
  const encoded = await page.evaluate(async () => {
    const blob = await (await fetch(document.querySelector('iframe[title="Print-ready PDF"]').src)).blob();
    return await new Promise(resolve => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result).split(',')[1]); reader.readAsDataURL(blob); });
  });
  return Buffer.from(encoded, 'base64');
}
async function inspectPdf(bytes) {
  const loadingTask = getDocument({ data: new Uint8Array(bytes), useSystemFonts: true });
  const document = await loadingTask.promise;
  try {
    const pages = [];
    for (let index = 1; index <= document.numPages; index++) {
      const page = await document.getPage(index);
      const [x0, y0, x1, y1] = page.view;
      assert.ok(Math.abs((x1 - x0) * 25.4 / 72 - 210) < 0.1, 'PDF width is not A4');
      assert.ok(Math.abs((y1 - y0) * 25.4 / 72 - 297) < 0.1, 'PDF height is not A4');
      const content = await page.getTextContent();
      pages.push(content.items.filter(item => 'str' in item && item.str.trim()).map(item => ({ value: item.str, x: item.transform[4] * 25.4 / 72, y: (y1 - item.transform[5]) * 25.4 / 72 })));
    }
    return pages;
  } finally {
    await loadingTask.destroy();
  }
}

try {
  baseline = await api('GET', '/api/workspace');
  const customer = await create('customers', { name: `Spacing QA ${run}`, contact: 'Reference Reviewer', email: `spacing-${run}@example.com`, phone: '051 555 0180', address: 'Pellissier, Bloemfontein', status: 'Active' });
  const product = await create('products', { name: 'Skip collection', type: 'Service', unit: 'Load', cost: 100, selling: 250, vat: true });
  const items = count => Array.from({ length: count }, (_, i) => ({ id: `spacing-${i}`, productId: product.id, description: `Spacing check line ${String(i + 1).padStart(3, '0')}`, quantity: i + 1, unit: 'Load', rate: 250 }));
  const cases = [];
  const due = new Date(now + 'T12:00:00'); due.setDate(due.getDate() + 30);
  for (const [kind, count, expectedPages] of [['quotes', 1, 1], ['invoices', 1, 1], ['invoices', 5, 1], ['quotes', 10, 1], ['invoices', 20, 1], ['invoices', 80, 2]]) {
    const record = await create(kind, { customerId: customer.id, date: now, dueDate: due.toISOString().slice(0, 10), site: 'Reference collection site', orderNumber: kind === 'invoices' ? 'PO-SPACING-180' : undefined, status: kind === 'quotes' ? 'Sent' : 'Pending', items: items(count), vat: true, notes: 'Please confirm collection before arrival.' });
    cases.push({ record, count, expectedPages });
  }
  const sourceInvoice = cases.find(test => test.record.kind === 'invoices').record;
  const statement = await create('statements', { customerId: customer.id, date: now, selectionMode: 'individual', selectedIds: [sourceInvoice.id] });
  cases.push({ record: statement, count: 1, expectedPages: 1, statement: true, sourceCode: sourceInvoice.code });
  await mkdir('artifacts', { recursive: true });
  browser = await chromium.launch({ headless: true, channel: 'chromium' });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1080 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const results = [];

  for (const test of cases) {
    await page.goto(base + '/?view=' + (test.statement ? 'invoices' : test.record.kind), { waitUntil: 'networkidle' });
    if (test.statement) await page.getByRole('tab', { name: 'Statements', exact: true }).click();
    await page.getByLabel('Search ' + (test.statement ? 'invoice statements' : test.record.kind), { exact: true }).fill(test.record.code);
    await page.getByRole('button', { name: `Preview ${test.record.code}`, exact: true }).click();
    await expect(page.locator('.pdf-pages')).toBeVisible({ timeout: 30000 });
    await expect(page.locator('.pdf-page').first()).toHaveAttribute('data-rendered', 'true', { timeout: 30000 });
    await expect(page.getByRole('button', { name: 'Print', exact: true })).toHaveCount(1);
    await expect(page.getByRole('button', { name: /Download PDF/i })).toHaveCount(0);
    const bytes = await pdfBytes(page);
    const pages = await inspectPdf(bytes);
    assert.equal(pages.length, test.expectedPages, `${test.record.kind} (${test.count} lines) has an unexpected page count`);
    assert.equal(Number(await page.locator('.pdf-pages').getAttribute('data-page-count')), pages.length, 'Preview and PDF page count differ');
    const all = pages.flat();
    const lastRow = test.statement ? all.find(item => item.value === test.sourceCode) : all.find(item => item.value.includes(`Spacing check line ${String(test.count).padStart(3, '0')}`));
    const summary = all.find(item => item.value === (test.statement ? 'TOTAL INVOICED' : 'Subtotal'));
    assert.ok(lastRow && summary, 'The final item or totals are missing');
    const finalPage = pages[pages.length - 1];
    assert.ok(finalPage.includes(lastRow) && finalPage.includes(summary), 'The final item and totals should stay together');
    const gap = summary.y - lastRow.y;
    assert.ok(gap > 0 && gap <= 44, `An excessive ${gap.toFixed(1)} mm gap remains between items and totals`);
    const termsHeading = finalPage.find(item => item.value === 'TERMS & CONDITIONS');
    const grandTotal = finalPage.filter(item => item.value === (test.statement ? 'TOTAL INVOICED' : 'TOTAL')).at(-1);
    assert.ok(termsHeading && grandTotal && termsHeading.y - grandTotal.y <= 31, 'Excessive blank space before terms and notes');
    assert.ok(all.every(item => item.y >= 0 && item.y <= 293.5), 'Document content crosses the A4 page boundaries');

    if (test.count === 1 && !test.statement) {
      const companyBand = pages[0].find(item => item.value === baseline.settings.name && item.x < 30 && item.y >= 60 && item.y <= 80);
      const from = pages[0].find(item => item.value === (test.record.kind === 'quotes' ? 'QUOTE FROM' : 'INVOICE FROM'));
      const header = pages[0].find(item => item.value === 'DESCRIPTION');
      assert.ok(companyBand, 'The reference company/contact band is missing');
      assert.ok(from && from.y >= 83 && from.y <= 105, 'From/to blocks do not follow the reference spacing');
      assert.ok(header && header.y >= 125 && header.y <= 165, 'Item table is not positioned proportionally to the reference');
      const image = await page.locator('.pdf-page-canvas').first().evaluate(canvas => canvas.toDataURL('image/png'));
      await writeFile(`artifacts/reference-spacing-${test.record.kind}.png`, Buffer.from(image.split(',')[1], 'base64'));
      await writeFile(`artifacts/reference-spacing-${test.record.kind}.pdf`, bytes);
    }
    results.push({ kind: test.record.kind, lines: test.count, pages: pages.length, lastItemToTotalsMm: Number(gap.toFixed(2)), totalsToNotesMm: Number((termsHeading.y - grandTotal.y).toFixed(2)) });
    await page.getByRole('button', { name: 'Close dialog', exact: true }).click();
  }
  assert.deepEqual(errors, [], `Browser errors: ${errors.join('\n')}`);
  await writeFile('artifacts/document-spacing-measurements.json', JSON.stringify(results, null, 2));
  console.log(JSON.stringify(results, null, 2));
  console.log('PASS: reference-style sections, bounded gaps, exact A4 dimensions, and matching preview/PDF pages.');
  console.log('ALL DOCUMENT SPACING CHECKS PASSED');
} finally {
  if (browser) await browser.close();
  for (const id of [...created].reverse()) await fetch(base + '/api/records/' + id, { method: 'DELETE' }).catch(() => {});
  if (baseline) {
    const remaining = await api('GET', '/api/workspace');
    const ids = new Set(remaining.records.map(record => record.id));
    assert.ok(baseline.records.every(record => ids.has(record.id)), 'A saved workspace record was removed.');
    console.log('Existing workspace records preserved.');
  }
}
