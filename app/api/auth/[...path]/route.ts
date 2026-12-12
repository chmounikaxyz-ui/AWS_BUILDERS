import { randomBytes, randomUUID } from 'node:crypto'
import { NextResponse } from 'next/server'
import { z } from 'zod'
import {
  auth,
  ensureClubUser,
  isNeonAuthConfigured,
  normalizeClubTitle,
  SESSION_COOKIE_NAME,
  signSessionToken,
} from '@/lib/auth/server'
import { getDb, hashPassword, verifyPassword } from '@/lib/db'
import { verifyFirebaseIdToken } from '@/lib/firebase/verify'
import { CLUB_LEAD_TITLES, type ClubTitle, type UserRole } from '@/lib/portal-types'

type RouteContext = {
  params: Promise<{ path: string[] }>
}

const DEFAULT_ADMIN_INVITE_CODE = 'AWS_BUILDERS'

function getExpectedAdminCode(): string {
  return (process.env.ADMIN_INVITE_CODE || DEFAULT_ADMIN_INVITE_CODE).trim()
}

const signUpSchema = z.object({
  name: z.string().trim().min(2, 'Please enter your full name (at least 2 characters).').max(80),
  email: z.string().trim().email('Please enter a valid email address.').max(254),
  password: z.string().min(8, 'Password must be at least 8 characters.').max(128),
  department: z.string().trim().min(2).max(60).optional(),
  batch: z.string().trim().min(2).max(30).optional(),
  accountType: z.enum(['member', 'admin']).optional().default('member'),
  clubTitle: z.enum(CLUB_LEAD_TITLES).optional(),
  adminCode: z.string().trim().optional(),
})

const signInSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address.').max(254),
  password: z.string().min(1, 'Please enter your password.').max(128),
  loginAs: z.enum(['member', 'admin']).optional().default('member'),
  clubTitle: z.string().trim().optional(),
})

const firebaseSessionSchema = z.object({
  idToken: z.string().min(20),
  name: z.string().trim().max(80).optional(),
  department: z.string().trim().max(60).optional(),
  batch: z.string().trim().max(30).optional(),
  mode: z.enum(['sign-in', 'sign-up']).optional().default('sign-in'),
  accountType: z.enum(['member', 'admin']).optional().default('member'),
  clubTitle: z.string().trim().optional(),
  adminCode: z.string().trim().optional(),
})

const resetRequestSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address.').max(254),
  redirectTo: z.string().optional(),
})

const resetPasswordSchema = z.object({
  token: z.string().min(10, 'Invalid reset token.'),
  newPassword: z.string().min(8, 'Password must be at least 8 characters.').max(128),
})

async function attachSessionCookie(request: Request, response: NextResponse, userId: string) {
  const token = await signSessionToken(userId)
  const isHttps =
    request.headers.get('x-forwarded-proto') === 'https' ||
    request.url.startsWith('https://')

  response.cookies.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    secure: isHttps,
    maxAge: 60 * 60 * 24 * 14,
  })
}

async function handleLocalGet(subpath: string) {
  if (subpath === 'get-session') {
    const { data } = await auth.getSession()
    return NextResponse.json(data)
  }
  return NextResponse.json({ error: 'Not found' }, { status: 404 })
}

