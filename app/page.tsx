import { connection } from 'next/server'
import PublicHomepage from '@/components/public-homepage'
import { auth } from '@/lib/auth/server'
import { getPublicEventsWithCounts, getPublicProjects } from '@/lib/portal-data'

export default async function Page() {
  await connection()
  const [{ data: session }, events, projects] = await Promise.all([
    auth.getSession(),
    getPublicEventsWithCounts(),
    Promise.resolve(getPublicProjects()),
  ])

  return (
    <PublicHomepage
      events={events}
      projects={projects}
      userName={session?.user?.name || session?.user?.email || null}
    />
  )
}
