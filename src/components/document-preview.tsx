'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { PDFDocumentLoadingTask, PDFDocumentProxy, RenderTask } from 'pdfjs-dist';
import { AlertCircle, FileCheck2, Loader2, Printer, RefreshCw } from 'lucide-react';
import type { CompanySettings } from '@/lib/types';
import type { DocumentModel } from '@/lib/documents';
import { createDocumentPdf } from '@/lib/document-pdf';
import { Modal } from './ui';

function PdfPage({ pdf, number }: { pdf: PDFDocumentProxy; number: number }) {
  const holder = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [visible, setVisible] = useState(number === 1);
  const [rendered, setRendered] = useState(false);
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    if (!holder.current) return;
    const observer = new IntersectionObserver(entries => setVisible(entries.some(entry => entry.isIntersecting)), { rootMargin: '700px' });
    observer.observe(holder.current); return () => observer.disconnect();
  }, []);
  useEffect(() => {
    if (!visible || !canvas.current) return;
    let disposed = false;
    let renderTask: RenderTask | undefined;
    const target = canvas.current;
    setError(''); setRendered(false);
    void (async () => {
      try {
        const page = await pdf.getPage(number);
        if (disposed) return;
        const viewport = page.getViewport({ scale: Math.max(2, Math.min(window.devicePixelRatio || 1, 2) * 1.5) });
        const context = target.getContext('2d');
        if (!context) throw new Error('Your browser could not display this page.');
        target.width = Math.ceil(viewport.width); target.height = Math.ceil(viewport.height);
        renderTask = page.render({ canvas: target, canvasContext: context, viewport });
        await renderTask.promise;
        if (disposed) return;
        setRendered(true);
        const content = await page.getTextContent();
        if (!disposed) setText(content.items.flatMap(item => 'str' in item ? [item.str] : []).join(' '));
      } catch (e) {
        if (!disposed && !(e instanceof Error && e.name === 'RenderingCancelledException')) setError('This page could not be displayed. Close and reopen the preview to try again.');
      }
    })();
    return () => { disposed = true; renderTask?.cancel(); };
  }, [pdf, number, visible]);
  return <section className="pdf-page-shell" aria-label={`Page ${number} of ${pdf.numPages}`}>
    <div className="pdf-page" ref={holder} data-rendered={rendered ? 'true' : 'false'}>
      <canvas ref={canvas} className="pdf-page-canvas" aria-hidden="true" />
      {!rendered && <div className="pdf-page-placeholder">{error ? <><AlertCircle size={20} /><p>{error}</p></> : <><Loader2 size={21} className="spin" /><span>Preparing page {number}…</span></>}</div>}
      <p className="sr-only pdf-page-text">{text}</p>
    </div>
    <div className="pdf-page-caption">Page {number} of {pdf.numPages}</div>
  </section>;
}

/** Fallback for browsers which do not allow their native PDF viewer to print. */
async function printRenderedPdf(pdf: PDFDocumentProxy, filename: string) {
  const pages: string[] = [];
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const viewport = page.getViewport({ scale: 300 / 72 });
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(viewport.width); canvas.height = Math.ceil(viewport.height);
    const context = canvas.getContext('2d'); if (!context) throw new Error('Unable to prepare this document for printing.');
    await page.render({ canvas, canvasContext: context, viewport }).promise;
    pages.push(canvas.toDataURL('image/png'));
    canvas.width = 0; canvas.height = 0;
  }
  const frame = document.createElement('iframe');
  frame.className = 'pdf-print-frame'; frame.title = 'Print document'; frame.setAttribute('aria-hidden', 'true');
  document.body.appendChild(frame);
  const frameDocument = frame.contentDocument;
  if (!frameDocument) { frame.remove(); throw new Error('Your browser could not open its print dialog.'); }
  frameDocument.open();
  frameDocument.write('<!doctype html><html><head><style>@page{size:A4 portrait;margin:0}html,body{margin:0;padding:0}img{display:block;width:210mm;height:297mm;break-after:page;page-break-after:always;print-color-adjust:exact;-webkit-print-color-adjust:exact}img:last-child{break-after:auto;page-break-after:auto}</style></head><body></body></html>');
  frameDocument.close(); frameDocument.title = filename;
  await Promise.all(pages.map(source => new Promise<void>((resolve, reject) => {
    const image = frameDocument.createElement('img'); image.alt = 'Document page';
    image.onload = () => resolve(); image.onerror = () => reject(new Error('A print page could not be prepared.'));
    image.src = source; frameDocument.body.appendChild(image);
  })));
  frame.contentWindow?.addEventListener('afterprint', () => setTimeout(() => frame.remove(), 500), { once: true });
  frame.contentWindow?.focus(); frame.contentWindow?.print();
  setTimeout(() => frame.remove(), 120000);
}

