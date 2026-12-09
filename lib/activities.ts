import { promises as fs } from 'node:fs'
import path from 'node:path'
import { slugify } from 'v0-cms'
import { cms } from '@/lib/cms'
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

export async function getUpcomingActivities(): Promise<ActivityListing[]> {
  const now = Date.now()
  const entries = await cms.getEntries('activities')

  return entries
    .filter(({ data }) => data.status === 'published' && eventStartTimestamp(data.date, data.timezone) >= now)
    .sort((first, second) => eventStartTimestamp(first.data.date, first.data.timezone) - eventStartTimestamp(second.data.date, second.data.timezone))
    .map(({ slug, data }) => ({
      slug,
      title: data.title,
      eventType: data.eventType,
      date: data.date,
      timezone: data.timezone,
      location: data.location,
      registrationUrl: data.registrationUrl,
      description: data.description,
    }))
}

function escapeYaml(val: string): string {
  return JSON.stringify(val)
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
  const dir = path.join(process.cwd(), '.v0-cms', 'activities')
  await fs.mkdir(dir, { recursive: true })

  const baseSlug = slugify(input.title) || `event-${Date.now()}`
  let slug = baseSlug
  let counter = 2
  while (true) {
    try {
      await fs.access(path.join(dir, `${slug}.md`))
      slug = `${baseSlug}-${counter}`
      counter += 1
    } catch {
      break
    }
  }

  const lines = [
    '---',
    `title: ${escapeYaml(input.title)}`,
    `eventType: ${escapeYaml(input.eventType)}`,
    `date: ${escapeYaml(input.date)}`,
    `timezone: ${escapeYaml(input.timezone)}`,
    `location: ${escapeYaml(input.location)}`,
  ]
  if (input.registrationUrl?.trim()) {
    lines.push(`registrationUrl: ${escapeYaml(input.registrationUrl.trim())}`)
  }
  if (input.description?.trim()) {
    lines.push(`description: ${escapeYaml(input.description.trim())}`)
  }
  lines.push('status: "published"', '---', '', input.description?.trim() || input.title, '')

  await fs.writeFile(path.join(dir, `${slug}.md`), lines.join('\n'), 'utf8')

  return {
    slug,
    title: input.title,
    eventType: input.eventType,
    date: input.date,
    timezone: input.timezone,
    location: input.location,
    registrationUrl: input.registrationUrl?.trim() || undefined,
    description: input.description?.trim() || undefined,
  }
}

export async function deleteCmsActivity(slug: string): Promise<boolean> {
  if (!/^[a-z0-9][a-z0-9_-]*$/i.test(slug)) return false
  const filePath = path.join(process.cwd(), '.v0-cms', 'activities', `${slug}.md`)
  try {
    await fs.unlink(filePath)
    return true
  } catch {
    return false
  }
}
