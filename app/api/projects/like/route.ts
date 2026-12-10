import { NextResponse } from 'next/server'
import { z } from 'zod'
import { auth } from '@/lib/auth/server'
import { getDb } from '@/lib/db'

const likeSchema = z.object({
  projectId: z.string().min(1),
})

export async function POST(request: Request) {
  const { data: session } = await auth.getSession()
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json().catch(() => ({}))
  const parsed = likeSchema.safeParse(body)
  if (!parsed.success) return NextResponse.json({ error: 'Invalid project ID.' }, { status: 400 })

  const db = await getDb()
  const existing = await db.get(
    'SELECT 1 FROM project_likes WHERE project_id = ? AND user_id = ?',
    parsed.data.projectId,
    session.user.id,
  )

  let liked = false
  if (existing) {
    await db.run('DELETE FROM project_likes WHERE project_id = ? AND user_id = ?', parsed.data.projectId, session.user.id)
    liked = false
  } else {
    await db.run(
      'INSERT INTO project_likes (project_id, user_id, created_at) VALUES (?, ?, ?)',
      parsed.data.projectId,
      session.user.id,
      new Date().toISOString(),
    )
    liked = true
  }

  const countRow = await db.get<{ cnt: number | string }>(
    'SELECT COUNT(*) AS cnt FROM project_likes WHERE project_id = ?',
    parsed.data.projectId,
  )

  return NextResponse.json({ ok: true, liked, likeCount: Number(countRow?.cnt ?? 0) })
}
