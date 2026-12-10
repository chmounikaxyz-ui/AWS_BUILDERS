import { NextResponse } from 'next/server'
import { getDb } from '@/lib/db'

export async function GET() {
  try {
    const db = await getDb()
    await db.get('SELECT 1 AS ok')
    return NextResponse.json({ ok: true, database: db.dialect })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Database connection failed.'
    return NextResponse.json({ ok: false, error: message }, { status: 500 })
  }
}