async function handleLocalPost(request: Request, subpath: string) {
  const db = await getDb()
  const body = await request.json().catch(() => ({}))

  if (subpath === 'firebase-session') {
    const parsed = firebaseSessionSchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json({ message: 'Invalid Firebase authentication payload.' }, { status: 400 })
    }
    try {
      const claims = await verifyFirebaseIdToken(parsed.data.idToken)
      const existing = await db.get<{ id: string; role: string; club_title: string }>(
        'SELECT id, role, club_title FROM users WHERE lower(email) = ?',
        claims.email,
      )

      let role: UserRole = 'member'
      let clubTitle: ClubTitle = 'Member'

      if (!existing && parsed.data.accountType === 'admin') {
        if (!parsed.data.adminCode || parsed.data.adminCode !== getExpectedAdminCode()) {
          return NextResponse.json({ message: 'Invalid Admin Leadership passcode.' }, { status: 403 })
        }
        role = 'admin'
        clubTitle = normalizeClubTitle(parsed.data.clubTitle, 'admin')
      }

      const clubUser = await ensureClubUser({
        id: `fb-${claims.uid}`,
        email: claims.email,
        name: parsed.data.name || claims.name,
        department: parsed.data.department,
        batch: parsed.data.batch,
        role,
        clubTitle,
      })

      if (parsed.data.mode === 'sign-in' && parsed.data.accountType === 'admin') {
        if (clubUser.role !== 'admin') {
          return NextResponse.json({
            message: 'This account is registered as a Member, not an Admin Lead. Switch to the Member tab to sign in.',
          }, { status: 403 })
        }
        if (parsed.data.clubTitle && parsed.data.clubTitle !== 'Any' && clubUser.clubTitle !== parsed.data.clubTitle) {
          return NextResponse.json({
            message: `This admin account is assigned to ${clubUser.clubTitle}, not ${parsed.data.clubTitle}.`,
          }, { status: 403 })
        }
      }

      const response = NextResponse.json({
        user: {
          id: clubUser.id,
          email: clubUser.email,
          name: clubUser.name,
          role: clubUser.role,
          clubTitle: clubUser.clubTitle,
        },
      })
      await attachSessionCookie(request, response, clubUser.id)
      return response
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Firebase token verification failed.'
      return NextResponse.json({ message: msg }, { status: 401 })
    }
  }

  if (subpath === 'sign-up/email') {
    const parsed = signUpSchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json({ message: parsed.error.issues[0]?.message || 'Invalid registration details.' }, { status: 400 })
    }
    const email = parsed.data.email.toLowerCase()
    const existing = await db.get('SELECT id FROM users WHERE lower(email) = ?', email)
    if (existing) {
      return NextResponse.json({ message: 'An account with this email already exists. Try signing in instead.' }, { status: 409 })
    }

    let role: UserRole = 'member'
    let clubTitle: ClubTitle = 'Member'

    if (parsed.data.accountType === 'admin') {
      if (!parsed.data.clubTitle) {
        return NextResponse.json({ message: 'Please select your leadership role.' }, { status: 400 })
      }
      if (!parsed.data.adminCode || parsed.data.adminCode !== getExpectedAdminCode()) {
        return NextResponse.json({
          message: 'Invalid Admin Leadership passcode. Verify your club invite code and try again.',
        }, { status: 403 })
      }
      role = 'admin'
      clubTitle = parsed.data.clubTitle
    } else if (process.env.ADMIN_EMAIL && process.env.ADMIN_EMAIL.toLowerCase() === email) {
      role = 'admin'
      clubTitle = 'President'
    }

    const userId = `usr-${randomUUID()}`
    const now = new Date().toISOString()
    const totalRow = await db.get<{ c: number | string }>('SELECT COUNT(*) AS c FROM users')
    const totalUsers = Number(totalRow?.c ?? 0)
    const palette = ['avatar-orange', 'avatar-blue', 'avatar-green', 'avatar-violet']
    const color = palette[totalUsers % palette.length]
    const department = parsed.data.department || 'Computer Science'
    const batch = parsed.data.batch || 'Batch 2026'

    await db.run(
      `INSERT INTO users (id, email, name, password_hash, role, club_title, department, batch, bio, github_url, linkedin_url, aws_builder_url, avatar_color, avatar_id, avatar_url, streak_weeks, active_days, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, '', '', '', '', ?, 'cloud-architect', '', 0, '[]', ?)`,
      userId,
      email,
      parsed.data.name,
      hashPassword(parsed.data.password),
      role,
      clubTitle,
      department,
      batch,
      color,
      now,
    )

    const response = NextResponse.json({
      user: { id: userId, email, name: parsed.data.name, role, clubTitle },
    })
    await attachSessionCookie(request, response, userId)
    return response
  }

  if (subpath === 'sign-in/email') {
    const parsed = signInSchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json({ message: parsed.error.issues[0]?.message || 'Invalid credentials.' }, { status: 400 })
    }
    const email = parsed.data.email.toLowerCase()
    const user = await db.get<{
      id: string
      email: string
      name: string
      password_hash: string
      role: string
      club_title: string
    }>('SELECT id, email, name, password_hash, role, club_title FROM users WHERE lower(email) = ?', email)

    if (!user || !verifyPassword(parsed.data.password, user.password_hash)) {
      return NextResponse.json({ message: 'Incorrect email or password. Please check your details and try again.' }, { status: 401 })
    }

    const role: UserRole = user.role === 'admin' ? 'admin' : 'member'
    const clubTitle = normalizeClubTitle(user.club_title, role)

    if (parsed.data.loginAs === 'admin') {
      if (role !== 'admin') {
        return NextResponse.json({
          message: 'This account is a Member account, not an Admin Lead. Switch to the Member tab to sign in.',
        }, { status: 403 })
      }
      if (parsed.data.clubTitle && parsed.data.clubTitle !== 'Any' && clubTitle !== parsed.data.clubTitle) {
        return NextResponse.json({
          message: `This admin account is registered as ${clubTitle}, not ${parsed.data.clubTitle}.`,
        }, { status: 403 })
      }
    }

    const response = NextResponse.json({
      user: { id: user.id, email: user.email, name: user.name, role, clubTitle },
    })
    await attachSessionCookie(request, response, user.id)
    return response
  }

  if (subpath === 'sign-out') {
    const response = NextResponse.json({ success: true })
    response.cookies.set(SESSION_COOKIE_NAME, '', {
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      maxAge: 0,
    })
    return response
  }

  if (subpath === 'request-password-reset' || subpath === 'forget-password') {
    const parsed = resetRequestSchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json({ message: 'Please enter a valid email address.' }, { status: 400 })
    }
    const email = parsed.data.email.toLowerCase()
    const user = await db.get<{ id: string }>('SELECT id FROM users WHERE lower(email) = ?', email)

    let previewResetUrl: string | undefined
    if (user) {
      const token = randomBytes(24).toString('hex')
      const expiresAt = Date.now() + 1000 * 60 * 30
      await db.run(
        'INSERT INTO password_reset_tokens (token, user_id, expires_at, used) VALUES (?, ?, ?, 0)',
        token,
        user.id,
        expiresAt,
      )
      const base = parsed.data.redirectTo || '/reset-password'
      const sep = base.includes('?') ? '&' : '?'
      previewResetUrl = `${base}${sep}token=${token}`
    }

    return NextResponse.json({ status: true, previewResetUrl })
  }

  if (subpath === 'reset-password') {
    const parsed = resetPasswordSchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json({ message: parsed.error.issues[0]?.message || 'Invalid password reset request.' }, { status: 400 })
    }
    const record = await db.get<{
      token: string
      user_id: string
      expires_at: number | string
      used: number | string
    }>('SELECT token, user_id, expires_at, used FROM password_reset_tokens WHERE token = ?', parsed.data.token)

    if (!record || Number(record.used) === 1 || Number(record.expires_at) < Date.now()) {
      return NextResponse.json({ message: 'This reset link is invalid or has expired. Please request a new one.' }, { status: 400 })
    }

    await db.run('UPDATE users SET password_hash = ? WHERE id = ?', hashPassword(parsed.data.newPassword), record.user_id)
    await db.run('UPDATE password_reset_tokens SET used = 1 WHERE token = ?', record.token)

    return NextResponse.json({ status: true })
  }

  return NextResponse.json({ error: 'Not found' }, { status: 404 })
}

