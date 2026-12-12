import { createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { cookies } from 'next/headers'
import { createNeonAuth } from '@neon/auth/next/server'
import { getDb, hashPassword } from '@/lib/db'
import {
  AVATAR_PRESETS,
  CLUB_LEAD_TITLES,
  type AvatarPresetId,
  type ClubTitle,
  type ClubUserProfile,
  type UserRole,
} from '@/lib/portal-types'

export const SESSION_COOKIE_NAME = 'builders_club_auth'
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 14 // 14 days

type GlobalWithSecret = typeof globalThis & {
  __buildersClubAuthSecret?: string
}

export function isNeonAuthConfigured(): boolean {
  return Boolean(
    process.env.NEON_AUTH_BASE_URL &&
    process.env.NEON_AUTH_COOKIE_SECRET &&
    process.env.NEON_AUTH_COOKIE_SECRET.length >= 32,
  )
}

async function getLocalAuthSecret(): Promise<string> {
  const envSecret = (process.env.NEON_AUTH_COOKIE_SECRET || process.env.AUTH_SECRET || '').trim()
  if (envSecret.length >= 32) return envSecret

  const g = globalThis as GlobalWithSecret
  if (g.__buildersClubAuthSecret && g.__buildersClubAuthSecret.length >= 32) {
    return g.__buildersClubAuthSecret
  }

  const db = await getDb()
  const stored = await db.get<{ value: string }>(
    'SELECT value FROM app_settings WHERE key = ? LIMIT 1',
    'auth_cookie_secret',
  )
  if (stored?.value && stored.value.length >= 32) {
    g.__buildersClubAuthSecret = stored.value
    return stored.value
  }

  let secret = ''
  if (process.env.VERCEL !== '1' && db.dialect === 'sqlite') {
    const dataDir = path.join(process.cwd(), '.data')
    const secretPath = path.join(dataDir, '.auth-secret')
    if (existsSync(secretPath)) {
      const existing = readFileSync(secretPath, 'utf8').trim()
      if (existing.length >= 32) {
        secret = existing
      }
    }
    if (!secret) {
      mkdirSync(dataDir, { recursive: true })
      secret = randomBytes(32).toString('hex')
      writeFileSync(secretPath, secret, 'utf8')
    }
  } else {
    secret = randomBytes(32).toString('hex')
  }

  await db.run(
    `INSERT INTO app_settings (key, value, updated_at)
     VALUES (?, ?, ?)
     ON CONFLICT (key) DO NOTHING`,
    'auth_cookie_secret',
    secret,
    new Date().toISOString(),
  )

  const persisted = await db.get<{ value: string }>(
    'SELECT value FROM app_settings WHERE key = ? LIMIT 1',
    'auth_cookie_secret',
  )
  const resolved = persisted?.value && persisted.value.length >= 32 ? persisted.value : secret
  g.__buildersClubAuthSecret = resolved
  return resolved
}

export async function signSessionToken(userId: string): Promise<string> {
  const secret = await getLocalAuthSecret()
  const payload = Buffer.from(JSON.stringify({ uid: userId, exp: Date.now() + SESSION_TTL_MS }), 'utf8').toString('base64url')
  const sig = createHmac('sha256', secret).update(payload).digest('base64url')
  return `${payload}.${sig}`
}

export async function verifySessionToken(token: string | undefined): Promise<{ uid: string; exp: number } | null> {
  if (!token) return null
  const parts = token.split('.')
  if (parts.length !== 2) return null
  const [payload, sig] = parts
  if (!payload || !sig) return null

  const secret = await getLocalAuthSecret()
  const expectedSig = createHmac('sha256', secret).update(payload).digest('base64url')
  const a = Buffer.from(sig, 'utf8')
  const b = Buffer.from(expectedSig, 'utf8')
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null

  try {
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as { uid?: string; exp?: number }
    if (!decoded.uid || !decoded.exp || decoded.exp < Date.now()) return null
    return { uid: decoded.uid, exp: decoded.exp }
  } catch {
    return null
  }
}

export function normalizeAvatarId(raw: unknown): AvatarPresetId {
  const val = String(raw ?? '').trim()
  if (AVATAR_PRESETS.some((p) => p.id === val)) {
    return val as AvatarPresetId
  }
  return 'cloud-architect'
}

export function normalizeClubTitle(raw: unknown, role: UserRole): ClubTitle {
  const value = String(raw ?? '').trim()
  if ((CLUB_LEAD_TITLES as readonly string[]).includes(value)) {
    return value as ClubTitle
  }
  return role === 'admin' ? 'President' : 'Member'
}

export async function ensureClubUser(input: {
  id?: string
  email: string
  name?: string | null
  department?: string
  batch?: string
  role?: UserRole
  clubTitle?: ClubTitle
}): Promise<ClubUserProfile> {
  const db = await getDb()
  const normalizedEmail = input.email.trim().toLowerCase()
  const existing = await db.get<Record<string, unknown>>(
    'SELECT id, email, name, role, club_title, department, batch, bio, github_url, linkedin_url, aws_builder_url, avatar_color, avatar_id, avatar_url, streak_weeks, active_days, created_at FROM users WHERE lower(email) = ?',
    normalizedEmail,
  )

  if (existing) {
    return mapUserRow(existing)
  }

  const userId = input.id || `usr-${randomUUID()}`
  const name = (input.name || normalizedEmail.split('@')[0] || 'Builder').trim()
  const department = (input.department || 'Computer Science').trim()
  const batch = (input.batch || 'Batch 2026').trim()
  const isEnvAdmin = Boolean(process.env.ADMIN_EMAIL && process.env.ADMIN_EMAIL.toLowerCase() === normalizedEmail)
  const role: UserRole = input.role === 'admin' || isEnvAdmin ? 'admin' : 'member'
  const clubTitle = normalizeClubTitle(input.clubTitle, role)
  const palette = ['avatar-orange', 'avatar-blue', 'avatar-green', 'avatar-violet', 'avatar-slate']
  const color = palette[Math.floor(Math.random() * palette.length)]
  const now = new Date().toISOString()

  await db.run(
    `INSERT INTO users (id, email, name, password_hash, role, club_title, department, batch, bio, github_url, linkedin_url, aws_builder_url, avatar_color, avatar_id, avatar_url, streak_weeks, active_days, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, '', '', '', '', ?, 'cloud-architect', '', 0, '[]', ?)`,
    userId,
    normalizedEmail,
    name,
    hashPassword(randomBytes(24).toString('hex')),
    role,
    clubTitle,
    department,
    batch,
    color,
    now,
  )

  const created = await db.get<Record<string, unknown>>(
    'SELECT id, email, name, role, club_title, department, batch, bio, github_url, linkedin_url, aws_builder_url, avatar_color, avatar_id, avatar_url, streak_weeks, active_days, created_at FROM users WHERE id = ?',
    userId,
  )
  return mapUserRow(created!)
}

export function mapUserRow(row: Record<string, unknown>): ClubUserProfile {
  let activeDays: string[] = []
  try {
    const parsed = JSON.parse(String(row.active_days ?? '[]'))
    if (Array.isArray(parsed)) activeDays = parsed.map(String)
  } catch {
    activeDays = []
  }

  const role: UserRole = row.role === 'admin' ? 'admin' : 'member'
  return {
    id: String(row.id),
    email: String(row.email),
    name: String(row.name),
    role,
    clubTitle: normalizeClubTitle(row.club_title, role),
    department: String(row.department ?? 'Computer Science'),
    batch: String(row.batch ?? 'Batch 2026'),
    bio: String(row.bio ?? ''),
    githubUrl: String(row.github_url ?? ''),
    linkedinUrl: String(row.linkedin_url ?? ''),
    awsBuilderUrl: String(row.aws_builder_url ?? ''),
    avatarColor: String(row.avatar_color ?? 'avatar-orange'),
    avatarId: normalizeAvatarId(row.avatar_id),
    avatarUrl: String(row.avatar_url ?? ''),
    streakWeeks: Number(row.streak_weeks ?? 0),
    activeDays,
    createdAt: String(row.created_at ?? new Date().toISOString()),
  }
}

const neonAuth = isNeonAuthConfigured()
  ? createNeonAuth({
      baseUrl: process.env.NEON_AUTH_BASE_URL!,
      cookies: {
        secret: process.env.NEON_AUTH_COOKIE_SECRET!,
      },
    })
  : null

export type SessionPayload = {
  user: {
    id: string
    email: string
    name: string
    role: UserRole
    clubTitle: ClubTitle
  }
}

export const auth = {
  async getSession(): Promise<{ data: SessionPayload | null }> {
    if (neonAuth) {
      try {
        const result = await neonAuth.getSession()
        const neonUser = result?.data?.user
        if (!neonUser?.email) return { data: null }
        const clubUser = await ensureClubUser({
          id: neonUser.id,
          email: neonUser.email,
          name: neonUser.name,
        })
        return {
          data: {
            user: {
              id: clubUser.id,
              email: clubUser.email,
              name: clubUser.name,
              role: clubUser.role,
              clubTitle: clubUser.clubTitle,
            },
          },
        }
      } catch {
        return { data: null }
      }
    }

    const cookieStore = await cookies()
    const raw = cookieStore.get(SESSION_COOKIE_NAME)?.value
    const verified = await verifySessionToken(raw)
    if (!verified) return { data: null }

    const db = await getDb()
    const row = await db.get<{ id: string; email: string; name: string; role: string; club_title: string }>(
      'SELECT id, email, name, role, club_title FROM users WHERE id = ?',
      verified.uid,
    )

    if (!row) return { data: null }

    const role: UserRole = row.role === 'admin' ? 'admin' : 'member'
    return {
      data: {
        user: {
          id: row.id,
          email: row.email,
          name: row.name,
          role,
          clubTitle: normalizeClubTitle(row.club_title, role),
        },
      },
    }
  },

  neonHandler() {
    return neonAuth ? neonAuth.handler() : null
  },
}

export async function getCurrentClubUser(): Promise<ClubUserProfile | null> {
  const { data } = await auth.getSession()
  if (!data?.user) return null
  const db = await getDb()
  const row = await db.get<Record<string, unknown>>(
    'SELECT id, email, name, role, club_title, department, batch, bio, github_url, linkedin_url, aws_builder_url, avatar_color, avatar_id, avatar_url, streak_weeks, active_days, created_at FROM users WHERE id = ?',
    data.user.id,
  )
  return row ? mapUserRow(row) : null
}
