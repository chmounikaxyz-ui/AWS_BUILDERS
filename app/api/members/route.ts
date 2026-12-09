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

  const db = getDb()
  if (parsed.data.userId === session.user.id && parsed.data.role === 'member') {
    const adminCount = (db.prepare("SELECT COUNT(*) AS cnt FROM users WHERE role = 'admin'").get() as { cnt: number }).cnt
    if (adminCount <= 1) {
      return NextResponse.json({ error: 'At least one Club Lead must remain.' }, { status: 400 })
    }
  }

  const nextTitle = parsed.data.role === 'member'
    ? 'Member'
    : normalizeClubTitle(parsed.data.clubTitle, 'admin')

  db.prepare('UPDATE users SET role = ?, club_title = ? WHERE id = ?').run(
    parsed.data.role,
    nextTitle,
    parsed.data.userId,
  )
  return NextResponse.json({ ok: true, role: parsed.data.role, clubTitle: nextTitle })
}
