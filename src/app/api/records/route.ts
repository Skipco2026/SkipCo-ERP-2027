import { NextResponse } from 'next/server';
import { InputError, saveRecord } from '@/lib/store';
export async function POST(request: Request) {
  try {
    const body = await request.json();
    const record = await saveRecord(body.kind, body.data);
    return NextResponse.json({ record }, { status: 201 });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: error instanceof InputError ? error.message : 'Unable to save this record. Please try again.' }, { status: error instanceof InputError ? 400 : 500 });
  }
}
