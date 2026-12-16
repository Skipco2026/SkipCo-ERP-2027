'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDownLeft, ArrowLeftRight, ArrowRight, ArrowUpRight, Bell, BookOpen, Building2, ChartNoAxesCombined, Check, ChevronDown, ChevronRight, CircleHelp, ClipboardList, FileCheck2, FileText, Home, LayoutDashboard, Leaf, LifeBuoy, Loader2, Menu, Package, Plus, ReceiptText, RefreshCw, Search, Settings2, ShieldCheck, Sparkles, Trash2, Truck, Users, Wallet, X } from 'lucide-react';
import { BusinessRecord, customerName, EntityKind, entityKinds, labels, RecordData, View, WorkspaceData } from '@/lib/types';
import { buildBalanceDocument, buildDocument, DocumentModel } from '@/lib/documents';
import { Brand, EmptyState, Modal } from './ui';
import { Dashboard } from './dashboard';
import { RecordsPage } from './record-list';
import { CategoryManager, RecordEditor } from './record-editor';
import { DocumentPreview } from './document-preview';
import { BalancePage, SettingsPage } from './workspace-panels';

const navGroups = [
  { label: 'WORKSPACE', items: [{ view: 'overview', label: 'Overview', icon: LayoutDashboard }, { view: 'customers', label: 'Customers', icon: Users }, { view: 'products', label: 'Products & services', icon: Package }] },
  { label: 'OPERATIONS', items: [{ view: 'invoices', label: 'Invoices', icon: ReceiptText }, { view: 'quotes', label: 'Quotes', icon: FileText }, { view: 'jobs', label: 'Jobs', icon: Truck }] },
  { label: 'FINANCE', items: [{ view: 'income', label: 'Income', icon: ArrowDownLeft }, { view: 'expenses', label: 'Expenses', icon: ArrowUpRight }, { view: 'kickbacks', label: 'Kickbacks', icon: ArrowLeftRight }, { view: 'balance', label: 'Financial balance', icon: ChartNoAxesCombined }] },
] as const;
const validViews: string[] = ['overview', 'balance', 'settings', ...entityKinds];
function viewTitle(view: View) { return view === 'overview' ? 'Overview' : view === 'settings' ? 'Settings' : view === 'balance' ? 'Financial balance' : labels[view].title; }

