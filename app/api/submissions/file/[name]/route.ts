import { promises as fs } from 'node:fs'
import path from 'node:path'
import { NextResponse } from 'next/server'
import { auth } from '@/lib/auth/server'
import { getDb } from '@/lib/db'
import { canReviewSubmissions } from '@/lib/portal-types'

type RouteContext = {
  params: Promise<{ name: string }>
}

const MIME_MAP: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.pdf': 'application/pdf',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.csv': 'text/csv; charset=utf-8',
  '.zip': 'application/zip',
}

export async function GET(_request: Request, context: RouteContext) {
  const { data: session } = await auth.getSession()
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { name } = await context.params
  const safeName = path.basename(name)
  if (!safeName || safeName !== name || safeName.includes('..')) {
    return NextResponse.json({ error: 'Invalid file name.' }, { status: 400 })
  }

  const db = await getDb()
  const record = await db.get<{ user_id: string; submission_file_name: string }>(
    'SELECT user_id, submission_file_name FROM user_activities WHERE submission_file = ? LIMIT 1',
    safeName,
  )

  if (!canReviewSubmissions(session.user.role, session.user.clubTitle)) {
    if (!record || record.user_id !== session.user.id) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }
  }

  const storedFile = await db.get<{ data: Uint8Array | null; content_type: string; original_name: string }>(
    'SELECT data, content_type, original_name FROM uploaded_files WHERE stored_name = ? LIMIT 1',
    safeName,
  )

  let fileBytes: Uint8Array | null = storedFile?.data ?? null
  if (!fileBytes && process.env.VERCEL !== '1') {
    const filePath = path.join(process.cwd(), '.data', 'uploads', safeName)
    fileBytes = await fs.readFile(filePath).catch(() => null)
  }

  if (!fileBytes) {
    return NextResponse.json({ error: 'File not found.' }, { status: 404 })
  }

  const ext = path.extname(safeName).toLowerCase()
  const contentType = MIME_MAP[ext] || storedFile?.content_type || 'application/octet-stream'
  const displayName = (record?.submission_file_name || storedFile?.original_name || safeName).replace(/["\r\n]/g, '')
  const inlineTypes = ['.png', '.jpg', '.jpeg', '.webp', '.gif', '.pdf', '.txt', '.md']
  const disposition = inlineTypes.includes(ext) ? 'inline' : 'attachment'

  return new NextResponse(Buffer.from(fileBytes), {
    status: 200,
    headers: {
      'Content-Type': contentType,
      'Content-Disposition': `${disposition}; filename="${displayName}"`,
      'X-Content-Type-Options': 'nosniff',
    },
  })
}
