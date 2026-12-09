import { randomUUID } from 'node:crypto'
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { auth } from '@/lib/auth/server'
import { getDb } from '@/lib/db'

const createAnnouncementSchema = z.object({
  category: z.enum(['COMMUNITY', 'LEARNING', 'CELEBRATION', 'EVENT']),
  title: z.string().trim().min(3).max(120),
  body: z.string().trim().min(8).max(600),
})

export async function POST(request: Request) {
  const { data: session } = await auth.getSession()
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (session.user.role !== 'admin') return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  const body = await request.json().catch(() => ({}))
  const parsed = createAnnouncementSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || 'Invalid announcement.' }, { status: 400 })
  }

  const db = getDb()
  const id = `ann-${randomUUID().slice(0, 8)}`
  const now = new Date().toISOString()

  db.prepare(`
    INSERT INTO announcements (id, category, title, body, author_id, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(id, parsed.data.category, parsed.data.title, parsed.data.body, session.user.id, now)

  const users = db.prepare('SELECT id FROM users WHERE id != ?').all(session.user.id) as Array<{ id: string }>
  const insertNotif = db.prepare(`
    INSERT INTO notifications (id, user_id, title, message, link_section, is_read, created_at)
    VALUES (?, ?, ?, ?, 'Announcements', 0, ?)
  `)
  for (const u of users) {
    insertNotif.run(randomUUID(), u.id, parsed.data.title, parsed.data.body.slice(0, 120), now)
  }

  return NextResponse.json({ ok: true, id }, { status: 201 })
}

export async function DELETE(request: Request) {
  const { data: session } = await auth.getSession()
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (session.user.role !== 'admin') return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  const { searchParams } = new URL(request.url)
  const id = searchParams.get('id') ?? ''
  const db = getDb()
  db.prepare('DELETE FROM announcements WHERE id = ?').run(id)
  return NextResponse.json({ ok: true })
}
