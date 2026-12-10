import { randomUUID } from 'node:crypto'
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { auth } from '@/lib/auth/server'
import { getDb } from '@/lib/db'
import { recordDailyStreakActivity } from '@/lib/streak'

const reviewSchema = z.object({
  userId: z.string().min(1),
  activityId: z.string().min(1),
  decision: z.enum(['approve', 'revision']),
  feedback: z.string().max(600).optional(),
})

export async function POST(request: Request) {
  const { data: session } = await auth.getSession()
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (session.user.role !== 'admin') return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  const body = await request.json().catch(() => ({}))
  const parsed = reviewSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid review payload.' }, { status: 400 })
  }

  const db = await getDb()
  const activity = await db.get<{ id: string; title: string; points: number }>(
    'SELECT id, title, points FROM activities WHERE id = ?',
    parsed.data.activityId,
  )
  if (!activity) {
    return NextResponse.json({ error: 'Activity not found.' }, { status: 404 })
  }

  const submission = await db.get<{ status: string }>(
    'SELECT status FROM user_activities WHERE user_id = ? AND activity_id = ?',
    parsed.data.userId,
    parsed.data.activityId,
  )
  if (!submission) {
    return NextResponse.json({ error: 'Submission not found.' }, { status: 404 })
  }

  const now = new Date().toISOString()
  const feedback = (parsed.data.feedback ?? '').trim()

  if (parsed.data.decision === 'approve') {
    await db.run(
      `UPDATE user_activities
       SET status = 'Completed',
           points_awarded = ?,
           review_feedback = ?,
           reviewed_by = ?,
           reviewed_at = ?,
           completed_at = ?,
           updated_at = ?
       WHERE user_id = ? AND activity_id = ?`,
      Number(activity.points),
      feedback || 'Approved by Club Lead.',
      session.user.id,
      now,
      now,
      now,
      parsed.data.userId,
      parsed.data.activityId,
    )

    await db.run(
      `INSERT INTO point_ledger (id, user_id, source, source_id, points, created_at)
       VALUES (?, ?, 'activity', ?, ?, ?)
       ON CONFLICT (user_id, source, source_id) DO NOTHING`,
      randomUUID(),
      parsed.data.userId,
      activity.id,
      Number(activity.points),
      now,
    )

    await recordDailyStreakActivity(parsed.data.userId)

    await db.run(
      `INSERT INTO notifications (id, user_id, title, message, link_section, is_read, created_at)
       VALUES (?, ?, ?, ?, 'Activities', 0, ?)`,
      randomUUID(),
      parsed.data.userId,
      `Approved: ${activity.title}`,
      `Your submission was approved (+${activity.points} pts)!${feedback ? ` Feedback: ${feedback}` : ''}`,
      now,
    )

    return NextResponse.json({ ok: true, status: 'Completed', pointsAwarded: Number(activity.points) })
  }

  await db.run(
    `UPDATE user_activities
     SET status = 'Needs revision',
         points_awarded = 0,
         review_feedback = ?,
         reviewed_by = ?,
         reviewed_at = ?,
         completed_at = NULL,
         updated_at = ?
     WHERE user_id = ? AND activity_id = ?`,
    feedback || 'Please update your submission and resubmit.',
    session.user.id,
    now,
    now,
    parsed.data.userId,
    parsed.data.activityId,
  )

  await db.run(
    `DELETE FROM point_ledger WHERE user_id = ? AND source = 'activity' AND source_id = ?`,
    parsed.data.userId,
    activity.id,
  )

  await db.run(
    `INSERT INTO notifications (id, user_id, title, message, link_section, is_read, created_at)
     VALUES (?, ?, ?, ?, 'Activities', 0, ?)`,
    randomUUID(),
    parsed.data.userId,
    `Revision requested: ${activity.title}`,
    feedback || 'A Club Lead requested updates on your submission.',
    now,
  )

  return NextResponse.json({ ok: true, status: 'Needs revision', pointsAwarded: 0 })
}
