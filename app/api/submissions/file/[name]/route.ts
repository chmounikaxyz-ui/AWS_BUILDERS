import { promises as fs } from 'node:fs'
import path from 'node:path'
import { NextResponse } from 'next/server'
import { auth } from '@/lib/auth/server'
import { getDb } from '@/lib/db'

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

  const db = getDb()
  const record = db
    .prepare('SELECT user_id, submission_file_name FROM user_activities WHERE submission_file = ? LIMIT 1')
    .get(safeName) as { user_id: string; submission_file_name: string } | undefined

  if (session.user.role !== 'admin') {
    if (!record || record.user_id !== session.user.id) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }
  }

  const filePath = path.join(process.cwd(), '.data', 'uploads', safeName)
  try {
    const data = await fs.readFile(filePath)
    const ext = path.extname(safeName).toLowerCase()
    const contentType = MIME_MAP[ext] || 'application/octet-stream'
    const displayName = (record?.submission_file_name || safeName).replace(/["\r\n]/g, '')
    const inlineTypes = ['.png', '.jpg', '.jpeg', '.webp', '.gif', '.pdf', '.txt', '.md']
    const disposition = inlineTypes.includes(ext) ? 'inline' : 'attachment'

    return new NextResponse(data, {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Content-Disposition': `${disposition}; filename="${displayName}"`,
        'X-Content-Type-Options': 'nosniff',
      },
    })
  } catch {
    return NextResponse.json({ error: 'File not found.' }, { status: 404 })
  }
}
