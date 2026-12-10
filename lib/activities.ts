import { slugify } from 'v0-cms'
import { cms } from '@/lib/cms'
import { getDb } from '@/lib/db'
import { eventStartTimestamp } from '@/lib/event-formatting'

export type ActivityListing = {
  slug: string
  title: string
  eventType: 'Workshop' | 'Meetup' | 'Community'
  date: string
  timezone: string
  location: string
  registrationUrl?: string
  description?: string
}

function normalizeEventType(raw: unknown): ActivityListing['eventType'] {
  if (raw === 'Workshop' || raw === 'Meetup' || raw === 'Community') return raw
  return 'Workshop'
}

export async function getUpcomingActivities(): Promise<ActivityListing[]> {
  const now = Date.now()
  const db = await getDb()

  const dbRows = await db.all<{
    slug: string
    title: string
    event_type: string
    event_date: string
    timezone: string
    location: string
    registration_url: string
    description: string
  }>(
    `SELECT slug, title, event_type, event_date, timezone, location, registration_url, description
     FROM events
     WHERE status = 'published'`,
  )

  const bySlug = new Map<string, ActivityListing>()

  try {
    const entries = await cms.getEntries('activities')
    for (const { slug, data } of entries) {
      if (data.status !== 'published') continue
      bySlug.set(slug, {
        slug,
        title: data.title,
        eventType: normalizeEventType(data.eventType),
        date: data.date,
        timezone: data.timezone,
        location: data.location,
        registrationUrl: data.registrationUrl || undefined,
        description: data.description || undefined,
      })
    }
  } catch {
    // Ignore missing/empty filesystem CMS directory on serverless deployments.
  }

  for (const row of dbRows) {
    bySlug.set(row.slug, {
      slug: row.slug,
      title: row.title,
      eventType: normalizeEventType(row.event_type),
      date: row.event_date,
      timezone: row.timezone,
      location: row.location,
      registrationUrl: row.registration_url || undefined,
      description: row.description || undefined,
    })
  }

  return Array.from(bySlug.values())
    .filter((ev) => eventStartTimestamp(ev.date, ev.timezone) >= now)
    .sort((first, second) => eventStartTimestamp(first.date, first.timezone) - eventStartTimestamp(second.date, second.timezone))
}

export async function createCmsActivity(input: {
  title: string
  eventType: 'Workshop' | 'Meetup' | 'Community'
  date: string
  timezone: string
  location: string
  registrationUrl?: string
  description?: string
}): Promise<ActivityListing> {
  const db = await getDb()
  const baseSlug = slugify(input.title) || `event-${Date.now()}`
  let slug = baseSlug
  let counter = 2

  while (true) {
    const existing = await db.get<{ slug: string }>('SELECT slug FROM events WHERE slug = ? LIMIT 1', slug)
    if (!existing) break
    slug = `${baseSlug}-${counter}`
    counter += 1
  }

  const registrationUrl = input.registrationUrl?.trim() || ''
  const description = input.description?.trim() || ''
  const now = new Date().toISOString()

  await db.run(
    `INSERT INTO events (slug, title, event_type, event_date, timezone, location, registration_url, description, status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'published', ?)`,
    slug,
    input.title,
    input.eventType,
    input.date,
    input.timezone,
    input.location,
    registrationUrl,
    description,
    now,
  )

  return {
    slug,
    title: input.title,
    eventType: input.eventType,
    date: input.date,
    timezone: input.timezone,
    location: input.location,
    registrationUrl: registrationUrl || undefined,
    description: description || undefined,
  }
}

export async function deleteCmsActivity(slug: string): Promise<boolean> {
  if (!/^[a-z0-9][a-z0-9_-]*$/i.test(slug)) return false
  const db = await getDb()
  const res = await db.run('DELETE FROM events WHERE slug = ?', slug)
  return res.changes > 0
}