export default function Workspace({ initialWorkspace, initialView = 'overview' }: { initialWorkspace: WorkspaceData; initialView?: View }) {
  const [workspace, setWorkspace] = useState(initialWorkspace);
  const [view, setView] = useState<View>(initialView);
  const [month, setMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [editor, setEditor] = useState<{ kind: EntityKind; record?: BusinessRecord; initial?: RecordData } | null>(null);
  const [preview, setPreview] = useState<DocumentModel | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<BusinessRecord | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [categoriesOpen, setCategoriesOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [notificationsRead, setNotificationsRead] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [workspaceOpen, setWorkspaceOpen] = useState(false);
  const [toast, setToast] = useState<{ message: string; error: boolean; id: number } | null>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const searchRef = useRef<HTMLDivElement>(null);
  const notificationRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);
  const workspaceRef = useRef<HTMLDivElement>(null);
  const notify = useCallback((message: string, error = false) => setToast({ message, error, id: Date.now() }), []);
  const closeEditor = useCallback(() => setEditor(null), []);
  const closePreview = useCallback(() => setPreview(null), []);
  const closeCategories = useCallback(() => setCategoriesOpen(false), []);
  const closeHelp = useCallback(() => setHelpOpen(false), []);
  const onNavigate = useCallback((next: View) => {
    setView(next); setMobileOpen(false); setProfileOpen(false); setWorkspaceOpen(false); setNotificationsOpen(false); setSearchOpen(false);
    const url = next === 'overview' ? '/' : `/?view=${next}`;
    window.history.pushState({ view: next }, '', url); window.scrollTo({ top: 0, behavior: 'instant' });
  }, []);
  useEffect(() => {
    const pop = () => { const v = new URLSearchParams(window.location.search).get('view') || 'overview'; setView(validViews.includes(v) ? v as View : 'overview'); };
    window.addEventListener('popstate', pop);
    return () => window.removeEventListener('popstate', pop);
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setSearchOpen(true); setTimeout(() => searchInput.current?.focus(), 20); } if (e.key === 'Escape') { setSearchOpen(false); setNotificationsOpen(false); setProfileOpen(false); setWorkspaceOpen(false); setMobileOpen(false); } };
    const outside = (e: MouseEvent) => { const node = e.target as Node; if (!searchRef.current?.contains(node)) setSearchOpen(false); if (!notificationRef.current?.contains(node)) setNotificationsOpen(false); if (!profileRef.current?.contains(node)) setProfileOpen(false); if (!workspaceRef.current?.contains(node)) setWorkspaceOpen(false); };
    window.addEventListener('keydown', onKey); document.addEventListener('mousedown', outside);
    return () => { window.removeEventListener('keydown', onKey); document.removeEventListener('mousedown', outside); };
  }, []);
  useEffect(() => { if (!toast) return; const timer = setTimeout(() => setToast(null), 4800); return () => clearTimeout(timer); }, [toast]);
  const records = workspace.records;
  const outstanding = records.filter(r => r.kind === 'invoices' && r.data.status !== 'Paid');
  const activeJobs = records.filter(r => r.kind === 'jobs' && ['Scheduled', 'In progress'].includes(r.data.status || ''));
  const notifications = [...outstanding.filter(r => r.data.status === 'Overdue').slice(0, 2), ...activeJobs.slice(0, 2)];
  const searchResults = useMemo(() => records.filter(r => r.kind !== 'categories' && (!search || `${r.code} ${r.data.name || ''} ${r.data.reference || ''} ${r.data.site || ''} ${customerName(r, records)}`.toLowerCase().includes(search.toLowerCase()))).slice(0, 7), [records, search]);
  function onCreate(kind: EntityKind, initial?: RecordData) { setEditor({ kind, initial }); }
  function onEdit(record: BusinessRecord) { setEditor({ kind: record.kind, record }); }
  function onPreview(record: BusinessRecord) { setPreview(buildDocument(record, workspace)); }
  function mergeRecord(record: BusinessRecord) { setWorkspace(previous => ({ ...previous, records: previous.records.some(r => r.id === record.id) ? previous.records.map(r => r.id === record.id ? record : r) : [record, ...previous.records] })); }
  function onSaved(record: BusinessRecord, openPreview?: boolean) {
    const next = { ...workspace, records: records.some(r => r.id === record.id) ? records.map(r => r.id === record.id ? record : r) : [record, ...records] };
    setWorkspace(next); setEditor(null);
    notify(`${record.code} ${editor?.record ? 'updated' : 'created'} successfully.`);
    if (openPreview) setPreview(buildDocument(record, next));
  }
  async function removeRecord() {
    if (!deleteTarget || deleting) return; setDeleting(true);
    try {
      const response = await fetch(`/api/records/${deleteTarget.id}`, { method: 'DELETE' }); const result = await response.json(); if (!response.ok) throw new Error(result.error);
      setWorkspace(previous => ({ ...previous, records: previous.records.filter(r => r.id !== deleteTarget.id).map(r => deleteTarget.kind === 'categories' && r.kind === 'products' && r.data.categoryId === deleteTarget.id ? { ...r, data: { ...r.data, categoryId: '', category: 'Uncategorised' } } : r) }));
      notify(`${deleteTarget.data.name || deleteTarget.code} deleted.`); setDeleteTarget(null);
    } catch (e) { notify(e instanceof Error ? e.message : 'Unable to delete record.', true); }
    finally { setDeleting(false); }
  }
  async function clearDemo() {
    const res = await fetch('/api/workspace', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ confirm: 'CLEAR SAMPLE DATA' }) });
    const result = await res.json(); if (!res.ok) throw new Error(result.error);
    setWorkspace(previous => ({ ...previous, records: previous.records.filter(r => !r.id.startsWith('seed-')) }));
    notify('Sample records cleared. Your workspace is ready for your business.');
  }
  const selectedNav = view === 'statements' ? 'invoices' : view === 'kickback-statements' ? 'kickbacks' : view;
  return <div className="app-shell">{mobileOpen && <button className="sidebar-overlay" aria-label="Close navigation" onClick={() => setMobileOpen(false)} />}<aside className={`sidebar ${mobileOpen ? 'mobile-open' : ''}`}><button className="sidebar-logo" onClick={() => onNavigate('overview')} aria-label="SkipCo home"><Brand logo={workspace.settings.logo} /></button><div ref={workspaceRef} className="workspace-dropdown-wrap"><button className="workspace-switcher" onClick={() => setWorkspaceOpen(!workspaceOpen)} aria-expanded={workspaceOpen}><span className="workspace-monogram">SC</span><span><strong>{workspace.settings.name}</strong><small>Business workspace</small></span><ChevronDown size={13} /></button>{workspaceOpen && <div className="dropdown-menu workspace-dropdown"><div className="dropdown-heading">YOUR WORKSPACE</div><button onClick={() => setWorkspaceOpen(false)}><Building2 size={16} /><span>{workspace.settings.name}</span><Check size={14} /></button><button onClick={() => onNavigate('settings')}><Settings2 size={16} />Manage company</button></div>}</div><nav aria-label="Main navigation">{navGroups.map(group => <div className="nav-group" key={group.label}><div className="nav-group-title">{group.label}</div>{group.items.map(({ view: itemView, label, icon: Icon }) => <a key={itemView} href={itemView === 'overview' ? '/' : `/?view=${itemView}`} className={`nav-item ${selectedNav === itemView ? 'active' : ''}`} aria-current={selectedNav === itemView ? 'page' : undefined} onClick={e => { if (!e.metaKey && !e.ctrlKey) { e.preventDefault(); onNavigate(itemView); } }}><Icon size={18} /><span>{label}</span>{itemView === 'invoices' && outstanding.length > 0 ? <span className="nav-count">{outstanding.length}</span> : itemView === 'jobs' && activeJobs.length > 0 ? <span className="nav-count">{activeJobs.length}</span> : selectedNav === itemView ? <span className="active-dot" /> : null}</a>)}</div>)}</nav><div className="sidebar-bottom"><div className="sidebar-divider" /><a href="/?view=settings" className={`nav-item ${view === 'settings' ? 'active' : ''}`} onClick={e => { e.preventDefault(); onNavigate('settings'); }}><Settings2 size={17} /><span>Settings</span></a><button className="help-card" onClick={() => setHelpOpen(true)}><span><LifeBuoy size={17} strokeWidth={1.6} /></span><div><strong>Need a little help?</strong><p>Your workspace, explained.</p></div><ArrowUpRight size={13} /></button><p className="sidebar-legal">DDW Consolidate (Pty) Ltd<br />t/a SkipCo Solutions</p></div></aside><div className="app-main"><header className="topbar"><div className="topbar-left"><button className="mobile-menu" aria-label="Open navigation" onClick={() => setMobileOpen(true)}><Menu size={20} /></button><div className="breadcrumb"><Home size={14} /><span>Workspace</span><span className="breadcrumb-slash">/</span><strong>{viewTitle(view)}</strong></div></div><div className="topbar-right"><div className={`global-search-wrap ${searchOpen ? 'search-open' : ''}`} ref={searchRef}><div className="global-search" onClick={() => { setSearchOpen(true); setTimeout(() => searchInput.current?.focus(), 10); }}><Search size={14} /><input ref={searchInput} aria-label="Search all records" placeholder="Search anything…" value={search} onFocus={() => setSearchOpen(true)} onChange={e => { setSearch(e.target.value); setSearchOpen(true); }} /><kbd>⌘ K</kbd></div>{searchOpen && <div className="global-results"><div className="dropdown-heading">{search ? `RESULTS FOR “${search}”` : 'EXPLORE YOUR WORKSPACE'}</div>{searchResults.map(r => <button key={r.id} className="global-result" onClick={() => { setSearchOpen(false); setSearch(''); onNavigate(r.kind); if (['customers', 'products', 'income', 'expenses'].includes(r.kind)) onEdit(r); else onPreview(r); }}><span>{r.kind === 'customers' ? <Users size={15} /> : r.kind === 'jobs' ? <Truck size={15} /> : r.kind === 'products' ? <Package size={15} /> : <FileText size={15} />}</span><span><strong>{r.data.name || r.data.reference || r.code}</strong><small>{labels[r.kind].title} · {r.data.name ? r.code : customerName(r, records)}</small></span><ArrowUpRight size={14} /></button>)}{!searchResults.length && <div className="search-no-results">No matching records. Try a name, site, or reference.</div>}</div>}</div><div className="notification-wrap" ref={notificationRef}><button className="notification-button" aria-label="Notifications" aria-expanded={notificationsOpen} onClick={() => setNotificationsOpen(!notificationsOpen)}><Bell size={17} strokeWidth={1.6} />{!notificationsRead && notifications.length > 0 && <span className="notification-dot" />}</button>{notificationsOpen && <div className="notifications-panel"><h3>A little heads-up</h3><p className="panel-description">The things that could use your attention.</p>{!notificationsRead && notifications.length ? <>{notifications.map(r => <button key={r.id} className="notification-item" onClick={() => { setNotificationsOpen(false); onPreview(r); }}><span>{r.kind === 'jobs' ? <Truck size={16} /> : <ReceiptText size={16} />}</span><span><strong>{r.kind === 'jobs' ? `Upcoming job · ${r.data.site}` : `Payment overdue · ${r.code}`}</strong><small>{customerName(r, records)}</small></span></button>)}<button className="text-button" style={{ marginTop: 10 }} onClick={() => { setNotificationsRead(true); notify('All notifications marked as read.'); }}><Check size={13} />Mark all as read</button></> : <EmptyState title="You're all caught up" description="Your workspace is looking good. Check back for new updates." />}</div>}</div><div className="topbar-divider" /><div className="profile-wrap" ref={profileRef}><button className="profile-button" aria-label="Account menu" aria-expanded={profileOpen} onClick={() => setProfileOpen(!profileOpen)}><span className="profile-avatar">DW</span><span className="profile-name"><strong>SkipCo Admin</strong><small>Administrator</small></span><ChevronDown size={12} /></button>{profileOpen && <div className="dropdown-menu profile-dropdown"><div className="profile-detail"><strong>SkipCo administrator</strong><small>{workspace.settings.email}</small></div><button onClick={() => onNavigate('settings')}><Settings2 size={15} />Company settings</button><button onClick={() => { setProfileOpen(false); setHelpOpen(true); }}><BookOpen size={15} />Workspace guide</button></div>}</div></div></header><main className="page-content">{view === 'overview' ? <Dashboard workspace={workspace} month={month} setMonth={setMonth} onNavigate={onNavigate} onCreate={onCreate} onPreview={onPreview} /> : view === 'balance' ? <BalancePage workspace={workspace} month={month} setMonth={setMonth} onPreview={() => setPreview(buildBalanceDocument(month, workspace))} onEdit={onEdit} /> : view === 'settings' ? <SettingsPage workspace={workspace} onSaved={settings => { setWorkspace(previous => ({ ...previous, settings })); notify('Company settings saved. Your documents are up to date.'); }} onClearDemo={clearDemo} notify={notify} /> : <RecordsPage key={view} kind={view} workspace={workspace} onCreate={onCreate} onEdit={onEdit} onDelete={setDeleteTarget} onPreview={onPreview} onNavigate={onNavigate} onCategories={() => setCategoriesOpen(true)} notify={notify} />}</main></div>{editor && <RecordEditor key={editor.record?.id || `new-${editor.kind}`} kind={editor.kind} record={editor.record} initial={editor.initial} workspace={workspace} onClose={closeEditor} onSaved={onSaved} onCategoryCreated={r => { mergeRecord(r); notify('Category added.'); }} />}{categoriesOpen && <CategoryManager workspace={workspace} onClose={closeCategories} onCreated={r => { mergeRecord(r); notify('Category added.'); }} onDelete={setDeleteTarget} />}{preview && <DocumentPreview model={preview} settings={workspace.settings} onClose={closePreview} notify={notify} />}{deleteTarget && <Modal title={`Delete ${labels[deleteTarget.kind].singular}?`} onClose={() => { if (!deleting) setDeleteTarget(null); }} footer={<><button className="button secondary" disabled={deleting} onClick={() => setDeleteTarget(null)}>Keep record</button><button className="button danger" disabled={deleting} onClick={() => void removeRecord()}>{deleting ? <Loader2 size={15} className="spin" /> : <Trash2 size={15} />}Delete {labels[deleteTarget.kind].singular}</button></>}><div className="confirm-content"><span className="confirm-icon"><Trash2 size={23} strokeWidth={1.5} /></span><p>Are you sure you want to delete <strong>{deleteTarget.data.name || deleteTarget.code}</strong>? This will permanently remove it from your workspace.</p>{deleteTarget.kind === 'categories' ? <p className="confirm-warning">Products in this category will be kept and marked as Uncategorised.</p> : ['customers', 'products'].includes(deleteTarget.kind) ? <p className="confirm-warning">Previously saved documents retain their customer names and line item details.</p> : <p className="confirm-warning">This action cannot be undone. Existing statements will reflect this change.</p>}</div></Modal>}{helpOpen && <Modal title="A little help goes a long way" subtitle="Get to know your SkipCo workspace." onClose={closeHelp}><div className="help-content"><section><h3><Users size={16} />1. Start with your customers & products</h3><p>Add your customers and catalogue first. Customer and product codes are generated automatically, and these records become available in every document.</p></section><section><h3><FileText size={16} />2. Create documents without the busywork</h3><p>Choose a customer, add products and quantities, and switch VAT on or off. Save & preview opens a branded document that you can print or save using Print → Save as PDF.</p></section><section><h3><Truck size={16} />3. Keep collections connected</h3><p>Every job has an editable disposal certificate. Open the Disposal certificate tab when editing a job to record collection and drop-off details and signatures.</p></section><section><h3><Wallet size={16} />4. See where your business stands</h3><p>Record income and expenses as they happen. Financial balance brings them together by month. Find customer statements in Invoices → Statements, and rebate statements in Kickbacks → Statements. Use a date range or select individual records.</p></section><p className="help-footer"><strong>A workspace that feels like yours.</strong><br />Visit Settings to add your logo, company details, and banking information. Sample records can be cleared there when you’re ready.</p></div></Modal>}{toast && <div key={toast.id} className={`toast ${toast.error ? 'error' : ''}`} role={toast.error ? 'alert' : 'status'}><span>{toast.error ? <CircleHelp size={14} /> : <Check size={14} />}</span><span>{toast.message}</span><button aria-label="Dismiss notification" onClick={() => setToast(null)}><X size={14} /></button></div>}</div>;
}
