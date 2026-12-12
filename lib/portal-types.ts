export type UserRole = 'member' | 'admin'

export const CLUB_LEAD_TITLES = [
  'President',
  'Vice President',
  'Technical Lead',
  'Event & Community Lead',
  'Media Lead',
] as const

export type ClubLeadTitle = (typeof CLUB_LEAD_TITLES)[number]
export type ClubTitle = 'Member' | ClubLeadTitle

export const SUBMISSION_REVIEW_TITLES: readonly ClubLeadTitle[] = [
  'President',
  'Vice President',
  'Technical Lead',
]

export function canReviewSubmissions(role: UserRole, clubTitle: ClubTitle): boolean {
  return role === 'admin' && (SUBMISSION_REVIEW_TITLES as readonly string[]).includes(clubTitle)
}

export type ActivityStatus = 'Open' | 'In progress' | 'Submitted' | 'Completed' | 'Needs revision'

export type ActivitySubmissionMode = 'review' | 'self'

export type LeaderboardPeriod = 'This week' | 'This month' | 'All time'

export const AVATAR_PRESETS = [
  { id: 'cloud-architect', label: 'Cloud Builder' },
  { id: 'terminal-coder', label: 'Code Ninja' },
  { id: 'rocket-founder', label: 'Launch Lead' },
  { id: 'bot-assistant', label: 'Cloud Bot' },
  { id: 'shield-guardian', label: 'Security Pro' },
  { id: 'planet-explorer', label: 'Orbit Explorer' },
  { id: 'spark-designer', label: 'System Crafter' },
  { id: 'initials', label: 'Initials' },
] as const

export type AvatarPresetId = (typeof AVATAR_PRESETS)[number]['id']

export interface ClubUserProfile {
  id: string
  email: string
  name: string
  role: UserRole
  clubTitle: ClubTitle
  department: string
  batch: string
  bio: string
  githubUrl: string
  linkedinUrl: string
  awsBuilderUrl: string
  avatarColor: string
  avatarId: AvatarPresetId
  avatarUrl: string
  streakWeeks: number
  activeDays: string[]
  createdAt: string
}

export interface ClubChallenge {
  id: string
  category: string
  title: string
  detail: string
  dueLabel: string
  points: number
  iconName: 'cloud' | 'book' | 'code' | 'award' | 'sparkles'
  tone: 'tone-orange' | 'tone-blue' | 'tone-green'
  submissionMode: ActivitySubmissionMode
  status: ActivityStatus
  submissionNote: string
  submissionUrl: string
  submissionFile: string
  submissionFileName: string
  reviewFeedback: string
  completedAt: string | null
}

export interface ActivitySubmissionItem {
  userId: string
  userName: string
  userEmail: string
  userDept: string
  userInitials: string
  userColor: string
  userAvatarId: AvatarPresetId
  userAvatarUrl: string
  activityId: string
  activityTitle: string
  activityPoints: number
  pointsAwarded: number
  status: ActivityStatus
  submissionNote: string
  submissionUrl: string
  submissionFile: string
  submissionFileName: string
  reviewFeedback: string
  reviewedByName: string
  reviewedAt: string | null
  updatedAt: string
}

export interface PortalEventItem {
  slug: string
  title: string
  eventType: 'Workshop' | 'Meetup' | 'Community'
  date: string
  timezone: string
  location: string
  registrationUrl?: string
  description?: string
  rsvpCount: number
  isGoing: boolean
}

export interface ProjectCollaboratorSummary {
  userId: string
  name: string
  initials: string
  color: string
  avatarId: AvatarPresetId
  avatarUrl: string
  roleWanted: string
}

export interface ClubProject {
  id: string
  authorId: string
  authorName: string
  authorDept: string
  authorBatch: string
  authorInitials: string
  authorColor: string
  authorAvatarId: AvatarPresetId
  authorAvatarUrl: string
  title: string
  summary: string
  tags: string[]
  repoUrl: string
  demoUrl: string
  pptUrl: string
  docUrl: string
  pptFile: string
  pptFileName: string
  docFile: string
  docFileName: string
  collaborators: ProjectCollaboratorSummary[]
  featured: boolean
  likeCount: number
  likedByMe: boolean
  createdAt: string
}

export interface LeaderboardEntry {
  userId: string
  name: string
  dept: string
  batch: string
  initials: string
  color: string
  avatarId: AvatarPresetId
  avatarUrl: string
  role: UserRole
  clubTitle: ClubTitle
  githubUrl?: string
  linkedinUrl?: string
  awsBuilderUrl?: string
  bio?: string
  followerCount?: number
  followingCount?: number
  isFollowing?: boolean
  followsYou?: boolean
  projectCount?: number
  points: number
  rank: number
  change: string
}

export interface ClubAnnouncement {
  id: string
  category: string
  title: string
  body: string
  authorName: string
  createdAt: string
}

export interface ClubSessionNote {
  id: string
  topic: string
  title: string
  sessionDate: string
  speaker: string
  notes: string
  youtubeUrl: string
  notesUrl: string
  notesFile: string
  notesFileName: string
  authorId: string
  authorName: string
  createdAt: string
}

export interface ClubNotification {
  id: string
  title: string
  message: string
  linkSection: string
  isRead: boolean
  createdAt: string
}

export interface DirectMessageItem {
  id: string
  senderId: string
  recipientId: string
  body: string
  isRead: boolean
  createdAt: string
}

export interface MonthlyParticipationPoint {
  label: string
  count: number
  heightPercent: number
}

export interface ClubAnalytics {
  totalMembers: number
  eventsHosted: number
  projectsShared: number
  activityCompletionRate: number
  totalRsvps: number
  monthlyParticipation: MonthlyParticipationPoint[]
}

export interface PortalDataPayload {
  user: ClubUserProfile
  period: LeaderboardPeriod
  metrics: {
    totalPoints: number
    periodPoints: number
    attendanceRate: number
    attendedEvents: number
    totalEvents: number
    completedActivities: number
    totalActivities: number
    leaderboardRank: number
    totalRankedMembers: number
  }
  activities: ClubChallenge[]
  submissions: ActivitySubmissionItem[]
  events: PortalEventItem[]
  projects: ClubProject[]
  leaderboard: LeaderboardEntry[]
  members: LeaderboardEntry[]
  announcements: ClubAnnouncement[]
  sessions: ClubSessionNote[]
  messages: DirectMessageItem[]
  notifications: ClubNotification[]
  analytics: ClubAnalytics
}