export async function GET(request: Request, context: RouteContext) {
  const neon = auth.neonHandler()
  if (neon && isNeonAuthConfigured()) return neon.GET(request, context)
  const { path: segments } = await context.params
  return handleLocalGet(segments.join('/'))
}

export async function POST(request: Request, context: RouteContext) {
  const neon = auth.neonHandler()
  if (neon && isNeonAuthConfigured()) return neon.POST(request, context)
  const { path: segments } = await context.params
  return handleLocalPost(request, segments.join('/'))
}

export async function PUT(request: Request, context: RouteContext) {
  const neon = auth.neonHandler()
  if (neon && isNeonAuthConfigured()) return neon.PUT(request, context)
  return NextResponse.json({ error: 'Method not allowed' }, { status: 405 })
}

export async function DELETE(request: Request, context: RouteContext) {
  const neon = auth.neonHandler()
  if (neon && isNeonAuthConfigured()) return neon.DELETE(request, context)
  return NextResponse.json({ error: 'Method not allowed' }, { status: 405 })
}

export async function PATCH(request: Request, context: RouteContext) {
  const neon = auth.neonHandler()
  if (neon && isNeonAuthConfigured()) return neon.PATCH(request, context)
  return NextResponse.json({ error: 'Method not allowed' }, { status: 405 })
}
