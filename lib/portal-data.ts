import { getUpcomingActivities } from '@/lib/activities'
import { mapUserRow, normalizeAvatarId, normalizeClubTitle } from '@/lib/auth/server'
import { getDb } from '@/lib/db'
import {
  canReviewSubmissions,
  type ActivityStatus,
  type ActivitySubmissionItem,
  ActivitySubmissionMode,
  ClubAnnouncement,
  ClubChallenge,
  ClubNotification,
  ClubProject,
  ClubSessionNote,
  DirectMessageItem,
  LeaderboardEntry,
  LeaderboardPeriod,
  MonthlyParticipationPoint,
  PortalDataPayload,
  PortalEventItem,
  ProjectCollaboratorSummary,
} from '@/lib/portal-types'

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (!parts.length) return 'BC'
  return parts.slice(0, 2).map((p) => p[0]?.toUpperCase() ?? '').join('')
}

function periodCutoffIso(period: LeaderboardPeriod): string | null {
  if (period === 'This week') {
    return new Date(Date.now() - 7 * 86_400_000).toISOString()
  }
  if (period === 'This month') {
    return new Date(Date.now() - 30 * 86_400_000).toISOString()
  }
  return null
}

export async function getPublicEventsWithCounts(): Promise<PortalEventItem[]> {
  const db = await getDb()
  const [cmsEvents, rows] = await Promise.all([
    getUpcomingActivities(),
    db.all<{ event_slug: string; cnt: number | string }>(
      'SELECT event_slug, COUNT(*) AS cnt FROM event_rsvps GROUP BY event_slug',
    ),
  ])

  const countMap = new Map(rows.map((r) => [r.event_slug, Number(r.cnt ?? 0)]))
  return cmsEvents.map((ev) => ({
    ...ev,
    rsvpCount: countMap.get(ev.slug) ?? 0,
    isGoing: false,
  }))
}

export async function getPublicProjects(): Promise<ClubProject[]> {
  const db = await getDb()
  const [rows, acceptedRows] = await Promise.all([
    db.all<Record<string, unknown>>(`
      SELECT
        p.id, p.author_id, p.title, p.summary, p.tags, p.repo_url, p.demo_url,
        p.ppt_url, p.doc_url, p.ppt_file, p.ppt_file_name, p.doc_file, p.doc_file_name,
        p.featured, p.created_at,
        u.name AS author_name, u.department AS author_dept, u.batch AS author_batch,
        u.avatar_color AS author_color, u.avatar_id AS author_avatar_id, u.avatar_url AS author_avatar_url,
        (SELECT COUNT(*) FROM project_likes pl WHERE pl.project_id = p.id) AS like_count
      FROM projects p
      JOIN users u ON u.id = p.author_id
      ORDER BY p.featured DESC, p.created_at DESC
    `),
    db.all<Record<string, unknown>>(`
      SELECT
        pc.project_id, pc.role_wanted,
        u.id AS user_id, u.name, u.avatar_color, u.avatar_id, u.avatar_url
      FROM project_collaborations pc
      JOIN users u ON u.id = pc.requester_id
      WHERE pc.status = 'accepted'
      ORDER BY pc.updated_at ASC
    `),
  ])

  const collabMap = new Map<string, ProjectCollaboratorSummary[]>()
  for (const r of acceptedRows) {
    const pid = String(r.project_id)
    const name = String(r.name ?? 'Member')
    const list = collabMap.get(pid) ?? []
    list.push({
      userId: String(r.user_id),
      name,
      initials: getInitials(name),
      color: String(r.avatar_color ?? 'avatar-blue'),
      avatarId: normalizeAvatarId(r.avatar_id),
      avatarUrl: String(r.avatar_url ?? ''),
      roleWanted: String(r.role_wanted ?? ''),
    })
    collabMap.set(pid, list)
  }

  return rows.map((row) => {
    let tags: string[] = []
    try {
      const parsed = JSON.parse(String(row.tags ?? '[]'))
      if (Array.isArray(parsed)) tags = parsed.map(String)
    } catch {
      tags = []
    }
    const id = String(row.id)
    const authorName = String(row.author_name ?? 'Member')
    return {
      id,
      authorId: String(row.author_id),
      authorName,
      authorDept: String(row.author_dept ?? 'Computer Science'),
      authorBatch: String(row.author_batch ?? 'Batch 2026'),
      authorInitials: getInitials(authorName),
      authorColor: String(row.author_color ?? 'avatar-blue'),
      authorAvatarId: normalizeAvatarId(row.author_avatar_id),
      authorAvatarUrl: String(row.author_avatar_url ?? ''),
      title: String(row.title),
      summary: String(row.summary),
      tags,
      repoUrl: String(row.repo_url ?? ''),
      demoUrl: String(row.demo_url ?? ''),
      pptUrl: String(row.ppt_url ?? ''),
      docUrl: String(row.doc_url ?? ''),
      pptFile: String(row.ppt_file ?? ''),
      pptFileName: String(row.ppt_file_name ?? ''),
      docFile: String(row.doc_file ?? ''),
      docFileName: String(row.doc_file_name ?? ''),
      collaborators: collabMap.get(id) ?? [],
      featured: Number(row.featured ?? 0) === 1,
      likeCount: Number(row.like_count ?? 0),
      likedByMe: false,
      createdAt: String(row.created_at),
    }
  })
}

