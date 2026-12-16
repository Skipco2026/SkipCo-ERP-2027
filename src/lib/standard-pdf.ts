import type { jsPDF as JsPDF } from 'jspdf';
import type { Styles } from 'jspdf-autotable';
import type { CompanySettings } from './types';
import type { DocumentModel } from './documents';

type Color = [number, number, number];
type TableRenderer = typeof import('jspdf-autotable').autoTable;
const teal: Color = [43, 173, 181];
const ink: Color = [52, 52, 52];
const muted: Color = [119, 119, 119];
const white: Color = [255, 255, 255];
const left = 14;
const right = 196;
const width = right - left;
const bodyBottom = 278;
const secondColumn = 111;
const columnWidth = 85;

export interface PdfDensity {
  fontSize: number;
  verticalPadding: number;
  noteSize: number;
  noteLeading: number;
  layout: 'reference' | 'compact';
  summaryGap: number;
  notesGap: number;
}

/** Reference proportions first; reduce gaps before reducing type or adding pages. */
export const pdfDensities: PdfDensity[] = [
  { fontSize: 8.8, verticalPadding: 1.6, noteSize: 7.7, noteLeading: 3.7, layout: 'reference', summaryGap: 34, notesGap: 20 },
  { fontSize: 8.8, verticalPadding: 1.6, noteSize: 7.7, noteLeading: 3.7, layout: 'reference', summaryGap: 8, notesGap: 8 },
  { fontSize: 8, verticalPadding: 0.95, noteSize: 7.3, noteLeading: 3.15, layout: 'compact', summaryGap: 6, notesGap: 6 },
  { fontSize: 7.5, verticalPadding: 0.55, noteSize: 7.2, noteLeading: 3.1, layout: 'compact', summaryGap: 5, notesGap: 5 },
];

function text(doc: JsPDF, value: string, x: number, y: number, size = 8, color: Color = muted, bold = false, align: 'left' | 'right' | 'center' = 'left') {
  doc.setFont('helvetica', bold ? 'bold' : 'normal'); doc.setFontSize(size); doc.setTextColor(...color);
  doc.text(value.replaceAll('—', '-').replaceAll('·', '/'), x, y, { align });
}
function lines(doc: JsPDF, value: string, available: number, size: number, bold = false): string[] {
  if (!value) return [];
  doc.setFont('helvetica', bold ? 'bold' : 'normal'); doc.setFontSize(size);
  return doc.splitTextToSize(value.replaceAll('—', '-').replaceAll('·', '/'), available) as string[];
}
function continuationHeader(doc: JsPDF, model: DocumentModel, settings: CompanySettings) {
  text(doc, settings.name, left, 11, 9, teal, true);
  text(doc, `${model.code} / continued`, right, 11, 8, muted, false, 'right');
  doc.setDrawColor(225, 230, 230); doc.setLineWidth(.25); doc.line(left, 16, right, 16);
}
function tableColumns(model: DocumentModel): { [index: string]: Partial<Styles> } {
  let weights: number[];
  if (model.columns.length === 5) weights = [9, 89, 16, 30, 34];
  else if (model.columns.length === 4) weights = [50, 38, 42, 48];
  else if (model.columns.length === 6 && model.columns.includes('Balance')) weights = [25, 57, 18, 26, 26, 26];
  else if (model.columns.length === 6) weights = [8, 30, 27, 42, 45, 26];
  else weights = model.columns.map(() => 1);
  const numeric = new Set(['Weight (kg)', 'Unit price', 'Rate / kg', 'Total', 'Amount', 'Income', 'Expenses', 'Balance']);
  const sum = weights.reduce((total, value) => total + value, 0);
  const result: { [index: string]: Partial<Styles> } = {};
  weights.forEach((weight, index) => {
    result[index] = { cellWidth: width * weight / sum, halign: model.columns[index] === 'Qty' ? 'center' : numeric.has(model.columns[index]) ? 'right' : 'left' };
  });
  return result;
}

