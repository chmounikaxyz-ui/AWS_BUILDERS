import { connection } from 'next/server'
import PublicEventsView from '@/components/public-events-view'
import { auth } from '@/lib/auth/server'
import { getPublicEventsWithCounts } from '@/lib/portal-data'

export default async function EventsPage() {
  await connection()
  const [{ data: session }, events] = await Promise.all([
    auth.getSession(),
    getPublicEventsWithCounts(),
  ])

  return <PublicEventsView events={events} userName={session?.user?.name || session?.user?.email || null} />
}
