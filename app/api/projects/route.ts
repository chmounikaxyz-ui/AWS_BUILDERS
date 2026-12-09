import { randomUUID } from 'node:crypto'
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { auth } from '@/lib/auth/server'
import { getDb } from '@/lib/db'

const createProjectSchema = z.object({
  title: z.string().trim().min(2, 'Project title must be at least 2 characters.').max(100),
  summary: z.string().trim().min(3, 'Add a short summary (at least 3 characters).').max(600),
  tags: z.array(z.string().trim().min(1).max(24)).min(1).max(4),
  repoUrl: z.string().trim().max(500).optional().default(''),
  demoUrl: z.string().trim().max(500).optional().default(''),
  pptUrl: z.string().trim().max(500).optional().default(''),
  docUrl: z.string().trim().max(500).optional().default(''),
  pptFile: z.string().trim().max(250).optional().default(''),
  pptFileName: z.string().trim().max(250).optional().default(''),
  docFile: z.string().trim().max(250).optional().default(''),
  docFileName: z.string().trim().max(250).optional().default(''),
  collaboratorIds: z.array(z.string().min(1)).max(15).optional().default([]),
})

const patchProjectSchema = z.object({
  id: z.string().min(1),
  featured: z.boolean().optional(),
  title: z.string().trim().min(3).max(100).optional(),
  summary: z.string().trim().min(10).max(450).optional(),
  collaboratorIds: z.array(z.string().min(1)).max(15).optional(),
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

  const body = await request.json().catch(() => ({}))
  const parsed = createProjectSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || 'Invalid project details.' }, { status: 400 })
  }

  const repoCheck = normalizeOptionalHttpUrl(parsed.data.repoUrl, 'GitHub URL')
  if (repoCheck.error) return NextResponse.json({ error: repoCheck.error }, { status: 400 })
  const demoCheck = normalizeOptionalHttpUrl(parsed.data.demoUrl, 'Deployment URL')
  if (demoCheck.error) return NextResponse.json({ error: demoCheck.error }, { status: 400 })
  const pptCheck = normalizeOptionalHttpUrl(parsed.data.pptUrl, 'Presentation link')
  if (pptCheck.error) return NextResponse.json({ error: pptCheck.error }, { status: 400 })
  const docCheck = normalizeOptionalHttpUrl(parsed.data.docUrl, 'Document link')
  if (docCheck.error) return NextResponse.json({ error: docCheck.error }, { status: 400 })

  const db = getDb()
  const id = `proj-${randomUUID().slice(0, 8)}`
  const now = new Date().toISOString()
  const normalizedTags = parsed.data.tags.map((t) => t.toUpperCase())

  db.prepare(`
    INSERT INTO projects (
      id, author_id, title, summary, tags, repo_url, demo_url,
      ppt_url, doc_url, ppt_file, ppt_file_name, doc_file, doc_file_name,
      featured, created_at
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
  `).run(
    id,
    session.user.id,
    parsed.data.title,
    parsed.data.summary,
    JSON.stringify(normalizedTags),
    repoCheck.value,
    demoCheck.value,
    pptCheck.value,
    docCheck.value,
    parsed.data.pptFile,
    parsed.data.pptFileName,
    parsed.data.docFile,
    parsed.data.docFileName,
    now,
  )

  if (session.user.role !== 'admin') {
    db.prepare(`
      INSERT OR IGNORE INTO point_ledger (id, user_id, source, source_id, points, created_at)
      VALUES (?, ?, 'project', ?, 100, ?)
    `).run(randomUUID(), session.user.id, id, now)
  }

  const uniqueCoBuilders = Array.from(new Set(parsed.data.collaboratorIds)).filter(
    (uid) => uid !== session.user.id,
  )
  for (const coId of uniqueCoBuilders) {
    const memberExists = db.prepare('SELECT id FROM users WHERE id = ?').get(coId)
    if (!memberExists) continue
    db.prepare(`
      INSERT OR IGNORE INTO project_collaborations (
        id, project_id, requester_id, owner_id, role_wanted, message, status, created_at, updated_at
      )
      VALUES (?, ?, ?, ?, 'Team member', 'Built this project together.', 'accepted', ?, ?)
    `).run(`collab-${randomUUID().slice(0, 8)}`, id, coId, session.user.id, now, now)
    db.prepare(`
      INSERT INTO notifications (id, user_id, title, message, link_section, is_read, created_at)
      VALUES (?, ?, 'Added to project team', ?, 'Projects', 0, ?)
    `).run(
      `notif-${randomUUID().slice(0, 8)}`,
      coId,
      `${session.user.name} mentioned you on project "${parsed.data.title}".`,
      now,
    )
  }

  return NextResponse.json({ ok: true, id }, { status: 201 })
}

