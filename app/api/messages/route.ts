import { randomUUID } from 'node:crypto'
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { auth } from '@/lib/auth/server'
import { getDb } from '@/lib/db'

const sendMessageSchema = z.object({
  recipientId: z.string().min(1, 'Select a member to message.'),
  body: z.string().trim().min(1, 'Write a message first.').max(2000, 'Message is too long (max 2000 characters).'),
})

const markReadSchema = z.object({
  partnerId: z.string().min(1),
})

export async function POST(request: Request) {
  const { data: session } = await auth.getSession()
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const payload = await request.json().catch(() => ({}))
  const parsed = sendMessageSchema.safeParse(payload)
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || 'Invalid message.' }, { status: 400 })
  }

  if (parsed.data.recipientId === session.user.id) {
    return NextResponse.json({ error: 'You cannot send a direct message to yourself.' }, { status: 400 })
  }

  const db = await getDb()
  const recipient = await db.get<{ id: string; name: string }>(
    'SELECT id, name FROM users WHERE id = ?',
    parsed.data.recipientId,
  )
  if (!recipient) {
    return NextResponse.json({ error: 'Recipient member not found.' }, { status: 404 })
  }

  const id = `msg-${randomUUID().slice(0, 10)}`
  const now = new Date().toISOString()

  await db.run(
    `INSERT INTO direct_messages (id, sender_id, recipient_id, body, is_read, created_at)
     VALUES (?, ?, ?, ?, 0, ?)`,
    id,
    session.user.id,
    recipient.id,
    parsed.data.body,
    now,
  )

  const notifTitle = `New message from ${session.user.name}`
  const preview = parsed.data.body.replace(/\s+/g, ' ').slice(0, 120)
  const existingUnread = await db.get<{ id: string }>(
    `SELECT id FROM notifications
     WHERE user_id = ? AND title = ? AND link_section = 'Messages' AND is_read = 0
     ORDER BY created_at DESC LIMIT 1`,
    recipient.id,
    notifTitle,
  )

  if (existingUnread) {
    await db.run(
      'UPDATE notifications SET message = ?, created_at = ? WHERE id = ?',
      preview,
      now,
      existingUnread.id,
    )
  } else {
    await db.run(
      `INSERT INTO notifications (id, user_id, title, message, link_section, is_read, created_at)
       VALUES (?, ?, ?, ?, 'Messages', 0, ?)`,
      randomUUID(),
      recipient.id,
      notifTitle,
      preview,
      now,
    )
  }

  return NextResponse.json(
    {
      ok: true,
      message: {
        id,
        senderId: session.user.id,
        recipientId: recipient.id,
        body: parsed.data.body,
        isRead: false,
        createdAt: now,
      },
    },
    { status: 201 },
  )
}

export async function PATCH(request: Request) {
  const { data: session } = await auth.getSession()
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const payload = await request.json().catch(() => ({}))
  const parsed = markReadSchema.safeParse(payload)
  if (!parsed.success) {
    return NextResponse.json({ error: 'Partner ID required.' }, { status: 400 })
  }

  const db = await getDb()
  await db.run(
    `UPDATE direct_messages
     SET is_read = 1
     WHERE sender_id = ? AND recipient_id = ? AND is_read = 0`,
    parsed.data.partnerId,
    session.user.id,
  )

  const partner = await db.get<{ name: string }>('SELECT name FROM users WHERE id = ?', parsed.data.partnerId)
  if (partner) {
    await db.run(
      `UPDATE notifications
       SET is_read = 1
       WHERE user_id = ? AND link_section = 'Messages' AND title = ? AND is_read = 0`,
      session.user.id,
      `New message from ${partner.name}`,
    )
  }

  return NextResponse.json({ ok: true })
}

export async function DELETE(request: Request) {
  const { data: session } = await auth.getSession()
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { searchParams } = new URL(request.url)
  const id = searchParams.get('id') ?? ''
  if (!id) return NextResponse.json({ error: 'Message ID required.' }, { status: 400 })

  const db = await getDb()
  const existing = await db.get<{ id: string; sender_id: string }>(
    'SELECT id, sender_id FROM direct_messages WHERE id = ?',
    id,
  )
  if (!existing) return NextResponse.json({ error: 'Message not found.' }, { status: 404 })
  if (existing.sender_id !== session.user.id) {
    return NextResponse.json({ error: 'You can only delete your own messages.' }, { status: 403 })
  }

  await db.run('DELETE FROM direct_messages WHERE id = ?', id)
  return NextResponse.json({ ok: true })
}
