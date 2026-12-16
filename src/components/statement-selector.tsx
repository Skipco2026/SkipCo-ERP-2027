'use client';

import { useMemo, useState } from 'react';
import { CalendarDays, Check, Search } from 'lucide-react';
import { BusinessRecord, dateLabel, money, recordTotal } from '@/lib/types';

type Props = {
  source: 'invoices' | 'kickbacks';
  customerSelected: boolean;
  matches: BusinessRecord[];
  manual: boolean;
  selectedIds: string[];
  onToggle: (manual: boolean) => void;
  onSelect: (ids: string[]) => void;
};

export function StatementSelector({ source, customerSelected, matches, manual, selectedIds, onToggle, onSelect }: Props) {
  const [search, setSearch] = useState('');
  const shown = useMemo(() => matches.filter(r => `${r.code} ${r.data.site || ''} ${r.data.date || ''}`.toLowerCase().includes(search.toLowerCase())), [matches, search]);
  const included = manual ? matches.filter(r => selectedIds.includes(r.id)) : matches;
  const allShownSelected = shown.length > 0 && shown.every(r => selectedIds.includes(r.id));
  return <section className="statement-selector">
    <div className="form-section-heading">
      <h3>Included {source}</h3>
      <label className="checkbox-label"><input type="checkbox" checked={manual} onChange={e => onToggle(e.target.checked)} />Select individually</label>
    </div>
    <p className="statement-selection-hint">{manual ? `Choose specific ${source} for this customer, across any dates. The statement period is set from your selection.` : `All ${source} for this customer in the date range are included automatically.`}</p>
    {!customerSelected ? <div className="info-note"><CalendarDays size={17} />Choose a customer to {manual ? `select their ${source}.` : 'compile your statement.'}</div> : <>
      {manual && <div className="statement-selection-toolbar">
        <div className="search-field"><Search size={14} /><input aria-label={`Search available ${source}`} placeholder={`Search ${source}, sites, or dates…`} value={search} onChange={e => setSearch(e.target.value)} /></div>
        <button type="button" className="text-button" onClick={() => onSelect([])} disabled={!selectedIds.length}>Clear selection</button>
      </div>}
      <div className="statement-matches">
        {manual && shown.length > 0 && <label className="statement-select-all"><input type="checkbox" aria-label={`Select all shown ${source}`} checked={allShownSelected} onChange={e => onSelect(e.target.checked ? [...new Set([...selectedIds, ...shown.map(r => r.id)])] : selectedIds.filter(id => !shown.some(r => r.id === id)))} /><span>Select all shown</span><small>{shown.length} {source}</small></label>}
        {shown.length ? shown.map(r => <label key={r.id} className="statement-match">
          {manual ? <input type="checkbox" aria-label={`Include ${r.code}`} checked={selectedIds.includes(r.id)} onChange={e => onSelect(e.target.checked ? [...new Set([...selectedIds, r.id])] : selectedIds.filter(id => id !== r.id))} /> : <Check size={15} />}
          <strong>{r.code}</strong><span>{dateLabel(r.data.date)}</span><span title={r.data.site}>{r.data.site || '—'}</span><b>{money(recordTotal(r))}</b>
        </label>) : <div className="match-empty">{search ? 'No records match your search.' : manual ? `No ${source} found for this customer.` : `No ${source} in this date range.`}</div>}
        <div className="statement-match-total"><span>{included.length} {source} {manual ? 'selected' : 'included'}</span><strong>{money(included.reduce((sum, r) => sum + recordTotal(r), 0))}</strong></div>
      </div>
    </>}
  </section>;
}