export async function PATCH(request: Request) {
  const { data: session } = await auth.getSession()
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json().catch(() => ({}))
  const parsed = patchProjectSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid project update.' }, { status: 400 })
  }

  const db = getDb()
  const existing = db
    .prepare('SELECT id, author_id, featured, title, summary FROM projects WHERE id = ?')
    .get(parsed.data.id) as { id: string; author_id: string; featured: number; title: string; summary: string } | undefined

  if (!existing) return NextResponse.json({ error: 'Project not found.' }, { status: 404 })

  if (parsed.data.featured !== undefined && session.user.role !== 'admin') {
    return NextResponse.json({ error: 'Only club leads can feature projects.' }, { status: 403 })
  }

  if (
    (parsed.data.title || parsed.data.summary || parsed.data.collaboratorIds !== undefined) &&
    existing.author_id !== session.user.id &&
    session.user.role !== 'admin'
  ) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  db.prepare('UPDATE projects SET featured = ?, title = ?, summary = ? WHERE id = ?').run(
    parsed.data.featured !== undefined ? (parsed.data.featured ? 1 : 0) : existing.featured,
    parsed.data.title ?? existing.title,
    parsed.data.summary ?? existing.summary,
    existing.id,
  )

  if (parsed.data.collaboratorIds !== undefined) {
    const now = new Date().toISOString()
    const desiredIds = Array.from(new Set(parsed.data.collaboratorIds)).filter(
      (uid) => uid !== existing.author_id,
    )
    const currentRows = db
      .prepare("SELECT id, requester_id FROM project_collaborations WHERE project_id = ? AND status = 'accepted'")
      .all(existing.id) as Array<{ id: string; requester_id: string }>
    const currentSet = new Set(currentRows.map((r) => r.requester_id))
    const desiredSet = new Set(desiredIds)

    for (const r of currentRows) {
      if (!desiredSet.has(r.requester_id)) {
        db.prepare('DELETE FROM project_collaborations WHERE id = ?').run(r.id)
      }
    }
    for (const coId of desiredIds) {
      if (currentSet.has(coId)) continue
      const memberExists = db.prepare('SELECT id FROM users WHERE id = ?').get(coId)
      if (!memberExists) continue
      db.prepare(`
        INSERT INTO project_collaborations (
          id, project_id, requester_id, owner_id, role_wanted, message, status, created_at, updated_at
        )
        VALUES (?, ?, ?, ?, 'Co-builder', 'Built this project together.', 'accepted', ?, ?)
        ON CONFLICT(project_id, requester_id) DO UPDATE SET
          status = 'accepted',
          role_wanted = CASE WHEN project_collaborations.role_wanted = '' THEN 'Co-builder' ELSE project_collaborations.role_wanted END,
          updated_at = excluded.updated_at
      `).run(`collab-${randomUUID().slice(0, 8)}`, existing.id, coId, existing.author_id, now, now)
      if (coId !== session.user.id) {
        db.prepare(`
          INSERT INTO notifications (id, user_id, title, message, link_section, is_read, created_at)
          VALUES (?, ?, 'Added to project team', ?, 'Projects', 0, ?)
        `).run(
          `notif-${randomUUID().slice(0, 8)}`,
          coId,
          `${session.user.name} mentioned you on project "${existing.title}".`,
          now,
        )
      }
    }
  }

  return NextResponse.json({ ok: true })
}

export async function DELETE(request: Request) {
  const { data: session } = await auth.getSession()
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { searchParams } = new URL(request.url)
  const id = searchParams.get('id') ?? ''
  const db = getDb()
  const existing = db.prepare('SELECT author_id FROM projects WHERE id = ?').get(id) as { author_id: string } | undefined
  if (!existing) return NextResponse.json({ error: 'Project not found.' }, { status: 404 })
  if (existing.author_id !== session.user.id && session.user.role !== 'admin') {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  db.prepare('DELETE FROM projects WHERE id = ?').run(id)
  db.prepare(`DELETE FROM point_ledger WHERE user_id = ? AND source = 'project' AND source_id = ?`).run(existing.author_id, id)

  return NextResponse.json({ ok: true })
}
