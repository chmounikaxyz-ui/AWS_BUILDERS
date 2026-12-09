import { redirect } from 'next/navigation'
import { connection } from 'next/server'
import ClubPlatform from '@/components/club-platform'
import { auth } from '@/lib/auth/server'
import { getPortalData } from '@/lib/portal-data'

export default async function MemberDashboardPage() {
  await connection()
  const { data: session } = await auth.getSession()
  if (!session?.user) redirect('/sign-in')

  const initialData = await getPortalData(session.user.id, 'This week')
  if (!initialData) redirect('/sign-in')

  return <ClubPlatform initialData={initialData} />
}
