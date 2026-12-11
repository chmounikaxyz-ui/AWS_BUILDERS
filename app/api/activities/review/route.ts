import { randomUUID } from 'node:crypto'
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { auth } from '@/lib/auth/server'
import { getDb } from '@/lib/db'
import { canReviewSubmissions } from '@/lib/portal-types'
import { recordDailyStreakActivity } from '@/lib/streak'

const reviewSchema = z.object({
  userId: z.string().min(1),
  activityId: z.string().min(1),
  decision: z.enum(['approve', 'revision', 'revoke']),
  feedback: z.string().max(600).optional(),
  points: z.coerce.number().int().min(1).max(1000).optional(),
})

export async function POST(request: Request) {
  const { data: session } = await auth.getSession()
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!canReviewSubmissions(session.user.role, session.user.clubTitle)) {
    return NextResponse.json(
      { error: 'Only President, Vice President, and Technical Lead can view submissions and assign points.' },
      { status: 403 },
    )
  }

  const body = await request.json().catch(() => ({}))
  const parsed = reviewSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || 'Invalid review payload.' }, { status: 400 })
  }

  const db = await getDb()
  const activity = await db.get<{ id: string; title: string; points: number }>(
    'SELECT id, title, points FROM activities WHERE id = ?',
    parsed.data.activityId,
  )
  if (!activity) {
    return NextResponse.json({ error: 'Activity not found.' }, { status: 404 })
  }

  const submission = await db.get<{ status: string; reviewed_by: string }>(
    'SELECT status, reviewed_by FROM user_activities WHERE user_id = ? AND activity_id = ?',
    parsed.data.userId,
    parsed.data.activityId,
  )
  if (!submission) {
    return NextResponse.json({ error: 'Submission not found.' }, { status: 404 })
  }

  const now = new Date().toISOString()
  const feedback = (parsed.data.feedback ?? '').trim()

  if (parsed.data.decision === 'revoke') {
    await db.run(
      `UPDATE user_activities
       SET status = 'Submitted',
           points_awarded = 0,
           review_feedback = '',
           reviewed_by = '',
           reviewed_at = NULL,
           completed_at = NULL,
           updated_at = ?
       WHERE user_id = ? AND activity_id = ?`,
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
      `Points removed: ${activity.title}`,
      `${session.user.name} removed awarded points and reopened your submission for review.`,
      now,
    )

    return NextResponse.json({
      ok: true,
      status: 'Submitted',
      pointsAwarded: 0,
      reviewedByName: session.user.name,
    })
  }

  if (submission.status === 'Completed') {
    const reviewer = submission.reviewed_by
      ? await db.get<{ name: string }>('SELECT name FROM users WHERE id = ?', submission.reviewed_by)
      : undefined
    const byWho = reviewer?.name ? ` by ${reviewer.name}` : ''
    return NextResponse.json(
      { error: `This submission was already approved${byWho} and cannot be approved or modified again.` },
      { status: 409 },
    )
  }

  if (parsed.data.decision === 'approve') {
    const maxPoints = Number(activity.points)
    const awardedPoints = parsed.data.points ?? maxPoints
    if (awardedPoints > maxPoints) {
      return NextResponse.json(
        { error: `Points cannot exceed this activity's maximum (${maxPoints} pts).` },
        { status: 400 },
      )
    }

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
      awardedPoints,
      feedback,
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
      awardedPoints,
      now,
    )

    await recordDailyStreakActivity(parsed.data.userId)

    await db.run(
      `INSERT INTO notifications (id, user_id, title, message, link_section, is_read, created_at)
       VALUES (?, ?, ?, ?, 'Activities', 0, ?)`,
      randomUUID(),
      parsed.data.userId,
      `Approved: ${activity.title}`,
      `Approved by ${session.user.name} (+${awardedPoints} pts)!${feedback ? ` Feedback: ${feedback}` : ''}`,
      now,
    )

    return NextResponse.json({
      ok: true,
      status: 'Completed',
      pointsAwarded: awardedPoints,
      reviewedByName: session.user.name,
    })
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
    `${session.user.name}: ${feedback || 'Requested updates on your submission.'}`,
    now,
  )

  return NextResponse.json({
    ok: true,
    status: 'Needs revision',
    pointsAwarded: 0,
    reviewedByName: session.user.name,
  })
}
