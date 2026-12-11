import { NextResponse } from 'next/server'
import { auth } from '@/lib/auth/server'
import { getPortalData } from '@/lib/portal-data'
import type { LeaderboardPeriod } from '@/lib/portal-types'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const { data: session } = await auth.getSession()
  if (!session?.user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const { searchParams } = new URL(request.url)
  const rawPeriod = searchParams.get('period')
  const period: LeaderboardPeriod =
    rawPeriod === 'This month' || rawPeriod === 'All time' ? rawPeriod : 'This week'

  const payload = await getPortalData(session.user.id, period)
  if (!payload) {
    return NextResponse.json({ error: 'User profile not found' }, { status: 404 })
  }

  return NextResponse.json(payload, {
    headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate' },
  })
}