export async function getPortalData(userId: string, period: LeaderboardPeriod = 'This week'): Promise<PortalDataPayload | null> {
  const db = await getDb()
  const userRow = await db.get<Record<string, unknown>>(
    'SELECT id, email, name, role, club_title, department, batch, bio, github_url, linkedin_url, aws_builder_url, avatar_color, avatar_id, avatar_url, streak_weeks, active_days, created_at FROM users WHERE id = ?',
    userId,
  )

  if (!userRow) return null
  const user = mapUserRow(userRow)

  const activityRows = await db.all<Record<string, unknown>>(
    `SELECT
       a.id, a.category, a.title, a.detail, a.due_label, a.points, a.icon_name, a.tone, a.submission_mode,
       ua.status AS user_status, ua.submission_note, ua.submission_url,
       ua.submission_file, ua.submission_file_name, ua.review_feedback, ua.completed_at
     FROM activities a
     LEFT JOIN user_activities ua ON ua.activity_id = a.id AND ua.user_id = ?
     ORDER BY a.created_at ASC`,
    userId,
  )

  const normalizeStatus = (raw: unknown): ActivityStatus => {
    const val = String(raw ?? 'Open')
    if (val === 'Completed' || val === 'In progress' || val === 'Submitted' || val === 'Needs revision') {
      return val
    }
    return 'Open'
  }

  const activities: ClubChallenge[] = activityRows.map((row) => {
    const status = normalizeStatus(row.user_status)
    const iconRaw = String(row.icon_name ?? 'cloud')
    const iconName = (['cloud', 'book', 'code', 'award', 'sparkles'].includes(iconRaw) ? iconRaw : 'cloud') as ClubChallenge['iconName']
    const toneRaw = String(row.tone ?? 'tone-orange')
    const tone = (['tone-orange', 'tone-blue', 'tone-green'].includes(toneRaw) ? toneRaw : 'tone-orange') as ClubChallenge['tone']
    const submissionMode: ActivitySubmissionMode = row.submission_mode === 'self' ? 'self' : 'review'

    return {
      id: String(row.id),
      category: String(row.category),
      title: String(row.title),
      detail: String(row.detail),
      dueLabel: String(row.due_label),
      points: Number(row.points),
      iconName,
      tone,
      submissionMode,
      status,
      submissionNote: String(row.submission_note ?? ''),
      submissionUrl: String(row.submission_url ?? ''),
      submissionFile: String(row.submission_file ?? ''),
      submissionFileName: String(row.submission_file_name ?? ''),
      reviewFeedback: String(row.review_feedback ?? ''),
      completedAt: row.completed_at ? String(row.completed_at) : null,
    }
  })

  let submissions: ActivitySubmissionItem[] = []
  if (canReviewSubmissions(user.role, user.clubTitle)) {
    const subRows = await db.all<Record<string, unknown>>(`
      SELECT
        ua.user_id, ua.activity_id, ua.status, ua.submission_note, ua.submission_url,
        ua.submission_file, ua.submission_file_name, ua.review_feedback, ua.points_awarded,
        ua.reviewed_at, ua.updated_at,
        u.name AS user_name, u.email AS user_email, u.department AS user_dept,
        u.avatar_color AS user_color, u.avatar_id AS user_avatar_id, u.avatar_url AS user_avatar_url,
        r.name AS reviewed_by_name,
        a.title AS activity_title, a.points AS activity_points
      FROM user_activities ua
      JOIN users u ON u.id = ua.user_id
      JOIN activities a ON a.id = ua.activity_id
      LEFT JOIN users r ON r.id = ua.reviewed_by
      WHERE ua.status IN ('Submitted', 'Completed', 'Needs revision')
      ORDER BY CASE ua.status WHEN 'Submitted' THEN 0 WHEN 'Needs revision' THEN 1 ELSE 2 END, ua.updated_at DESC
    `)

    submissions = subRows.map((row) => {
      const userName = String(row.user_name ?? 'Member')
      return {
        userId: String(row.user_id),
        userName,
        userEmail: String(row.user_email ?? ''),
        userDept: String(row.user_dept ?? 'Computer Science'),
        userInitials: getInitials(userName),
        userColor: String(row.user_color ?? 'avatar-blue'),
        userAvatarId: normalizeAvatarId(row.user_avatar_id),
        userAvatarUrl: String(row.user_avatar_url ?? ''),
        activityId: String(row.activity_id),
        activityTitle: String(row.activity_title ?? 'Challenge'),
        activityPoints: Number(row.activity_points ?? 0),
        pointsAwarded: Number(row.points_awarded ?? 0),
        status: normalizeStatus(row.status),
        submissionNote: String(row.submission_note ?? ''),
        submissionUrl: String(row.submission_url ?? ''),
        submissionFile: String(row.submission_file ?? ''),
        submissionFileName: String(row.submission_file_name ?? ''),
        reviewFeedback: String(row.review_feedback ?? ''),
        reviewedByName: String(row.reviewed_by_name ?? ''),
        reviewedAt: row.reviewed_at ? String(row.reviewed_at) : null,
        updatedAt: String(row.updated_at ?? ''),
      }
    })
  }

  const [cmsEvents, rsvpCounts, myRsvps, myLikesRows, publicProjects, allFollowRows] = await Promise.all([
    getUpcomingActivities(),
    db.all<{ event_slug: string; cnt: number | string }>(
      'SELECT event_slug, COUNT(*) AS cnt FROM event_rsvps GROUP BY event_slug',
    ),
    db.all<{ event_slug: string }>(
      'SELECT event_slug FROM event_rsvps WHERE user_id = ?',
      userId,
    ),
    db.all<{ project_id: string }>(
      'SELECT project_id FROM project_likes WHERE user_id = ?',
      userId,
    ),
    getPublicProjects(),
    db.all<{ follower_id: string; following_id: string }>(
      'SELECT follower_id, following_id FROM member_follows',
    ),
  ])

  const rsvpCountMap = new Map(rsvpCounts.map((r) => [r.event_slug, Number(r.cnt ?? 0)]))
  const myRsvpSet = new Set(myRsvps.map((r) => r.event_slug))

  const events: PortalEventItem[] = cmsEvents.map((ev) => ({
    ...ev,
    rsvpCount: rsvpCountMap.get(ev.slug) ?? 0,
    isGoing: myRsvpSet.has(ev.slug),
  }))

  const myLikeSet = new Set(myLikesRows.map((l) => l.project_id))
  const projects = publicProjects.map((p) => ({
    ...p,
    likedByMe: myLikeSet.has(p.id),
  }))

  const followerCountMap = new Map<string, number>()
  const followingCountMap = new Map<string, number>()
  const myFollowingSet = new Set<string>()
  const followersOfMeSet = new Set<string>()
  for (const f of allFollowRows) {
    followingCountMap.set(f.follower_id, (followingCountMap.get(f.follower_id) ?? 0) + 1)
    followerCountMap.set(f.following_id, (followerCountMap.get(f.following_id) ?? 0) + 1)
    if (f.follower_id === userId) myFollowingSet.add(f.following_id)
    if (f.following_id === userId) followersOfMeSet.add(f.follower_id)
  }

  const projectCountMap = new Map<string, number>()
  for (const p of projects) {
    const counted = new Set<string>([p.authorId, ...p.collaborators.map((c) => c.userId)])
    for (const memberId of counted) {
      projectCountMap.set(memberId, (projectCountMap.get(memberId) ?? 0) + 1)
    }
  }

  const cutoff = periodCutoffIso(period)
  const recentWeekCutoff = new Date(Date.now() - 7 * 86_400_000).toISOString()

  const [
    leaderboardRows,
    weeklyActivityRows,
    announcementRows,
    sessionRows,
    messageRows,
    notifRows,
    totalRsvpsRow,
    totalCompletedRow,
    ledgerDates,
    rsvpDates,
  ] = await Promise.all([
    cutoff
      ? db.all<Record<string, unknown>>(
          `SELECT
             u.id, u.name, u.department, u.batch, u.bio, u.github_url, u.linkedin_url, u.aws_builder_url, u.avatar_color, u.avatar_id, u.avatar_url, u.role, u.club_title, u.created_at,
             COALESCE(SUM(CASE WHEN pl.created_at >= ? THEN pl.points ELSE 0 END), 0) AS period_points,
             COALESCE(SUM(pl.points), 0) AS all_points
           FROM users u
           LEFT JOIN point_ledger pl ON pl.user_id = u.id
           GROUP BY u.id, u.name, u.department, u.batch, u.bio, u.github_url, u.linkedin_url, u.aws_builder_url, u.avatar_color, u.avatar_id, u.avatar_url, u.role, u.club_title, u.created_at
           ORDER BY period_points DESC, all_points DESC, u.created_at ASC`,
          cutoff,
        )
      : db.all<Record<string, unknown>>(
          `SELECT
             u.id, u.name, u.department, u.batch, u.bio, u.github_url, u.linkedin_url, u.aws_builder_url, u.avatar_color, u.avatar_id, u.avatar_url, u.role, u.club_title, u.created_at,
             COALESCE(SUM(pl.points), 0) AS period_points,
             COALESCE(SUM(pl.points), 0) AS all_points
           FROM users u
           LEFT JOIN point_ledger pl ON pl.user_id = u.id
           GROUP BY u.id, u.name, u.department, u.batch, u.bio, u.github_url, u.linkedin_url, u.aws_builder_url, u.avatar_color, u.avatar_id, u.avatar_url, u.role, u.club_title, u.created_at
           ORDER BY period_points DESC, u.created_at ASC`,
        ),
    db.all<{ user_id: string; pts: number | string }>(
      'SELECT user_id, COALESCE(SUM(points), 0) AS pts FROM point_ledger WHERE created_at >= ? GROUP BY user_id',
      recentWeekCutoff,
    ),
    db.all<Record<string, unknown>>(`
      SELECT a.id, a.category, a.title, a.body, a.created_at, u.name AS author_name
      FROM announcements a
      JOIN users u ON u.id = a.author_id
      ORDER BY a.created_at DESC
    `),
    db.all<Record<string, unknown>>(`
      SELECT
        s.id, s.topic, s.title, s.session_date, s.speaker, s.notes,
        s.youtube_url, s.notes_url, s.notes_file, s.notes_file_name,
        s.author_id, s.created_at, u.name AS author_name
      FROM session_notes s
      JOIN users u ON u.id = s.author_id
      ORDER BY CASE WHEN s.session_date != '' THEN s.session_date ELSE s.created_at END DESC, s.created_at DESC
    `),
    db.all<Record<string, unknown>>(
      `SELECT id, sender_id, recipient_id, body, is_read, created_at
       FROM direct_messages
       WHERE sender_id = ? OR recipient_id = ?
       ORDER BY created_at DESC
       LIMIT 500`,
      userId,
      userId,
    ),
    db.all<Record<string, unknown>>(
      `SELECT id, title, message, link_section, is_read, created_at
       FROM notifications
       WHERE user_id = ?
       ORDER BY created_at DESC
       LIMIT 25`,
      userId,
    ),
    db.get<{ cnt: number | string }>('SELECT COUNT(*) AS cnt FROM event_rsvps'),
    db.get<{ cnt: number | string }>("SELECT COUNT(*) AS cnt FROM user_activities WHERE status = 'Completed'"),
    db.all<{ created_at: string }>('SELECT created_at FROM point_ledger'),
    db.all<{ created_at: string }>('SELECT created_at FROM event_rsvps'),
  ])

  const weeklyPtsMap = new Map(weeklyActivityRows.map((r) => [r.user_id, Number(r.pts ?? 0)]))

  const leaderboard: LeaderboardEntry[] = leaderboardRows
    .filter((row) => row.role !== 'admin')
    .map((row, idx) => {
      const uid = String(row.id)
      const name = String(row.name)
      const weeklyPts = weeklyPtsMap.get(uid) ?? 0
      return {
        userId: uid,
        name,
        dept: String(row.department ?? 'Computer Science'),
        batch: String(row.batch ?? 'Batch 2026'),
        initials: getInitials(name),
        color: String(row.avatar_color ?? 'avatar-blue'),
        avatarId: normalizeAvatarId(row.avatar_id),
        avatarUrl: String(row.avatar_url ?? ''),
        role: 'member' as const,
        clubTitle: 'Member' as const,
        points: Number(row.period_points ?? 0),
        rank: idx + 1,
        change: weeklyPts >= 100 ? `+${Math.min(4, Math.ceil(weeklyPts / 75))}` : weeklyPts > 0 ? '+1' : '—',
      }
    })

  const members: LeaderboardEntry[] = leaderboardRows
    .map((row, idx) => {
      const uid = String(row.id)
      const name = String(row.name)
      const role: 'admin' | 'member' = row.role === 'admin' ? 'admin' : 'member'
      return {
        userId: uid,
        name,
        dept: String(row.department ?? 'Computer Science'),
        batch: String(row.batch ?? 'Batch 2026'),
        bio: String(row.bio ?? ''),
        initials: getInitials(name),
        color: String(row.avatar_color ?? 'avatar-blue'),
        avatarId: normalizeAvatarId(row.avatar_id),
        avatarUrl: String(row.avatar_url ?? ''),
        role,
        clubTitle: normalizeClubTitle(row.club_title, role),
        githubUrl: String(row.github_url ?? ''),
        linkedinUrl: String(row.linkedin_url ?? ''),
        awsBuilderUrl: String(row.aws_builder_url ?? ''),
        followerCount: followerCountMap.get(uid) ?? 0,
        followingCount: followingCountMap.get(uid) ?? 0,
        isFollowing: myFollowingSet.has(uid),
        followsYou: followersOfMeSet.has(uid),
        projectCount: projectCountMap.get(uid) ?? 0,
        points: Number(row.all_points ?? 0),
        rank: idx + 1,
        change: '—',
      }
    })
    .sort((a, b) => b.points - a.points)

  const myLeaderboardEntry = leaderboard.find((e) => e.userId === userId)
  const myRawRow = leaderboardRows.find((r) => String(r.id) === userId)
  const myMemberEntry = members.find((e) => e.userId === userId)
  const completedActivities = activities.filter((a) => a.status === 'Completed').length
  const attendedEvents = events.filter((e) => e.isGoing).length
  const totalEvents = events.length
  const attendanceRate = totalEvents > 0 ? Math.round((attendedEvents / totalEvents) * 100) : 0

  const announcements: ClubAnnouncement[] = announcementRows.map((r) => ({
    id: String(r.id),
    category: String(r.category),
    title: String(r.title),
    body: String(r.body),
    authorName: String(r.author_name ?? 'Club Lead'),
    createdAt: String(r.created_at),
  }))

  const sessions: ClubSessionNote[] = sessionRows.map((r) => ({
    id: String(r.id),
    topic: String(r.topic ?? 'WORKSHOP'),
    title: String(r.title),
    sessionDate: String(r.session_date ?? ''),
    speaker: String(r.speaker ?? ''),
    notes: String(r.notes ?? ''),
    youtubeUrl: String(r.youtube_url ?? ''),
    notesUrl: String(r.notes_url ?? ''),
    notesFile: String(r.notes_file ?? ''),
    notesFileName: String(r.notes_file_name ?? ''),
    authorId: String(r.author_id),
    authorName: String(r.author_name ?? 'Club Lead'),
    createdAt: String(r.created_at),
  }))

  const messages: DirectMessageItem[] = messageRows
    .map((r) => ({
      id: String(r.id),
      senderId: String(r.sender_id),
      recipientId: String(r.recipient_id),
      body: String(r.body),
      isRead: Number(r.is_read ?? 0) === 1,
      createdAt: String(r.created_at),
    }))
    .reverse()

  const notifications: ClubNotification[] = notifRows.map((r) => ({
    id: String(r.id),
    title: String(r.title),
    message: String(r.message),
    linkSection: String(r.link_section ?? 'Overview'),
    isRead: Number(r.is_read ?? 0) === 1,
    createdAt: String(r.created_at),
  }))

  const totalPossibleCompletions = Math.max(1, members.length * Math.max(1, activities.length))
  const activityCompletionRate = Math.min(100, Math.round((Number(totalCompletedRow?.cnt ?? 0) / totalPossibleCompletions) * 100))

  const now = new Date()
  const monthBuckets: Array<{ key: string; label: string; count: number }> = []
  for (let offset = 4; offset >= 0; offset -= 1) {
    const d = new Date(now.getFullYear(), now.getMonth() - offset, 1)
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
    const label = d.toLocaleDateString('en-US', { month: 'short' }).toUpperCase()
    monthBuckets.push({ key, label, count: 0 })
  }

  for (const row of ledgerDates) {
    const key = row.created_at.slice(0, 7)
    const bucket = monthBuckets.find((b) => b.key === key)
    if (bucket) bucket.count += 1
  }
  for (const row of rsvpDates) {
    const key = row.created_at.slice(0, 7)
    const bucket = monthBuckets.find((b) => b.key === key)
    if (bucket) bucket.count += 1
  }

  const maxBucket = Math.max(1, ...monthBuckets.map((b) => b.count))
  const monthlyParticipation: MonthlyParticipationPoint[] = monthBuckets.map((b) => ({
    label: b.label,
    count: b.count,
    heightPercent: b.count === 0 ? 0 : Math.max(12, Math.round((b.count / maxBucket) * 92)),
  }))

  return {
    user,
    period,
    metrics: {
      totalPoints: myMemberEntry?.points ?? 0,
      periodPoints: Number(myRawRow?.period_points ?? 0),
      attendanceRate,
      attendedEvents,
      totalEvents,
      completedActivities,
      totalActivities: activities.length,
      leaderboardRank: user.role === 'admin' ? 0 : (myLeaderboardEntry?.rank ?? leaderboard.length),
      totalRankedMembers: leaderboard.length,
    },
    activities,
    submissions,
    events,
    projects,
    leaderboard,
    members,
    announcements,
    sessions,
    messages,
    notifications,
    analytics: {
      totalMembers: members.length,
      eventsHosted: events.length,
      projectsShared: projects.length,
      activityCompletionRate,
      totalRsvps: Number(totalRsvpsRow?.cnt ?? 0),
      monthlyParticipation,
    },
  }
}
