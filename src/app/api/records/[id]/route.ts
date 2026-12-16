import { NextResponse } from 'next/server';
import { deleteRecord, InputError, saveRecord } from '@/lib/store';
type Context = { params: Promise<{ id: string }> };
export async function PUT(request: Request, context: Context) {
  try {
    const { id } = await context.params;
    const body = await request.json();
    return NextResponse.json({ record: await saveRecord(body.kind, body.data, id) });
  } catch (error) { return NextResponse.json({ error: error instanceof InputError ? error.message : 'Unable to update this record.' }, { status: error instanceof InputError ? 400 : 500 }); }
}
export async function DELETE(_request: Request, context: Context) {
  try { const { id } = await context.params; await deleteRecord(id); return NextResponse.json({ success: true }); }
  catch (error) { return NextResponse.json({ error: error instanceof InputError ? error.message : 'Unable to delete this record.' }, { status: error instanceof InputError ? 400 : 500 }); }
}
