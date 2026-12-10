import { randomUUID } from 'node:crypto'
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { auth } from '@/lib/auth/server'
import { getDb } from '@/lib/db'

const rsvpSchema = z.object({
  eventSlug: z.string().trim().min(1).max(120),
})

export async function POST(request: Request) {
  const { data: session } = await auth.getSession()
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json().catch(() => ({}))
  const parsed = rsvpSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid event slug.' }, { status: 400 })
  }

  const db = await getDb()
  const existing = await db.get(
    'SELECT status FROM event_rsvps WHERE event_slug = ? AND user_id = ?',
    parsed.data.eventSlug,
    session.user.id,
  )

  const now = new Date().toISOString()
  let isGoing = false

  if (existing) {
    await db.run('DELETE FROM event_rsvps WHERE event_slug = ? AND user_id = ?', parsed.data.eventSlug, session.user.id)
    await db.run(
      `DELETE FROM point_ledger WHERE user_id = ? AND source = 'event' AND source_id = ?`,
      session.user.id,
      parsed.data.eventSlug,
    )
    isGoing = false
  } else {
    await db.run(
      `INSERT INTO event_rsvps (event_slug, user_id, status, created_at)
       VALUES (?, ?, 'going', ?)`,
      parsed.data.eventSlug,
      session.user.id,
      now,
    )
    if (session.user.role !== 'admin') {
      await db.run(
        `INSERT INTO point_ledger (id, user_id, source, source_id, points, created_at)
         VALUES (?, ?, 'event', ?, 25, ?)
         ON CONFLICT (user_id, source, source_id) DO NOTHING`,
        randomUUID(),
        session.user.id,
        parsed.data.eventSlug,
        now,
      )
    }
    isGoing = true
  }

  const countRow = await db.get<{ cnt: number | string }>(
    'SELECT COUNT(*) AS cnt FROM event_rsvps WHERE event_slug = ?',
    parsed.data.eventSlug,
  )

  return NextResponse.json({ ok: true, isGoing, rsvpCount: Number(countRow?.cnt ?? 0) })
}
