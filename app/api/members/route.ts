import { randomUUID } from 'node:crypto'
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { auth, normalizeClubTitle } from '@/lib/auth/server'
import { getDb } from '@/lib/db'
import { CLUB_LEAD_TITLES } from '@/lib/portal-types'

const roleSchema = z.object({
  userId: z.string().min(1),
  role: z.enum(['member', 'admin']),
  clubTitle: z.enum(['Member', ...CLUB_LEAD_TITLES]).optional(),
})

export async function PATCH(request: Request) {
  const { data: session } = await auth.getSession()
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (session.user.role !== 'admin') return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  const body = await request.json().catch(() => ({}))
  const parsed = roleSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid role update.' }, { status: 400 })
  }

  const db = await getDb()
  if (parsed.data.userId === session.user.id && parsed.data.role === 'member') {
    const adminRow = await db.get<{ cnt: number | string }>("SELECT COUNT(*) AS cnt FROM users WHERE role = 'admin'")
    if (Number(adminRow?.cnt ?? 0) <= 1) {
      return NextResponse.json({ error: 'At least one Club Lead must remain.' }, { status: 400 })
    }
  }

  const nextTitle = parsed.data.role === 'member'
    ? 'Member'
    : normalizeClubTitle(parsed.data.clubTitle, 'admin')

  const res = await db.run(
    'UPDATE users SET role = ?, club_title = ? WHERE id = ?',
    parsed.data.role,
    nextTitle,
    parsed.data.userId,
  )
  if (res.changes === 0) {
    return NextResponse.json({ error: 'Member not found.' }, { status: 404 })
  }

  if (parsed.data.userId !== session.user.id) {
    await db.run(
      `INSERT INTO notifications (id, user_id, title, message, link_section, is_read, created_at)
       VALUES (?, ?, ?, ?, 'Members', 0, ?)`,
      randomUUID(),
      parsed.data.userId,
      'Club role updated',
      `Your workspace title was updated to ${nextTitle}.`,
      new Date().toISOString(),
    )
  }

  return NextResponse.json({ ok: true, role: parsed.data.role, clubTitle: nextTitle })
}
