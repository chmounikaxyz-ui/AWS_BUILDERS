'use client'

import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import SignOutButton from '@/components/sign-out-button'
import MemberAvatar from '@/components/member-avatar'
import { formatActivityDate, formatActivityTime } from '@/lib/event-formatting'
import { firebaseDeleteCurrentUser } from '@/lib/firebase/client'
import {
  AVATAR_PRESETS,
  canReviewSubmissions,
  type ActivityStatus,
  type AvatarPresetId,
  type ClubAnnouncement,
  type ClubChallenge,
  type ClubProject,
  type ClubSessionNote,
  type DirectMessageItem,
  type LeaderboardEntry,
  type LeaderboardPeriod,
  type PortalDataPayload,
  type PortalEventItem,
} from '@/lib/portal-types'
import {
  Activity, ArrowLeft, ArrowRight, ArrowUpRight, Award, Bell, BookOpen, CalendarDays,
  Check, ChevronDown, CircleHelp, Cloud, Code2, Crown, ExternalLink, Eye, FileText, FileUp,
  FolderKanban, Gauge, Globe2, Heart, LayoutDashboard, LoaderCircle,
  MapPin, Menu, MessageSquare, MoreHorizontal, Paperclip, Pencil, PlayCircle, Plus, Search, Send, Settings2, Sparkles,
  Star, Trash2, Trophy, UserCheck, UserPlus, Users, Video, X, LogOut,
} from 'lucide-react'

type Section = 'Overview' | 'Activities' | 'Events' | 'Sessions' | 'Projects' | 'Leaderboard' | 'Announcements' | 'Members' | 'Messages' | 'Analytics'

const iconMap = {
  cloud: Cloud,
  book: BookOpen,
  code: Code2,
  award: Award,
  sparkles: Sparkles,
}

const avatarPalettes = [
  { id: 'avatar-orange', label: 'Amber' },
  { id: 'avatar-blue', label: 'Sky' },
  { id: 'avatar-green', label: 'Sage' },
  { id: 'avatar-violet', label: 'Violet' },
  { id: 'avatar-slate', label: 'Slate' },
]

function renderFormattedText(text: string) {
  const parts = text.split(/(\*\*[^*\n]+\*\*)/g)
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} style={{ color: '#0f2137', fontWeight: 700 }}>
          {part.slice(2, -2)}
        </strong>
      )
    }
    return part
  })
}

