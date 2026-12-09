import { NextResponse } from 'next/server'
import { z } from 'zod'
import { auth } from '@/lib/auth/server'
import { getDb } from '@/lib/db'

const notifSchema = z.object({
  id: z.string().optional(),
  markAll: z.boolean().optional(),
})

export async function PATCH(request: Request) {
  const { data: session } = await auth.getSession()
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json().catch(() => ({}))
  const parsed = notifSchema.safeParse(body)
  if (!parsed.success) return NextResponse.json({ error: 'Invalid request.' }, { status: 400 })

  const db = getDb()
  if (parsed.data.markAll) {
    db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?').run(session.user.id)
  } else if (parsed.data.id) {
    db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?').run(parsed.data.id, session.user.id)
  }

  return NextResponse.json({ ok: true })
}

export async function DELETE(request: Request) {
  const { data: session } = await auth.getSession()
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { searchParams } = new URL(request.url)
  const id = searchParams.get('id')
  const clearAll = searchParams.get('clearAll') === '1' || searchParams.get('clearAll') === 'true'
  const db = getDb()

  if (clearAll) {
    db.prepare('DELETE FROM notifications WHERE user_id = ?').run(session.user.id)
    return NextResponse.json({ ok: true })
  }

  if (!id) {
    return NextResponse.json({ error: 'Notification ID or clearAll flag required.' }, { status: 400 })
  }

  db.prepare('DELETE FROM notifications WHERE id = ? AND user_id = ?').run(id, session.user.id)
  return NextResponse.json({ ok: true })
}
