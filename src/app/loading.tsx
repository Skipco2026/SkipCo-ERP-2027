import { Loader2 } from 'lucide-react';
import { Brand } from '@/components/ui';
export default function Loading() { return <div className="app-loading"><Brand /><span style={{ display: 'flex', alignItems: 'center', gap: 9 }}><Loader2 size={16} className="spin" />Getting your workspace ready…</span></div>; }