function extractYouTubeId(rawUrl: string): string | null {
  const trimmed = rawUrl.trim()
  if (!trimmed) return null
  try {
    const u = new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`)
    const host = u.hostname.replace(/^www\./, '').toLowerCase()
    let candidate = ''
    if (host === 'youtu.be') {
      candidate = u.pathname.split('/').filter(Boolean)[0] ?? ''
    } else if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'youtube-nocookie.com') {
      if (u.pathname === '/watch') {
        candidate = u.searchParams.get('v') ?? ''
      } else {
        const segs = u.pathname.split('/').filter(Boolean)
        if (segs[0] === 'embed' || segs[0] === 'live' || segs[0] === 'shorts') {
          candidate = segs[1] ?? ''
        }
      }
    }
    return /^[a-zA-Z0-9_-]{6,20}$/.test(candidate) ? candidate : null
  } catch {
    return null
  }
}

function MetricCard({ label, value, subtext, icon: Icon }: { label: string; value: string; subtext: string; icon: typeof Users }) {
  return (
    <article className="metric-card">
      <div className="metric-top">
        <span>{label}</span>
        <span className="metric-icon"><Icon size={17} /></span>
      </div>
      <div className="metric-value">{value}</div>
      <div className="metric-delta">
        <ArrowUpRight size={14} />
        {subtext}
      </div>
    </article>
  )
}

function getUserInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (!parts.length) return 'BC'
  return parts.slice(0, 2).map((p) => p[0]?.toUpperCase() ?? '').join('')
}

function formatTodayKicker(): string {
  return new Date()
    .toLocaleDateString('en-US', {
      weekday: 'long',
      month: 'long',
      day: 'numeric',
    })
    .toUpperCase()
}

export default function ClubPlatform({ initialData }: { initialData: PortalDataPayload }) {
  const router = useRouter()
  const [data, setData] = useState<PortalDataPayload>(initialData)
  const [section, setSection] = useState<Section>('Overview')
  const [period, setPeriod] = useState<LeaderboardPeriod>(initialData.period)
  const [notice, setNotice] = useState('')
  const [noticeTone, setNoticeTone] = useState<'success' | 'error'>('success')
  const [mobileNav, setMobileNav] = useState(false)
  const [busyAction, setBusyAction] = useState<string | null>(null)

  // Filters & search
  const [activityFilter, setActivityFilter] = useState<'All' | ActivityStatus>('All')
  const [eventFilter, setEventFilter] = useState<'All' | 'Workshop' | 'Meetup' | 'Community' | 'Online'>('All')
  const [eventSearch, setEventSearch] = useState('')
  const [projectSearch, setProjectSearch] = useState('')
  const [projectFilter, setProjectFilter] = useState<'All' | 'Following' | 'My projects'>('All')
  const [memberSearch, setMemberSearch] = useState('')
  const [memberFilter, setMemberFilter] = useState<'All' | 'Following' | 'Followers' | 'Club Leads'>('All')
  const [peopleQuery, setPeopleQuery] = useState('')
  const [peopleDropdownOpen, setPeopleDropdownOpen] = useState(false)

  // Popovers & Modals
  const [notifOpen, setNotifOpen] = useState(false)
  const [profileMenuOpen, setProfileMenuOpen] = useState(false)
  const [guideOpen, setGuideOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [activeChallenge, setActiveChallenge] = useState<ClubChallenge | null>(null)
  const [challengeStatusInput, setChallengeStatusInput] = useState<ActivityStatus>('In progress')
  const [challengeNoteInput, setChallengeNoteInput] = useState('')
  const [challengeUrlInput, setChallengeUrlInput] = useState('')
  const [challengeFileInput, setChallengeFileInput] = useState('')
  const [challengeFileNameInput, setChallengeFileNameInput] = useState('')
  const [uploadingFile, setUploadingFile] = useState(false)
  const [reviewFeedbackMap, setReviewFeedbackMap] = useState<Record<string, string>>({})
  const [reviewPointsMap, setReviewPointsMap] = useState<Record<string, string>>({})

  const [newChallengeOpen, setNewChallengeOpen] = useState(false)
  const [newEventOpen, setNewEventOpen] = useState(false)
  const [eventFormat, setEventFormat] = useState<'Online' | 'In-Person' | 'Hybrid'>('Online')
  const [newProjectOpen, setNewProjectOpen] = useState(false)
  const [projPptFile, setProjPptFile] = useState('')
  const [projPptFileName, setProjPptFileName] = useState('')
  const [projDocFile, setProjDocFile] = useState('')
  const [projDocFileName, setProjDocFileName] = useState('')
  const [projCollaboratorIds, setProjCollaboratorIds] = useState<string[]>([])
  const [projTeammateQuery, setProjTeammateQuery] = useState('')
  const [manageTeamProject, setManageTeamProject] = useState<ClubProject | null>(null)
  const [manageTeamIds, setManageTeamIds] = useState<string[]>([])
  const [manageTeamQuery, setManageTeamQuery] = useState('')
  const [uploadingProjKind, setUploadingProjKind] = useState<'ppt' | 'doc' | null>(null)
  const [projFormError, setProjFormError] = useState('')
  const [newAnnouncementOpen, setNewAnnouncementOpen] = useState(false)
  const [activeAnnouncement, setActiveAnnouncement] = useState<ClubAnnouncement | null>(null)
  const [sessionFilter, setSessionFilter] = useState<'All' | 'WORKSHOP' | 'HANDS-ON' | 'STUDY JAM' | 'TECH TALK'>('All')
  const [sessionSearch, setSessionSearch] = useState('')
  const [activeSession, setActiveSession] = useState<ClubSessionNote | null>(null)
  const [sessionModalOpen, setSessionModalOpen] = useState(false)
  const [editingSessionId, setEditingSessionId] = useState<string | null>(null)
  const [sessionTopicInput, setSessionTopicInput] = useState<'WORKSHOP' | 'HANDS-ON' | 'STUDY JAM' | 'TECH TALK' | 'COMMUNITY'>('WORKSHOP')
  const [sessionTitleInput, setSessionTitleInput] = useState('')
  const [sessionDateInput, setSessionDateInput] = useState('')
  const [sessionSpeakerInput, setSessionSpeakerInput] = useState('')
  const [sessionYoutubeInput, setSessionYoutubeInput] = useState('')
  const [sessionNotesInput, setSessionNotesInput] = useState('')
  const [sessionNotesUrlInput, setSessionNotesUrlInput] = useState('')
  const [sessionNotesFile, setSessionNotesFile] = useState('')
  const [sessionNotesFileName, setSessionNotesFileName] = useState('')
  const [uploadingSessionFile, setUploadingSessionFile] = useState(false)
  const [sessionFormError, setSessionFormError] = useState('')
  const [activeChatUserId, setActiveChatUserId] = useState<string | null>(null)
  const [chatMobileThreadOpen, setChatMobileThreadOpen] = useState(false)
  const [chatSearch, setChatSearch] = useState('')
  const [chatDraft, setChatDraft] = useState('')
  const chatHistoryRef = useRef<HTMLDivElement | null>(null)
  const [exploreMemberId, setExploreMemberId] = useState<string | null>(null)
  const [reviewChallengeId, setReviewChallengeId] = useState<string | null>(null)

  // Profile form state
  const [profileName, setProfileName] = useState(initialData.user.name)
  const [profileDept, setProfileDept] = useState(initialData.user.department)
  const [profileBatch, setProfileBatch] = useState(initialData.user.batch)
  const [profileBio, setProfileBio] = useState(initialData.user.bio)
  const [profileGithub, setProfileGithub] = useState(initialData.user.githubUrl)
  const [profileLinkedin, setProfileLinkedin] = useState(initialData.user.linkedinUrl)
  const [profileAwsBuilder, setProfileAwsBuilder] = useState(initialData.user.awsBuilderUrl)
  const [profileColor, setProfileColor] = useState(initialData.user.avatarColor)
  const [profileAvatarId, setProfileAvatarId] = useState<AvatarPresetId>(initialData.user.avatarId)
  const [profileAvatarUrl, setProfileAvatarUrl] = useState(initialData.user.avatarUrl)
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false)
  const [deleteConfirmText, setDeleteConfirmText] = useState('')

  const isAdmin = data.user.role === 'admin'
  const canReview = canReviewSubmissions(data.user.role, data.user.clubTitle)
  const displayName = data.user.name.trim() || 'Member'
  const displayFirstName = displayName.split(/\s+/)[0] || 'Member'
  const avatarInitials = getUserInitials(displayName)
  const unreadCount = data.notifications.filter((n) => !n.isRead).length
  const unreadBySection = useMemo(() => {
    const sections = new Set<string>()
    for (const n of data.notifications) {
      if (!n.isRead && n.linkSection) sections.add(n.linkSection)
    }
    return sections
  }, [data.notifications])
  const pendingSubmissions = useMemo(
    () => data.submissions.filter((s) => s.status === 'Submitted'),
    [data.submissions],
  )
  const pendingReviewsCount = pendingSubmissions.length

  const notify = (message: string, tone: 'success' | 'error' = 'success') => {
    setNoticeTone(tone)
    setNotice(message)
    window.setTimeout(() => setNotice(''), 3800)
  }

  async function refreshPortal(targetPeriod: LeaderboardPeriod = period) {
    const res = await fetch(`/api/portal?period=${encodeURIComponent(targetPeriod)}`, { cache: 'no-store' })
    if (res.ok) {
      const next = (await res.json()) as PortalDataPayload
      setData(next)
    }
  }

  useEffect(() => {
    const refreshIfVisible = () => {
      if (document.visibilityState === 'visible') {
        void refreshPortal(period)
      }
    }
    const timer = window.setInterval(refreshIfVisible, section === 'Messages' ? 5000 : 15000)
    window.addEventListener('focus', refreshIfVisible)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('focus', refreshIfVisible)
    }
  }, [period, section])

  const unreadMessagesCount = useMemo(
    () => data.messages.filter((m) => m.recipientId === data.user.id && !m.isRead).length,
    [data.messages, data.user.id],
  )

  const unreadMessagesByPartner = useMemo(() => {
    const map = new Map<string, number>()
    for (const m of data.messages) {
      if (m.recipientId === data.user.id && !m.isRead) {
        map.set(m.senderId, (map.get(m.senderId) ?? 0) + 1)
      }
    }
    return map
  }, [data.messages, data.user.id])

  const lastMessageByPartner = useMemo(() => {
    const map = new Map<string, DirectMessageItem>()
    for (const m of data.messages) {
      const partnerId = m.senderId === data.user.id ? m.recipientId : m.senderId
      map.set(partnerId, m)
    }
    return map
  }, [data.messages, data.user.id])

  const chatPartners = useMemo(() => {
    const q = chatSearch.trim().toLowerCase()
    return data.members
      .filter((m) => m.userId !== data.user.id)
      .filter((m) => (!q ? true : `${m.name} ${m.dept} ${m.batch} ${m.clubTitle}`.toLowerCase().includes(q)))
      .sort((a, b) => {
        const unreadDiff = (unreadMessagesByPartner.get(b.userId) ?? 0) - (unreadMessagesByPartner.get(a.userId) ?? 0)
        if (unreadDiff !== 0) return unreadDiff
        const timeA = lastMessageByPartner.get(a.userId)?.createdAt ?? ''
        const timeB = lastMessageByPartner.get(b.userId)?.createdAt ?? ''
        if (timeA !== timeB) return timeB.localeCompare(timeA)
        return a.name.localeCompare(b.name)
      })
  }, [data.members, data.user.id, chatSearch, unreadMessagesByPartner, lastMessageByPartner])

  const activeChatPartner = useMemo(
    () => (activeChatUserId ? data.members.find((m) => m.userId === activeChatUserId) ?? null : null),
    [data.members, activeChatUserId],
  )

  const activeThreadMessages = useMemo(() => {
    if (!activeChatUserId) return []
    return data.messages.filter(
      (m) =>
        (m.senderId === data.user.id && m.recipientId === activeChatUserId) ||
        (m.senderId === activeChatUserId && m.recipientId === data.user.id),
    )
  }, [data.messages, data.user.id, activeChatUserId])

  useEffect(() => {
    if (section === 'Messages' && activeChatUserId && chatHistoryRef.current) {
      chatHistoryRef.current.scrollTop = chatHistoryRef.current.scrollHeight
    }
  }, [section, activeChatUserId, activeThreadMessages.length])

  async function cyclePeriod() {
    const nextPeriod: LeaderboardPeriod =
      period === 'This week' ? 'This month' : period === 'This month' ? 'All time' : 'This week'
    setPeriod(nextPeriod)
    await refreshPortal(nextPeriod)
  }

  const navItems: { label: Section; icon: typeof LayoutDashboard; adminOnly?: boolean }[] = [
    { label: 'Overview', icon: LayoutDashboard },
    { label: 'Activities', icon: Activity },
    { label: 'Events', icon: CalendarDays },
    { label: 'Sessions', icon: Video },
    { label: 'Projects', icon: FolderKanban },
    { label: 'Leaderboard', icon: Trophy },
    { label: 'Announcements', icon: Bell },
    { label: 'Members', icon: Users },
    { label: 'Messages', icon: MessageSquare },
    { label: 'Analytics', icon: Gauge, adminOnly: true },
  ]
  const visibleNav = navItems.filter((item) => !item.adminOnly || isAdmin)

  const filteredActivities = useMemo(() => {
    if (activityFilter === 'All') return data.activities
    return data.activities.filter((a) => a.status === activityFilter)
  }, [data.activities, activityFilter])

  const filteredEvents = useMemo(() => {
    return data.events.filter((ev) => {
      if (eventFilter === 'Online') {
        if (!ev.location.toLowerCase().includes('online')) return false
      } else if (eventFilter !== 'All' && ev.eventType !== eventFilter) {
        return false
      }
      if (!eventSearch.trim()) return true
      const q = eventSearch.toLowerCase()
      return `${ev.title} ${ev.location} ${ev.description ?? ''}`.toLowerCase().includes(q)
    })
  }, [data.events, eventFilter, eventSearch])

  const filteredSessions = useMemo(() => {
    return data.sessions.filter((item) => {
      if (sessionFilter !== 'All' && item.topic !== sessionFilter) return false
      if (!sessionSearch.trim()) return true
      const q = sessionSearch.toLowerCase()
      return `${item.title} ${item.topic} ${item.speaker} ${item.notes} ${item.authorName}`.toLowerCase().includes(q)
    })
  }, [data.sessions, sessionFilter, sessionSearch])

  const followingIdSet = useMemo(
    () => new Set(data.members.filter((m) => m.isFollowing).map((m) => m.userId)),
    [data.members],
  )

  const filteredProjects = useMemo(() => {
    return data.projects.filter((p) => {
      if (projectFilter === 'Following' && !followingIdSet.has(p.authorId) && !p.collaborators.some((c) => followingIdSet.has(c.userId))) return false
      if (projectFilter === 'My projects' && p.authorId !== data.user.id && !p.collaborators.some((c) => c.userId === data.user.id)) return false
      if (!projectSearch.trim()) return true
      const q = projectSearch.toLowerCase()
      const collabNames = p.collaborators.map((c) => c.name).join(' ')
      return `${p.title} ${p.summary} ${p.authorName} ${collabNames} ${p.tags.join(' ')}`.toLowerCase().includes(q)
    })
  }, [data.projects, projectFilter, projectSearch, followingIdSet, data.user.id])

  const filteredMembers = useMemo(() => {
    return data.members.filter((m) => {
      if (memberFilter === 'Following' && !m.isFollowing) return false
      if (memberFilter === 'Followers' && !m.followsYou) return false
      if (memberFilter === 'Club Leads' && m.role !== 'admin') return false
      if (!memberSearch.trim()) return true
      const q = memberSearch.toLowerCase()
      return `${m.name} ${m.dept} ${m.batch} ${m.bio ?? ''} ${m.clubTitle}`.toLowerCase().includes(q)
    })
  }, [data.members, memberFilter, memberSearch])

  const exploredMember = useMemo(
    () => (exploreMemberId ? data.members.find((m) => m.userId === exploreMemberId) ?? null : null),
    [data.members, exploreMemberId],
  )

  const reviewChallenge = useMemo(
    () => (reviewChallengeId ? data.activities.find((a) => a.id === reviewChallengeId) ?? null : null),
    [data.activities, reviewChallengeId],
  )

  const exploredMemberProjects = useMemo(
    () =>
      exploredMember
        ? data.projects.filter(
            (p) => p.authorId === exploredMember.userId || p.collaborators.some((c) => c.userId === exploredMember.userId),
          )
        : [],
    [data.projects, exploredMember],
  )

  const peopleResults = useMemo(() => {
    const q = peopleQuery.trim().toLowerCase()
    if (!q) return []
    return data.members.filter((m) =>
      `${m.name} ${m.dept} ${m.batch} ${m.clubTitle} ${m.bio ?? ''}`.toLowerCase().includes(q),
    )
  }, [data.members, peopleQuery])

  // Action handlers
  function openChallengeModal(challenge: ClubChallenge) {
    if (isAdmin) return
    setActiveChallenge(challenge)
    if (challenge.submissionMode === 'review') {
      setChallengeStatusInput(
        challenge.status === 'Completed' || challenge.status === 'Needs revision'
          ? 'Submitted'
          : challenge.status,
      )
    } else {
      setChallengeStatusInput(challenge.status)
    }
    setChallengeNoteInput(challenge.submissionNote)
    setChallengeUrlInput(challenge.submissionUrl)
    setChallengeFileInput(challenge.submissionFile)
    setChallengeFileNameInput(challenge.submissionFileName)
  }

  async function handleSubmissionFileUpload(file: File | null) {
    if (!file) return
    setUploadingFile(true)
    try {
      const fd = new FormData()
      fd.append('file', file)
      const res = await fetch('/api/submissions/upload', { method: 'POST', body: fd })
      const payload = await res.json().catch(() => ({}))
      if (!res.ok) {
        notify(
          res.status === 413
            ? 'File exceeds the 4 MB cloud upload limit. Upload a smaller file or share a Drive/GitHub link.'
            : payload.error || 'File upload failed.',
        )
        return
      }
      setChallengeFileInput(String(payload.storedName ?? ''))
      setChallengeFileNameInput(String(payload.originalName ?? file.name))
      notify(`Uploaded "${payload.originalName || file.name}".`)
    } finally {
      setUploadingFile(false)
    }
  }

  async function handleSaveChallenge(event: FormEvent) {
    event.preventDefault()
    if (!activeChallenge) return
    setBusyAction('challenge')
    try {
      const targetStatus: ActivityStatus =
        activeChallenge.submissionMode === 'review' && challengeStatusInput === 'Needs revision'
          ? 'Submitted'
          : challengeStatusInput

      const res = await fetch('/api/activities', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          activityId: activeChallenge.id,
          status: targetStatus,
          submissionNote: challengeNoteInput,
          submissionUrl: challengeUrlInput,
          submissionFile: challengeFileInput,
          submissionFileName: challengeFileNameInput,
        }),
      })
      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        notify(err.error || 'Could not update activity.')
        return
      }
      await refreshPortal()
      setActiveChallenge(null)
      notify(
        targetStatus === 'Submitted'
          ? `Submitted "${activeChallenge.title}" for Admin review!`
          : targetStatus === 'Completed'
            ? `Completed "${activeChallenge.title}" (+${activeChallenge.points} pts)!`
            : `Updated "${activeChallenge.title}" to ${targetStatus}.`,
      )
    } finally {
      setBusyAction(null)
    }
  }

  async function handleCreateChallenge(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusyAction('new-challenge')
    const fd = new FormData(event.currentTarget)
    try {
      const res = await fetch('/api/activities', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          category: String(fd.get('category') ?? 'AWS CHALLENGE'),
          title: String(fd.get('title') ?? ''),
          detail: String(fd.get('detail') ?? ''),
          dueLabel: String(fd.get('dueLabel') ?? ''),
          points: Number(fd.get('points') ?? 50),
          iconName: String(fd.get('iconName') ?? 'cloud'),
          tone: String(fd.get('tone') ?? 'tone-orange'),
          submissionMode: String(fd.get('submissionMode') ?? 'review'),
        }),
      })
      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        notify(err.error || 'Could not create challenge.')
        return
      }
      await refreshPortal()
      setNewChallengeOpen(false)
      notify('New challenge published to Activities.')
    } finally {
      setBusyAction(null)
    }
  }

  async function handleDeleteChallenge(id: string, title: string) {
    setBusyAction(`del-act-${id}`)
    try {
      const res = await fetch(`/api/activities?id=${encodeURIComponent(id)}`, { method: 'DELETE' })
      if (res.ok) {
        await refreshPortal()
        notify(`Removed challenge "${title}".`)
      }
    } finally {
      setBusyAction(null)
    }
  }

  async function handleReviewSubmission(
    userId: string,
    activityId: string,
    decision: 'approve' | 'revision' | 'revoke',
    title: string,
    defaultPoints: number,
  ) {
    const key = `${userId}:${activityId}`
    const rawPts = reviewPointsMap[key]
    const parsedPts = rawPts !== undefined && rawPts.trim() !== '' ? Number(rawPts) : defaultPoints
    if (decision === 'approve' && (!Number.isInteger(parsedPts) || parsedPts < 1 || parsedPts > defaultPoints)) {
      notify(`Points must be a whole number between 1 and ${defaultPoints} pts.`, 'error')
      return
    }
    setBusyAction(`review-${key}`)
    try {
      const res = await fetch('/api/activities/review', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId,
          activityId,
          decision,
          feedback: reviewFeedbackMap[key] ?? '',
          points: decision === 'approve' ? parsedPts : undefined,
        }),
      })
      const payload = await res.json().catch(() => ({}))
      if (!res.ok) {
        await refreshPortal()
        notify(payload.error || 'Could not save review.', 'error')
        return
      }
      await refreshPortal()
      notify(
        decision === 'approve'
          ? `Approved "${title}" (+${payload.pointsAwarded ?? parsedPts} pts) as ${payload.reviewedByName || displayName}!`
          : decision === 'revoke'
            ? `Removed assigned points on "${title}".`
            : `Requested revision on "${title}".`,
      )
    } finally {
      setBusyAction(null)
    }
  }

  async function handleToggleRsvp(ev: PortalEventItem) {
    setBusyAction(`rsvp-${ev.slug}`)
    try {
      const res = await fetch('/api/events/rsvp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ eventSlug: ev.slug }),
      })
      if (!res.ok) {
        notify('Could not update RSVP.')
        return
      }
      const payload = (await res.json()) as { isGoing: boolean }
      await refreshPortal()
      notify(payload.isGoing ? `RSVP confirmed for "${ev.title}" (+25 pts).` : `RSVP cancelled for "${ev.title}".`)
    } finally {
      setBusyAction(null)
    }
  }

  async function handleCreateEvent(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusyAction('new-event')
    const fd = new FormData(event.currentTarget)
    const rawLoc = String(fd.get('location') ?? '').trim()
    const formattedLocation =
      eventFormat === 'Online'
        ? (rawLoc.toLowerCase().includes('online') ? rawLoc : rawLoc ? `Online · ${rawLoc}` : 'Online')
        : eventFormat === 'Hybrid'
          ? (rawLoc.toLowerCase().includes('hybrid') ? rawLoc : `${rawLoc} · Hybrid`)
          : rawLoc

    try {
      const res = await fetch('/api/events', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: String(fd.get('title') ?? ''),
          eventType: String(fd.get('eventType') ?? 'Workshop'),
          date: String(fd.get('date') ?? '').slice(0, 16),
          timezone: String(fd.get('timezone') ?? 'Asia/Kolkata'),
          location: formattedLocation,
          registrationUrl: String(fd.get('registrationUrl') ?? ''),
          description: String(fd.get('description') ?? ''),
        }),
      })
      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        notify(err.error || 'Could not publish event.')
        return
      }
      await refreshPortal()
      setNewEventOpen(false)
      notify('Event published to CMS & member calendar.')
    } finally {
      setBusyAction(null)
    }
  }

  async function handleDeleteEvent(slug: string, title: string) {
    setBusyAction(`del-ev-${slug}`)
    try {
      const res = await fetch(`/api/events?slug=${encodeURIComponent(slug)}`, { method: 'DELETE' })
      if (res.ok) {
        await refreshPortal()
        notify(`Removed event "${title}".`)
      }
    } finally {
      setBusyAction(null)
    }
  }

  async function handleProjectFileUpload(kind: 'ppt' | 'doc', file: File | null) {
    if (!file) return
    setUploadingProjKind(kind)
    try {
      const fd = new FormData()
      fd.append('file', file)
      const res = await fetch('/api/submissions/upload', { method: 'POST', body: fd })
      const payload = await res.json().catch(() => ({}))
      if (!res.ok) {
        notify(
          res.status === 413
            ? 'File exceeds the 4 MB cloud upload limit. Upload a smaller file or share a Drive/GitHub link.'
            : payload.error || 'Upload failed.',
        )
        return
      }
      if (kind === 'ppt') {
        setProjPptFile(String(payload.storedName ?? ''))
        setProjPptFileName(String(payload.originalName ?? file.name))
      } else {
        setProjDocFile(String(payload.storedName ?? ''))
        setProjDocFileName(String(payload.originalName ?? file.name))
      }
      notify(`Uploaded "${payload.originalName || file.name}".`)
    } finally {
      setUploadingProjKind(null)
    }
  }

  async function handleCreateProject(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setProjFormError('')
    const fd = new FormData(event.currentTarget)
    const title = String(fd.get('title') ?? '').trim()
    const summary = String(fd.get('summary') ?? '').trim()
    if (title.length < 2) {
      setProjFormError('Please enter a project title (at least 2 characters).')
      return
    }
    if (summary.length < 3) {
      setProjFormError('Please add a short summary (at least 3 characters).')
      return
    }

    const normalizeLink = (raw: string) => {
      const t = raw.trim()
      if (!t) return ''
      return /^https?:\/\//i.test(t) ? t : `https://${t}`
    }

    const rawTags = String(fd.get('tags') ?? 'CLOUD')
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean)
      .slice(0, 4)

    setBusyAction('new-project')
    try {
      const res = await fetch('/api/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title,
          summary,
          tags: rawTags.length ? rawTags : ['CLOUD'],
          repoUrl: normalizeLink(String(fd.get('repoUrl') ?? '')),
          demoUrl: normalizeLink(String(fd.get('demoUrl') ?? '')),
          pptUrl: normalizeLink(String(fd.get('pptUrl') ?? '')),
          docUrl: normalizeLink(String(fd.get('docUrl') ?? '')),
          pptFile: projPptFile,
          pptFileName: projPptFileName,
          docFile: projDocFile,
          docFileName: projDocFileName,
          collaboratorIds: projCollaboratorIds,
        }),
      })
      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        const msg = err.error || `Could not share project (HTTP ${res.status}).`
        setProjFormError(msg)
        notify(msg)
        return
      }
      await refreshPortal()
      setProjPptFile('')
      setProjPptFileName('')
      setProjDocFile('')
      setProjDocFileName('')
      setProjCollaboratorIds([])
      setProjTeammateQuery('')
      setProjFormError('')
      setNewProjectOpen(false)
      notify(isAdmin ? 'Project shared with the community!' : 'Project shared with the community (+100 builder pts)!')
    } catch {
      const msg = 'Network error while sharing project. Please try again.'
      setProjFormError(msg)
      notify(msg)
    } finally {
      setBusyAction(null)
    }
  }

  async function handleSaveProjectTeam(event: FormEvent) {
    event.preventDefault()
    if (!manageTeamProject) return
    setBusyAction(`team-${manageTeamProject.id}`)
    try {
      const res = await fetch('/api/projects', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: manageTeamProject.id,
          collaboratorIds: manageTeamIds,
        }),
      })
      const payload = await res.json().catch(() => ({}))
      if (!res.ok) {
        notify(payload.error || 'Could not update project teammates.')
        return
      }
      await refreshPortal()
      notify(`Updated team for "${manageTeamProject.title}".`)
      setManageTeamProject(null)
    } finally {
      setBusyAction(null)
    }
  }

  async function handleLikeProject(project: ClubProject) {
    setBusyAction(`like-${project.id}`)
    try {
      const res = await fetch('/api/projects/like', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectId: project.id }),
      })
      if (res.ok) {
        await refreshPortal()
      }
    } finally {
      setBusyAction(null)
    }
  }

  async function handleToggleFeaturedProject(project: ClubProject) {
    setBusyAction(`feat-${project.id}`)
    try {
      const res = await fetch('/api/projects', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: project.id, featured: !project.featured }),
      })
      if (res.ok) {
        await refreshPortal()
        notify(project.featured ? 'Removed featured badge.' : `"${project.title}" featured on public homepage!`)
      }
    } finally {
      setBusyAction(null)
    }
  }

  async function handleDeleteProject(project: ClubProject) {
    setBusyAction(`del-proj-${project.id}`)
    try {
      const res = await fetch(`/api/projects?id=${encodeURIComponent(project.id)}`, { method: 'DELETE' })
      if (res.ok) {
        await refreshPortal()
        notify(`Deleted project "${project.title}".`)
      }
    } finally {
      setBusyAction(null)
    }
  }

  async function handleToggleFollow(member: LeaderboardEntry) {
    setBusyAction(`follow-${member.userId}`)
    try {
      const res = await fetch('/api/members/follow', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetUserId: member.userId }),
      })
      const payload = await res.json().catch(() => ({}))
      if (!res.ok) {
        notify(payload.error || 'Could not update follow status.')
        return
      }
      await refreshPortal()
      notify(payload.following ? `Following ${member.name}.` : `Unfollowed ${member.name}.`)
    } finally {
      setBusyAction(null)
    }
  }

  async function handleCreateAnnouncement(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusyAction('new-announcement')
    const fd = new FormData(event.currentTarget)
    try {
      const res = await fetch('/api/announcements', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          category: String(fd.get('category') ?? 'COMMUNITY'),
          title: String(fd.get('title') ?? ''),
          body: String(fd.get('body') ?? ''),
        }),
      })
      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        notify(err.error || 'Could not post announcement.')
        return
      }
      await refreshPortal()
      setNewAnnouncementOpen(false)
      notify('Announcement published & members notified.')
    } finally {
      setBusyAction(null)
    }
  }

  async function handleDeleteAnnouncement(id: string) {
    const res = await fetch(`/api/announcements?id=${encodeURIComponent(id)}`, { method: 'DELETE' })
    if (res.ok) {
      await refreshPortal()
      notify('Announcement deleted.')
    }
  }

  function openNewSessionModal() {
    setEditingSessionId(null)
    setSessionTopicInput('WORKSHOP')
    setSessionTitleInput('')
    setSessionDateInput(new Date().toISOString().slice(0, 10))
    setSessionSpeakerInput('')
    setSessionYoutubeInput('')
    setSessionNotesInput('')
    setSessionNotesUrlInput('')
    setSessionNotesFile('')
    setSessionNotesFileName('')
    setSessionFormError('')
    setSessionModalOpen(true)
  }

  function openEditSessionModal(item: ClubSessionNote) {
    setEditingSessionId(item.id)
    setSessionTopicInput(
      (['WORKSHOP', 'HANDS-ON', 'STUDY JAM', 'TECH TALK', 'COMMUNITY'].includes(item.topic)
        ? item.topic
        : 'WORKSHOP') as 'WORKSHOP' | 'HANDS-ON' | 'STUDY JAM' | 'TECH TALK' | 'COMMUNITY',
    )
    setSessionTitleInput(item.title)
    setSessionDateInput(item.sessionDate)
    setSessionSpeakerInput(item.speaker)
    setSessionYoutubeInput(item.youtubeUrl)
    setSessionNotesInput(item.notes)
    setSessionNotesUrlInput(item.notesUrl)
    setSessionNotesFile(item.notesFile)
    setSessionNotesFileName(item.notesFileName)
    setSessionFormError('')
    setSessionModalOpen(true)
  }

  async function handleSessionFileUpload(file: File | null) {
    if (!file) return
    setUploadingSessionFile(true)
    setSessionFormError('')
    try {
      const fd = new FormData()
      fd.append('file', file)
      const res = await fetch('/api/submissions/upload', { method: 'POST', body: fd })
      const payload = await res.json().catch(() => ({}))
      if (!res.ok) {
        const msg =
          res.status === 413
            ? 'File exceeds the 4 MB cloud upload limit. Upload a smaller file or paste a Drive/Docs link.'
            : payload.error || 'Upload failed.'
        setSessionFormError(msg)
        notify(msg, 'error')
        return
      }
      setSessionNotesFile(String(payload.storedName ?? ''))
      setSessionNotesFileName(String(payload.originalName ?? file.name))
      notify(`Uploaded "${payload.originalName || file.name}".`)
    } finally {
      setUploadingSessionFile(false)
    }
  }

  async function handleSaveSessionNote(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSessionFormError('')
    const title = sessionTitleInput.trim()
    if (title.length < 3) {
      setSessionFormError('Session title must be at least 3 characters.')
      return
    }
    if (!sessionNotesInput.trim() && !sessionYoutubeInput.trim() && !sessionNotesUrlInput.trim() && !sessionNotesFile) {
      setSessionFormError('Add written session notes, upload a notes file, or provide a YouTube/notes link.')
      return
    }

    setBusyAction('save-session')
    try {
      const isEdit = Boolean(editingSessionId)
      const res = await fetch('/api/sessions', {
        method: isEdit ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(isEdit ? { id: editingSessionId } : {}),
          topic: sessionTopicInput,
          title,
          sessionDate: sessionDateInput.trim(),
          speaker: sessionSpeakerInput.trim(),
          notes: sessionNotesInput.trim(),
          youtubeUrl: sessionYoutubeInput.trim(),
          notesUrl: sessionNotesUrlInput.trim(),
          notesFile: sessionNotesFile,
          notesFileName: sessionNotesFileName,
        }),
      })
      const payload = await res.json().catch(() => ({}))
      if (!res.ok) {
        const msg = payload.error || 'Could not save session notes.'
        setSessionFormError(msg)
        notify(msg, 'error')
        return
      }
      await refreshPortal()
      setSessionModalOpen(false)
      setEditingSessionId(null)
      notify(isEdit ? 'Session notes updated.' : 'Session notes & recording published!')
    } finally {
      setBusyAction(null)
    }
  }

  async function handleDeleteSessionNote(item: ClubSessionNote) {
    setBusyAction(`del-sess-${item.id}`)
    try {
      const res = await fetch(`/api/sessions?id=${encodeURIComponent(item.id)}`, { method: 'DELETE' })
      if (res.ok) {
        if (activeSession?.id === item.id) setActiveSession(null)
        await refreshPortal()
        notify(`Deleted "${item.title}".`)
      }
    } finally {
      setBusyAction(null)
    }
  }

  function handleOpenSession(item: ClubSessionNote) {
    setActiveSession(item)
    void markSectionNotificationsRead('Sessions')
  }

  async function markChatRead(partnerId: string) {
    const partner = data.members.find((m) => m.userId === partnerId)
    const hasUnread = data.messages.some(
      (m) => m.senderId === partnerId && m.recipientId === data.user.id && !m.isRead,
    )
    if (!hasUnread) return
    setData((prev) => ({
      ...prev,
      messages: prev.messages.map((m) =>
        m.senderId === partnerId && m.recipientId === prev.user.id ? { ...m, isRead: true } : m,
      ),
      notifications: partner
        ? prev.notifications.map((n) =>
            n.linkSection === 'Messages' && n.title === `New message from ${partner.name}`
              ? { ...n, isRead: true }
              : n,
          )
        : prev.notifications,
    }))
    await fetch('/api/messages', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ partnerId }),
    })
  }

  function openChatWithMember(userId: string) {
    if (!userId || userId === data.user.id) return
    setActiveChatUserId(userId)
    setChatMobileThreadOpen(true)
    setExploreMemberId(null)
    setNotifOpen(false)
    setSection('Messages')
    void markChatRead(userId)
  }

  async function handleSendMessage(event?: FormEvent) {
    if (event) event.preventDefault()
    if (!activeChatUserId) return
    const text = chatDraft.trim()
    if (!text) return

    setBusyAction('send-message')
    try {
      const res = await fetch('/api/messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ recipientId: activeChatUserId, body: text }),
      })
      const payload = await res.json().catch(() => ({}))
      if (!res.ok) {
        notify(payload.error || 'Could not send message.', 'error')
        return
      }
      setChatDraft('')
      await refreshPortal()
    } finally {
      setBusyAction(null)
    }
  }

  async function handleDeleteMessage(messageId: string) {
    setBusyAction(`del-msg-${messageId}`)
    try {
      const res = await fetch(`/api/messages?id=${encodeURIComponent(messageId)}`, { method: 'DELETE' })
      if (res.ok) {
        await refreshPortal()
      }
    } finally {
      setBusyAction(null)
    }
  }

  async function handleSaveProfile(event: FormEvent) {
    event.preventDefault()
    setBusyAction('profile')
    try {
      const res = await fetch('/api/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: profileName,
          department: profileDept,
          batch: profileBatch,
          bio: profileBio,
          githubUrl: profileGithub,
          linkedinUrl: profileLinkedin,
          awsBuilderUrl: profileAwsBuilder,
          avatarColor: profileColor,
          avatarId: profileAvatarId,
          avatarUrl: profileAvatarUrl,
        }),
      })
      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        notify(err.error || 'Could not save profile.', 'error')
        return
      }
      await refreshPortal()
      setSettingsOpen(false)
      notify('Profile settings saved.')
    } finally {
      setBusyAction(null)
    }
  }

  async function handleMarkNotificationsRead(id?: string) {
    await fetch('/api/notifications', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(id ? { id } : { markAll: true }),
    })
    await refreshPortal()
  }

  async function markSectionNotificationsRead(linkSection: Section) {
    const hasUnread = data.notifications.some((n) => !n.isRead && n.linkSection === linkSection)
    if (!hasUnread) return
    setData((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) =>
        n.linkSection === linkSection ? { ...n, isRead: true } : n,
      ),
    }))
    await fetch('/api/notifications', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ linkSection }),
    })
  }

  function handleOpenAnnouncement(item: ClubAnnouncement) {
    setActiveAnnouncement(item)
    void markSectionNotificationsRead('Announcements')
  }

  async function handleDeleteNotification(id?: string) {
    const query = id ? `id=${encodeURIComponent(id)}` : 'clearAll=1'
    const res = await fetch(`/api/notifications?${query}`, { method: 'DELETE' })
    if (res.ok) {
      await refreshPortal()
      if (!id) notify('Cleared all notifications.')
    }
  }

  async function handleDeleteAccount() {
    if (deleteConfirmText.trim().toUpperCase() !== 'DELETE') {
      notify('Type DELETE to confirm account deletion.')
      return
    }
    setBusyAction('delete-account')
    try {
      const res = await fetch('/api/profile', { method: 'DELETE' })
      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        notify(err.error || 'Could not delete account.')
        return
      }
      try {
        await firebaseDeleteCurrentUser()
      } catch {
        // Local session & SQLite user already removed; ignore Firebase recent-login errors
      }
      setSettingsOpen(false)
      router.replace('/')
      router.refresh()
    } finally {
      setBusyAction(null)
    }
  }

  function openProfileModal(openDelete = false) {
    setProfileName(data.user.name)
    setProfileDept(data.user.department)
    setProfileBatch(data.user.batch)
    setProfileBio(data.user.bio)
    setProfileGithub(data.user.githubUrl)
    setProfileLinkedin(data.user.linkedinUrl)
    setProfileAwsBuilder(data.user.awsBuilderUrl)
    setProfileColor(data.user.avatarColor)
    setProfileAvatarId(data.user.avatarId)
    setProfileAvatarUrl(data.user.avatarUrl)
    setDeleteConfirmOpen(openDelete)
    setDeleteConfirmText('')
    setProfileMenuOpen(false)
    setNotifOpen(false)
    setSettingsOpen(true)
  }

  async function handleTopbarSignOut() {
    setBusyAction('signout')
    try {
      await fetch('/api/auth/sign-out', { method: 'POST' })
      router.replace('/')
      router.refresh()
    } finally {
      setBusyAction(null)
    }
  }

  function renderEventRow(activity: PortalEventItem, compact = false) {
    const date = formatActivityDate(activity.date, activity.timezone)
    const isMeetup = activity.eventType === 'Meetup'
    const eventTone = isMeetup ? 'event-blue' : 'event-orange'
    const rsvpBusy = busyAction === `rsvp-${activity.slug}`
    const isOnline = activity.location.toLowerCase().includes('online')

    if (!compact) {
      return (
        <article className={`event-card ${isMeetup ? 'event-card-meetup' : ''}`} key={activity.slug}>
          <div className="event-card-top">
            <div className={`event-date ${eventTone}`}>
              <strong>{date.day}</strong>
              <span>{date.month}</span>
            </div>
            <div className="event-card-badges">
              <span className="event-type-pill">{activity.eventType.toUpperCase()}</span>
              <span className={`event-format-pill ${isOnline ? '' : 'event-format-pill-inperson'}`}>
                {isOnline ? <Globe2 size={10} /> : <MapPin size={10} />}
                {isOnline ? 'ONLINE' : 'IN-PERSON'}
              </span>
            </div>
          </div>

          <div>
            <h3 className="event-card-title">{activity.title}</h3>
            {activity.description && <p className="event-card-desc">{activity.description}</p>}
          </div>

          <div className="event-card-meta">
            <span><CalendarDays size={13} /> {formatActivityTime(activity.date, activity.timezone)}</span>
            <span>{isOnline ? <Globe2 size={13} /> : <MapPin size={13} />} {activity.location}</span>
            <span><Users size={13} /> {activity.rsvpCount} {activity.rsvpCount === 1 ? 'member' : 'members'} going</span>
          </div>

          <div className="event-card-foot">
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              {!isAdmin && (
                <button
                  type="button"
                  disabled={rsvpBusy}
                  className={activity.isGoing ? 'outline-button event-registered' : 'primary-button'}
                  style={activity.isGoing ? undefined : { padding: '8px 14px', minHeight: 'auto', fontSize: '12px' }}
                  aria-label={activity.isGoing ? `Cancel RSVP for ${activity.title}` : `RSVP for ${activity.title}`}
                  onClick={() => handleToggleRsvp(activity)}
                >
                  {activity.isGoing ? <><Check size={13} /> Going</> : 'RSVP · +25 pts'}
                </button>
              )}
              {activity.registrationUrl && (
                <a className="outline-button" href={activity.registrationUrl} target="_blank" rel="noopener noreferrer">
                  {isOnline ? 'Join session' : 'Event link'} <ExternalLink size={12} />
                </a>
              )}
            </div>
            {isAdmin && (
              <button
                type="button"
                className="icon-button"
                aria-label={`Delete ${activity.title}`}
                onClick={() => handleDeleteEvent(activity.slug, activity.title)}
              >
                <Trash2 size={15} />
              </button>
            )}
          </div>
        </article>
      )
    }

    return (
      <article className="event-row event-row-compact" key={activity.slug}>
        <div className={`event-date ${eventTone}`}><strong>{date.day}</strong><span>{date.month}</span></div>
        <div className="event-info">
          <span className="activity-category">{activity.eventType.toUpperCase()} · {activity.rsvpCount} GOING</span>
          <h3>{activity.title}</h3>
          <span className="activity-meta">{formatActivityTime(activity.date, activity.timezone)} <b>·</b> {activity.location}</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
          {!isAdmin && (
            <button
              type="button"
              disabled={rsvpBusy}
              className={`event-action ${activity.isGoing ? 'event-registered' : ''}`}
              aria-label={activity.isGoing ? `Cancel RSVP for ${activity.title}` : `RSVP for ${activity.title}`}
              onClick={() => handleToggleRsvp(activity)}
            >
              {activity.isGoing ? <Check size={15} /> : <Plus size={15} />}
            </button>
          )}
        </div>
      </article>
    )
  }

  const pageTitle = section === 'Overview' ? 'Your learning, in motion.' : section
  const weekDays = ['M', 'T', 'W', 'T', 'F', 'S', 'S']

  return (
    <main className="club-shell font-sans">
      <aside className={`sidebar ${mobileNav ? 'sidebar-open' : ''}`}>
        <Link className="brand-lockup" href="/" aria-label="AWS Builders Club public home">
          <span className="brand-mark"><Cloud size={21} strokeWidth={2.4} /></span>
          <span className="brand-name">BUILDERS<span>CLUB</span></span>
        </Link>

        <div className="workspace-label">
          WORKSPACE
          <span className="sample-pill">{data.user.clubTitle.toUpperCase()}</span>
        </div>

        <nav className="side-nav" aria-label="Main navigation">
          <span className="nav-caption">CLUB</span>
          {visibleNav.map(({ label, icon: Icon }) => (
            <button
              key={label}
              type="button"
              className={`nav-item ${section === label ? 'nav-active' : ''}`}
              onClick={() => {
                setSection(label)
                setMobileNav(false)
                if (label === 'Messages') {
                  setChatMobileThreadOpen(false)
                  if (!activeChatUserId && chatPartners.length > 0) {
                    const firstId = chatPartners[0].userId
                    setActiveChatUserId(firstId)
                    void markChatRead(firstId)
                  }
                } else if (label !== 'Announcements') {
                  void markSectionNotificationsRead(label)
                }
              }}
            >
              <Icon size={17} />
              <span>{label}</span>
              {label === 'Messages' ? (
                unreadMessagesCount > 0 ? (
                  <span className="nav-badge">{unreadMessagesCount}</span>
                ) : (
                  unreadBySection.has('Messages') && <span className="nav-dot" />
                )
              ) : (
                unreadBySection.has(label) && <span className="nav-dot" />
              )}
            </button>
          ))}
        </nav>

        <div className="sidebar-bottom">
          <button type="button" className="nav-item settings-item" onClick={() => openProfileModal(false)}>
            <Settings2 size={17} />
            <span>Profile & settings</span>
          </button>
          <SignOutButton />
          <div className="profile-mini">
            <MemberAvatar
              initials={avatarInitials}
              tone={data.user.avatarColor}
              avatarId={data.user.avatarId}
              avatarUrl={data.user.avatarUrl}
            />
            <span className="profile-mini-copy">
              <strong>{displayName}</strong>
              <small>{data.user.clubTitle} · {data.user.department}</small>
            </span>
            <button type="button" aria-label="Profile settings" className="icon-button" onClick={() => openProfileModal(false)}>
              <MoreHorizontal size={18} />
            </button>
          </div>
        </div>
      </aside>

      {mobileNav && <button type="button" className="mobile-scrim" aria-label="Close navigation" onClick={() => setMobileNav(false)} />}

      <section className={`main-area ${section === 'Messages' ? 'main-area-messages' : ''}`}>
        <header className="topbar">
          <div className="topbar-left">
            <button type="button" className="mobile-menu icon-button" aria-label="Open navigation" onClick={() => setMobileNav(true)}>
              <Menu size={20} />
            </button>
            <div className="crumb">
              <Link href="/" style={{ color: 'inherit', textDecoration: 'none' }}>Builders Club</Link>
              <span className="crumb-slash">/</span>
              <strong>{section}</strong>
            </div>
          </div>

          <div className="topbar-people-wrap">
            {peopleDropdownOpen && peopleQuery.trim() && (
              <button
                type="button"
                className="people-search-backdrop"
                aria-label="Close people search"
                onClick={() => setPeopleDropdownOpen(false)}
              />
            )}
            <label className="search-box topbar-people-search">
              <Search size={14} />
              <input
                type="text"
                aria-label="Search people on the website"
                placeholder="Search people..."
                value={peopleQuery}
                onFocus={() => setPeopleDropdownOpen(true)}
                onChange={(e) => {
                  setPeopleQuery(e.target.value)
                  setPeopleDropdownOpen(true)
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    setPeopleDropdownOpen(false)
                  } else if (e.key === 'Enter' && peopleResults.length > 0) {
                    e.preventDefault()
                    setExploreMemberId(peopleResults[0].userId)
                    setPeopleDropdownOpen(false)
                  }
                }}
              />
              {peopleQuery && (
                <button
                  type="button"
                  className="icon-button"
                  aria-label="Clear people search"
                  onClick={() => {
                    setPeopleQuery('')
                    setPeopleDropdownOpen(false)
                  }}
                >
                  <X size={13} />
                </button>
              )}
            </label>
            {peopleDropdownOpen && peopleQuery.trim() && (
              <div className="people-search-dropdown" role="listbox" aria-label="Matching people">
                {peopleResults.length ? (
                  <>
                    {peopleResults.slice(0, 6).map((person) => {
                      const isMe = person.userId === data.user.id
                      return (
                        <div className="people-search-row" key={person.userId}>
                          <button
                            type="button"
                            className="people-search-person"
                            onClick={() => {
                              setExploreMemberId(person.userId)
                              setPeopleDropdownOpen(false)
                            }}
                          >
                            <MemberAvatar
                              initials={person.initials}
                              tone={person.color}
                              size="avatar-sm"
                              avatarId={person.avatarId}
                              avatarUrl={person.avatarUrl}
                            />
                            <span>
                              <strong>{person.name}{isMe ? ' (You)' : ''}</strong>
                              <small>{person.dept} · {person.batch} · {person.projectCount ?? 0} projects</small>
                            </span>
                          </button>
                          {!isMe && (
                            <button
                              type="button"
                              className={`outline-button ${person.isFollowing ? 'follow-active' : ''}`}
                              style={{ padding: '4px 9px', fontSize: '11px' }}
                              disabled={busyAction === `follow-${person.userId}`}
                              onClick={() => handleToggleFollow(person)}
                            >
                              {person.isFollowing ? <><UserCheck size={11} /> Following</> : <><UserPlus size={11} /> Follow</>}
                            </button>
                          )}
                        </div>
                      )
                    })}
                    <button
                      type="button"
                      className="people-search-footer"
                      onClick={() => {
                        setMemberSearch(peopleQuery)
                        setMemberFilter('All')
                        setSection('Members')
                        setPeopleDropdownOpen(false)
                      }}
                    >
                      View all in Members directory ({peopleResults.length}) <ArrowRight size={13} />
                    </button>
                  </>
                ) : (
                  <p className="notif-empty" style={{ margin: '10px 6px' }}>No people found for &ldquo;{peopleQuery.trim()}&rdquo;.</p>
                )}
              </div>
            )}
          </div>

          <div className="topbar-actions" style={{ position: 'relative' }}>
            <button
              type="button"
              className="icon-button notification-button"
              aria-label="Notifications"
              onClick={() => {
                setProfileMenuOpen(false)
                setNotifOpen((prev) => !prev)
              }}
            >
              <Bell size={18} />
              {unreadCount > 0 && <i />}
            </button>
            <span className="topbar-divider" />
            <button
              type="button"
              className="top-profile"
              aria-expanded={profileMenuOpen}
              onClick={() => {
                setNotifOpen(false)
                setProfileMenuOpen((prev) => !prev)
              }}
            >
              <MemberAvatar
                initials={avatarInitials}
                tone={data.user.avatarColor}
                size="avatar-sm"
                avatarId={data.user.avatarId}
                avatarUrl={data.user.avatarUrl}
              />
              <span>{displayName}</span>
              <ChevronDown size={14} />
            </button>

            {profileMenuOpen && (
              <div className="profile-popover" role="menu" aria-label="Account menu">
                <div className="profile-popover-head">
                  <MemberAvatar
                    initials={avatarInitials}
                    tone={data.user.avatarColor}
                    size="avatar-md"
                    avatarId={data.user.avatarId}
                    avatarUrl={data.user.avatarUrl}
                  />
                  <div className="profile-popover-meta">
                    <strong>{displayName}</strong>
                    <small>{data.user.email}</small>
                    <span className="sample-pill" style={{ alignSelf: 'flex-start', marginTop: '4px' }}>
                      {data.user.clubTitle.toUpperCase()}
                    </span>
                  </div>
                </div>
                <div className="profile-popover-stats">
                  {isAdmin ? (
                    <>
                      <div><strong>{data.analytics.totalMembers}</strong><span>Members</span></div>
                      {canReview ? (
                        <div><strong>{pendingReviewsCount}</strong><span>Pending</span></div>
                      ) : (
                        <div><strong>{data.activities.length}</strong><span>Challenges</span></div>
                      )}
                      <div><strong>{data.analytics.eventsHosted}</strong><span>Events</span></div>
                    </>
                  ) : (
                    <>
                      <div><strong>{data.metrics.totalPoints.toLocaleString()}</strong><span>Points</span></div>
                      <div><strong>{data.metrics.completedActivities}/{data.metrics.totalActivities}</strong><span>Challenges</span></div>
                      <div><strong>#{data.metrics.leaderboardRank}</strong><span>Rank</span></div>
                    </>
                  )}
                </div>
                <div className="profile-popover-actions">
                  <button type="button" className="profile-popover-item" onClick={() => openProfileModal(false)}>
                    <Settings2 size={15} />
                    <span>Profile &amp; settings</span>
                  </button>
                  <button type="button" className="profile-popover-item profile-popover-danger" onClick={() => openProfileModal(true)}>
                    <Trash2 size={15} />
                    <span>Delete account</span>
                  </button>
                  <button type="button" className="profile-popover-item" disabled={busyAction === 'signout'} onClick={handleTopbarSignOut}>
                    <LogOut size={15} />
                    <span>{busyAction === 'signout' ? 'Signing out…' : 'Sign out'}</span>
                  </button>
                </div>
              </div>
            )}

            {notifOpen && (
              <div className="notif-popover" role="region" aria-label="Notifications">
                <div className="notif-header">
                  <strong>Notifications ({unreadCount} unread)</strong>
                  <div className="notif-header-actions">
                    {unreadCount > 0 && (
                      <button type="button" className="text-link" onClick={() => handleMarkNotificationsRead()}>
                        Mark all read
                      </button>
                    )}
                    {data.notifications.length > 0 && (
                      <button type="button" className="notif-clear-btn" onClick={() => handleDeleteNotification()}>
                        Clear all
                      </button>
                    )}
                  </div>
                </div>
                <div className="notif-list">
                  {data.notifications.length ? data.notifications.slice(0, 20).map((n) => (
                    <div key={n.id} className={`notif-row ${n.isRead ? '' : 'notif-unread'}`}>
                      <button
                        type="button"
                        className="notif-item"
                        onClick={() => {
                          void handleMarkNotificationsRead(n.id)
                          if (n.linkSection === 'Messages' && n.title.startsWith('New message from ')) {
                            const senderName = n.title.replace('New message from ', '')
                            const sender = data.members.find((m) => m.name === senderName)
                            if (sender) {
                              openChatWithMember(sender.userId)
                              return
                            }
                          }
                          setSection((n.linkSection as Section) || 'Overview')
                          setNotifOpen(false)
                        }}
                      >
                        <strong>{n.title}</strong>
                        <span>{n.message}</span>
                      </button>
                      <button
                        type="button"
                        className="notif-delete-btn"
                        aria-label={`Delete notification: ${n.title}`}
                        title="Delete notification"
                        onClick={(e) => {
                          e.stopPropagation()
                          void handleDeleteNotification(n.id)
                        }}
                      >
                        <X size={13} />
                      </button>
                    </div>
                  )) : <p className="notif-empty">You’re all caught up.</p>}
                </div>
              </div>
            )}
          </div>
        </header>

        <div className={`page-content ${section === 'Messages' ? 'page-content-messages' : ''}`}>
          {section !== 'Messages' && (
            <div className="page-heading">
              <div>
                <div className="eyebrow"><span className="eyebrow-line" /> {isAdmin ? 'CLUB LEAD CONSOLE' : 'MEMBER PORTAL'}</div>
                <h1>{pageTitle}</h1>
                <p>
                  {section === 'Overview'
                    ? isAdmin
                      ? 'Manage challenges, review member work, host events, and guide the community.'
                      : 'A little progress, consistently. Here’s where your curiosity is taking you.'
                    : `Manage and explore ${section.toLowerCase()} in your Builders Club workspace.`}
                </p>
              </div>
            </div>
          )}

          {section === 'Overview' && (
            <>
              <div className="welcome-banner">
                <div className="welcome-copy">
                  <span className="welcome-kicker">{formatTodayKicker()}</span>
                  <h2>{isAdmin ? `Hey ${displayFirstName}, welcome to Lead Console` : `Hey ${displayFirstName}, ready to build?`}</h2>
                  <p>
                    {isAdmin
                      ? (canReview
                          ? `${pendingReviewsCount} submission${pendingReviewsCount === 1 ? '' : 's'} waiting for review · ${data.analytics.totalMembers} community builders · ${data.analytics.eventsHosted} upcoming events.`
                          : `${data.analytics.totalMembers} community builders · ${data.analytics.eventsHosted} upcoming events · ${data.analytics.projectsShared} shared projects.`)
                      : `You’ve earned ${data.metrics.totalPoints.toLocaleString()} points across ${data.metrics.completedActivities} completed challenges and a ${data.user.streakWeeks}-week streak.`}
                  </p>
                  <button type="button" className="banner-link" onClick={() => setSection(canReview ? 'Activities' : isAdmin ? 'Events' : 'Activities')}>
                    {canReview ? 'Review submissions & activities' : isAdmin ? 'Manage club events & activities' : 'Pick up where you left off'} <ArrowRight size={15} />
                  </button>
                </div>
                <div className="banner-art" aria-hidden="true">
                  <div className="orbit orbit-one" />
                  <div className="orbit orbit-two" />
                  <div className="orbit-core"><Cloud size={36} /></div>
                  <span className="orbit-dot dot-one" />
                  <span className="orbit-dot dot-two" />
                  <span className="orbit-dot dot-three" />
                  <span className="orbit-label">{isAdmin ? 'LEADERSHIP HUB' : 'IDEA → IMPACT'}</span>
                </div>
                <span className="banner-index">{isAdmin ? '01 / LEAD WORKSPACE' : '01 / YOUR SPACE'}</span>
              </div>

              <div className="section-kicker-row">
                <div>
                  <h2 className="section-title">{isAdmin ? 'Club overview, at a glance' : 'Your club, at a glance'}</h2>
                  <span className="section-subtitle">
                    {isAdmin ? 'Live moderation, participation, and community metrics' : 'Live snapshot synced with your club activity'}
                  </span>
                </div>
                <button type="button" className="period-select" onClick={cyclePeriod}>
                  {period} <ChevronDown size={14} />
                </button>
              </div>

              {isAdmin ? (
                <div className="metrics-grid">
                  <MetricCard
                    label="COMMUNITY MEMBERS"
                    value={String(data.analytics.totalMembers)}
                    subtext={`${data.metrics.totalRankedMembers} ranked members`}
                    icon={Users}
                  />
                  {canReview ? (
                    <MetricCard
                      label="PENDING REVIEWS"
                      value={String(pendingReviewsCount)}
                      subtext={`${data.submissions.length} total submissions`}
                      icon={Activity}
                    />
                  ) : (
                    <MetricCard
                      label="CLUB CHALLENGES"
                      value={String(data.activities.length)}
                      subtext={`${data.analytics.activityCompletionRate}% completion rate`}
                      icon={Activity}
                    />
                  )}
                  <MetricCard
                    label="EVENTS HOSTED"
                    value={String(data.analytics.eventsHosted)}
                    subtext={`${data.analytics.totalRsvps} total RSVPs`}
                    icon={CalendarDays}
                  />
                  <MetricCard
                    label="PROJECTS SHARED"
                    value={String(data.analytics.projectsShared)}
                    subtext={`${data.analytics.activityCompletionRate}% challenge completion`}
                    icon={FolderKanban}
                  />
                </div>
              ) : (
                <div className="metrics-grid">
                  <MetricCard
                    label="TOTAL POINTS"
                    value={data.metrics.totalPoints.toLocaleString()}
                    subtext={`+${data.metrics.periodPoints.toLocaleString()} (${period.toLowerCase()})`}
                    icon={Sparkles}
                  />
                  <MetricCard
                    label="EVENT RSVPS"
                    value={`${data.metrics.attendedEvents} / ${data.metrics.totalEvents}`}
                    subtext={`${data.metrics.attendanceRate}% calendar coverage`}
                    icon={CalendarDays}
                  />
                  <MetricCard
                    label="ACTIVITIES"
                    value={`${data.metrics.completedActivities} / ${data.metrics.totalActivities}`}
                    subtext={`${Math.max(0, data.metrics.totalActivities - data.metrics.completedActivities)} remaining`}
                    icon={Activity}
                  />
                  <MetricCard
                    label="LEADERBOARD"
                    value={`#${String(data.metrics.leaderboardRank).padStart(2, '0')}`}
                    subtext={`of ${data.metrics.totalRankedMembers} members (${period.toLowerCase()})`}
                    icon={Trophy}
                  />
                </div>
              )}

              <div className="content-grid">
                {canReview ? (
                  <section className="panel activity-panel">
                    <div className="panel-heading">
                      <div>
                        <h2>Submission review queue</h2>
                        <p>Member builds waiting for review and points approval.</p>
                      </div>
                      <button type="button" className="text-link" onClick={() => setSection('Activities')}>
                        Open queue <ArrowRight size={14} />
                      </button>
                    </div>
                    <div className="activity-list">
                      {pendingSubmissions.length ? pendingSubmissions.slice(0, 3).map((sub) => (
                        <article className="activity-row" key={`${sub.userId}-${sub.activityId}`}>
                          <MemberAvatar
                            initials={sub.userInitials}
                            tone={sub.userColor}
                            size="avatar-sm"
                            avatarId={sub.userAvatarId}
                            avatarUrl={sub.userAvatarUrl}
                          />
                          <div className="activity-info">
                            <span className="activity-category">{sub.userName} · PENDING REVIEW</span>
                            <h3>{sub.activityTitle}</h3>
                            <span className="activity-meta">{sub.activityPoints} pts upon approval</span>
                          </div>
                          <button
                            type="button"
                            className="row-arrow"
                            aria-label={`Review ${sub.activityTitle}`}
                            onClick={() => {
                              setReviewChallengeId(sub.activityId)
                              setSection('Activities')
                            }}
                          >
                            <ArrowRight size={16} />
                          </button>
                        </article>
                      )) : (
                        <p className="empty-events-note">
                          No pending submissions right now. Publish a new challenge or event below.
                        </p>
                      )}
                    </div>
                  </section>
                ) : isAdmin ? (
                  <section className="panel activity-panel">
                    <div className="panel-heading">
                      <div>
                        <h2>Active club challenges</h2>
                        <p>Published labs and activities for club members.</p>
                      </div>
                      <button type="button" className="text-link" onClick={() => setSection('Activities')}>
                        View all <ArrowRight size={14} />
                      </button>
                    </div>
                    <div className="activity-list">
                      {data.activities.length ? data.activities.slice(0, 3).map((item) => {
                        const Icon = iconMap[item.iconName] ?? Cloud
                        return (
                          <article className="activity-row" key={item.id}>
                            <span className={`activity-symbol ${item.tone}`}><Icon size={19} /></span>
                            <div className="activity-info">
                              <span className="activity-category">{item.category}</span>
                              <h3>{item.title}</h3>
                              <span className="activity-meta">{item.dueLabel} <b>·</b> +{item.points} pts</span>
                            </div>
                          </article>
                        )
                      }) : (
                        <p className="empty-events-note">No challenges published yet.</p>
                      )}
                    </div>
                  </section>
                ) : (
                  <section className="panel activity-panel">
                    <div className="panel-heading">
                      <div>
                        <h2>Keep the momentum</h2>
                        <p>Click any challenge to update progress or submit your build.</p>
                      </div>
                      <button type="button" className="text-link" onClick={() => setSection('Activities')}>
                        All activities <ArrowRight size={14} />
                      </button>
                    </div>
                    <div className="activity-list">
                      {data.activities.length ? data.activities.slice(0, 3).map((item) => {
                        const Icon = iconMap[item.iconName] ?? Cloud
                        return (
                          <article className="activity-row" key={item.id}>
                            <span className={`activity-symbol ${item.tone}`}><Icon size={18} /></span>
                            <div className="activity-info">
                              <span className="activity-category">{item.category} · {item.status.toUpperCase()}</span>
                              <h3>{item.title}</h3>
                              <span className="activity-meta">{item.dueLabel} <b>·</b> {item.points} points</span>
                            </div>
                            <button
                              type="button"
                              className="row-arrow"
                              aria-label={`Open ${item.title}`}
                              onClick={() => openChallengeModal(item)}
                            >
                              <ArrowRight size={16} />
                            </button>
                          </article>
                        )
                      }) : (
                        <p className="empty-events-note">No challenges published yet.</p>
                      )}
                    </div>
                  </section>
                )}

                <section className="panel leaderboard-panel">
                  <div className="panel-heading">
                    <div>
                      <h2>Community leaders</h2>
                      <p>Member rankings for {period.toLowerCase()}</p>
                    </div>
                    <button type="button" className="more-button" aria-label="View full leaderboard" onClick={() => setSection('Leaderboard')}>
                      <MoreHorizontal size={19} />
                    </button>
                  </div>
                  <div className="leader-list">
                    {data.leaderboard.length ? data.leaderboard.slice(0, 4).map((person) => (
                      <div className={`leader-row ${person.userId === data.user.id ? 'leader-you' : ''}`} key={person.userId}>
                        <span className="rank-number">{String(person.rank).padStart(2, '0')}</span>
                        <button
                          type="button"
                          className="leader-profile-btn"
                          onClick={() => setExploreMemberId(person.userId)}
                        >
                          <MemberAvatar
                            initials={person.initials}
                            tone={person.color}
                            size="avatar-sm"
                            avatarId={person.avatarId}
                            avatarUrl={person.avatarUrl}
                          />
                          <span className="leader-name">
                            <strong>{person.name}{person.userId === data.user.id ? ' (You)' : ''}</strong>
                            <small>{person.dept}</small>
                          </span>
                        </button>
                        <span className="leader-points">{person.points.toLocaleString()}<small> pts</small></span>
                        <span className="rank-change">{person.change}</span>
                      </div>
                    )) : (
                      <p className="empty-events-note">No member rankings yet.</p>
                    )}
                  </div>
                  <button type="button" className="leaderboard-link" onClick={() => setSection('Leaderboard')}>
                    See full leaderboard <ArrowRight size={14} />
                  </button>
                </section>
              </div>

              <div className="content-grid bottom-grid">
                <section className="panel events-panel">
                  <div className="panel-heading">
                    <div>
                      <h2>Coming together</h2>
                      <p>{isAdmin ? `${data.analytics.totalRsvps} total RSVPs across upcoming sessions.` : 'RSVP with one click to reserve your spot (+25 pts).'}</p>
                    </div>
                    <button type="button" className="text-link" onClick={() => setSection('Events')}>
                      All events <ArrowRight size={14} />
                    </button>
                  </div>
                  <div className="event-list">
                    {data.events.length
                      ? data.events.slice(0, 3).map((ev) => renderEventRow(ev, true))
                      : <p className="empty-events-note">No upcoming events yet. New activities appear here once they’re published.</p>}
                  </div>
                </section>

                {isAdmin ? (
                  <section className="streak-card">
                    <div className="streak-top">
                      <span className="streak-label">CLUB LEAD ACTIONS</span>
                      <span className="streak-mark"><Sparkles size={17} /></span>
                    </div>
                    <div className="streak-number">{data.user.clubTitle}</div>
                    <p>Publish new challenges, schedule workshops, broadcast notes, or inspect club analytics.</p>
                    <div className="admin-actions-grid">
                      <button type="button" className="primary-button" onClick={() => setNewChallengeOpen(true)}>
                        <Plus size={14} /> New challenge
                      </button>
                      <button type="button" className="outline-button" style={{ justifyContent: 'center' }} onClick={() => setNewEventOpen(true)}>
                        <CalendarDays size={14} /> Publish event
                      </button>
                      <button type="button" className="outline-button" style={{ justifyContent: 'center' }} onClick={() => setNewAnnouncementOpen(true)}>
                        <Bell size={14} /> Announcement
                      </button>
                      <button type="button" className="outline-button" style={{ justifyContent: 'center' }} onClick={() => setSection('Analytics')}>
                        <Gauge size={14} /> View analytics
                      </button>
                    </div>
                  </section>
                ) : (
                  <section className="streak-card">
                    <div className="streak-top">
                      <span className="streak-label">YOUR LEARNING STREAK</span>
                      <span className="streak-mark"><Sparkles size={17} /></span>
                    </div>
                    <div className="streak-number">{String(data.user.streakWeeks).padStart(2, '0')} <span>weeks</span></div>
                    <p>Complete a challenge or attend a workshop each week to grow your streak.</p>
                    <div className="streak-days">
                      {weekDays.map((day, idx) => {
                        const active = data.user.activeDays.includes(day)
                        return <span key={`${day}-${idx}`} className={active ? 'day-done' : ''}>{day}</span>
                      })}
                    </div>
                    <div className="streak-note">
                      <span className="streak-indicator" />
                      {data.user.activeDays.length} active days logged this cycle
                    </div>
                  </section>
                )}
              </div>
            </>
          )}

          {section === 'Activities' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <section className="panel full-panel">
                <div className="panel-heading" style={{ flexWrap: 'wrap' }}>
                  <div>
                    <h2>Club challenges &amp; learning tasks</h2>
                    <p>
                      {isAdmin
                        ? 'Create challenges for members and review submitted work below.'
                        : 'Submit your links or files and track review status to earn points.'}
                    </p>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    {!isAdmin && (['All', 'Open', 'In progress', 'Submitted', 'Needs revision', 'Completed'] as const).map((tab) => (
                      <button
                        key={tab}
                        type="button"
                        className={`filter-pill ${activityFilter === tab ? 'filter-pill-active' : ''}`}
                        onClick={() => setActivityFilter(tab)}
                      >
                        {tab}
                      </button>
                    ))}
                    {isAdmin && (
                      <button type="button" className="primary-button" onClick={() => setNewChallengeOpen(true)}>
                        <Plus size={14} /> New challenge
                      </button>
                    )}
                  </div>
                </div>

                <div className="activity-card-grid">
                  {(isAdmin ? data.activities : filteredActivities).length ? (isAdmin ? data.activities : filteredActivities).map((item) => {
                    const Icon = iconMap[item.iconName] ?? Cloud
                    const pendingCount = canReview
                      ? data.submissions.filter((s) => s.activityId === item.id && s.status === 'Submitted').length
                      : 0
                    const completedCount = canReview
                      ? data.submissions.filter((s) => s.activityId === item.id && s.status === 'Completed').length
                      : 0
                    const pillClass =
                      item.status === 'Completed'
                        ? 'status-complete'
                        : item.status === 'Submitted'
                          ? 'status-submitted'
                          : item.status === 'Needs revision'
                            ? 'status-revision'
                            : ''
                    return (
                      <article className={`activity-card activity-card-${item.tone}`} key={item.id}>
                        <div className="activity-card-top">
                          <span className={`activity-symbol ${item.tone}`}><Icon size={19} /></span>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                            <span className="points-chip">+{item.points} PTS</span>
                            {isAdmin && (
                              <>
                                {canReview && (
                                  <button
                                    type="button"
                                    className="outline-button"
                                    style={{ padding: '5px 10px', fontSize: '11.5px' }}
                                    onClick={() => setReviewChallengeId(item.id)}
                                  >
                                    <Eye size={13} /> Submissions{pendingCount > 0 ? ` (${pendingCount})` : ''}
                                  </button>
                                )}
                                <button
                                  type="button"
                                  className="event-action"
                                  aria-label={`Delete ${item.title}`}
                                  onClick={() => handleDeleteChallenge(item.id, item.title)}
                                >
                                  <Trash2 size={14} />
                                </button>
                              </>
                            )}
                          </div>
                        </div>

                        <div className="activity-card-body">
                          <span className="activity-category">
                            {item.category} · {item.submissionMode === 'review' ? 'ADMIN REVIEW' : 'SELF-MARKED'}
                          </span>
                          <h3>{item.title}</h3>
                          <p className="activity-description">{item.detail}</p>
                          {!isAdmin && item.reviewFeedback && item.reviewFeedback !== 'Approved by Club Lead.' && (
                            <p className="review-feedback-inline">
                              <strong>Admin feedback:</strong> {item.reviewFeedback}
                            </p>
                          )}
                        </div>

                        <div className="activity-card-foot">
                          <span className="activity-meta">
                            {item.dueLabel}
                            {canReview
                              ? ` · ${pendingCount} pending · ${completedCount} approved`
                              : !isAdmin
                                ? (
                                  <>
                                    {item.submissionUrl ? ' · Link attached' : ''}
                                    {item.submissionFileName ? ` · ${item.submissionFileName}` : ''}
                                  </>
                                )
                                : null}
                          </span>
                          {!isAdmin && (
                            <button
                              type="button"
                              className={`status-pill ${pillClass}`}
                              onClick={() => openChallengeModal(item)}
                            >
                              {item.status === 'Submitted' ? 'Pending review' : item.status === 'Open' ? 'Start / Submit' : item.status}
                            </button>
                          )}
                        </div>
                      </article>
                    )
                  }) : (
                    <p className="empty-events-note" style={{ gridColumn: '1 / -1' }}>No challenges published yet.</p>
                  )}
                </div>
              </section>
            </div>
          )}

          {section === 'Events' && (
            <section className="panel full-panel">
              <div className="panel-heading" style={{ flexWrap: 'wrap' }}>
                <div>
                  <h2>Upcoming gatherings &amp; workshops</h2>
                  <p>{isAdmin ? 'Managed via CMS · Track member RSVPs and publish sessions.' : 'Managed via CMS · RSVP directly to earn +25 participation points.'}</p>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  {(['All', 'Workshop', 'Meetup', 'Community', 'Online'] as const).map((tab) => (
                    <button
                      key={tab}
                      type="button"
                      className={`filter-pill ${eventFilter === tab ? 'filter-pill-active' : ''}`}
                      onClick={() => setEventFilter(tab)}
                    >
                      {tab}
                    </button>
                  ))}
                  <label className="search-box">
                    <Search size={14} />
                    <input aria-label="Search events" placeholder="Find event..." value={eventSearch} onChange={(e) => setEventSearch(e.target.value)} />
                  </label>
                  {isAdmin && (
                    <button type="button" className="primary-button" onClick={() => setNewEventOpen(true)}>
                      <Plus size={14} /> Publish event
                    </button>
                  )}
                </div>
              </div>
              <div className="event-list event-list-expanded">
                {filteredEvents.length
                  ? filteredEvents.map((ev) => renderEventRow(ev, false))
                  : <p className="empty-events-note">No upcoming events match your filter.</p>}
              </div>
            </section>
          )}

          {section === 'Sessions' && (
            <section className="panel full-panel">
              <div className="panel-heading" style={{ flexWrap: 'wrap' }}>
                <div>
                  <h2>Session notes &amp; YouTube recordings</h2>
                  <p>
                    {isAdmin
                      ? 'Share workshop notes, slides, PDFs, and YouTube session recordings with all members.'
                      : 'Review workshop takeaways, download session notes, and watch recorded club sessions.'}
                  </p>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  <div className="filter-pills">
                    {(['All', 'WORKSHOP', 'HANDS-ON', 'STUDY JAM', 'TECH TALK'] as const).map((tab) => (
                      <button
                        key={tab}
                        type="button"
                        className={`filter-pill ${sessionFilter === tab ? 'filter-pill-active' : ''}`}
                        onClick={() => setSessionFilter(tab)}
                      >
                        {tab === 'All' ? 'All' : tab}
                      </button>
                    ))}
                  </div>
                  <label className="search-box">
                    <Search size={14} />
                    <input
                      aria-label="Search session notes"
                      placeholder="Find session or topic..."
                      value={sessionSearch}
                      onChange={(e) => setSessionSearch(e.target.value)}
                    />
                  </label>
                  {isAdmin && (
                    <button type="button" className="primary-button" onClick={openNewSessionModal}>
                      <Plus size={14} /> Add session notes
                    </button>
                  )}
                </div>
              </div>

              <div className="session-grid">
                {filteredSessions.length ? filteredSessions.map((item) => {
                  const ytId = extractYouTubeId(item.youtubeUrl)
                  const previewNotes = item.notes.replace(/\*\*([^*]+)\*\*/g, '$1').replace(/\s+/g, ' ').trim()
                  const formattedDate = item.sessionDate
                    ? new Date(`${item.sessionDate}T00:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }).toUpperCase()
                    : new Date(item.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }).toUpperCase()
                  return (
                    <article className="session-card" key={item.id}>
                      <div className="session-card-top">
                        <span className="announcement-date">
                          {formattedDate} · {item.topic}
                        </span>
                        {isAdmin && (
                          <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                            <button
                              type="button"
                              className="icon-button"
                              aria-label={`Edit ${item.title}`}
                              title="Edit session"
                              onClick={() => openEditSessionModal(item)}
                            >
                              <Pencil size={14} />
                            </button>
                            <button
                              type="button"
                              className="icon-button"
                              aria-label={`Delete ${item.title}`}
                              title="Delete session"
                              disabled={busyAction === `del-sess-${item.id}`}
                              onClick={() => handleDeleteSessionNote(item)}
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        )}
                      </div>

                      {ytId && (
                        <button
                          type="button"
                          className="session-thumb-btn"
                          onClick={() => handleOpenSession(item)}
                          aria-label={`Watch recording for ${item.title}`}
                        >
                          <img
                            src={`https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`}
                            alt={`${item.title} video thumbnail`}
                          />
                          <span className="session-thumb-overlay">
                            <PlayCircle size={20} /> Watch recording
                          </span>
                        </button>
                      )}

                      <button
                        type="button"
                        className="announcement-headline-btn"
                        onClick={() => handleOpenSession(item)}
                      >
                        {item.title}
                      </button>

                      {item.speaker && (
                        <span className="session-speaker-line">Speaker: {item.speaker}</span>
                      )}

                      {previewNotes ? (
                        <p className="announcement-preview">{previewNotes}</p>
                      ) : (
                        <p className="announcement-preview" style={{ color: '#94a3b8', fontStyle: 'italic' }}>
                          Open to view attached session resources and video recording.
                        </p>
                      )}

                      <div className="session-card-links">
                        {item.youtubeUrl && (
                          <a className="outline-button session-yt-btn" href={item.youtubeUrl} target="_blank" rel="noopener noreferrer">
                            <PlayCircle size={13} /> YouTube <ExternalLink size={11} />
                          </a>
                        )}
                        {item.notesFile && (
                          <a
                            className="outline-button"
                            href={`/api/sessions/file/${encodeURIComponent(item.notesFile)}`}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            <Paperclip size={12} /> {item.notesFileName || 'Notes file'}
                          </a>
                        )}
                        {item.notesUrl && (
                          <a className="outline-button" href={item.notesUrl} target="_blank" rel="noopener noreferrer">
                            <FileText size={12} /> Notes link <ExternalLink size={11} />
                          </a>
                        )}
                      </div>

                      <div className="announcement-foot">
                        <span>Posted by {item.authorName}</span>
                        <button
                          type="button"
                          className="announcement-read-btn"
                          onClick={() => handleOpenSession(item)}
                        >
                          Open notes
                        </button>
                      </div>
                    </article>
                  )
                }) : (
                  <p className="empty-events-note" style={{ gridColumn: '1 / -1' }}>
                    {data.sessions.length === 0
                      ? isAdmin
                        ? 'No session notes yet. Click "Add session notes" to share your first workshop recap and YouTube recording.'
                        : 'No session notes or recordings have been published yet.'
                      : 'No sessions match your current filter.'}
                  </p>
                )}
              </div>
            </section>
          )}

          {section === 'Projects' && (
            <>
              <div className="filter-bar" style={{ marginBottom: '14px', marginTop: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', flex: 1 }}>
                  <div className="filter-pills">
                    {(['All', 'Following', 'My projects'] as const).map((tab) => (
                      <button
                        key={tab}
                        type="button"
                        className={`filter-pill ${projectFilter === tab ? 'filter-pill-active' : ''}`}
                        onClick={() => setProjectFilter(tab)}
                      >
                        {tab}
                      </button>
                    ))}
                  </div>
                  <label className="search-box" style={{ background: '#fff', flex: '1', maxWidth: '290px', minWidth: '180px' }}>
                    <Search size={15} />
                    <input
                      aria-label="Search member projects"
                      placeholder="Search projects by title, author, or tag..."
                      value={projectSearch}
                      onChange={(e) => setProjectSearch(e.target.value)}
                    />
                  </label>
                </div>
                <button type="button" className="primary-button" onClick={() => setNewProjectOpen(true)}>
                  <Plus size={15} /> {isAdmin ? 'Share a project' : 'Share your project (+100 pts)'}
                </button>
              </div>

              <section className="portal-project-grid">
                {filteredProjects.length ? filteredProjects.map((project) => {
                  const canDelete = project.authorId === data.user.id || isAdmin
                  return (
                    <article className={`project-card ${project.featured ? 'project-card-featured' : ''}`} key={project.id}>
                      <div className="small-project" style={{ display: 'flex', flexDirection: 'column' }}>
                        <div className="project-small-top">
                          <span className={`activity-symbol ${project.featured ? 'tone-orange' : 'tone-green'}`}>
                            {project.featured ? <Star size={17} /> : <Code2 size={18} />}
                          </span>
                          <div className="project-tags">
                            {project.featured && <span style={{ color: '#c47b00' }}>FEATURED</span>}
                            {project.tags.slice(0, 2).map((t) => <span key={t}>{t}</span>)}
                          </div>
                        </div>

                        <h3>{project.title}</h3>
                        <p>{project.summary}</p>

                        <div className="project-card-actions">
                          <button
                            type="button"
                            className={`outline-button ${project.likedByMe ? 'like-active' : ''}`}
                            onClick={() => handleLikeProject(project)}
                          >
                            <Heart size={13} /> {project.likeCount}
                          </button>
                          {project.repoUrl && (
                            <a className="outline-button" href={project.repoUrl} target="_blank" rel="noopener noreferrer">
                              GitHub <ExternalLink size={12} />
                            </a>
                          )}
                          {project.demoUrl && (
                            <a className="outline-button" href={project.demoUrl} target="_blank" rel="noopener noreferrer">
                              Deployment <ExternalLink size={12} />
                            </a>
                          )}
                          {project.pptFile && (
                            <a
                              className="outline-button"
                              href={`/api/projects/file/${encodeURIComponent(project.pptFile)}`}
                              target="_blank"
                              rel="noopener noreferrer"
                            >
                              <Paperclip size={12} /> PPT ({project.pptFileName || 'Slides'})
                            </a>
                          )}
                          {project.pptUrl && (
                            <a className="outline-button" href={project.pptUrl} target="_blank" rel="noopener noreferrer">
                              Slides Link <ExternalLink size={12} />
                            </a>
                          )}
                          {project.docFile && (
                            <a
                              className="outline-button"
                              href={`/api/projects/file/${encodeURIComponent(project.docFile)}`}
                              target="_blank"
                              rel="noopener noreferrer"
                            >
                              <Paperclip size={12} /> Doc ({project.docFileName || 'Report'})
                            </a>
                          )}
                          {project.docUrl && (
                            <a className="outline-button" href={project.docUrl} target="_blank" rel="noopener noreferrer">
                              Document Link <ExternalLink size={12} />
                            </a>
                          )}
                          {isAdmin && (
                            <button
                              type="button"
                              className="outline-button"
                              onClick={() => handleToggleFeaturedProject(project)}
                            >
                              {project.featured ? 'Unfeature' : 'Feature'}
                            </button>
                          )}
                          <button
                            type="button"
                            className="outline-button"
                            onClick={() => {
                              setManageTeamProject(project)
                              setManageTeamIds(project.collaborators.map((c) => c.userId))
                              setManageTeamQuery('')
                            }}
                          >
                            <Users size={13} /> Members ({1 + project.collaborators.length})
                          </button>
                          {canDelete && (
                            <button
                              type="button"
                              className="outline-button"
                              aria-label={`Delete ${project.title}`}
                              onClick={() => handleDeleteProject(project)}
                            >
                              <Trash2 size={13} />
                            </button>
                          )}
                        </div>
                      </div>
                    </article>
                  )
                }) : (
                  <div className="panel" style={{ gridColumn: '1 / -1' }}>
                    <p className="empty-events-note" style={{ borderTop: 0 }}>No projects shared yet. Click &ldquo;Share your project&rdquo; to submit the first build.</p>
                  </div>
                )}
              </section>
            </>
          )}

          {section === 'Leaderboard' && (
            <section className="panel full-panel leaderboard-full">
              <div className="panel-heading">
                <div>
                  <h2>Good ideas deserve a little spotlight.</h2>
                  <p>Live community rankings computed from completed challenges, event RSVPs, and shared builds.</p>
                </div>
                <button type="button" className="period-select" onClick={cyclePeriod}>
                  {period} <ChevronDown size={14} />
                </button>
              </div>

              {data.leaderboard.length >= 3 && (
                <div className="podium">
                  {[data.leaderboard[1], data.leaderboard[0], data.leaderboard[2]].map((person, position) => (
                    <div className={`podium-person podium-${position}`} key={person.userId}>
                      <div className="podium-crown">{position === 1 && <Crown size={19} />}</div>
                      <button
                        type="button"
                        className="podium-profile-btn"
                        onClick={() => setExploreMemberId(person.userId)}
                      >
                        <MemberAvatar
                          initials={person.initials}
                          tone={person.color}
                          size={position === 1 ? 'avatar-xl' : 'avatar-lg'}
                          avatarId={person.avatarId}
                          avatarUrl={person.avatarUrl}
                        />
                        <strong>{person.name}{person.userId === data.user.id ? ' (You)' : ''}</strong>
                      </button>
                      <span>{person.points.toLocaleString()} pts</span>
                      <div className="podium-block"><b>{position === 1 ? '01' : position === 0 ? '02' : '03'}</b></div>
                    </div>
                  ))}
                </div>
              )}

              <div className="leader-list leaderboard-table">
                {data.leaderboard.length ? data.leaderboard.map((person) => (
                  <div className={`leader-row ${person.userId === data.user.id ? 'leader-you' : ''}`} key={person.userId}>
                    <span className="rank-number">{String(person.rank).padStart(2, '0')}</span>
                    <button
                      type="button"
                      className="leader-profile-btn"
                      onClick={() => setExploreMemberId(person.userId)}
                    >
                      <MemberAvatar
                        initials={person.initials}
                        tone={person.color}
                        size="avatar-sm"
                        avatarId={person.avatarId}
                        avatarUrl={person.avatarUrl}
                      />
                      <span className="leader-name">
                        <strong>{person.name}{person.userId === data.user.id ? ' (You)' : ''}</strong>
                        <small>{person.dept} · {person.batch}</small>
                      </span>
                    </button>
                    <span className="leader-points">{person.points.toLocaleString()}<small> pts</small></span>
                    <span className="rank-change">{person.change}</span>
                  </div>
                )) : (
                  <p className="empty-events-note">No members on the leaderboard yet.</p>
                )}
              </div>
            </section>
          )}

          {section === 'Announcements' && (
            <section className="panel full-panel">
              <div className="panel-heading">
                <div>
                  <h2>Club announcements & notes</h2>
                  <p>Updates from club leads, learning paths, and sprint reminders.</p>
                </div>
                {isAdmin && (
                  <button type="button" className="primary-button" onClick={() => setNewAnnouncementOpen(true)}>
                    <Plus size={14} /> Post announcement
                  </button>
                )}
              </div>
              <div className="announcement-list">
                {data.announcements.length ? data.announcements.map((item) => {
                  const previewText = item.body.replace(/\*\*([^*]+)\*\*/g, '$1').replace(/\s+/g, ' ').trim()
                  return (
                    <article className="announcement-item" key={item.id}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                        <span className="announcement-date">
                          {new Date(item.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }).toUpperCase()} · {item.category}
                        </span>
                        {isAdmin && (
                          <button type="button" className="icon-button" aria-label="Delete announcement" onClick={() => handleDeleteAnnouncement(item.id)}>
                            <Trash2 size={14} />
                          </button>
                        )}
                      </div>
                      <button
                        type="button"
                        className="announcement-headline-btn"
                        onClick={() => handleOpenAnnouncement(item)}
                      >
                        {item.title}
                      </button>
                      <p className="announcement-preview">{previewText}</p>
                      <div className="announcement-foot">
                        <span>Posted by {item.authorName}</span>
                        <button
                          type="button"
                          className="announcement-read-btn"
                          onClick={() => handleOpenAnnouncement(item)}
                        >
                          Read message
                        </button>
                      </div>
                    </article>
                  )
                }) : (
                  <p className="empty-events-note" style={{ gridColumn: '1 / -1' }}>No announcements posted yet.</p>
                )}
              </div>
            </section>
          )}

          {section === 'Members' && (
            <section className="panel full-panel">
              <div className="panel-heading" style={{ flexWrap: 'wrap' }}>
                <div>
                  <h2>Members &amp; Connect</h2>
                  <p>Follow builders, explore shared work, and team up on cloud projects.</p>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  <div className="filter-pills">
                    {(['All', 'Following', 'Followers', 'Club Leads'] as const).map((tab) => (
                      <button
                        key={tab}
                        type="button"
                        className={`filter-pill ${memberFilter === tab ? 'filter-pill-active' : ''}`}
                        onClick={() => setMemberFilter(tab)}
                      >
                        {tab}
                      </button>
                    ))}
                  </div>
                  <label className="search-box">
                    <Search size={15} />
                    <input aria-label="Search members" placeholder="Find a builder" value={memberSearch} onChange={(e) => setMemberSearch(e.target.value)} />
                  </label>
                </div>
              </div>
              <div className="member-grid">
                {filteredMembers.length ? filteredMembers.map((person) => {
                  const isMe = person.userId === data.user.id
                  return (
                    <article className="member-card" key={person.userId}>
                      <button
                        type="button"
                        className="member-card-profile-btn"
                        onClick={() => setExploreMemberId(person.userId)}
                      >
                        <MemberAvatar
                          initials={person.initials}
                          tone={person.color}
                          size="avatar-lg"
                          avatarId={person.avatarId}
                          avatarUrl={person.avatarUrl}
                        />
                        <strong>{person.name}{isMe ? ' (You)' : ''}</strong>
                      </button>
                      <span>{person.dept} · {person.batch}</span>
                      <div className="member-badges-row">
                        <span className={`member-role-pill ${person.role === 'admin' ? 'member-role-lead' : ''}`}>{person.clubTitle}</span>
                        {person.followsYou && !isMe && <span className="member-follows-pill">Follows you</span>}
                      </div>
                      <p className={`member-bio-preview ${person.bio ? '' : 'member-bio-empty'}`}>
                        {person.bio || 'No bio added yet.'}
                      </p>
                      <div className="member-social-stats">
                        <span><b>{person.followerCount ?? 0}</b> followers</span>
                        <span>·</span>
                        <span><b>{person.projectCount ?? 0}</b> projects</span>
                        {person.role !== 'admin' && (
                          <>
                            <span>·</span>
                            <span><b>{person.points.toLocaleString()}</b> pts</span>
                          </>
                        )}
                      </div>
                      <div className="member-links-row">
                        {person.githubUrl ? (
                          <a className="outline-button" style={{ padding: '4px 9px', fontSize: '11px' }} href={person.githubUrl} target="_blank" rel="noopener noreferrer">
                            GitHub <ExternalLink size={11} />
                          </a>
                        ) : isMe ? (
                          <button type="button" className="outline-button outline-button-muted" style={{ padding: '4px 9px', fontSize: '11px', cursor: 'pointer' }} onClick={() => openProfileModal(false)}>
                            + GitHub
                          </button>
                        ) : (
                          <span className="outline-button outline-button-muted" style={{ padding: '4px 9px', fontSize: '11px' }} title="Member hasn't added GitHub yet">
                            GitHub · Not added
                          </span>
                        )}
                        {person.linkedinUrl ? (
                          <a className="outline-button" style={{ padding: '4px 9px', fontSize: '11px' }} href={person.linkedinUrl} target="_blank" rel="noopener noreferrer">
                            LinkedIn <ExternalLink size={11} />
                          </a>
                        ) : isMe ? (
                          <button type="button" className="outline-button outline-button-muted" style={{ padding: '4px 9px', fontSize: '11px', cursor: 'pointer' }} onClick={() => openProfileModal(false)}>
                            + LinkedIn
                          </button>
                        ) : (
                          <span className="outline-button outline-button-muted" style={{ padding: '4px 9px', fontSize: '11px' }} title="Member hasn't added LinkedIn yet">
                            LinkedIn · Not added
                          </span>
                        )}
                        {person.awsBuilderUrl ? (
                          <a className="outline-button" style={{ padding: '4px 9px', fontSize: '11px' }} href={person.awsBuilderUrl} target="_blank" rel="noopener noreferrer">
                            AWS Builder <ExternalLink size={11} />
                          </a>
                        ) : isMe ? (
                          <button type="button" className="outline-button outline-button-muted" style={{ padding: '4px 9px', fontSize: '11px', cursor: 'pointer' }} onClick={() => openProfileModal(false)}>
                            + AWS Builder
                          </button>
                        ) : (
                          <span className="outline-button outline-button-muted" style={{ padding: '4px 9px', fontSize: '11px' }} title="Member hasn't added AWS Builder Center link yet">
                            AWS Builder · Not added
                          </span>
                        )}
                      </div>
                      <div className="member-connect-actions" style={{ marginTop: 'auto', marginBottom: 0, paddingTop: '14px' }}>
                        {!isMe && (
                          <button
                            type="button"
                            className={person.isFollowing ? 'outline-button follow-active' : 'primary-button'}
                            style={{ padding: '6px 12px', minHeight: '32px', fontSize: '12px' }}
                            disabled={busyAction === `follow-${person.userId}`}
                            onClick={() => handleToggleFollow(person)}
                          >
                            {person.isFollowing
                              ? <><UserCheck size={13} /> Following</>
                              : person.followsYou
                                ? <><UserPlus size={13} /> Follow back</>
                                : <><UserPlus size={13} /> Follow</>}
                          </button>
                        )}
                        {!isMe && (
                          <button
                            type="button"
                            className="outline-button"
                            style={{ padding: '6px 12px', minHeight: '32px', fontSize: '12px' }}
                            onClick={() => openChatWithMember(person.userId)}
                          >
                            <MessageSquare size={13} /> Message
                          </button>
                        )}
                        <button
                          type="button"
                          className="outline-button"
                          style={{ padding: '6px 12px', minHeight: '32px', fontSize: '12px' }}
                          onClick={() => setExploreMemberId(person.userId)}
                        >
                          <Eye size={13} /> Explore work
                        </button>
                      </div>
                    </article>
                  )
                }) : (
                  <p className="empty-events-note" style={{ gridColumn: '1 / -1' }}>No builders match your current filter.</p>
                )}
              </div>
            </section>
          )}

          {section === 'Messages' && (
            <section className="panel full-panel messages-shell">
              <div className={`messages-layout ${chatMobileThreadOpen ? 'messages-thread-open' : ''}`}>
                <aside className="messages-sidebar" aria-label="Member conversations">
                  <div className="messages-sidebar-head">
                    <div>
                      <h2>Direct messages</h2>
                      <p>Chat 1-on-1 with club builders and leads.</p>
                    </div>
                  </div>
                  <label className="search-box messages-search">
                    <Search size={14} />
                    <input
                      aria-label="Search members to message"
                      placeholder="Search members..."
                      value={chatSearch}
                      onChange={(e) => setChatSearch(e.target.value)}
                    />
                  </label>
                  <div className="messages-thread-list">
                    {chatPartners.length ? chatPartners.map((person) => {
                      const lastMsg = lastMessageByPartner.get(person.userId)
                      const unread = unreadMessagesByPartner.get(person.userId) ?? 0
                      const isSelected = activeChatUserId === person.userId
                      const previewPrefix = lastMsg
                        ? lastMsg.senderId === data.user.id
                          ? 'You: '
                          : ''
                        : ''
                      return (
                        <button
                          key={person.userId}
                          type="button"
                          className={`messages-thread-item ${isSelected ? 'messages-thread-active' : ''} ${unread > 0 ? 'messages-thread-unread' : ''}`}
                          onClick={() => {
                            setActiveChatUserId(person.userId)
                            setChatMobileThreadOpen(true)
                            void markChatRead(person.userId)
                          }}
                        >
                          <MemberAvatar
                            initials={person.initials}
                            tone={person.color}
                            size="avatar-md"
                            avatarId={person.avatarId}
                            avatarUrl={person.avatarUrl}
                          />
                          <div className="messages-thread-copy">
                            <div className="messages-thread-top">
                              <strong>{person.name}</strong>
                              {lastMsg && (
                                <small>
                                  {new Date(lastMsg.createdAt).toLocaleTimeString('en-US', {
                                    hour: 'numeric',
                                    minute: '2-digit',
                                  })}
                                </small>
                              )}
                            </div>
                            <div className="messages-thread-sub">
                              <span>
                                {lastMsg
                                  ? `${previewPrefix}${lastMsg.body.replace(/\s+/g, ' ')}`
                                  : `${person.clubTitle} · ${person.dept}`}
                              </span>
                              {unread > 0 && <i className="messages-unread-pill">{unread}</i>}
                            </div>
                          </div>
                        </button>
                      )
                    }) : (
                      <p className="empty-events-note">No members found.</p>
                    )}
                  </div>
                </aside>

                <div className="messages-main">
                  {activeChatPartner ? (
                    <>
                      <div className="messages-main-head">
                        <div className="messages-main-user">
                          <button
                            type="button"
                            className="icon-button messages-back-btn"
                            aria-label="Back to conversations"
                            onClick={() => setChatMobileThreadOpen(false)}
                          >
                            <ArrowLeft size={17} />
                          </button>
                          <button
                            type="button"
                            className="messages-partner-btn"
                            onClick={() => setExploreMemberId(activeChatPartner.userId)}
                          >
                            <MemberAvatar
                              initials={activeChatPartner.initials}
                              tone={activeChatPartner.color}
                              size="avatar-md"
                              avatarId={activeChatPartner.avatarId}
                              avatarUrl={activeChatPartner.avatarUrl}
                            />
                            <span className="messages-partner-meta">
                              <strong>{activeChatPartner.name}</strong>
                              <small>{activeChatPartner.clubTitle} · {activeChatPartner.dept}</small>
                            </span>
                          </button>
                        </div>
                        <button
                          type="button"
                          className={activeChatPartner.isFollowing ? 'outline-button follow-active' : 'outline-button'}
                          style={{ padding: '6px 12px', fontSize: '12px' }}
                          disabled={busyAction === `follow-${activeChatPartner.userId}`}
                          onClick={() => handleToggleFollow(activeChatPartner)}
                        >
                          {activeChatPartner.isFollowing
                            ? <><UserCheck size={13} /> Following</>
                            : <><UserPlus size={13} /> Follow</>}
                        </button>
                      </div>

                      <div className="messages-history" ref={chatHistoryRef}>
                        {activeThreadMessages.length ? activeThreadMessages.map((msg) => {
                          const isMine = msg.senderId === data.user.id
                          return (
                            <div key={msg.id} className={`chat-bubble-row ${isMine ? 'chat-bubble-mine' : 'chat-bubble-theirs'}`}>
                              <div className="chat-bubble">
                                <p>{msg.body}</p>
                                <div className="chat-bubble-meta">
                                  <span>
                                    {new Date(msg.createdAt).toLocaleString('en-US', {
                                      month: 'short',
                                      day: 'numeric',
                                      hour: 'numeric',
                                      minute: '2-digit',
                                    })}
                                  </span>
                                  {isMine && (
                                    <button
                                      type="button"
                                      className="chat-delete-btn"
                                      aria-label="Delete message"
                                      title="Delete message"
                                      disabled={busyAction === `del-msg-${msg.id}`}
                                      onClick={() => handleDeleteMessage(msg.id)}
                                    >
                                      <Trash2 size={11} />
                                    </button>
                                  )}
                                </div>
                              </div>
                            </div>
                          )
                        }) : (
                          <div className="messages-empty-state">
                            <MessageSquare size={26} />
                            <strong>Start a conversation with {activeChatPartner.name}</strong>
                            <p>Ask about projects, study jams, or team up for an upcoming club event.</p>
                          </div>
                        )}
                      </div>

                      <form className="messages-composer" onSubmit={handleSendMessage}>
                        <textarea
                          rows={2}
                          aria-label={`Message ${activeChatPartner.name}`}
                          placeholder={`Message ${activeChatPartner.name}... (Press Enter to send)`}
                          value={chatDraft}
                          onChange={(e) => setChatDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && !e.shiftKey) {
                              e.preventDefault()
                              void handleSendMessage()
                            }
                          }}
                        />
                        <button
                          type="submit"
                          className="primary-button"
                          disabled={busyAction === 'send-message' || !chatDraft.trim()}
                        >
                          <Send size={14} /> {busyAction === 'send-message' ? 'Sending…' : 'Send'}
                        </button>
                      </form>
                    </>
                  ) : (
                    <div className="messages-empty-state">
                      <MessageSquare size={28} />
                      <strong>Select a member to message</strong>
                      <p>Pick any club member or lead from the left list to start a direct chat.</p>
                    </div>
                  )}
                </div>
              </div>
            </section>
          )}

          {section === 'Analytics' && isAdmin && (
            <section className="panel full-panel">
              <div className="panel-heading">
                <div>
                  <h2>Club health & participation analytics</h2>
                  <p>Live metrics aggregated from member registrations, event RSVPs, challenges, and projects.</p>
                </div>
              </div>
              <div className="metrics-grid analytics-metrics">
                <MetricCard label="COMMUNITY MEMBERS" value={String(data.analytics.totalMembers)} subtext="registered accounts" icon={Users} />
                <MetricCard label="EVENTS HOSTED" value={String(data.analytics.eventsHosted).padStart(2, '0')} subtext={`${data.analytics.totalRsvps} total RSVPs`} icon={CalendarDays} />
                <MetricCard label="PROJECTS SHARED" value={String(data.analytics.projectsShared)} subtext="community builds" icon={FolderKanban} />
                <MetricCard label="COMPLETION RATE" value={`${data.analytics.activityCompletionRate}%`} subtext="challenges completed" icon={Activity} />
              </div>
              <div className="chart-panel">
                <div className="chart-caption">
                  <span>MONTHLY PARTICIPATION SIGNALS</span>
                  <strong>Points & RSVP activity over the past 5 months</strong>
                </div>
                <div className="chart-bars" aria-label="Monthly participation chart">
                  {data.analytics.monthlyParticipation.map((bar) => (
                    <div className="chart-column" key={bar.label}>
                      <div className="chart-track" title={`${bar.count} recorded activities`}>
                        <span style={{ height: `${bar.heightPercent}%` }} />
                      </div>
                      <small>{bar.label} ({bar.count})</small>
                    </div>
                  ))}
                </div>
              </div>
            </section>
          )}

          {section !== 'Messages' && (
            <footer className="page-footer">
              <span>© 2026 AWS Builders Club <span className="footer-sep">·</span> Independent student community</span>
              <span className="footer-right"><Globe2 size={13} /> Not affiliated with or endorsed by Amazon Web Services.</span>
            </footer>
          )}
        </div>
      </section>

      {/* Activity Progress Modal (Members only) */}
      {activeChallenge && !isAdmin && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="challenge-modal-title">
          <form className="modal-card" onSubmit={handleSaveChallenge}>
            <div className="modal-header">
              <div>
                <span className="eyebrow"><span className="eyebrow-line" /> {activeChallenge.category} · {activeChallenge.points} PTS</span>
                <h3 id="challenge-modal-title">{activeChallenge.title}</h3>
              </div>
              <button type="button" className="icon-button" aria-label="Close" onClick={() => setActiveChallenge(null)}><X size={18} /></button>
            </div>
            <div className="modal-body">
              <p className="modal-copy">{activeChallenge.detail}</p>

              {activeChallenge.reviewFeedback && (
                <div className="review-feedback-box">
                  <strong>Admin review feedback</strong>
                  <p>{activeChallenge.reviewFeedback}</p>
                </div>
              )}

              <div className="modal-field">
                <label htmlFor="challenge-status">
                  {activeChallenge.submissionMode === 'review' ? 'Submission status' : 'Progress status'}
                </label>
                {activeChallenge.submissionMode === 'review' ? (
                  <select
                    id="challenge-status"
                    value={challengeStatusInput}
                    onChange={(e) => setChallengeStatusInput(e.target.value as ActivityStatus)}
                  >
                    <option value="Open">Open (not started)</option>
                    <option value="In progress">In progress (draft)</option>
                    <option value="Submitted">Submit work for Admin review</option>
                  </select>
                ) : (
                  <select
                    id="challenge-status"
                    value={challengeStatusInput}
                    onChange={(e) => setChallengeStatusInput(e.target.value as ActivityStatus)}
                  >
                    <option value="Open">Open</option>
                    <option value="In progress">In progress</option>
                    <option value="Completed">Completed (+{activeChallenge.points} pts)</option>
                  </select>
                )}
              </div>

              <div className="modal-field">
                <label htmlFor="challenge-url">Project / work link (GitHub, Drive, live demo)</label>
                <input
                  id="challenge-url"
                  type="url"
                  placeholder="https://github.com/..."
                  value={challengeUrlInput}
                  onChange={(e) => setChallengeUrlInput(e.target.value)}
                />
              </div>

              <div className="modal-field">
                <label htmlFor="challenge-file">Upload work file (screenshot, PDF, ZIP, docs up to 4 MB)</label>
                <div className="file-upload-box">
                  <label className="outline-button" style={{ cursor: 'pointer' }}>
                    <FileUp size={14} />
                    <span>{uploadingFile ? 'Uploading…' : challengeFileNameInput ? 'Replace file' : 'Choose file'}</span>
                    <input
                      id="challenge-file"
                      type="file"
                      className="sr-only"
                      disabled={uploadingFile}
                      onChange={(e) => {
                        const file = e.target.files?.[0] ?? null
                        void handleSubmissionFileUpload(file)
                        e.target.value = ''
                      }}
                    />
                  </label>
                  {challengeFileInput && (
                    <div className="uploaded-file-pill">
                      <a
                        href={`/api/submissions/file/${encodeURIComponent(challengeFileInput)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        <Paperclip size={12} /> {challengeFileNameInput || challengeFileInput}
                      </a>
                      <button
                        type="button"
                        aria-label="Remove uploaded file"
                        onClick={() => {
                          setChallengeFileInput('')
                          setChallengeFileNameInput('')
                        }}
                      >
                        <X size={13} />
                      </button>
                    </div>
                  )}
                </div>
              </div>

              <div className="modal-field">
                <label htmlFor="challenge-note">Notes or summary</label>
                <textarea
                  id="challenge-note"
                  rows={3}
                  placeholder="Describe what you built or attach extra links..."
                  value={challengeNoteInput}
                  onChange={(e) => setChallengeNoteInput(e.target.value)}
                />
              </div>
            </div>
            <div className="modal-actions">
              <button type="button" className="outline-button" onClick={() => setActiveChallenge(null)}>Cancel</button>
              <button type="submit" className="primary-button" disabled={busyAction === 'challenge' || uploadingFile}>
                {busyAction === 'challenge' && <LoaderCircle size={14} className="auth-spinner" />}
                {challengeStatusInput === 'Submitted' ? 'Submit for review' : 'Save progress'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Challenge Submissions & Review Modal (President, Vice President, Technical Lead) */}
      {canReview && reviewChallenge && (() => {
        const challengeSubs = data.submissions.filter((s) => s.activityId === reviewChallenge.id)
        const pendingSubs = challengeSubs.filter((s) => s.status === 'Submitted').length
        return (
          <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="review-submissions-title">
            <div className="modal-card modal-card-wide">
              <div className="modal-header">
                <div>
                  <span className="eyebrow"><span className="eyebrow-line" /> SUBMISSIONS &amp; REVIEW · {reviewChallenge.points} PTS</span>
                  <h3 id="review-submissions-title">{reviewChallenge.title}</h3>
                </div>
                <button type="button" className="icon-button" aria-label="Close" onClick={() => setReviewChallengeId(null)}><X size={18} /></button>
              </div>
              <div className="modal-body">
                <p className="modal-copy">
                  {pendingSubs} pending review · {challengeSubs.length} total submission{challengeSubs.length === 1 ? '' : 's'}.
                </p>
                <div className="submission-review-list" style={{ marginTop: '4px' }}>
                  {challengeSubs.length ? challengeSubs.map((sub) => {
                    const key = `${sub.userId}:${sub.activityId}`
                    const isPending = sub.status === 'Submitted'
                    const isApproved = sub.status === 'Completed'
                    const awardedPts = sub.pointsAwarded > 0 ? sub.pointsAwarded : sub.activityPoints
                    const chosenPtsStr = reviewPointsMap[key] ?? String(sub.activityPoints)
                    const chosenPtsNum = Number.isFinite(Number(chosenPtsStr)) && Number(chosenPtsStr) > 0
                      ? Math.round(Number(chosenPtsStr))
                      : sub.activityPoints
                    return (
                      <article className="submission-review-card" key={key}>
                        <div className="submission-review-head">
                          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
                            <MemberAvatar
                              initials={sub.userInitials}
                              tone={sub.userColor}
                              size="avatar-sm"
                              avatarId={sub.userAvatarId}
                              avatarUrl={sub.userAvatarUrl}
                            />
                            <div style={{ minWidth: 0 }}>
                              <strong style={{ display: 'block', fontSize: '13px', color: 'var(--navy)' }}>{sub.userName}</strong>
                              <small style={{ display: 'block', fontSize: '11px', color: '#64748b' }}>
                                {sub.userDept} · {sub.userEmail}
                              </small>
                            </div>
                          </div>
                          <span
                            className={`status-pill ${
                              isApproved
                                ? 'status-complete'
                                : sub.status === 'Submitted'
                                  ? 'status-submitted'
                                  : 'status-revision'
                            }`}
                          >
                            {isPending
                              ? 'Pending review'
                              : isApproved
                                ? `Approved (+${awardedPts} pts)`
                                : sub.status}
                          </span>
                        </div>

                        <div className="submission-review-body">
                          {sub.submissionNote && <p style={{ marginTop: 0 }}>{sub.submissionNote}</p>}
                          {(sub.submissionUrl || sub.submissionFile) && (
                            <div className="submission-artifacts">
                              {sub.submissionUrl && (
                                <a className="outline-button" href={sub.submissionUrl} target="_blank" rel="noopener noreferrer">
                                  Open link <ExternalLink size={12} />
                                </a>
                              )}
                              {sub.submissionFile && (
                                <a
                                  className="outline-button"
                                  href={`/api/submissions/file/${encodeURIComponent(sub.submissionFile)}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                >
                                  <Paperclip size={12} /> {sub.submissionFileName || 'Download file'}
                                </a>
                              )}
                            </div>
                          )}
                        </div>

                        {isApproved ? (
                          <div className="submission-locked-note">
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
                              <span>
                                <Check size={13} style={{ display: 'inline', verticalAlign: '-2px', marginRight: '5px' }} />
                                Points assigned (+{awardedPts} pts) by {sub.reviewedByName || 'Club Lead'}
                              </span>
                              {sub.reviewFeedback && sub.reviewFeedback !== 'Approved by Club Lead.' && (
                                <span style={{ fontWeight: 500, color: '#047857', fontSize: '11.5px' }}>Note: {sub.reviewFeedback}</span>
                              )}
                            </div>
                            <button
                              type="button"
                              className="danger-button-outline"
                              style={{ padding: '6px 10px', fontSize: '11.5px' }}
                              disabled={busyAction === `review-${key}`}
                              onClick={() => handleReviewSubmission(sub.userId, sub.activityId, 'revoke', sub.activityTitle, sub.activityPoints)}
                            >
                              <Trash2 size={12} /> Remove points
                            </button>
                          </div>
                        ) : (
                          <>
                            {sub.reviewedByName && sub.status === 'Needs revision' && (
                              <p style={{ margin: 0, fontSize: '11.5px', color: '#9a3412', fontWeight: 600 }}>
                                Last reviewed by {sub.reviewedByName}
                              </p>
                            )}
                            <div className="submission-review-actions">
                              <input
                                type="text"
                                aria-label={`Review feedback for ${sub.userName}`}
                                placeholder="Optional feedback for member..."
                                value={reviewFeedbackMap[key] ?? sub.reviewFeedback ?? ''}
                                onChange={(e) => setReviewFeedbackMap((prev) => ({ ...prev, [key]: e.target.value }))}
                              />
                              <label className="submission-points-field" title={`Choose points (1 to ${sub.activityPoints} max)`}>
                                <span>Pts</span>
                                <input
                                  type="number"
                                  aria-label={`Points to award ${sub.userName}`}
                                  min={1}
                                  max={sub.activityPoints}
                                  value={chosenPtsStr}
                                  onChange={(e) => {
                                    const raw = e.target.value
                                    if (raw === '') {
                                      setReviewPointsMap((prev) => ({ ...prev, [key]: '' }))
                                      return
                                    }
                                    const num = Math.round(Number(raw))
                                    if (Number.isFinite(num) && num > sub.activityPoints) {
                                      setReviewPointsMap((prev) => ({ ...prev, [key]: String(sub.activityPoints) }))
                                      notify(`Max points for "${sub.activityTitle}" is ${sub.activityPoints} pts.`, 'error')
                                      return
                                    }
                                    setReviewPointsMap((prev) => ({ ...prev, [key]: raw }))
                                  }}
                                />
                              </label>
                              <button
                                type="button"
                                className="primary-button"
                                disabled={busyAction === `review-${key}`}
                                onClick={() => handleReviewSubmission(sub.userId, sub.activityId, 'approve', sub.activityTitle, sub.activityPoints)}
                              >
                                <Check size={14} /> Approve (+{chosenPtsNum} pts)
                              </button>
                            </div>
                          </>
                        )}
                      </article>
                    )
                  }) : (
                    <p className="empty-events-note">No member work submissions for this challenge yet.</p>
                  )}
                </div>
              </div>
              <div className="modal-actions">
                <button type="button" className="primary-button" onClick={() => setReviewChallengeId(null)}>Close</button>
              </div>
            </div>
          </div>
        )
      })()}

      {/* Create Challenge Modal (Admin) */}
      {newChallengeOpen && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="new-challenge-title">
          <form className="modal-card" onSubmit={handleCreateChallenge}>
            <div className="modal-header">
              <div>
                <span className="eyebrow"><span className="eyebrow-line" /> CLUB LEAD</span>
                <h3 id="new-challenge-title">Create new challenge</h3>
              </div>
              <button type="button" className="icon-button" onClick={() => setNewChallengeOpen(false)}><X size={18} /></button>
            </div>
            <div className="modal-body">
              <div className="modal-field">
                <label htmlFor="nc-cat">Category</label>
                <input id="nc-cat" name="category" defaultValue="AWS CHALLENGE" required />
              </div>
              <div className="modal-field">
                <label htmlFor="nc-title">Challenge title</label>
                <input id="nc-title" name="title" placeholder="e.g. Deploy a container on ECS Fargate" required />
              </div>
              <div className="modal-field">
                <label htmlFor="nc-detail">Description</label>
                <textarea id="nc-detail" name="detail" rows={3} placeholder="Clear instructions for members..." required />
              </div>
              <div className="modal-row-2">
                <div className="modal-field">
                  <label htmlFor="nc-due">Due label</label>
                  <input id="nc-due" name="dueLabel" defaultValue="Due Jan 18 · 11:59 PM" required />
                </div>
                <div className="modal-field">
                  <label htmlFor="nc-pts">Points</label>
                  <input id="nc-pts" name="points" type="number" min={1} max={1000} defaultValue={50} required />
                </div>
              </div>
              <div className="modal-row-2">
                <div className="modal-field">
                  <label htmlFor="nc-icon">Icon</label>
                  <select id="nc-icon" name="iconName" defaultValue="cloud">
                    <option value="cloud">Cloud</option>
                    <option value="code">Code</option>
                    <option value="book">Book</option>
                    <option value="award">Award</option>
                  </select>
                </div>
                <div className="modal-field">
                  <label htmlFor="nc-tone">Accent</label>
                  <select id="nc-tone" name="tone" defaultValue="tone-orange">
                    <option value="tone-orange">Orange</option>
                    <option value="tone-blue">Blue</option>
                    <option value="tone-green">Green</option>
                  </select>
                </div>
              </div>
              <div className="modal-field">
                <label htmlFor="nc-mode">Work submission &amp; review</label>
                <select id="nc-mode" name="submissionMode" defaultValue="review">
                  <option value="review">Require link/file submission &amp; Admin review</option>
                  <option value="self">Self-marked completion (no review required)</option>
                </select>
              </div>
            </div>
            <div className="modal-actions">
              <button type="button" className="outline-button" onClick={() => setNewChallengeOpen(false)}>Cancel</button>
              <button type="submit" className="primary-button" disabled={busyAction === 'new-challenge'}>Publish challenge</button>
            </div>
          </form>
        </div>
      )}

      {/* Create CMS Event Modal (Admin) */}
      {newEventOpen && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="new-event-title">
          <form className="modal-card" onSubmit={handleCreateEvent}>
            <div className="modal-header">
              <div>
                <span className="eyebrow"><span className="eyebrow-line" /> CMS CALENDAR</span>
                <h3 id="new-event-title">Publish upcoming event</h3>
              </div>
              <button type="button" className="icon-button" onClick={() => setNewEventOpen(false)}><X size={18} /></button>
            </div>
            <div className="modal-body">
              <div className="modal-field">
                <label htmlFor="ev-title">Event title</label>
                <input id="ev-title" name="title" placeholder="e.g. Hands-on DynamoDB Data Modeling" required />
              </div>
              <div className="modal-row-2">
                <div className="modal-field">
                  <label htmlFor="ev-type">Type</label>
                  <select id="ev-type" name="eventType" defaultValue="Workshop">
                    <option value="Workshop">Workshop</option>
                    <option value="Meetup">Meetup</option>
                    <option value="Community">Community</option>
                  </select>
                </div>
                <div className="modal-field">
                  <label htmlFor="ev-format">Format</label>
                  <select
                    id="ev-format"
                    value={eventFormat}
                    onChange={(e) => setEventFormat(e.target.value as 'Online' | 'In-Person' | 'Hybrid')}
                  >
                    <option value="Online">Online</option>
                    <option value="In-Person">In-Person</option>
                    <option value="Hybrid">Hybrid</option>
                  </select>
                </div>
              </div>
              <div className="modal-row-2">
                <div className="modal-field">
                  <label htmlFor="ev-date">Local start date &amp; time</label>
                  <input id="ev-date" name="date" type="datetime-local" defaultValue="2027-01-15T17:00" required />
                </div>
                <div className="modal-field">
                  <label htmlFor="ev-tz">IANA Time zone</label>
                  <input id="ev-tz" name="timezone" defaultValue="Asia/Kolkata" required />
                </div>
              </div>
              <div className="modal-field">
                <label htmlFor="ev-loc">
                  {eventFormat === 'Online' ? 'Online platform / stream' : eventFormat === 'Hybrid' ? 'Venue & online format' : 'Venue / room'}
                </label>
                <input
                  id="ev-loc"
                  name="location"
                  key={eventFormat}
                  defaultValue={eventFormat === 'Online' ? 'Online · Google Meet / Live Stream' : ''}
                  placeholder={eventFormat === 'Online' ? 'e.g. Zoom / Google Meet / Discord' : eventFormat === 'Hybrid' ? 'e.g. Room 302 · Hybrid' : 'e.g. Auditorium / Lab 204'}
                  required
                />
              </div>
              <div className="modal-field">
                <label htmlFor="ev-url">
                  {eventFormat === 'Online' ? 'Meeting or registration URL (optional)' : 'External registration URL (optional)'}
                </label>
                <input
                  id="ev-url"
                  name="registrationUrl"
                  type="url"
                  placeholder={eventFormat === 'Online' ? 'https://meet.google.com/...' : 'https://...'}
                />
              </div>
              <div className="modal-field">
                <label htmlFor="ev-desc">Description</label>
                <textarea id="ev-desc" name="description" rows={3} placeholder="What will attendees build or learn?" />
              </div>
            </div>
            <div className="modal-actions">
              <button type="button" className="outline-button" onClick={() => setNewEventOpen(false)}>Cancel</button>
              <button type="submit" className="primary-button" disabled={busyAction === 'new-event'}>Publish to CMS</button>
            </div>
          </form>
        </div>
      )}

      {/* Share Project Modal */}
      {newProjectOpen && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="new-proj-title">
          <form className="modal-card" onSubmit={handleCreateProject} noValidate>
            <div className="modal-header">
              <div>
                <span className="eyebrow"><span className="eyebrow-line" /> {isAdmin ? 'SHOWCASE' : 'SHOWCASE · +100 PTS'}</span>
                <h3 id="new-proj-title">Share your project</h3>
              </div>
              <button type="button" className="icon-button" onClick={() => { setProjFormError(''); setNewProjectOpen(false) }}><X size={18} /></button>
            </div>
            <div className="modal-body">
              <div className="modal-field">
                <label htmlFor="proj-title">Project title</label>
                <input id="proj-title" name="title" placeholder="e.g. Serverless Study Timer" required />
              </div>
              <div className="modal-field">
                <label htmlFor="proj-summary">Summary</label>
                <textarea id="proj-summary" name="summary" rows={3} placeholder="Describe what it does and which AWS services or stack you used..." required />
              </div>
              <div className="modal-field">
                <label htmlFor="proj-tags">Tags (comma-separated, up to 4)</label>
                <input id="proj-tags" name="tags" defaultValue="SERVERLESS, LAMBDA" required />
              </div>
              <div className="modal-row-2">
                <div className="modal-field">
                  <label htmlFor="proj-repo">GitHub link (optional)</label>
                  <input id="proj-repo" name="repoUrl" type="text" inputMode="url" placeholder="https://github.com/..." />
                </div>
                <div className="modal-field">
                  <label htmlFor="proj-demo">Deployment / Live URL (optional)</label>
                  <input id="proj-demo" name="demoUrl" type="text" inputMode="url" placeholder="https://your-app.vercel.app" />
                </div>
              </div>

              <div className="modal-field">
                <label htmlFor="proj-teammates">Mention people who took part in this project (optional)</label>
                {data.members.filter((m) => m.userId !== data.user.id).length > 0 ? (
                  <div className="teammate-picker-box">
                    <input
                      id="proj-teammates"
                      type="text"
                      placeholder="Filter members by name or department..."
                      value={projTeammateQuery}
                      onChange={(e) => setProjTeammateQuery(e.target.value)}
                    />
                    <div className="teammate-picker-list">
                      {data.members
                        .filter((m) => m.userId !== data.user.id)
                        .filter((m) =>
                          !projTeammateQuery.trim()
                            ? true
                            : `${m.name} ${m.dept} ${m.batch}`.toLowerCase().includes(projTeammateQuery.toLowerCase()),
                        )
                        .map((m) => {
                          const checked = projCollaboratorIds.includes(m.userId)
                          return (
                            <label key={m.userId} className={`teammate-picker-row ${checked ? 'teammate-picker-selected' : ''}`}>
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={(e) => {
                                  if (e.target.checked) {
                                    setProjCollaboratorIds((prev) => [...prev, m.userId])
                                  } else {
                                    setProjCollaboratorIds((prev) => prev.filter((id) => id !== m.userId))
                                  }
                                }}
                              />
                              <MemberAvatar
                                initials={m.initials}
                                tone={m.color}
                                size="avatar-sm"
                                avatarId={m.avatarId}
                                avatarUrl={m.avatarUrl}
                              />
                              <span className="teammate-picker-meta">
                                <strong>{m.name}</strong>
                                <small>{m.dept} · {m.batch}</small>
                              </span>
                            </label>
                          )
                        })}
                    </div>
                  </div>
                ) : (
                  <p className="modal-copy">No other members registered yet.</p>
                )}
              </div>
              {projFormError && (
                <p className="auth-error" role="alert">{projFormError}</p>
              )}
            </div>
            <div className="modal-actions">
              <button type="button" className="outline-button" onClick={() => { setProjFormError(''); setNewProjectOpen(false) }}>Cancel</button>
              <button type="submit" className="primary-button" disabled={busyAction === 'new-project' || uploadingProjKind !== null}>
                {busyAction === 'new-project' ? 'Sharing…' : 'Share project'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Post Announcement Modal (Admin) */}
      {newAnnouncementOpen && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="new-ann-title">
          <form className="modal-card" onSubmit={handleCreateAnnouncement}>
            <div className="modal-header">
              <div>
                <span className="eyebrow"><span className="eyebrow-line" /> BROADCAST</span>
                <h3 id="new-ann-title">Post club announcement</h3>
              </div>
              <button type="button" className="icon-button" onClick={() => setNewAnnouncementOpen(false)}><X size={18} /></button>
            </div>
            <div className="modal-body">
              <div className="modal-field">
                <label htmlFor="ann-cat">Category</label>
                <select id="ann-cat" name="category" defaultValue="COMMUNITY">
                  <option value="COMMUNITY">COMMUNITY</option>
                  <option value="LEARNING">LEARNING</option>
                  <option value="CELEBRATION">CELEBRATION</option>
                  <option value="EVENT">EVENT</option>
                </select>
              </div>
              <div className="modal-field">
                <label htmlFor="ann-title">Headline</label>
                <input id="ann-title" name="title" placeholder="e.g. Demo Day submissions open!" required />
              </div>
              <div className="modal-field">
                <label htmlFor="ann-body">Message (line breaks & **bold** preserved)</label>
                <textarea id="ann-body" name="body" rows={6} placeholder="Write an update for the club..." required />
              </div>
            </div>
            <div className="modal-actions">
              <button type="button" className="outline-button" onClick={() => setNewAnnouncementOpen(false)}>Cancel</button>
              <button type="submit" className="primary-button" disabled={busyAction === 'new-announcement'}>Publish update</button>
            </div>
          </form>
        </div>
      )}

      {/* Announcement Reader Modal */}
      {activeAnnouncement && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="read-ann-title" onClick={() => setActiveAnnouncement(null)}>
          <div className="modal-card" style={{ width: 'min(100%, 560px)' }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <span className="eyebrow">
                  <span className="eyebrow-line" />{' '}
                  {new Date(activeAnnouncement.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }).toUpperCase()} · {activeAnnouncement.category}
                </span>
                <h3 id="read-ann-title">{activeAnnouncement.title}</h3>
              </div>
              <button type="button" className="icon-button" aria-label="Close announcement" onClick={() => setActiveAnnouncement(null)}>
                <X size={18} />
              </button>
            </div>
            <div className="modal-body">
              <div className="announcement-full-body">{renderFormattedText(activeAnnouncement.body)}</div>
              <p className="modal-meta-line" style={{ color: '#64748b' }}>
                Posted by {activeAnnouncement.authorName}
              </p>
            </div>
            <div className="modal-actions">
              <button type="button" className="primary-button" onClick={() => setActiveAnnouncement(null)}>Close</button>
            </div>
          </div>
        </div>
      )}

      {/* Add / Edit Session Notes Modal (Admin) */}
      {sessionModalOpen && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="session-modal-title">
          <form className="modal-card modal-card-wide" onSubmit={handleSaveSessionNote} noValidate>
            <div className="modal-header">
              <div>
                <span className="eyebrow"><span className="eyebrow-line" /> SESSION LIBRARY</span>
                <h3 id="session-modal-title">{editingSessionId ? 'Edit session notes' : 'Add session notes & recording'}</h3>
              </div>
              <button type="button" className="icon-button" aria-label="Close" onClick={() => setSessionModalOpen(false)}><X size={18} /></button>
            </div>
            <div className="modal-body">
              <div className="modal-row-2">
                <div className="modal-field">
                  <label htmlFor="sess-topic">Session type</label>
                  <select
                    id="sess-topic"
                    value={sessionTopicInput}
                    onChange={(e) =>
                      setSessionTopicInput(e.target.value as 'WORKSHOP' | 'HANDS-ON' | 'STUDY JAM' | 'TECH TALK' | 'COMMUNITY')
                    }
                  >
                    <option value="WORKSHOP">WORKSHOP</option>
                    <option value="HANDS-ON">HANDS-ON</option>
                    <option value="STUDY JAM">STUDY JAM</option>
                    <option value="TECH TALK">TECH TALK</option>
                    <option value="COMMUNITY">COMMUNITY</option>
                  </select>
                </div>
                <div className="modal-field">
                  <label htmlFor="sess-date">Session date (optional)</label>
                  <input
                    id="sess-date"
                    type="date"
                    value={sessionDateInput}
                    onChange={(e) => setSessionDateInput(e.target.value)}
                  />
                </div>
              </div>

              <div className="modal-row-2">
                <div className="modal-field">
                  <label htmlFor="sess-title">Session title</label>
                  <input
                    id="sess-title"
                    placeholder="e.g. Serverless APIs with AWS Lambda"
                    value={sessionTitleInput}
                    onChange={(e) => setSessionTitleInput(e.target.value)}
                    required
                  />
                </div>
                <div className="modal-field">
                  <label htmlFor="sess-speaker">Speaker / Lead (optional)</label>
                  <input
                    id="sess-speaker"
                    placeholder="e.g. Technical Lead"
                    value={sessionSpeakerInput}
                    onChange={(e) => setSessionSpeakerInput(e.target.value)}
                  />
                </div>
              </div>

              <div className="modal-field">
                <label htmlFor="sess-yt">YouTube link (optional)</label>
                <input
                  id="sess-yt"
                  type="text"
                  inputMode="url"
                  placeholder="https://www.youtube.com/watch?v=... or https://youtu.be/..."
                  value={sessionYoutubeInput}
                  onChange={(e) => setSessionYoutubeInput(e.target.value)}
                />
              </div>

              <div className="modal-field">
                <label htmlFor="sess-notes">Session notes &amp; takeaways (line breaks &amp; **bold** supported)</label>
                <textarea
                  id="sess-notes"
                  rows={5}
                  placeholder="Summarize key concepts covered, commands, architecture steps, or homework..."
                  value={sessionNotesInput}
                  onChange={(e) => setSessionNotesInput(e.target.value)}
                />
              </div>

              <div className="modal-field">
                <label htmlFor="sess-notes-url">External notes / slides link (optional)</label>
                <input
                  id="sess-notes-url"
                  type="text"
                  inputMode="url"
                  placeholder="https://docs.google.com/... or Notion / GitHub link"
                  value={sessionNotesUrlInput}
                  onChange={(e) => setSessionNotesUrlInput(e.target.value)}
                />
              </div>

              <div className="modal-field">
                <label htmlFor="sess-notes-file">Upload notes / slides PDF (optional, up to 4 MB)</label>
                <div className="file-upload-box">
                  <label className="outline-button" style={{ cursor: 'pointer' }}>
                    <FileUp size={14} />
                    <span>{uploadingSessionFile ? 'Uploading…' : sessionNotesFileName ? 'Replace file' : 'Upload file'}</span>
                    <input
                      id="sess-notes-file"
                      type="file"
                      accept=".pdf,.ppt,.pptx,.doc,.docx,.txt,.md,.png,.jpg,.jpeg,.webp,.zip"
                      className="sr-only"
                      disabled={uploadingSessionFile}
                      onChange={(e) => {
                        const file = e.target.files?.[0] ?? null
                        void handleSessionFileUpload(file)
                        e.target.value = ''
                      }}
                    />
                  </label>
                  {sessionNotesFile && (
                    <div className="uploaded-file-pill">
                      <a
                        href={`/api/sessions/file/${encodeURIComponent(sessionNotesFile)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        <Paperclip size={12} /> {sessionNotesFileName || sessionNotesFile}
                      </a>
                      <button
                        type="button"
                        aria-label="Remove uploaded notes file"
                        onClick={() => {
                          setSessionNotesFile('')
                          setSessionNotesFileName('')
                        }}
                      >
                        <X size={13} />
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {sessionFormError && <p className="auth-error" role="alert">{sessionFormError}</p>}
            </div>
            <div className="modal-actions">
              <button type="button" className="outline-button" onClick={() => setSessionModalOpen(false)}>Cancel</button>
              <button
                type="submit"
                className="primary-button"
                disabled={busyAction === 'save-session' || uploadingSessionFile}
              >
                {busyAction === 'save-session' ? 'Saving…' : editingSessionId ? 'Save changes' : 'Publish session'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Session Reader & Video Modal */}
      {activeSession && (() => {
        const ytId = extractYouTubeId(activeSession.youtubeUrl)
        const displayDate = activeSession.sessionDate
          ? new Date(`${activeSession.sessionDate}T00:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }).toUpperCase()
          : new Date(activeSession.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }).toUpperCase()
        return (
          <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="read-sess-title" onClick={() => setActiveSession(null)}>
            <div className="modal-card modal-card-wide" onClick={(e) => e.stopPropagation()}>
              <div className="modal-header">
                <div>
                  <span className="eyebrow">
                    <span className="eyebrow-line" /> {displayDate} · {activeSession.topic}
                  </span>
                  <h3 id="read-sess-title">{activeSession.title}</h3>
                  {activeSession.speaker && (
                    <p className="modal-meta-line" style={{ color: '#64748b', marginTop: '4px' }}>
                      Speaker: {activeSession.speaker}
                    </p>
                  )}
                </div>
                <button type="button" className="icon-button" aria-label="Close session" onClick={() => setActiveSession(null)}>
                  <X size={18} />
                </button>
              </div>
              <div className="modal-body">
                {ytId && (
                  <div className="session-video-embed">
                    <iframe
                      src={`https://www.youtube-nocookie.com/embed/${ytId}`}
                      title={activeSession.title}
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                      allowFullScreen
                    />
                  </div>
                )}

                {activeSession.notes && (
                  <div className="announcement-full-body">{renderFormattedText(activeSession.notes)}</div>
                )}

                {(activeSession.youtubeUrl || activeSession.notesUrl || activeSession.notesFile) && (
                  <div className="session-card-links">
                    {activeSession.youtubeUrl && (
                      <a className="outline-button session-yt-btn" href={activeSession.youtubeUrl} target="_blank" rel="noopener noreferrer">
                        <PlayCircle size={14} /> Watch on YouTube <ExternalLink size={12} />
                      </a>
                    )}
                    {activeSession.notesFile && (
                      <a
                        className="outline-button"
                        href={`/api/sessions/file/${encodeURIComponent(activeSession.notesFile)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        <Paperclip size={13} /> Download / Open {activeSession.notesFileName || 'notes file'}
                      </a>
                    )}
                    {activeSession.notesUrl && (
                      <a className="outline-button" href={activeSession.notesUrl} target="_blank" rel="noopener noreferrer">
                        <FileText size={13} /> Open notes link <ExternalLink size={12} />
                      </a>
                    )}
                  </div>
                )}

                <p className="modal-meta-line" style={{ color: '#64748b' }}>
                  Posted by {activeSession.authorName}
                </p>
              </div>
              <div className="modal-actions">
                {isAdmin && (
                  <button
                    type="button"
                    className="outline-button"
                    onClick={() => {
                      const target = activeSession
                      setActiveSession(null)
                      openEditSessionModal(target)
                    }}
                  >
                    <Pencil size={13} /> Edit
                  </button>
                )}
                <button type="button" className="primary-button" onClick={() => setActiveSession(null)}>Close</button>
              </div>
            </div>
          </div>
        )
      })()}

      {/* Profile & Settings Modal */}
      {settingsOpen && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="settings-modal-title">
          <form className="modal-card" onSubmit={handleSaveProfile}>
            <div className="modal-header">
              <div>
                <span className="eyebrow"><span className="eyebrow-line" /> ACCOUNT PREFERENCES</span>
                <h3 id="settings-modal-title">Profile & settings</h3>
              </div>
              <button type="button" className="icon-button" onClick={() => setSettingsOpen(false)}><X size={18} /></button>
            </div>
            <div className="modal-body">
              <div className="avatar-picker-preview">
                <MemberAvatar
                  initials={getUserInitials(profileName || displayName)}
                  tone={profileColor}
                  size="avatar-lg"
                  avatarId={profileAvatarId}
                  avatarUrl={profileAvatarUrl}
                />
                <div>
                  <strong>Choose your avatar</strong>
                  <small>Pick an illustrated badge or paste a custom image URL</small>
                </div>
              </div>

              <div className="avatar-picker-grid" role="radiogroup" aria-label="Choose avatar style">
                {AVATAR_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    role="radio"
                    aria-checked={profileAvatarId === preset.id && !profileAvatarUrl.trim()}
                    className={`avatar-picker-tile ${profileAvatarId === preset.id && !profileAvatarUrl.trim() ? 'avatar-picker-active' : ''}`}
                    onClick={() => {
                      setProfileAvatarId(preset.id)
                      setProfileAvatarUrl('')
                    }}
                  >
                    <MemberAvatar
                      initials={getUserInitials(profileName || displayName)}
                      tone={profileColor}
                      size="avatar-md"
                      avatarId={preset.id}
                    />
                    <span>{preset.label}</span>
                  </button>
                ))}
              </div>

              <div className="modal-field">
                <label htmlFor="prof-name">Display name</label>
                <input id="prof-name" value={profileName} onChange={(e) => setProfileName(e.target.value)} minLength={2} maxLength={80} required />
              </div>
              <div className="modal-row-2">
                <div className="modal-field">
                  <label htmlFor="prof-dept">Department</label>
                  <input id="prof-dept" value={profileDept} onChange={(e) => setProfileDept(e.target.value)} required />
                </div>
                <div className="modal-field">
                  <label htmlFor="prof-batch">Batch / Year</label>
                  <input id="prof-batch" value={profileBatch} onChange={(e) => setProfileBatch(e.target.value)} required />
                </div>
              </div>
              <div className="modal-field">
                <label htmlFor="prof-bio">Short bio</label>
                <textarea id="prof-bio" rows={2} value={profileBio} onChange={(e) => setProfileBio(e.target.value)} placeholder="What are you excited to build?" />
              </div>
              <div className="modal-row-2">
                <div className="modal-field">
                  <label htmlFor="prof-gh">GitHub URL (optional)</label>
                  <input id="prof-gh" type="url" value={profileGithub} onChange={(e) => setProfileGithub(e.target.value)} placeholder="https://github.com/..." />
                </div>
                <div className="modal-field">
                  <label htmlFor="prof-li">LinkedIn URL (optional)</label>
                  <input id="prof-li" type="url" value={profileLinkedin} onChange={(e) => setProfileLinkedin(e.target.value)} placeholder="https://linkedin.com/in/..." />
                </div>
              </div>
              <div className="modal-field">
                <label htmlFor="prof-aws-builder">AWS Builder Center URL (optional)</label>
                <input
                  id="prof-aws-builder"
                  type="url"
                  value={profileAwsBuilder}
                  onChange={(e) => setProfileAwsBuilder(e.target.value)}
                  placeholder="https://builder.aws.com/community/@..."
                />
              </div>
              <div className="modal-row-2">
                <div className="modal-field">
                  <label htmlFor="prof-color">Avatar accent</label>
                  <select id="prof-color" value={profileColor} onChange={(e) => setProfileColor(e.target.value)}>
                    {avatarPalettes.map((p) => (
                      <option key={p.id} value={p.id}>{p.label}</option>
                    ))}
                  </select>
                </div>
                <div className="modal-field">
                  <label htmlFor="prof-avatar-url">Custom avatar image URL (optional)</label>
                  <input
                    id="prof-avatar-url"
                    type="url"
                    value={profileAvatarUrl}
                    onChange={(e) => setProfileAvatarUrl(e.target.value)}
                    placeholder="https://github.com/username.png"
                  />
                </div>
              </div>
            </div>
            <div className="modal-actions">
              <button type="button" className="outline-button" onClick={() => setSettingsOpen(false)}>Cancel</button>
              <button type="submit" className="primary-button" disabled={busyAction === 'profile'}>Save changes</button>
            </div>

            <div className="danger-zone">
              {!deleteConfirmOpen ? (
                <div className="danger-zone-row">
                  <div>
                    <strong>Delete account</strong>
                    <small>Permanently remove your profile, points, and submissions.</small>
                  </div>
                  <button
                    type="button"
                    className="danger-button-outline"
                    onClick={() => setDeleteConfirmOpen(true)}
                  >
                    <Trash2 size={13} /> Delete account
                  </button>
                </div>
              ) : (
                <div className="danger-zone-confirm">
                  <strong>Confirm permanent account deletion</strong>
                  <p>This will permanently delete your account, progress, and projects. Type <b>DELETE</b> below to confirm.</p>
                  <input
                    type="text"
                    aria-label="Type DELETE to confirm account deletion"
                    placeholder="Type DELETE"
                    value={deleteConfirmText}
                    onChange={(e) => setDeleteConfirmText(e.target.value)}
                  />
                  <div className="danger-zone-actions">
                    <button
                      type="button"
                      className="outline-button"
                      onClick={() => {
                        setDeleteConfirmOpen(false)
                        setDeleteConfirmText('')
                      }}
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      className="danger-button"
                      disabled={busyAction === 'delete-account' || deleteConfirmText.trim().toUpperCase() !== 'DELETE'}
                      onClick={handleDeleteAccount}
                    >
                      {busyAction === 'delete-account' ? 'Deleting…' : 'Permanently delete'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </form>
        </div>
      )}

      {/* Explore Member & Work Modal */}
      {exploredMember && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="explore-member-title">
          <div className="modal-card modal-card-wide">
            <div className="modal-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <MemberAvatar
                  initials={exploredMember.initials}
                  tone={exploredMember.color}
                  size="avatar-lg"
                  avatarId={exploredMember.avatarId}
                  avatarUrl={exploredMember.avatarUrl}
                />
                <div>
                  <span className="eyebrow"><span className="eyebrow-line" /> {exploredMember.clubTitle.toUpperCase()}</span>
                  <h3 id="explore-member-title">{exploredMember.name}{exploredMember.userId === data.user.id ? ' (You)' : ''}</h3>
                  <p className="modal-copy" style={{ marginTop: '2px' }}>{exploredMember.dept} · {exploredMember.batch}</p>
                </div>
              </div>
              <button type="button" className="icon-button" aria-label="Close" onClick={() => setExploreMemberId(null)}><X size={18} /></button>
            </div>

            <div className="modal-body">
              {exploredMember.bio ? (
                <p className="modal-copy">{exploredMember.bio}</p>
              ) : (
                <p className="modal-copy">Club builder exploring AWS cloud experiments and community projects.</p>
              )}

              <div className="explore-stats-bar">
                {exploredMember.role !== 'admin' && (
                  <div><strong>{exploredMember.points.toLocaleString()}</strong><span>Points</span></div>
                )}
                <div><strong>{exploredMember.followerCount ?? 0}</strong><span>Followers</span></div>
                <div><strong>{exploredMember.followingCount ?? 0}</strong><span>Following</span></div>
                <div><strong>{exploredMemberProjects.length}</strong><span>Projects</span></div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                {exploredMember.userId !== data.user.id && (
                  <>
                    <button
                      type="button"
                      className={exploredMember.isFollowing ? 'outline-button follow-active' : 'primary-button'}
                      disabled={busyAction === `follow-${exploredMember.userId}`}
                      onClick={() => handleToggleFollow(exploredMember)}
                    >
                      {exploredMember.isFollowing
                        ? <><UserCheck size={14} /> Following</>
                        : exploredMember.followsYou
                          ? <><UserPlus size={14} /> Follow back</>
                          : <><UserPlus size={14} /> Follow builder</>}
                    </button>
                    <button
                      type="button"
                      className="outline-button"
                      onClick={() => openChatWithMember(exploredMember.userId)}
                    >
                      <MessageSquare size={14} /> Message
                    </button>
                  </>
                )}
                {exploredMember.githubUrl ? (
                  <a className="outline-button" href={exploredMember.githubUrl} target="_blank" rel="noopener noreferrer">
                    GitHub <ExternalLink size={12} />
                  </a>
                ) : exploredMember.userId === data.user.id ? (
                  <button
                    type="button"
                    className="outline-button outline-button-muted"
                    style={{ cursor: 'pointer' }}
                    onClick={() => {
                      setExploreMemberId(null)
                      openProfileModal(false)
                    }}
                  >
                    + Add GitHub
                  </button>
                ) : (
                  <span className="outline-button outline-button-muted" title="Member hasn't added their GitHub link yet">
                    GitHub · Not added
                  </span>
                )}
                {exploredMember.linkedinUrl ? (
                  <a className="outline-button" href={exploredMember.linkedinUrl} target="_blank" rel="noopener noreferrer">
                    LinkedIn <ExternalLink size={12} />
                  </a>
                ) : exploredMember.userId === data.user.id ? (
                  <button
                    type="button"
                    className="outline-button outline-button-muted"
                    style={{ cursor: 'pointer' }}
                    onClick={() => {
                      setExploreMemberId(null)
                      openProfileModal(false)
                    }}
                  >
                    + Add LinkedIn
                  </button>
                ) : (
                  <span className="outline-button outline-button-muted" title="Member hasn't added their LinkedIn link yet">
                    LinkedIn · Not added
                  </span>
                )}
                {exploredMember.awsBuilderUrl ? (
                  <a className="outline-button" href={exploredMember.awsBuilderUrl} target="_blank" rel="noopener noreferrer">
                    AWS Builder Center <ExternalLink size={12} />
                  </a>
                ) : exploredMember.userId === data.user.id ? (
                  <button
                    type="button"
                    className="outline-button outline-button-muted"
                    style={{ cursor: 'pointer' }}
                    onClick={() => {
                      setExploreMemberId(null)
                      openProfileModal(false)
                    }}
                  >
                    + Add AWS Builder Center
                  </button>
                ) : (
                  <span className="outline-button outline-button-muted" title="Member hasn't added their AWS Builder Center link yet">
                    AWS Builder Center · Not added
                  </span>
                )}
              </div>

              <div className="explore-work-section">
                <h4>Shared Projects &amp; Work ({exploredMemberProjects.length})</h4>
                {exploredMemberProjects.length ? (
                  <div className="explore-project-list">
                    {exploredMemberProjects.map((proj) => (
                      <article className="explore-project-item" key={proj.id}>
                        <div className="explore-project-head">
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                            <strong>{proj.title}</strong>
                            <span className="collab-role-badge">
                              {proj.authorId === exploredMember.userId ? 'Author' : 'Team member'}
                            </span>
                          </div>
                          <div className="project-tags">
                            {proj.tags.slice(0, 3).map((t) => <span key={t}>{t}</span>)}
                          </div>
                        </div>
                        <p>{proj.summary}</p>
                        {(proj.authorId !== exploredMember.userId || proj.collaborators.length > 0) && (
                          <small className="explore-team-line">
                            Built with: {[proj.authorName, ...proj.collaborators.map((c) => c.name)].join(', ')}
                          </small>
                        )}
                        <div className="explore-project-links">
                          <button type="button" className={`outline-button ${proj.likedByMe ? 'like-active' : ''}`} onClick={() => handleLikeProject(proj)}>
                            <Heart size={12} /> {proj.likeCount}
                          </button>
                          {proj.repoUrl && <a className="outline-button" href={proj.repoUrl} target="_blank" rel="noopener noreferrer">GitHub <ExternalLink size={11} /></a>}
                          {proj.demoUrl && <a className="outline-button" href={proj.demoUrl} target="_blank" rel="noopener noreferrer">Deployment <ExternalLink size={11} /></a>}
                          {proj.pptFile && <a className="outline-button" href={`/api/projects/file/${encodeURIComponent(proj.pptFile)}`} target="_blank" rel="noopener noreferrer"><Paperclip size={11} /> PPT</a>}
                          {proj.pptUrl && <a className="outline-button" href={proj.pptUrl} target="_blank" rel="noopener noreferrer">Slides <ExternalLink size={11} /></a>}
                          {proj.docFile && <a className="outline-button" href={`/api/projects/file/${encodeURIComponent(proj.docFile)}`} target="_blank" rel="noopener noreferrer"><Paperclip size={11} /> Document</a>}
                          {proj.docUrl && <a className="outline-button" href={proj.docUrl} target="_blank" rel="noopener noreferrer">Doc Link <ExternalLink size={11} /></a>}
                        </div>
                      </article>
                    ))}
                  </div>
                ) : (
                  <p className="modal-copy">No projects published by {exploredMember.name} yet.</p>
                )}
              </div>
            </div>
            <div className="modal-actions">
              <button type="button" className="primary-button" onClick={() => setExploreMemberId(null)}>Done</button>
            </div>
          </div>
        </div>
      )}

      {/* Project Members Modal */}
      {manageTeamProject && (() => {
        const canEditTeam = manageTeamProject.authorId === data.user.id || isAdmin
        const activeIds = canEditTeam ? manageTeamIds : manageTeamProject.collaborators.map((c) => c.userId)
        const involvedParticipants = activeIds
          .map((id) => data.members.find((m) => m.userId === id))
          .filter((m): m is LeaderboardEntry => Boolean(m))
        return (
          <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="manage-team-title">
            <form className="modal-card" onSubmit={handleSaveProjectTeam}>
              <div className="modal-header">
                <div>
                  <span className="eyebrow"><span className="eyebrow-line" /> PROJECT MEMBERS</span>
                  <h3 id="manage-team-title">Members on {manageTeamProject.title}</h3>
                </div>
                <button type="button" className="icon-button" aria-label="Close" onClick={() => setManageTeamProject(null)}><X size={18} /></button>
              </div>
              <div className="modal-body">
                <div className="explore-work-section">
                  <h4>People involved ({1 + involvedParticipants.length})</h4>
                  <div className="project-members-list">
                    <div className="project-member-row">
                      <button
                        type="button"
                        className="project-member-link"
                        onClick={() => {
                          const authorId = manageTeamProject.authorId
                          setManageTeamProject(null)
                          setExploreMemberId(authorId)
                        }}
                      >
                        <MemberAvatar
                          initials={manageTeamProject.authorInitials}
                          tone={manageTeamProject.authorColor}
                          size="avatar-sm"
                          avatarId={manageTeamProject.authorAvatarId}
                          avatarUrl={manageTeamProject.authorAvatarUrl}
                        />
                        <span>
                          <strong>{manageTeamProject.authorName}</strong>
                          <small>{manageTeamProject.authorDept} · {manageTeamProject.authorBatch}</small>
                        </span>
                      </button>
                      <span className="collab-role-badge">Author</span>
                    </div>

                    {involvedParticipants.map((member) => (
                      <div className="project-member-row" key={member.userId}>
                        <button
                          type="button"
                          className="project-member-link"
                          onClick={() => {
                            const uid = member.userId
                            setManageTeamProject(null)
                            setExploreMemberId(uid)
                          }}
                        >
                          <MemberAvatar
                            initials={member.initials}
                            tone={member.color}
                            size="avatar-sm"
                            avatarId={member.avatarId}
                            avatarUrl={member.avatarUrl}
                          />
                          <span>
                            <strong>{member.name}</strong>
                            <small>{member.dept} · {member.batch}</small>
                          </span>
                        </button>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                          <span className="member-role-pill">Member</span>
                          {canEditTeam && (
                            <button
                              type="button"
                              className="icon-button"
                              aria-label={`Remove ${member.name}`}
                              onClick={() => setManageTeamIds((prev) => prev.filter((id) => id !== member.userId))}
                            >
                              <X size={14} />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {canEditTeam && (
                  <div className="modal-field" style={{ marginTop: '4px' }}>
                    <label htmlFor="manage-team-filter">Add other people to this project</label>
                    {data.members.filter((m) => m.userId !== manageTeamProject.authorId).length > 0 ? (
                      <div className="teammate-picker-box">
                        <input
                          id="manage-team-filter"
                          type="text"
                          placeholder="Search people to add..."
                          value={manageTeamQuery}
                          onChange={(e) => setManageTeamQuery(e.target.value)}
                        />
                        <div className="teammate-picker-list">
                          {data.members
                            .filter((m) => m.userId !== manageTeamProject.authorId)
                            .filter((m) =>
                              !manageTeamQuery.trim()
                                ? true
                                : `${m.name} ${m.dept} ${m.batch}`.toLowerCase().includes(manageTeamQuery.toLowerCase()),
                            )
                            .map((m) => {
                              const checked = manageTeamIds.includes(m.userId)
                              return (
                                <label key={m.userId} className={`teammate-picker-row ${checked ? 'teammate-picker-selected' : ''}`}>
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={(e) => {
                                      if (e.target.checked) {
                                        setManageTeamIds((prev) => [...prev, m.userId])
                                      } else {
                                        setManageTeamIds((prev) => prev.filter((id) => id !== m.userId))
                                      }
                                    }}
                                  />
                                  <MemberAvatar
                                    initials={m.initials}
                                    tone={m.color}
                                    size="avatar-sm"
                                    avatarId={m.avatarId}
                                    avatarUrl={m.avatarUrl}
                                  />
                                  <span className="teammate-picker-meta">
                                    <strong>{m.name}</strong>
                                    <small>{m.dept} · {m.batch}</small>
                                  </span>
                                </label>
                              )
                            })}
                        </div>
                      </div>
                    ) : (
                      <p className="modal-copy">No other registered members available to add yet.</p>
                    )}
                  </div>
                )}
              </div>
              <div className="modal-actions">
                <button type="button" className="outline-button" onClick={() => setManageTeamProject(null)}>
                  {canEditTeam ? 'Cancel' : 'Close'}
                </button>
                {canEditTeam && (
                  <button type="submit" className="primary-button" disabled={busyAction === `team-${manageTeamProject.id}`}>
                    Save members
                  </button>
                )}
              </div>
            </form>
          </div>
        )
      })()}

      {/* Community Guide Modal */}
      {guideOpen && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="guide-modal-title">
          <div className="modal-card">
            <div className="modal-header">
              <div>
                <span className="eyebrow"><span className="eyebrow-line" /> BUILDERS GUIDE</span>
                <h3 id="guide-modal-title">How AWS Builders Club works</h3>
              </div>
              <button type="button" className="icon-button" onClick={() => setGuideOpen(false)}><X size={18} /></button>
            </div>
            <div className="modal-body">
              <p className="modal-copy">Earn community points by learning consistently, attending workshops, and sharing what you build:</p>
              <ul className="modal-list">
                <li><Sparkles size={13} /> Complete weekly cloud & coding challenges (+50 to +100 pts)</li>
                <li><CalendarDays size={13} /> RSVP and join workshops & meetups (+25 pts per event)</li>
                <li><FolderKanban size={13} /> Share a project with the community (+100 pts)</li>
              </ul>
              <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', marginTop: '8px' }}>
                <a className="outline-button" href="https://chat.whatsapp.com/IOserFk7IEFHQY3mzi1UQT" target="_blank" rel="noopener noreferrer">
                  WhatsApp community <ExternalLink size={12} />
                </a>
                <a className="outline-button" href="https://www.instagram.com/aws_builders_club/" target="_blank" rel="noopener noreferrer">
                  Instagram <ExternalLink size={12} />
                </a>
              </div>
            </div>
            <div className="modal-actions">
              <button type="button" className="primary-button" onClick={() => setGuideOpen(false)}>Got it</button>
            </div>
          </div>
        </div>
      )}

      {notice && (
        <div className={`toast-message ${noticeTone === 'error' ? 'toast-error' : ''}`} role="status">
          {noticeTone === 'error' ? <CircleHelp size={16} /> : <Check size={16} />}
          {notice}
          <button type="button" onClick={() => setNotice('')} aria-label="Dismiss message"><X size={15} /></button>
        </div>
      )}
    </main>
  )
}
