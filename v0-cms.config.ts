import { z } from 'zod'
import { defineCollection, defineConfig, fields } from 'v0-cms/config'

const validTimeZone = (timeZone: string) => {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone })
    return true
  } catch {
    return false
  }
}

export default defineConfig({
  collections: {
    activities: defineCollection({
      label: 'Activities & events',
      titleField: 'title',
      sortBy: 'date',
      sortOrder: 'asc',
      layout: ['title', 'eventType', 'date', 'timezone', 'location', 'registrationUrl', 'description', 'status', 'body'],
      schema: z.object({
        title: fields.text().min(1),
        eventType: z.enum(['Workshop', 'Meetup', 'Community']).default('Workshop'),
        date: fields.datetime().meta({ title: 'Date and local start time' }),
        timezone: fields.text()
          .refine(validTimeZone, { message: 'Use a valid IANA time zone, such as America/Los_Angeles.' })
          .meta({ title: 'Time zone' }),
        location: fields.text().meta({ title: 'Venue or online format' }),
        registrationUrl: fields.url().optional().meta({ title: 'Registration link (optional)' }),
        description: fields.textarea().optional(),
        status: z.enum(['draft', 'published']).default('draft'),
      }),
    }),
  },
})
