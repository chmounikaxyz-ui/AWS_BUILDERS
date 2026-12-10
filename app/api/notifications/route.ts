import { NextResponse } from 'next/server'
import { z } from 'zod'
import { auth } from '@/lib/auth/server'
import { getDb } from '@/lib/db'

const notifSchema = z.object({
  id: z.string().optional(),
  markAll: z.boolean().optional(),
  linkSection: z.string().trim().min(1).max(40).optional(),
})

export async function PATCH(request: Request) {
  const { data: session } = await auth.getSession()
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json().catch(() => ({}))
  const parsed = notifSchema.safeParse(body)
  if (!parsed.success) return NextResponse.json({ error: 'Invalid request.' }, { status: 400 })

  const db = await getDb()
  if (parsed.data.markAll) {
    await db.run('UPDATE notifications SET is_read = 1 WHERE user_id = ?', session.user.id)
  } else if (parsed.data.linkSection) {
    await db.run(
      'UPDATE notifications SET is_read = 1 WHERE user_id = ? AND link_section = ? AND is_read = 0',
      session.user.id,
      parsed.data.linkSection,
    )
  } else if (parsed.data.id) {
    await db.run('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?', parsed.data.id, session.user.id)
  }

  return NextResponse.json({ ok: true })
}

export async function DELETE(request: Request) {
  const { data: session } = await auth.getSession()
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { searchParams } = new URL(request.url)
  const id = searchParams.get('id')
  const clearAll = searchParams.get('clearAll') === '1' || searchParams.get('clearAll') === 'true'
  const db = await getDb()

  if (clearAll) {
    await db.run('DELETE FROM notifications WHERE user_id = ?', session.user.id)
    return NextResponse.json({ ok: true })
  }

  if (!id) {
    return NextResponse.json({ error: 'Notification ID or clearAll flag required.' }, { status: 400 })
  }

  await db.run('DELETE FROM notifications WHERE id = ? AND user_id = ?', id, session.user.id)
  return NextResponse.json({ ok: true })
}
