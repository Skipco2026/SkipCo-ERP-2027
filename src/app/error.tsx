'use client';
import { RefreshCw } from 'lucide-react';
import { Brand } from '@/components/ui';
export default function ErrorPage({ reset }: { reset: () => void }) { return <main className="initial-error"><div style={{ display: 'flex', justifyContent: 'center' }}><Brand /></div><h1>Let’s try that again.</h1><p>Your workspace couldn’t be loaded right now. Your saved records are safe. Please try refreshing the connection.</p><button className="button primary" onClick={reset}><RefreshCw size={15} />Reload workspace</button></main>; }
