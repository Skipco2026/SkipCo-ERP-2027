import Workspace from '@/components/workspace';
import { getWorkspace } from '@/lib/store';
import { entityKinds, View } from '@/lib/types';
export const dynamic = 'force-dynamic';
export default async function HomePage({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const [workspace, params] = await Promise.all([getWorkspace(), searchParams]);
  const views: string[] = ['overview', 'balance', 'settings', ...entityKinds];
  const initialView: View = params.view && views.includes(params.view) ? params.view as View : 'overview';
  return <Workspace initialWorkspace={workspace} initialView={initialView} />;
}
