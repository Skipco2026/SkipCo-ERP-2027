import type { jsPDF as JsPDF } from 'jspdf';
import type { CompanySettings } from './types';
import { disposalDeclaration, type DocumentModel } from './documents';
import { pdfDensities, renderStandardPdf } from './standard-pdf';

type Color = [number, number, number];
type TableRenderer = typeof import('jspdf-autotable').autoTable;
const teal: Color = [38, 167, 171];
const ink: Color = [52, 67, 59];
const muted: Color = [125, 137, 129];
const black: Color = [0, 0, 0];
const white: Color = [255, 255, 255];

function write(doc: JsPDF, value: string, x: number, y: number, size = 8, color: Color = muted, bold = false, align: 'left' | 'right' | 'center' = 'left') {
  doc.setFont('helvetica', bold ? 'bold' : 'normal');
  doc.setFontSize(size);
  doc.setTextColor(...color);
  doc.text(value.replaceAll('—', '-').replaceAll('·', '/'), x, y, { align });
}
function wrap(doc: JsPDF, value: string, width: number, size = 8, bold = false): string[] {
  doc.setFont('helvetica', bold ? 'bold' : 'normal'); doc.setFontSize(size);
  return doc.splitTextToSize(value.replaceAll('—', '-'), width) as string[];
}
function imageFit(doc: JsPDF, image: string, x: number, y: number, maxWidth: number, maxHeight: number) {
  const properties = doc.getImageProperties(image);
  const scale = Math.min(maxWidth / properties.width, maxHeight / properties.height);
  const width = properties.width * scale, height = properties.height * scale;
  doc.addImage(image, x, y + (maxHeight - height) / 2, width, height);
}
async function logoImage(dark = false) {
  await Promise.all([document.fonts.load('800 188px "Barlow Condensed"'), document.fonts.load('300 188px "Barlow Condensed"'), document.fonts.load('400 35px Inter')]);
  const canvas = document.createElement('canvas'); canvas.width = 600; canvas.height = 244;
  const ctx = canvas.getContext('2d'); if (!ctx) throw new Error('Unable to prepare the company logo.');
  ctx.fillStyle = dark ? '#000000' : '#ffffff'; ctx.fillRect(0, 0, 600, 244);
  ctx.strokeStyle = dark ? '#00c5d2' : '#38bdbb'; ctx.lineWidth = 16;
  ctx.beginPath(); ctx.moveTo(8, 124); ctx.lineTo(8, 232); ctx.lineTo(200, 232); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(420, 8); ctx.lineTo(592, 8); ctx.lineTo(592, 108); ctx.stroke();
  ctx.fillStyle = dark ? '#ffffff' : '#172122'; ctx.font = '800 188px "Barlow Condensed"'; ctx.fillText('SKIP', 40, 187);
  const skipWidth = ctx.measureText('SKIP').width;
  ctx.font = '300 188px "Barlow Condensed"'; ctx.fillText('CO', 40 + skipWidth + 16, 187);
  ctx.font = '400 35px Inter'; let x = 222;
  for (const c of 'SOLUTIONS') { ctx.fillText(c, x, 241); x += ctx.measureText(c).width + 14; }
  return canvas.toDataURL('image/png');
}

