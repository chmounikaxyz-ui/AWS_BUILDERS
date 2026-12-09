import { promises as fs } from 'node:fs'
import path from 'node:path'
import { NextResponse } from 'next/server'
import { getDb } from '@/lib/db'

type RouteContext = {
  params: Promise<{ name: string }>
}

const MIME_MAP: Record<string, string> = {
  '.pdf': 'application/pdf',
  '.ppt': 'application/vnd.ms-powerpoint',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.zip': 'application/zip',
}

export async function GET(_request: Request, context: RouteContext) {
  const { name } = await context.params
  const safeName = path.basename(name)
  if (!safeName || safeName !== name || safeName.includes('..')) {
    return NextResponse.json({ error: 'Invalid file name.' }, { status: 400 })
  }

  const db = getDb()
  const record = db
    .prepare('SELECT ppt_file, ppt_file_name, doc_file, doc_file_name FROM projects WHERE ppt_file = ? OR doc_file = ? LIMIT 1')
    .get(safeName, safeName) as {
      ppt_file: string
      ppt_file_name: string
      doc_file: string
      doc_file_name: string
    } | undefined

  if (!record) {
    return NextResponse.json({ error: 'File not found.' }, { status: 404 })
  }

  const originalName = record.ppt_file === safeName ? record.ppt_file_name : record.doc_file_name
  const filePath = path.join(process.cwd(), '.data', 'uploads', safeName)

  try {
    const data = await fs.readFile(filePath)
    const ext = path.extname(safeName).toLowerCase()
    const contentType = MIME_MAP[ext] || 'application/octet-stream'
    const displayName = (originalName || safeName).replace(/["\r\n]/g, '')
    const inlineTypes = ['.pdf', '.png', '.jpg', '.jpeg', '.webp', '.txt', '.md']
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