type ReadyPdf = { pdf: PDFDocumentProxy; url: string };
export function DocumentPreview({ model, settings, onClose, notify }: { model: DocumentModel; settings: CompanySettings; onClose: () => void; notify: (message: string, error?: boolean) => void }) {
  const [ready, setReady] = useState<ReadyPdf | null>(null);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const [printing, setPrinting] = useState(false);
  const [frameReady, setFrameReady] = useState(false);
  const frame = useRef<HTMLIFrameElement>(null);
  const printButton = useRef<HTMLButtonElement>(null);
  const titleRestore = useRef<(() => void) | null>(null);
  useEffect(() => {
    let disposed = false;
    let url: string | undefined;
    let task: PDFDocumentLoadingTask | undefined;
    setReady(null); setError(''); setFrameReady(false);
    void (async () => {
      try {
        const [blob, pdfjs] = await Promise.all([createDocumentPdf(model, settings), import('pdfjs-dist')]);
        if (disposed) return;
        pdfjs.GlobalWorkerOptions.workerSrc = '/pdfjs/pdf.worker.min.mjs';
        url = URL.createObjectURL(blob);
        task = pdfjs.getDocument({ data: new Uint8Array(await blob.arrayBuffer()), standardFontDataUrl: '/pdfjs/standard_fonts/', wasmUrl: '/pdfjs/wasm/' });
        const pdf = await task.promise;
        if (disposed) return;
        setReady({ pdf, url });
      } catch (e) {
        if (!disposed) { console.error(e); setError('We could not prepare this document. Your saved record has not changed. Please try again.'); }
      }
    })();
    return () => { disposed = true; if (url) URL.revokeObjectURL(url); void task?.destroy(); titleRestore.current?.(); };
  }, [model, settings, retry]);

  const print = useCallback(async () => {
    if (!ready || printing) return;
    setPrinting(true);
    const previousTitle = document.title;
    document.title = model.filename.replace(/\.pdf$/i, '');
    const restore = () => { if (document.title === model.filename.replace(/\.pdf$/i, '')) document.title = previousTitle; };
    titleRestore.current = restore;
    try {
      const pdfWindow = frame.current?.contentWindow;
      if (pdfWindow && frameReady && navigator.pdfViewerEnabled !== false) {
        try { pdfWindow.focus(); pdfWindow.print(); }
        catch { await printRenderedPdf(ready.pdf, model.filename); }
      } else await printRenderedPdf(ready.pdf, model.filename);
    } catch (e) {
      console.error(e); notify('The print dialog could not be opened. Please try again in your browser.', true);
    } finally {
      setTimeout(() => { restore(); titleRestore.current = null; setPrinting(false); requestAnimationFrame(() => printButton.current?.focus()); }, 1500);
    }
  }, [ready, printing, frameReady, model.filename, notify]);
  useEffect(() => {
    const key = (event: KeyboardEvent) => { if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'p') { event.preventDefault(); void print(); } };
    window.addEventListener('keydown', key); return () => window.removeEventListener('keydown', key);
  }, [print]);

  return <Modal title="Document preview" subtitle={`${model.code} · ${settings.name}`} onClose={onClose} wide className="preview-modal pdf-preview-modal">
    <div className="preview-toolbar">
      <span><FileCheck2 size={14} />A4{ready ? ` · ${ready.pdf.numPages} ${ready.pdf.numPages === 1 ? 'page' : 'pages'} · Exact print preview` : ' · Preparing preview…'}</span>
      <button ref={printButton} className="button primary" onClick={() => void print()} disabled={!ready || printing}>{printing ? <Loader2 size={14} className="spin" /> : <Printer size={14} />}Print</button>
    </div>
    <p className="pdf-print-hint">To save a copy, choose <strong>Save as PDF</strong> in the print dialog.</p>
    <h1 className="sr-only pdf-document-title">{model.title.replaceAll('\n', ' ')}</h1>
    {error ? <div className="pdf-error" role="alert"><AlertCircle size={26} /><h3>Let’s try that again</h3><p>{error}</p><button className="button secondary" onClick={() => setRetry(value => value + 1)}><RefreshCw size={14} />Try again</button></div> : ready ? <div className="pdf-pages" data-document-code={model.code} data-page-count={ready.pdf.numPages}>{Array.from({ length: ready.pdf.numPages }, (_, index) => <PdfPage key={index + 1} pdf={ready.pdf} number={index + 1} />)}</div> : <div className="pdf-loading" role="status"><Loader2 size={25} className="spin" /><h3>Preparing your print preview</h3><p>Your preview and printed document use the same PDF.</p></div>}
    {ready && <iframe ref={frame} className="pdf-print-frame" src={ready.url} onLoad={() => setFrameReady(true)} title="Print-ready PDF" aria-hidden="true" tabIndex={-1} />}
  </Modal>;
}
