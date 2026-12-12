import { randomUUID } from 'node:crypto'
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { auth } from '@/lib/auth/server'
import { getDb } from '@/lib/db'

const sessionPayloadSchema = z.object({
  topic: z.enum(['WORKSHOP', 'HANDS-ON', 'STUDY JAM', 'TECH TALK', 'COMMUNITY']).optional().default('WORKSHOP'),
  title: z.string().trim().min(3, 'Session title must be at least 3 characters.').max(140),
  sessionDate: z.string().trim().max(40).optional().default(''),
  speaker: z.string().trim().max(80).optional().default(''),
  notes: z.string().trim().max(6000).optional().default(''),
  youtubeUrl: z.string().trim().max(500).optional().default(''),
  notesUrl: z.string().trim().max(500).optional().default(''),
  notesFile: z.string().trim().max(250).optional().default(''),
  notesFileName: z.string().trim().max(250).optional().default(''),
})

const patchSessionSchema = sessionPayloadSchema.extend({
  id: z.string().min(1),
})

function normalizeOptionalHttpUrl(val: string, label: string): { value: string; error: string | null } {
  const trimmed = val.trim()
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

export async function POST(request: Request) {
  const { data: session } = await auth.getSession()
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (session.user.role !== 'admin') return NextResponse.json({ error: 'Only club leads can post session notes.' }, { status: 403 })

  const body = await request.json().catch(() => ({}))
  const parsed = sessionPayloadSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || 'Invalid session details.' }, { status: 400 })
  }

  const ytCheck = normalizeOptionalHttpUrl(parsed.data.youtubeUrl, 'YouTube link')
  if (ytCheck.error) return NextResponse.json({ error: ytCheck.error }, { status: 400 })
  const notesUrlCheck = normalizeOptionalHttpUrl(parsed.data.notesUrl, 'Notes link')
  if (notesUrlCheck.error) return NextResponse.json({ error: notesUrlCheck.error }, { status: 400 })

  if (!parsed.data.notes && !ytCheck.value && !notesUrlCheck.value && !parsed.data.notesFile) {
    return NextResponse.json(
      { error: 'Provide session notes, a notes link/file, or a YouTube link.' },
      { status: 400 },
    )
  }

  const db = await getDb()
  const id = `sess-${randomUUID().slice(0, 8)}`
  const now = new Date().toISOString()

  await db.run(
    `INSERT INTO session_notes (
       id, topic, title, session_date, speaker, notes,
       youtube_url, notes_url, notes_file, notes_file_name,
       author_id, created_at
     )
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    id,
    parsed.data.topic,
    parsed.data.title,
    parsed.data.sessionDate,
    parsed.data.speaker,
    parsed.data.notes,
    ytCheck.value,
    notesUrlCheck.value,
    parsed.data.notesFile,
    parsed.data.notesFileName,
    session.user.id,
    now,
  )

  const users = await db.all<{ id: string }>('SELECT id FROM users WHERE id != ?', session.user.id)
  const preview = parsed.data.notes
    ? parsed.data.notes.replace(/\s+/g, ' ').replace(/\*\*([^*]+)\*\*/g, '$1').slice(0, 110)
    : ytCheck.value
      ? 'Watch the session recording & check the shared notes.'
      : 'Session notes & resources are now available.'

  for (const u of users) {
    await db.run(
      `INSERT INTO notifications (id, user_id, title, message, link_section, is_read, created_at)
       VALUES (?, ?, ?, ?, 'Sessions', 0, ?)`,
      randomUUID(),
      u.id,
      `Session notes: ${parsed.data.title}`,
      preview,
      now,
    )
  }

  return NextResponse.json({ ok: true, id }, { status: 201 })
}

export async function PATCH(request: Request) {
  const { data: session } = await auth.getSession()
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (session.user.role !== 'admin') return NextResponse.json({ error: 'Only club leads can edit session notes.' }, { status: 403 })

  const body = await request.json().catch(() => ({}))
  const parsed = patchSessionSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || 'Invalid session update.' }, { status: 400 })
  }

  const ytCheck = normalizeOptionalHttpUrl(parsed.data.youtubeUrl, 'YouTube link')
  if (ytCheck.error) return NextResponse.json({ error: ytCheck.error }, { status: 400 })
  const notesUrlCheck = normalizeOptionalHttpUrl(parsed.data.notesUrl, 'Notes link')
  if (notesUrlCheck.error) return NextResponse.json({ error: notesUrlCheck.error }, { status: 400 })

  if (!parsed.data.notes && !ytCheck.value && !notesUrlCheck.value && !parsed.data.notesFile) {
    return NextResponse.json(
      { error: 'Provide session notes, a notes link/file, or a YouTube link.' },
      { status: 400 },
    )
  }

  const db = await getDb()
  const existing = await db.get<{ id: string }>('SELECT id FROM session_notes WHERE id = ?', parsed.data.id)
  if (!existing) return NextResponse.json({ error: 'Session note not found.' }, { status: 404 })

  await db.run(
    `UPDATE session_notes
     SET topic = ?, title = ?, session_date = ?, speaker = ?, notes = ?,
         youtube_url = ?, notes_url = ?, notes_file = ?, notes_file_name = ?
     WHERE id = ?`,
    parsed.data.topic,
    parsed.data.title,
    parsed.data.sessionDate,
    parsed.data.speaker,
    parsed.data.notes,
    ytCheck.value,
    notesUrlCheck.value,
    parsed.data.notesFile,
    parsed.data.notesFileName,
    parsed.data.id,
  )

  return NextResponse.json({ ok: true })
}

export async function DELETE(request: Request) {
  const { data: session } = await auth.getSession()
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (session.user.role !== 'admin') return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  const { searchParams } = new URL(request.url)
  const id = searchParams.get('id') ?? ''
  if (!id) return NextResponse.json({ error: 'Session ID required.' }, { status: 400 })

  const db = await getDb()
  await db.run('DELETE FROM session_notes WHERE id = ?', id)
  return NextResponse.json({ ok: true })
}
