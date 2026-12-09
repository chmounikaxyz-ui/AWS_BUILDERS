import { randomUUID } from 'node:crypto'
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { createCmsActivity, deleteCmsActivity } from '@/lib/activities'
import { auth } from '@/lib/auth/server'
import { getDb } from '@/lib/db'

const createEventSchema = z.object({
  title: z.string().trim().min(3).max(120),
  eventType: z.enum(['Workshop', 'Meetup', 'Community']),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, 'Use YYYY-MM-DDTHH:mm format.'),
  timezone: z.string().trim().min(2).max(60),
  location: z.string().trim().min(2).max(120),
  registrationUrl: z.string().trim().max(300).optional(),
  description: z.string().trim().max(500).optional(),
})

export async function POST(request: Request) {
  const { data: session } = await auth.getSession()
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (session.user.role !== 'admin') return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  const body = await request.json().catch(() => ({}))
  const parsed = createEventSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || 'Invalid event details.' }, { status: 400 })
  }

  const created = await createCmsActivity(parsed.data)
  const db = getDb()
  const members = db.prepare("SELECT id FROM users WHERE role != 'admin'").all() as Array<{ id: string }>
  const now = new Date().toISOString()
  const insertNotif = db.prepare(`
    INSERT INTO notifications (id, user_id, title, message, link_section, is_read, created_at)
    VALUES (?, ?, ?, ?, 'Events', 0, ?)
  `)
  for (const m of members) {
    insertNotif.run(
      randomUUID(),
      m.id,
      `New event: ${created.title}`,
      `${created.eventType} · ${created.location}`,
      now,
    )
  }
  return NextResponse.json({ ok: true, event: created }, { status: 201 })
}

export async function DELETE(request: Request) {
  const { data: session } = await auth.getSession()
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (session.user.role !== 'admin') return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  const { searchParams } = new URL(request.url)
  const slug = searchParams.get('slug') ?? ''
  const ok = await deleteCmsActivity(slug)
  if (!ok) return NextResponse.json({ error: 'Event not found.' }, { status: 404 })
  const db = getDb()
  db.prepare('DELETE FROM event_rsvps WHERE event_slug = ?').run(slug)
  db.prepare("DELETE FROM point_ledger WHERE source IN ('event', 'rsvp') AND source_id = ?").run(slug)
  return NextResponse.json({ ok: true })
}