async function certificatePdf(doc: JsPDF, model: DocumentModel, settings: CompanySettings, autoTable: TableRenderer) {
  const certificate = model.certificate!;
  const accent: Color = [94, 218, 224];
  const pale: Color = [202, 243, 245];
  const gray: Color = [119, 119, 119];
  const charcoal: Color = [48, 48, 48];
  const logo = settings.logo || await logoImage(true);
  const legalPrefix = settings.legalName.toLowerCase().endsWith(settings.name.toLowerCase()) ? settings.legalName.slice(0, -settings.name.length).trim() : settings.legalName;
  const extraDetails: string[][] = [];

  doc.setFillColor(...black); doc.rect(0, 0, 210, 45.7, 'F');
  write(doc, legalPrefix, 17.5, 8, 6.2, white);
  imageFit(doc, logo, 17.5, 12.8, 62, 25.7);
  write(doc, 'JOB NUMBER', 169, 10, 14.5, white, true, 'center');
  write(doc, certificate.jobNumber, 169, 16.1, 11.7, white, false, 'center');
  write(doc, 'ORDER NUMBER', 169, 25.3, 14.5, white, true, 'center');
  const orderLines = wrap(doc, certificate.orderNumber || '________________', 68, 11.1);
  orderLines.slice(0, 2).forEach((line, i) => write(doc, line, 169, 31.5 + i * 4.2, 11.1, white, false, 'center'));
  if (orderLines.length > 2) extraDetails.push(['Order number', certificate.orderNumber]);
  doc.setFillColor(...accent); doc.triangle(117.8, 54.2, 133.4, 38.7, 133.4, 54.2, 'F'); doc.rect(133.4, 38.7, 76.6, 15.5, 'F');

  doc.setDrawColor(...black); doc.setLineWidth(1.05); doc.roundedRect(32.8, 59, 144.4, 16.7, 8.2, 8.2, 'S');
  write(doc, 'Certificate of Disposal', 105, 70.4, 27.1, charcoal, true, 'center');
  const declarationLines = wrap(doc, disposalDeclaration, 169, 10.2);
  declarationLines.forEach((line, i) => write(doc, line, 21.5, 87.2 + i * 5.3, 10.2, gray));

  const customerLine = `CUSTOMER: ${certificate.customer}${certificate.assignedTo ? '  |  ASSIGNED TO: ' + certificate.assignedTo.replaceAll('\n', ', ') : ''}`;
  const customerLines = wrap(doc, customerLine, 169, 7.2);
  write(doc, customerLines[0] || '', 21.5, 116.5, 7.2, gray);
  if (customerLines.length > 1) extraDetails.push(['Customer / assignment', customerLine]);
  const materialLines = wrap(doc, 'MATERIALS: ' + certificate.materials.join('; '), 169, 7.2);
  const materialsInAppendix = materialLines.length > 2;
  if (materialsInAppendix) write(doc, `MATERIALS: ${certificate.materials.length} line items — full materials and quantities are listed in the supporting schedule.`, 21.5, 121, 7.2, gray);
  else materialLines.forEach((line, i) => write(doc, line, 21.5, 121 + i * 3.3, 7.2, gray));

  function field(label: string, value: string, x: number, y: number, width: number, maxLines = 2, size = 10.5) {
    write(doc, label, x, y, 12.1, charcoal, true);
    const lines = wrap(doc, value || '____________________', width, size);
    const shown = lines.slice(0, maxLines);
    if (lines.length > maxLines) {
      extraDetails.push([label, value]);
      let last = shown[shown.length - 1];
      doc.setFontSize(size);
      while (doc.getTextWidth(last + '...') > width && last.length) last = last.slice(0, -1);
      shown[shown.length - 1] = last + '...';
    }
    shown.forEach((line, i) => write(doc, line, x, y + 6.5 + i * 4.2, size, charcoal));
  }
  function panel(top: number, collection: boolean) {
    const sign = collection ? certificate.collection : certificate.disposal;
    const shift = top - 126.5;
    doc.setDrawColor(...black); doc.setLineWidth(1); doc.roundedRect(15, top, 187, 62, 2, 2, 'S');
    doc.setFillColor(...pale); doc.roundedRect(74, top + 2.3, 63, 9.5, 4.7, 4.7, 'F');
    write(doc, collection ? 'COLLECTION DETAILS' : 'DISPOSAL DETAILS', 105.5, top + 8.8, 14, black, true, 'center');
    field(collection ? 'COLLECTION DATE' : 'DISPOSAL DATE', sign.date, 18.7, 151.5 + shift, 50, 1, 11);
    field(collection ? 'SITE' : 'DISPOSAL SITE', sign.site, 18.7, 171.2 + shift, 50, 2, 10.1);
    field(collection ? 'PACKAGING:' : 'DISPOSAL METHOD', collection ? certificate.packing : certificate.disposal.method, 72, 151.5 + shift, 56, 3, 10.3);
    if (collection) field('QUANTITY / VOLUME', certificate.quantityVolume, 72, 171.2 + shift, 56, 2, 10.3);
    else {
      const description = wrap(doc, 'The same materials and quantities listed above are recorded at disposal.', 54, 7.7);
      description.forEach((line, i) => write(doc, line, 72, 178 + shift + i * 3.5, 7.7, gray));
    }
    const heading = collection ? 'COLLECTION SIGN-OFF' : 'DISPOSAL SIGN-OFF';
    write(doc, heading, 134.5, 147.1 + shift, 12.1, charcoal);
    doc.setDrawColor(...charcoal); doc.setLineWidth(.35); doc.line(134.5, 148.1 + shift, 134.5 + doc.getTextWidth(heading), 148.1 + shift);
    write(doc, 'SIGN-OFF REPRESENTATIVE', 134.5, 158.2 + shift, 9.7, charcoal, true);
    const names = wrap(doc, sign.name || 'Name: ____________________', 55, 8.8);
    names.slice(0, 2).forEach((line, i) => write(doc, line, 134.5, 163.5 + shift + i * 3.6, 8.8, charcoal));
    if (names.length > 2) extraDetails.push([heading + ' representative', sign.name]);
    doc.setDrawColor(...black); doc.setLineWidth(.3); doc.roundedRect(134.8, 168.2 + shift, 54.5, 16.6, 2.5, 2.5, 'S');
    if (sign.signature) imageFit(doc, sign.signature, 137, 170.1 + shift, 50.1, 12.8);
  }
  panel(126.5, true);
  panel(201.2, false);

  if (model.notes) extraDetails.push(['Job notes', model.notes]);
  if (materialsInAppendix) extraDetails.unshift(['Materials collected and disposed of', certificate.materials.join('\n')]);
  if (extraDetails.length) {
    doc.addPage();
    autoTable(doc, {
      startY: 39, margin: { top: 39, bottom: 25, left: 15, right: 8 },
      head: [['Supporting detail', 'Information']], body: extraDetails,
      theme: 'plain', styles: { font: 'helvetica', fontSize: 9, cellPadding: 4, lineWidth: { bottom: .2 }, lineColor: [225, 232, 231], overflow: 'linebreak', textColor: charcoal },
      headStyles: { fillColor: accent, textColor: black, fontStyle: 'bold' }, columnStyles: { 0: { cellWidth: 52 } },
      willDrawPage: () => {
        doc.setFillColor(...black); doc.rect(0, 0, 210, 28, 'F');
        imageFit(doc, logo, 15, 5, 39, 17);
        write(doc, 'CERTIFICATE OF DISPOSAL', 201, 11, 13, white, true, 'right');
        write(doc, certificate.jobNumber + ' / Supporting details', 201, 19, 9, white, false, 'right');
      },
    });
  }
  const count = doc.getNumberOfPages();
  for (let page = 1; page <= count; page++) {
    doc.setPage(page); doc.setFillColor(...accent); doc.rect(0, 281, 210, 16, 'F');
    const left = wrap(doc, legalPrefix + '\n' + settings.name, 96, 9.8).slice(0, 3);
    left.forEach((line, i) => write(doc, line, 6, 287.4 + i * 4.5, 9.8, black));
    write(doc, settings.email, 205, 287.4, 9.8, black, false, 'right');
    const address = wrap(doc, settings.address.replaceAll('\n', ', '), 96, 9.6).slice(0, 2);
    address.forEach((line, i) => write(doc, line, 205, 292.2 + i * 3.7, 9.6, black, false, 'right'));
    if (count > 1) write(doc, `Page ${page} of ${count}`, 201, 278, 7, gray, false, 'right');
  }
}

/** One canonical PDF is used by both the preview and the Print action. */
export async function createDocumentPdf(model: DocumentModel, settings: CompanySettings): Promise<Blob> {
  const [{ jsPDF }, { autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
  const newDocument = () => {
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true });
    doc.setProperties({ title: model.filename.replace(/\.pdf$/i, ''), subject: model.title.replaceAll('\n', ' '), author: settings.name, creator: 'SkipCo Workspace' });
    return doc;
  };
  if (model.certificate) {
    const doc = newDocument();
    await certificatePdf(doc, model, settings, autoTable);
    return doc.output('blob');
  }
  const logo = settings.logo || await logoImage();
  let selected: JsPDF | undefined;
  let fewestPages = Number.POSITIVE_INFINITY;
  for (const density of pdfDensities) {
    const candidate = newDocument();
    renderStandardPdf(candidate, model, settings, autoTable, logo, density);
    const pages = candidate.getNumberOfPages();
    // Keep the roomiest layout when two choices use the same number of pages.
    if (pages < fewestPages) { selected = candidate; fewestPages = pages; }
    if (pages === 1) break;
  }
  if (!selected) throw new Error('Could not prepare the document.');
  return selected.output('blob');
}
