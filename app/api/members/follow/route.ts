import { randomUUID } from 'node:crypto'
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { auth } from '@/lib/auth/server'
import { getDb } from '@/lib/db'

const followSchema = z.object({
  targetUserId: z.string().min(1, 'Target member is required.'),
})

export async function POST(request: Request) {
  const { data: session } = await auth.getSession()
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json().catch(() => ({}))
  const parsed = followSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || 'Invalid member selection.' }, { status: 400 })
  }

  const targetId = parsed.data.targetUserId
  if (targetId === session.user.id) {
    return NextResponse.json({ error: 'You cannot follow yourself.' }, { status: 400 })
  }

  const db = getDb()
  const targetUser = db.prepare('SELECT id, name FROM users WHERE id = ?').get(targetId) as
    | { id: string; name: string }
    | undefined
  if (!targetUser) {
    return NextResponse.json({ error: 'Member not found.' }, { status: 404 })
  }

  const existing = db
    .prepare('SELECT 1 FROM member_follows WHERE follower_id = ? AND following_id = ?')
    .get(session.user.id, targetId)

  if (existing) {
    db.prepare('DELETE FROM member_follows WHERE follower_id = ? AND following_id = ?').run(
      session.user.id,
      targetId,
    )
    return NextResponse.json({ ok: true, following: false })
  }

  const now = new Date().toISOString()
  db.prepare('INSERT INTO member_follows (follower_id, following_id, created_at) VALUES (?, ?, ?)').run(
    session.user.id,
    targetId,
    now,
  )

  db.prepare(`
    INSERT INTO notifications (id, user_id, title, message, link_section, is_read, created_at)
    VALUES (?, ?, ?, ?, 'Members', 0, ?)
  `).run(
    `notif-${randomUUID().slice(0, 8)}`,
    targetId,
    'New follower',
    `${session.user.name} started following your profile and builds.`,
    now,
  )

  return NextResponse.json({ ok: true, following: true })
}
