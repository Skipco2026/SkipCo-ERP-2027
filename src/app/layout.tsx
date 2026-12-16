import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import '@fontsource/inter/400.css';
import '@fontsource/inter/500.css';
import '@fontsource/inter/600.css';
import '@fontsource/inter/700.css';
import '@fontsource/inter/800.css';
import '@fontsource/barlow-condensed/800.css';
import '@fontsource/barlow-condensed/300.css';
import './globals.css';
import './documents.css';

export const metadata: Metadata = {
  title: 'SkipCo Workspace | Business, beautifully organised',
  description: 'The connected business workspace for DDW Consolidate t/a SkipCo Solutions. Customers, jobs, invoices, recycling, and finances, in one place.',
};
export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}
