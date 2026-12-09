import { randomUUID } from 'node:crypto'
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { auth } from '@/lib/auth/server'
import { getDb } from '@/lib/db'
import { recordDailyStreakActivity } from '@/lib/streak'

const updateProgressSchema = z.object({
  activityId: z.string().min(1),
  status: z.enum(['Open', 'In progress', 'Submitted', 'Completed']),
  submissionNote: z.string().max(800).optional(),
  submissionUrl: z.string().max(400).optional(),
  submissionFile: z.string().max(200).optional(),
  submissionFileName: z.string().max(200).optional(),
})

const createActivitySchema = z.object({
  category: z.string().trim().min(2).max(40),
  title: z.string().trim().min(3).max(120),
  detail: z.string().trim().min(5).max(500),
  dueLabel: z.string().trim().min(2).max(60),
  points: z.coerce.number().int().min(10).max(500),
  iconName: z.enum(['cloud', 'book', 'code', 'award', 'sparkles']).default('cloud'),
  tone: z.enum(['tone-orange', 'tone-blue', 'tone-green']).default('tone-orange'),
  submissionMode: z.enum(['review', 'self']).default('review'),
})

export async function PATCH(request: Request) {
  const { data: session } = await auth.getSession()
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (session.user.role === 'admin') {
    return NextResponse.json(
      { error: 'Club Leads manage and review activities rather than submitting member work.' },
      { status: 403 },
    )
  }

  const body = await request.json().catch(() => ({}))
  const parsed = updateProgressSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || 'Invalid activity update.' }, { status: 400 })
  }

  const db = getDb()
  const activity = db
    .prepare('SELECT id, title, points, submission_mode FROM activities WHERE id = ?')
    .get(parsed.data.activityId) as { id: string; title: string; points: number; submission_mode: string } | undefined

  if (!activity) {
    return NextResponse.json({ error: 'Activity not found.' }, { status: 404 })
  }

  const mode = activity.submission_mode === 'self' ? 'self' : 'review'
  if (mode === 'review' && parsed.data.status === 'Completed') {
    return NextResponse.json(
      { error: 'This activity requires work submission and Admin review before points are awarded.' },
      { status: 403 },
    )
  }

  const note = (parsed.data.submissionNote ?? '').trim()
  const url = (parsed.data.submissionUrl ?? '').trim()
  const file = (parsed.data.submissionFile ?? '').trim()
  const fileName = (parsed.data.submissionFileName ?? '').trim()

  if (url && !/^https?:\/\//i.test(url)) {
    return NextResponse.json({ error: 'Submitted link must start with http:// or https://.' }, { status: 400 })
  }

  if (parsed.data.status === 'Submitted' && !note && !url && !file) {
    return NextResponse.json(
      { error: 'Please attach a link, upload a file, or add notes before submitting for review.' },
      { status: 400 },
    )
  }

  const now = new Date().toISOString()
  const existing = db
    .prepare('SELECT status, points_awarded FROM user_activities WHERE user_id = ? AND activity_id = ?')
    .get(session.user.id, activity.id) as { status: string; points_awarded: number } | undefined

  const isCompleted = parsed.data.status === 'Completed'
  const pointsAwarded = isCompleted ? activity.points : 0
  const completedAt = isCompleted ? now : null

  if (existing) {
    db.prepare(`
      UPDATE user_activities
      SET status = ?, submission_note = ?, submission_url = ?, submission_file = ?, submission_file_name = ?,
          points_awarded = ?, updated_at = ?, completed_at = ?
      WHERE user_id = ? AND activity_id = ?
    `).run(parsed.data.status, note, url, file, fileName, pointsAwarded, now, completedAt, session.user.id, activity.id)
  } else {
    db.prepare(`
      INSERT INTO user_activities (
        user_id, activity_id, status, submission_note, submission_url, submission_file, submission_file_name,
        points_awarded, updated_at, completed_at
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(session.user.id, activity.id, parsed.data.status, note, url, file, fileName, pointsAwarded, now, completedAt)
  }

  if (isCompleted) {
    db.prepare(`
      INSERT OR IGNORE INTO point_ledger (id, user_id, source, source_id, points, created_at)
      VALUES (?, ?, 'activity', ?, ?, ?)
    `).run(randomUUID(), session.user.id, activity.id, activity.points, now)
    recordDailyStreakActivity(session.user.id)
  } else {
    db.prepare(`DELETE FROM point_ledger WHERE user_id = ? AND source = 'activity' AND source_id = ?`).run(
      session.user.id,
      activity.id,
    )
  }

  if (parsed.data.status === 'Submitted') {
    const admins = db.prepare("SELECT id FROM users WHERE role = 'admin'").all() as Array<{ id: string }>
    const insertNotif = db.prepare(`
      INSERT INTO notifications (id, user_id, title, message, link_section, is_read, created_at)
      VALUES (?, ?, ?, ?, 'Activities', 0, ?)
    `)
    for (const admin of admins) {
      insertNotif.run(
        randomUUID(),
        admin.id,
        `New submission: ${activity.title}`,
        `${session.user.name} submitted work for review.`,
        now,
      )
    }
  }

  return NextResponse.json({ ok: true, status: parsed.data.status, pointsAwarded })
}

export async function POST(request: Request) {
  const { data: session } = await auth.getSession()
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (session.user.role !== 'admin') return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  const body = await request.json().catch(() => ({}))
  const parsed = createActivitySchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || 'Invalid challenge payload.' }, { status: 400 })
  }

  const db = getDb()
  const id = `act-${randomUUID().slice(0, 8)}`
  const now = new Date().toISOString()

  db.prepare(`
    INSERT INTO activities (id, category, title, detail, due_label, points, icon_name, tone, submission_mode, created_by, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    parsed.data.category.toUpperCase(),
    parsed.data.title,
    parsed.data.detail,
    parsed.data.dueLabel,
    parsed.data.points,
    parsed.data.iconName,
    parsed.data.tone,
    parsed.data.submissionMode,
    session.user.id,
    now,
  )

  const members = db.prepare("SELECT id FROM users WHERE role != 'admin'").all() as Array<{ id: string }>
  const insertNotif = db.prepare(`
    INSERT INTO notifications (id, user_id, title, message, link_section, is_read, created_at)
    VALUES (?, ?, ?, ?, 'Activities', 0, ?)
  `)
  for (const member of members) {
    insertNotif.run(
      randomUUID(),
      member.id,
      `New challenge: ${parsed.data.title}`,
      `${parsed.data.dueLabel} · Earn +${parsed.data.points} pts.`,
      now,
    )
  }

  return NextResponse.json({ ok: true, id }, { status: 201 })
}

export async function DELETE(request: Request) {
  const { data: session } = await auth.getSession()
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (session.user.role !== 'admin') return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  const { searchParams } = new URL(request.url)
  const id = searchParams.get('id') ?? ''
  if (!id) return NextResponse.json({ error: 'Missing activity ID.' }, { status: 400 })

  const db = getDb()
  db.prepare(`DELETE FROM point_ledger WHERE source = 'activity' AND source_id = ?`).run(id)
  const res = db.prepare('DELETE FROM activities WHERE id = ?').run(id)
  if (res.changes === 0) return NextResponse.json({ error: 'Activity not found.' }, { status: 404 })

  return NextResponse.json({ ok: true })
}
