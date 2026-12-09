import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { connection } from 'next/server'
import AuthPage from '@/components/auth-page'
import { auth } from '@/lib/auth/server'

export const metadata: Metadata = {
  title: 'Create an account — AWS Builders Club',
  description: 'Create an AWS Builders Club account and join the member space.',
}

export default async function SignUpPage() {
  await connection()
  const { data: session } = await auth.getSession()
  if (session?.user) redirect('/member/dashboard')

  return <AuthPage mode="sign-up" />
}
