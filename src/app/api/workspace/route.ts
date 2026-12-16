import { NextResponse } from 'next/server';
import { clearSampleData, getWorkspace, InputError, updateSettings } from '@/lib/store';
export const dynamic = 'force-dynamic';
export async function GET() {
  try { return NextResponse.json(await getWorkspace()); }
  catch (error) { console.error(error); return NextResponse.json({ error: 'Unable to load your workspace. Please try again.' }, { status: 500 }); }
}
export async function PUT(request: Request) {
  try { return NextResponse.json({ settings: await updateSettings(await request.json()) }); }
  catch (error) { return NextResponse.json({ error: error instanceof InputError ? error.message : 'Unable to save company settings.' }, { status: error instanceof InputError ? 400 : 500 }); }
}
export async function DELETE(request: Request) {
  try {
    const body = await request.json();
    if (body.confirm !== 'CLEAR SAMPLE DATA') return NextResponse.json({ error: 'Confirmation is required.' }, { status: 400 });
    await clearSampleData();
    return NextResponse.json({ success: true });
  } catch { return NextResponse.json({ error: 'Unable to clear sample data.' }, { status: 500 }); }
}
