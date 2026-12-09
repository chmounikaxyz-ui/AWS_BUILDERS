import { connection } from 'next/server'
import PublicProjectsView from '@/components/public-projects-view'
import { auth } from '@/lib/auth/server'
import { getPublicProjects } from '@/lib/portal-data'

export default async function ProjectsPage() {
  await connection()
  const [{ data: session }, projects] = await Promise.all([
    auth.getSession(),
    Promise.resolve(getPublicProjects()),
  ])

  return <PublicProjectsView projects={projects} userName={session?.user?.name || session?.user?.email || null} />
}
