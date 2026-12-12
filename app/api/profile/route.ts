import { NextResponse } from 'next/server'
import { z } from 'zod'
import { auth, SESSION_COOKIE_NAME } from '@/lib/auth/server'
import { getDb } from '@/lib/db'
import { AVATAR_PRESETS } from '@/lib/portal-types'

const avatarIds = AVATAR_PRESETS.map((p) => p.id) as [string, ...string[]]

const profileSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters.').max(80),
  department: z.string().trim().min(2).max(60),
  batch: z.string().trim().min(2).max(30),
  bio: z.string().trim().max(260),
  githubUrl: z.string().trim().max(200),
  linkedinUrl: z.string().trim().max(240).optional().default(''),
  awsBuilderUrl: z.string().trim().max(240).optional().default(''),
  avatarColor: z.enum(['avatar-orange', 'avatar-blue', 'avatar-green', 'avatar-violet', 'avatar-slate']),
  avatarId: z.enum(avatarIds).optional().default('cloud-architect'),
  avatarUrl: z.string().trim().max(300).optional().default(''),
})

function normalizeOptionalUrl(raw: string, label: string): { value: string; error: string | null } {
  const trimmed = raw.trim()
  if (!trimmed) return { value: '', error: null }
  const normalized = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`
  try {
    const u = new URL(normalized)
    if (!u.hostname.includes('.') && u.hostname !== 'localhost') {
      return { value: '', error: `${label} must be a valid website URL (e.g. https://...).` }
    }
    return { value: normalized, error: null }
  } catch {
    return { value: '', error: `${label} must be a valid website URL (e.g. https://...).` }
  }
}

export async function PATCH(request: Request) {
  const { data: session } = await auth.getSession()
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json().catch(() => ({}))
  const parsed = profileSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || 'Invalid profile settings.' }, { status: 400 })
  }

  const avatarCheck = normalizeOptionalUrl(parsed.data.avatarUrl, 'Custom avatar URL')
  if (avatarCheck.error) return NextResponse.json({ error: avatarCheck.error }, { status: 400 })
  const linkedinCheck = normalizeOptionalUrl(parsed.data.linkedinUrl, 'LinkedIn URL')
  if (linkedinCheck.error) return NextResponse.json({ error: linkedinCheck.error }, { status: 400 })
  const awsBuilderCheck = normalizeOptionalUrl(parsed.data.awsBuilderUrl, 'AWS Builder Center URL')
  if (awsBuilderCheck.error) return NextResponse.json({ error: awsBuilderCheck.error }, { status: 400 })
  const githubCheck = normalizeOptionalUrl(parsed.data.githubUrl, 'GitHub URL')
  if (githubCheck.error) return NextResponse.json({ error: githubCheck.error }, { status: 400 })

  const db = await getDb()
  await db.run(
    `UPDATE users
     SET name = ?, department = ?, batch = ?, bio = ?, github_url = ?, linkedin_url = ?, aws_builder_url = ?, avatar_color = ?, avatar_id = ?, avatar_url = ?
     WHERE id = ?`,
    parsed.data.name,
    parsed.data.department,
    parsed.data.batch,
    parsed.data.bio,
    githubCheck.value,
    linkedinCheck.value,
    awsBuilderCheck.value,
    parsed.data.avatarColor,
    parsed.data.avatarId,
    avatarCheck.value,
    session.user.id,
  )

  return NextResponse.json({ ok: true })
}

export async function DELETE() {
  const { data: session } = await auth.getSession()
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const db = await getDb()
  const result = await db.run('DELETE FROM users WHERE id = ?', session.user.id)
  if (result.changes === 0) {
    return NextResponse.json({ error: 'Account not found.' }, { status: 404 })
  }

  const response = NextResponse.json({ ok: true })
  response.cookies.set(SESSION_COOKIE_NAME, '', {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
  })
  return response
}
