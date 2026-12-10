import { randomUUID } from 'node:crypto'
import path from 'node:path'
import { NextResponse } from 'next/server'
import { auth } from '@/lib/auth/server'
import { getDb } from '@/lib/db'

const MAX_FILE_BYTES = process.env.VERCEL === '1'
  ? 4 * 1024 * 1024 // 4 MB serverless payload limit
  : 20 * 1024 * 1024 // 20 MB local

export async function POST(request: Request) {
  const { data: session } = await auth.getSession()
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const formData = await request.formData().catch(() => null)
  if (!formData) {
    return NextResponse.json({ error: 'Invalid upload payload.' }, { status: 400 })
  }

  const file = formData.get('file')
  if (!(file instanceof File) || file.size === 0) {
    return NextResponse.json({ error: 'Please select a non-empty file to upload.' }, { status: 400 })
  }
  if (file.size > MAX_FILE_BYTES) {
    const maxMb = Math.round(MAX_FILE_BYTES / (1024 * 1024))
    return NextResponse.json(
      { error: `File must be ${maxMb} MB or smaller. For larger files, share a Google Drive or GitHub link.` },
      { status: 400 },
    )
  }

  const originalName = path.basename(file.name || 'submission').slice(0, 120)
  const safeBase = originalName.replace(/[^a-zA-Z0-9._-]/g, '_')
  const storedName = `${randomUUID().slice(0, 12)}-${safeBase}`
  const contentType = (file.type || 'application/octet-stream').slice(0, 120)
  const buffer = Buffer.from(await file.arrayBuffer())
  const db = await getDb()

  await db.run(
    `INSERT INTO uploaded_files (stored_name, original_name, content_type, size_bytes, data, blob_url, created_at)
     VALUES (?, ?, ?, ?, ?, '', ?)`,
    storedName,
    originalName,
    contentType,
    file.size,
    buffer,
    new Date().toISOString(),
  )

  return NextResponse.json({
    ok: true,
    storedName,
    originalName,
    size: file.size,
  })
}
