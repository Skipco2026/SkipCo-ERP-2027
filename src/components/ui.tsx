'use client';

import { ReactNode, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, FilePlus2, FileText, Plus, RotateCcw, Truck, UserPlus, Wallet, X } from 'lucide-react';
import { EntityKind } from '@/lib/types';

export function Brand({ logo, className = '' }: { logo?: string; className?: string }) {
  if (logo) return <div className={`custom-brand ${className}`}><img src={logo} alt="SkipCo Solutions company logo" /></div>;
  return <div className={`brand ${className}`} aria-label="SkipCo Solutions"><div className="brand-name"><strong>SKIP</strong><span>CO</span></div><div className="brand-tagline">SOLUTIONS</div></div>;
}

export function StatusBadge({ status }: { status?: string }) {
  const color = ['Paid', 'Completed', 'Accepted', 'Active', 'Approved'].includes(status || '') ? 'green' : ['Overdue', 'Cancelled', 'Declined'].includes(status || '') ? 'red' : ['Pending', 'Partial payment', 'In progress'].includes(status || '') ? 'amber' : ['Scheduled', 'Sent'].includes(status || '') ? 'blue' : 'gray';
  return <span className={`status-badge ${color}`}><span />{status || 'Draft'}</span>;
}

export function Modal({ title, subtitle, children, footer, onClose, wide = false, className = '' }: { title: string; subtitle?: string; children: ReactNode; footer?: ReactNode; onClose: () => void; wide?: boolean; className?: string }) {
  const [mounted, setMounted] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useEffect(() => { setMounted(true); }, []);
  useEffect(() => {
    if (!mounted) return;
    const previous = document.activeElement as HTMLElement;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const timer = setTimeout(() => ref.current?.focus(), 30);
    const keydown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopPropagation(); onClose(); }
      if (e.key === 'Tab' && ref.current) {
        const items = Array.from(ref.current.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex="0"]')).filter(el => el.offsetParent !== null);
        const first = items[0], last = items[items.length - 1];
        if (e.shiftKey && (document.activeElement === first || document.activeElement === ref.current)) { e.preventDefault(); last?.focus(); }
        if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus(); }
      }
    };
    document.addEventListener('keydown', keydown);
    return () => { clearTimeout(timer); document.body.style.overflow = overflow; document.removeEventListener('keydown', keydown); previous?.focus(); };
  }, [mounted, onClose]);
  if (!mounted) return null;
  return createPortal(<div className="modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}><div className={`modal ${wide ? 'modal-wide' : ''} ${className}`} role="dialog" aria-modal="true" aria-labelledby={titleId} ref={ref} tabIndex={-1}><div className="modal-header"><div><h2 id={titleId}>{title}</h2>{subtitle && <p>{subtitle}</p>}</div><button type="button" className="icon-button" aria-label="Close dialog" onClick={onClose}><X size={20} /></button></div><div className="modal-content">{children}</div>{footer && <div className="modal-footer">{footer}</div>}</div></div>, document.body);
}

export function CreateMenu({ onCreate }: { onCreate: (kind: EntityKind) => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const close = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);
  const options = [{ kind: 'invoices', label: 'New invoice', icon: FilePlus2 }, { kind: 'quotes', label: 'New quote', icon: FileText }, { kind: 'jobs', label: 'New job', icon: Truck }, { kind: 'customers', label: 'New customer', icon: UserPlus }, { kind: 'income', label: 'Record income', icon: Wallet }] as const;
  return <div className="dropdown-wrap" ref={ref}><button className="button primary" onClick={() => setOpen(!open)} aria-expanded={open}><Plus size={17} />Create new<ChevronDown size={15} /></button>{open && <div className="dropdown-menu create-dropdown"><div className="dropdown-heading">WHAT WOULD YOU LIKE TO CREATE?</div>{options.map(({ kind, label, icon: Icon }) => <button key={kind} onClick={() => { setOpen(false); onCreate(kind); }}><Icon size={17} /><span>{label}</span><Plus size={14} /></button>)}</div>}</div>;
}

export function SignaturePad({ value, onChange, label }: { value?: string; onChange: (value: string) => void; label: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  useEffect(() => {
    const context = canvas.current?.getContext('2d');
    if (!context) return;
    context.clearRect(0, 0, 640, 160);
    if (value) { const img = new Image(); img.onload = () => context.drawImage(img, 0, 0, 640, 160); img.src = value; }
  }, [value]);
  const point = (event: React.PointerEvent<HTMLCanvasElement>) => { const rect = event.currentTarget.getBoundingClientRect(); return [(event.clientX - rect.left) * 640 / rect.width, (event.clientY - rect.top) * 160 / rect.height]; };
  return <div className="signature-input"><div className="signature-label"><span>{label}</span><button type="button" onClick={() => onChange('')}><RotateCcw size={12} />Clear</button></div><canvas ref={canvas} width={640} height={160} aria-label={label + '. Draw your signature here.'} onPointerDown={e => { drawing.current = true; e.currentTarget.setPointerCapture(e.pointerId); const context = canvas.current?.getContext('2d'); const [x, y] = point(e); if (context) { context.beginPath(); context.moveTo(x, y); context.lineWidth = 2.5; context.strokeStyle = '#243a3b'; context.lineCap = 'round'; } }} onPointerMove={e => { if (!drawing.current) return; const [x, y] = point(e); const context = canvas.current?.getContext('2d'); context?.lineTo(x, y); context?.stroke(); }} onPointerUp={() => { drawing.current = false; onChange(canvas.current?.toDataURL('image/png') || ''); }} onPointerCancel={() => { drawing.current = false; }} />{!value && <span className="signature-hint">Draw signature here</span>}</div>;
}

export function EmptyState({ title, description, action }: { title: string; description: string; action?: ReactNode }) {
  return <div className="empty-state"><span className="empty-icon"><FileText size={25} /></span><h3>{title}</h3><p>{description}</p>{action}</div>;
}
export function SavedIndicator() { return <span className="saved-indicator"><Check size={13} />All changes saved</span>; }
