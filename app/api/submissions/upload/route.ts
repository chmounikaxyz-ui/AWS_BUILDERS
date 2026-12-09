import { randomUUID } from 'node:crypto'
import { promises as fs } from 'node:fs'
import path from 'node:path'
import { NextResponse } from 'next/server'
import { auth } from '@/lib/auth/server'

const MAX_FILE_BYTES = 20 * 1024 * 1024 // 20 MB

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
    return NextResponse.json({ error: 'File must be 20 MB or smaller.' }, { status: 400 })
  }

  const originalName = path.basename(file.name || 'submission').slice(0, 120)
  const safeBase = originalName.replace(/[^a-zA-Z0-9._-]/g, '_')
  const storedName = `${randomUUID().slice(0, 12)}-${safeBase}`

  const uploadDir = path.join(process.cwd(), '.data', 'uploads')
  await fs.mkdir(uploadDir, { recursive: true })
  const buffer = Buffer.from(await file.arrayBuffer())
  await fs.writeFile(path.join(uploadDir, storedName), buffer)

  return NextResponse.json({
    ok: true,
    storedName,
    originalName,
    size: file.size,
  })
}
