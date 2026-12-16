import { BusinessRecord, EntityKind, LineItem, RecordData } from './types';

export function makeSampleRecords(): BusinessRecord[] {
  const now = new Date();
  const records: BusinessRecord[] = [];
  const date = (offset: number, day: number) => {
    const d = new Date(Date.UTC(now.getFullYear(), now.getMonth() + offset, day));
    return d.toISOString().slice(0, 10);
  };
  const add = (kind: EntityKind, key: string, code: string, data: RecordData) => {
    const id = 'seed-' + key;
    records.push({ id, kind, code, data, createdAt: now.toISOString(), updatedAt: now.toISOString() });
    return id;
  };
  const customers = [
    ['Pandae Green Solutions', 'Nompumelelo Mabobo', 'NMabobo@pandae.biz', '010 110 1948', '17 Indiana Polis Street, Kyalami Business Park, Midrand, 1648'],
    ['Motheo Construction', 'Johan van der Merwe', 'accounts@motheoconstruction.co.za', '051 430 2186', '48 Nelson Mandela Drive, Bloemfontein'],
    ['Life Rosepark Hospital', 'Lerato Mokoena', 'facilities@rosepark.co.za', '051 505 5111', '57 Gustav Crescent, Fichardt Park, Bloemfontein'],
    ['Garden City Commercial', 'Pieter Botha', 'pieter@gardencity.co.za', '051 444 1200', 'Garden City, Willows, Bloemfontein'],
    ['Scania Bloemfontein', 'Thabo Dlamini', 'thabo@scaniabfn.co.za', '051 432 6700', '12 Rudolf Greyling Street, Estoire, Bloemfontein'],
    ['Free State Logistics', 'Annelie Jacobs', 'accounts@fslogistics.co.za', '051 448 9340', '22 Industrial Road, Hamilton, Bloemfontein'],
    ['Volvo Trucks Bloemfontein', 'Andre Nel', 'andre@volvobfn.co.za', '051 434 2200', '44 Gemsbok Road, Bloemfontein'],
    ['Westdene Business Park', 'Sarah Williams', 'admin@westdenepark.co.za', '051 447 3321', '36 Second Avenue, Westdene, Bloemfontein'],
  ];
  customers.forEach((c, i) => add('customers', `customer-${i + 1}`, `Cos-${String(i + 1).padStart(3, '0')}`, { name: c[0], contact: c[1], email: c[2], phone: c[3], address: c[4], status: 'Active' }));
  ['Skip hire', 'Waste removal', 'Recycling', 'Transport'].forEach((name, i) => add('categories', `category-${i + 1}`, `CAT-${String(i + 1).padStart(3, '0')}`, { name }));
  const products = [
    { name: '6m³ Skip Hire', category: 'Skip hire', categoryId: 'seed-category-1', type: 'Service', unit: 'Skip', cost: 650, selling: 1250 },
    { name: '9m³ Skip Hire', category: 'Skip hire', categoryId: 'seed-category-1', type: 'Service', unit: 'Skip', cost: 900, selling: 1850 },
    { name: 'General Waste Collection', category: 'Waste removal', categoryId: 'seed-category-2', type: 'Service', unit: 'Load', cost: 350, selling: 750 },
    { name: 'Building Rubble Removal', category: 'Waste removal', categoryId: 'seed-category-2', type: 'Service', unit: 'Load', cost: 550, selling: 1100 },
    { name: 'Cardboard Recycling', category: 'Recycling', categoryId: 'seed-category-3', type: 'Product', unit: 'Kg', cost: 0.2, selling: 0.65 },
    { name: 'Scrap Metal Recycling', category: 'Recycling', categoryId: 'seed-category-3', type: 'Product', unit: 'Kg', cost: 1.5, selling: 3.5 },
    { name: 'Collection & Delivery', category: 'Transport', categoryId: 'seed-category-4', type: 'Service', unit: 'Trip', cost: 250, selling: 500 },
    { name: 'Garden Waste Removal', category: 'Waste removal', categoryId: 'seed-category-2', type: 'Service', unit: 'Load', cost: 300, selling: 600 },
  ];
  products.forEach((p, i) => add('products', `product-${i + 1}`, `PRD-${String(i + 1).padStart(3, '0')}`, { ...p, vat: true }));
  const item = (product: number, quantity: number, rate?: number): LineItem => ({ id: `line-${product}-${quantity}`, productId: `seed-product-${product + 1}`, description: products[product].name, quantity, unit: products[product].unit, rate: rate ?? products[product].selling });
  const customer = (i: number) => ({ customerId: `seed-customer-${i + 1}`, customerName: customers[i][0] });
  const invoiceCodes = ['INV-482907', 'INV-731264', 'INV-295813', 'INV-864052', 'INV-517396', 'INV-903148', 'INV-168725', 'INV-642039', 'INV-379516', 'INV-825473', 'INV-456182', 'INV-197638'];
  invoiceCodes.forEach((code, i) => {
    const c = i % customers.length;
    add('invoices', `invoice-${i + 1}`, code, { ...customer(c), date: date(0, Math.max(1, Math.min(now.getDate(), 25) - i)), dueDate: date(0, Math.min(now.getDate() + 14 - i, 28)), site: ['Pellissier development', 'Westdene site', 'Rosepark Hospital', 'Garden City Mall', 'Scania depot', 'Hamilton warehouse'][i % 6], orderNumber: `PO-${2026 + i}`, status: ['Paid', 'Pending', 'Paid', 'Overdue', 'Paid', 'Pending'][i % 6], vat: true, items: [item(i % 4, [4, 3, 2, 5, 2, 6][i % 6]), item(6, 1)], notes: 'Thank you for choosing SkipCo Solutions.' });
  });
  for (let i = 0; i < 5; i++) add('quotes', `quote-${i + 1}`, ['QUOTE-583192', 'QUOTE-729461', 'QUOTE-346827', 'QUOTE-914268', 'QUOTE-652731'][i], { ...customer(i), date: date(0, Math.max(1, now.getDate() - i * 2)), dueDate: date(1, 15), site: ['Pellissier development', 'Motheo site', 'Rosepark Hospital', 'Garden City Mall', 'Scania depot'][i], vat: true, status: ['Sent', 'Accepted', 'Draft', 'Sent', 'Accepted'][i], items: [item(i % 4, i + 2)], notes: 'Collection and delivery included in the agreed service area.' });
  const sites = ['Garden City Mall', 'Rosepark Hospital', 'Motheo development', 'Scania depot', 'Westdene Business Park', 'Pellissier collection', 'Hamilton warehouse'];
  for (let i = 0; i < 7; i++) add('jobs', `job-${i + 1}`, ['JOB-291528', 'JOB-684193', 'JOB-352871', 'JOB-917462', 'JOB-463928', 'JOB-728145', 'JOB-185739'][i], { ...customer([3, 2, 1, 4, 7, 0, 5][i]), date: date(0, now.getDate() + (i < 4 ? i : -i)), site: sites[i], orderNumber: `PO-${3104 + i}`, status: ['Scheduled', 'In progress', 'Scheduled', 'Scheduled', 'Completed', 'Completed', 'Completed'][i], items: [item(i % 4, 1)], packing: '6m³ skip container', assignedType: i % 3 === 0 ? 'Contractor' : 'Employee', assignedTo: ['David Mokoena', 'Thabo Molefe', 'Pieter Botha'][i % 3], collectionAddress: sites[i] + ', Bloemfontein', collectionDate: date(0, now.getDate() + i), collectionName: '', disposalAddress: 'Northern Landfill, Bloemfontein', disposalDate: date(0, now.getDate() + i), disposalName: '' });
  const incomeByMonth = [74500, 91250, 84600, 112300, 113850, 128450];
  const expensesByMonth = [35200, 41400, 38750, 47200, 44550, 42680];
  for (let m = 0; m < 6; m++) {
    const incomeParts = [0.32, 0.26, 0.19, 0.14, 0.09];
    incomeParts.forEach((part, i) => add('income', `income-${m}-${i}`, `INC-${String((m + 1) * 100 + i).padStart(6, '0')}`, { ...customer(i), date: date(m - 5, m === 5 ? Math.max(1, Math.min(now.getDate(), 24) - i * 2) : 5 + i * 5), reference: ['Monthly skip services', 'Waste collection payment', 'Site clearance', 'Recycling services', 'Delivery & collection'][i], amount: Math.round(incomeByMonth[m] * part * 100) / 100, status: i === 4 ? 'Partial payment' : 'Paid' }));
    [0.4, 0.25, 0.18, 0.12, 0.05].forEach((part, i) => add('expenses', `expense-${m}-${i}`, `EXP-${String((m + 1) * 100 + i).padStart(6, '0')}`, { date: date(m - 5, m === 5 ? Math.max(1, Math.min(now.getDate(), 24) - i * 2) : 5 + i * 5), reference: ['Fleet diesel', 'Disposal facility fees', 'Vehicle servicing', 'Office & operations', 'Equipment supplies'][i], amount: Math.round(expensesByMonth[m] * part * 100) / 100, expenseType: ['Fuel & transport', 'Disposal fees', 'Maintenance', 'Office', 'Equipment'][i], status: 'Paid' }));
  }
  for (let i = 0; i < 5; i++) add('kickbacks', `kickback-${i + 1}`, ['KB-672819', 'KB-318465', 'KB-953127', 'KB-246893', 'KB-781354'][i], { ...customer(0), date: date(0, Math.max(1, now.getDate() - i * 2)), site: sites[i], jobNumber: 'JOB-291528', orderNumber: `PO-${4500 + i}`, items: [{ id: 'recycling-' + i, description: ['Cardboard — Box K4', 'Mixed paper', 'Scrap metal', 'Plastic packaging', 'Cardboard — Box K4'][i], quantity: 60 + i * 35, rate: [0.35, 0.45, 3.5, 0.6, 0.35][i], unit: 'Kg' }], vat: true, status: 'Approved' });
  add('statements', 'statement-1', 'STMT-582731', { ...customer(0), date: date(0, now.getDate()), fromDate: date(0, 1), toDate: date(0, 31), status: 'Generated' });
  add('kickback-statements', 'kb-statement-1', 'KBS-735192', { ...customer(0), date: date(0, now.getDate()), fromDate: date(0, 1), toDate: date(0, 31), status: 'Generated' });
  return records;
}