/** A4 geometry is measured in millimetres; all sections flow from actual content. */
export function renderStandardPdf(doc: JsPDF, model: DocumentModel, settings: CompanySettings, autoTable: TableRenderer, logo: string, density: PdfDensity) {
  const reference = density.layout === 'reference';
  const geometry = reference ? {
    legalY: 13.5, legalSize: 7.1, legalLeading: 3,
    logoY: 18, logoWidth: 60, logoHeight: 31, dividerMinimum: 56.5,
    titleY: 23.5, titleSize: 23.5, titleLeading: 8.2,
    metaY: 31.5, metaDoubleY: 37, metaLeading: 4.3, metaSize: 8.2,
    bandNameOffset: 10.5, bandTaglineOffset: 5.1, bandContactOffset: 10.3, bandContactLeading: 4.1, bandMinimum: 25.5,
    nameSize: 11.5, taglineSize: 8.2, contactSize: 8.1,
    partyGap: 7.4, partyNameGap: 5.6, partyNameSize: 10.2, partyNameLeading: 4.5,
    partySize: 8, partyLeading: 3.8, partyAfter: 5.6,
    labelSize: 8.1, valueSize: 9.2, valueGap: 5.6, valueLeading: 4.1, detailAfter: 8.7,
    noteLeft: 26, noteRight: 122, termsWidth: 84, notesWidth: 74, totalLeft: 122,
    headPadding: 2, headSize: 8.2,
  } : {
    legalY: 9, legalSize: 6.3, legalLeading: 2.6,
    logoY: 13, logoWidth: 54, logoHeight: 22.5, dividerMinimum: 43,
    titleY: 19.5, titleSize: 20, titleLeading: 7.3,
    metaY: 29.5, metaDoubleY: 34.5, metaLeading: 4.1, metaSize: 7.3,
    bandNameOffset: 6, bandTaglineOffset: 4.1, bandContactOffset: 5.7, bandContactLeading: 3.5, bandMinimum: 17.5,
    nameSize: 10.3, taglineSize: 7.2, contactSize: 7.3,
    partyGap: 5, partyNameGap: 4.7, partyNameSize: 9.4, partyNameLeading: 4,
    partySize: 7.4, partyLeading: 3.45, partyAfter: 3,
    labelSize: 7.5, valueSize: 8, valueGap: 4.6, valueLeading: 3.7, detailAfter: 3,
    noteLeft: left, noteRight: secondColumn, termsWidth: columnWidth, notesWidth: columnWidth, totalLeft: 116,
    headPadding: 1.8, headSize: 7.5,
  };

  const supplementalNotes: string[] = [];
  const bounded = (value: string, available: number, size: number, maxLines: number, label: string, bold = false, repeatInNotes = true) => {
    const wrapped = lines(doc, value, available, size, bold);
    if (wrapped.length <= maxLines) return wrapped;
    if (repeatInNotes) supplementalNotes.push(`${label}:\n${value}`);
    return [...wrapped.slice(0, maxLines - 1), repeatInNotes ? '(Continued in notes)' : '(Full details below)'];
  };

  // Logo and document identification, followed by the separate contact band in the reference.
  const legal = lines(doc, settings.legalName, width, geometry.legalSize, true);
  legal.forEach((line, i) => text(doc, line, left, geometry.legalY + i * geometry.legalLeading, geometry.legalSize, muted, true));
  const logoY = Math.max(geometry.logoY, geometry.legalY + Math.max(0, legal.length - 1) * geometry.legalLeading + 3);
  const properties = doc.getImageProperties(logo);
  const imageScale = Math.min(geometry.logoWidth / properties.width, geometry.logoHeight / properties.height);
  const logoHeight = properties.height * imageScale;
  doc.addImage(logo, left + 3, logoY + (geometry.logoHeight - logoHeight) / 2, properties.width * imageScale, logoHeight);
  const title = model.title.split('\n');
  const titleSize = title.length > 1 ? geometry.titleSize - 2 : geometry.titleSize;
  title.forEach((line, i) => text(doc, line, right, geometry.titleY + i * geometry.titleLeading, line.length > 18 ? titleSize - 3 : titleSize, ink, true, 'right'));
  let metaY = title.length > 1 ? geometry.metaDoubleY : geometry.metaY;
  for (const item of model.meta) {
    const label = item.label.replace(/number$/i, 'No.');
    text(doc, label, right - (reference ? 31 : 33), metaY, geometry.metaSize, muted, false, 'right');
    text(doc, item.value, right, metaY, geometry.metaSize + .1, ink, true, 'right');
    metaY += geometry.metaLeading;
  }
  const dividerY = Math.max(geometry.dividerMinimum, logoY + geometry.logoHeight + (reference ? 4 : 3), metaY + 2.2);
  doc.setDrawColor(...teal); doc.setLineWidth(reference ? .9 : .75); doc.line(left, dividerY, right, dividerY);

  const companyNames = bounded(settings.name, columnWidth, geometry.nameSize, 2, 'Trading name', true);
  const companyNameY = dividerY + geometry.bandNameOffset;
  companyNames.forEach((line, i) => text(doc, line, left, companyNameY + i * geometry.bandTaglineOffset, geometry.nameSize, teal, true));
  const taglineY = companyNameY + Math.max(1, companyNames.length) * geometry.bandTaglineOffset;
  const taglines = bounded(settings.tagline, columnWidth, geometry.taglineSize, 2, 'Company tagline');
  taglines.forEach((line, i) => text(doc, line, left, taglineY + i * geometry.bandContactLeading, geometry.taglineSize));
  const contactText = [settings.address, settings.phone, settings.email].filter(Boolean).join('\n');
  const contacts = bounded(contactText, columnWidth, geometry.contactSize, 4, 'Company contact details', false, false);
  const contactY = dividerY + geometry.bandContactOffset;
  contacts.forEach((line, i) => text(doc, line, right, contactY + i * geometry.bandContactLeading, geometry.contactSize, muted, false, 'right'));
  const contactBottom = contactY + Math.max(0, contacts.length - 1) * geometry.bandContactLeading + 3.5;
  const taglineBottom = taglineY + Math.max(0, taglines.length - 1) * geometry.bandContactLeading + 3.5;
  const bandBottom = Math.max(dividerY + geometry.bandMinimum, contactBottom, taglineBottom);
  doc.setDrawColor(221, 226, 226); doc.setLineWidth(.3); doc.line(left, bandBottom, right, bandBottom);

  const partyLabelY = bandBottom + geometry.partyGap;
  const partyNameY = partyLabelY + geometry.partyNameGap;
  text(doc, model.fromLabel.toUpperCase(), left, partyLabelY, geometry.labelSize, teal, true);
  text(doc, model.party.label.toUpperCase(), secondColumn, partyLabelY, geometry.labelSize, teal, true);
  const providerName = bounded(settings.name, columnWidth, geometry.partyNameSize, 3, 'Service provider name', true);
  const customerName = bounded(model.party.name, columnWidth, geometry.partyNameSize, 3, 'Customer name', true);
  providerName.forEach((line, i) => text(doc, line, left, partyNameY + i * geometry.partyNameLeading, geometry.partyNameSize, ink, true));
  customerName.forEach((line, i) => text(doc, line, secondColumn, partyNameY + i * geometry.partyNameLeading, geometry.partyNameSize, ink, true));
  const provider = [settings.address, settings.phone, settings.email, settings.vatNumber ? `VAT no. ${settings.vatNumber}` : ''].filter(Boolean).join('\n');
  const providerLines = bounded(provider, columnWidth, geometry.partySize, 8, 'Full service provider details');
  const customerLines = bounded(model.party.lines, columnWidth, geometry.partySize, 8, 'Full customer details');
  const providerY = partyNameY + providerName.length * geometry.partyNameLeading + 1;
  const customerY = partyNameY + customerName.length * geometry.partyNameLeading + 1;
  providerLines.forEach((line, i) => text(doc, line, left, providerY + i * geometry.partyLeading, geometry.partySize));
  customerLines.forEach((line, i) => text(doc, line, secondColumn, customerY + i * geometry.partyLeading, geometry.partySize));
  let y = Math.max(providerY + providerLines.length * geometry.partyLeading, customerY + customerLines.length * geometry.partyLeading) + geometry.partyAfter;
  for (let i = 0; i < model.details.length; i += 2) {
    const pair = model.details.slice(i, i + 2);
    let height = 0;
    pair.forEach((detail, column) => {
      const x = column === 0 ? left : secondColumn;
      const valueLines = bounded(detail.value, pair.length === 1 ? width : columnWidth, geometry.valueSize, 4, detail.label);
      text(doc, detail.label.toUpperCase(), x, y, geometry.labelSize, teal, true);
      valueLines.forEach((line, index) => text(doc, line, x, y + geometry.valueGap + index * geometry.valueLeading, geometry.valueSize, ink));
      height = Math.max(height, geometry.valueGap + valueLines.length * geometry.valueLeading);
    });
    y += height + geometry.detailAfter;
  }
  y += 1;

  const terms = lines(doc, model.terms, geometry.termsWidth, density.noteSize);
  const notesText = [model.notes || `Thank you for choosing ${settings.name}.`, ...supplementalNotes].filter(Boolean).join('\n\n');
  const notes = lines(doc, notesText, geometry.notesWidth, density.noteSize);
  const noteRows = Math.max(terms.length, notes.length);
  const initialNoteRows = Math.min(noteRows, 12);
  const totalsHeight = model.totals.reduce((sum, total) => sum + (total.grand ? 10.4 : 5.4), 0);
  const closingHeight = density.summaryGap + totalsHeight + density.notesGap + 7.4 + initialNoteRows * density.noteLeading + 2;
  let closingEnd = y;
  let closingDrawn = false;
  const columnStyles = tableColumns(model);

  function drawClosing(start: number) {
    // A bounded, content-relative gap replaces the old fixed 196 mm total position.
    let cursor = start + density.summaryGap;
    for (const total of model.totals) {
      if (total.grand) {
        doc.setDrawColor(208, 216, 217); doc.setLineWidth(.3); doc.line(geometry.totalLeft, cursor, right, cursor);
        text(doc, total.label, geometry.totalLeft, cursor + 5.6, 10.2, ink, true);
        text(doc, total.value, right, cursor + 5.6, 11.6, teal, true, 'right');
        doc.setDrawColor(...teal); doc.setLineWidth(.6); doc.line(geometry.totalLeft, cursor + 9, right, cursor + 9);
        cursor += 10.4;
      } else {
        text(doc, total.label, geometry.totalLeft, cursor + 3, 8, muted, true);
        text(doc, total.value, right, cursor + 3, 8.2, ink, true, 'right');
        cursor += 5.4;
      }
    }
    cursor += density.notesGap;
    text(doc, 'TERMS & CONDITIONS', geometry.noteLeft, cursor + 3, reference ? 8.2 : 7.6, teal, true);
    text(doc, 'NOTES', geometry.noteRight, cursor + 3, reference ? 8.2 : 7.6, teal, true);
    terms.slice(0, initialNoteRows).forEach((line, i) => text(doc, line, geometry.noteLeft, cursor + 7.4 + i * density.noteLeading, density.noteSize));
    notes.slice(0, initialNoteRows).forEach((line, i) => text(doc, line, geometry.noteRight, cursor + 7.4 + i * density.noteLeading, density.noteSize));
    closingEnd = cursor + 7.4 + initialNoteRows * density.noteLeading + 2;
  }

  autoTable(doc, {
    startY: y,
    head: [model.columns.map((heading, index) => ({ content: heading.toUpperCase(), styles: { halign: columnStyles[index]?.halign || 'left' } }))],
    body: model.rows.length ? model.rows : [[{ content: 'No transactions in this period.', colSpan: model.columns.length }]],
    foot: [[{ content: '', colSpan: model.columns.length, styles: { minCellHeight: closingHeight, cellPadding: 0, fillColor: white, lineWidth: 0 } }]],
    margin: { left, right: 14, top: 23, bottom: 19 },
    tableWidth: width,
    theme: 'plain',
    pageBreak: 'auto',
    rowPageBreak: 'avoid',
    showHead: 'everyPage',
    showFoot: 'lastPage',
    styles: { font: 'helvetica', fontSize: density.fontSize, cellPadding: { top: density.verticalPadding, bottom: density.verticalPadding, left: 2.2, right: 2.2 }, textColor: [105, 111, 112], lineColor: [228, 232, 232], lineWidth: { bottom: .18 }, overflow: 'linebreak', valign: 'middle' },
    headStyles: { fillColor: teal, textColor: white, fontSize: geometry.headSize, fontStyle: 'bold', cellPadding: { top: geometry.headPadding, bottom: geometry.headPadding, left: 2.2, right: 2.2 } },
    footStyles: { fillColor: white, lineWidth: 0, cellPadding: 0 },
    columnStyles,
    willDrawPage: data => { if (data.pageNumber > 1) continuationHeader(doc, model, settings); },
    didDrawCell: data => {
      if (data.section === 'foot' && data.column.index === 0 && !closingDrawn) {
        closingDrawn = true;
        drawClosing(data.cell.y);
      }
    },
  });

  // Preserve long terms and notes on continuation pages, without clipping content.
  let offset = initialNoteRows;
  y = closingEnd + 3;
  while (offset < noteRows) {
    if (y + 7.4 + density.noteLeading > bodyBottom) { doc.addPage(); continuationHeader(doc, model, settings); y = 23; }
    const capacity = Math.max(1, Math.floor((bodyBottom - y - 7.4) / density.noteLeading));
    const take = Math.min(capacity, noteRows - offset);
    text(doc, 'TERMS & CONDITIONS / CONTINUED', geometry.noteLeft, y + 3, 7.6, teal, true);
    text(doc, 'NOTES / CONTINUED', geometry.noteRight, y + 3, 7.6, teal, true);
    terms.slice(offset, offset + take).forEach((line, i) => text(doc, line, geometry.noteLeft, y + 7.4 + i * density.noteLeading, density.noteSize));
    notes.slice(offset, offset + take).forEach((line, i) => text(doc, line, geometry.noteRight, y + 7.4 + i * density.noteLeading, density.noteSize));
    offset += take; y += 7.4 + take * density.noteLeading + 3;
  }

  const footerLine = (value: string, available: number) => {
    const result = lines(doc, value.replaceAll('\n', ', '), available, 6.5);
    return result.length > 1 ? result[0].replace(/\s+\S*$/, '') + '…' : result[0] || '';
  };
  const count = doc.getNumberOfPages();
  for (let page = 1; page <= count; page++) {
    doc.setPage(page); doc.setDrawColor(224, 230, 230); doc.setLineWidth(.25); doc.line(left, 282, right, 282);
    text(doc, footerLine(settings.name, 83), left, 286.4, 6.5, muted, true);
    text(doc, footerLine(settings.phone + ' | ' + settings.email, 90), right, 286.4, 6.5, muted, false, 'right');
    text(doc, footerLine(settings.address, 83), left, 290.2, 6.5);
    text(doc, `Page ${page} of ${count}`, right, 290.2, 6.5, muted, false, 'right');
  }
}
