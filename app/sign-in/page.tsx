import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { connection } from 'next/server'
import AuthPage from '@/components/auth-page'
import { auth } from '@/lib/auth/server'

export const metadata: Metadata = {
  title: 'Sign in — AWS Builders Club',
  description: 'Sign in to your AWS Builders Club member account.',
}

export default async function SignInPage() {
  await connection()
  const { data: session } = await auth.getSession()
  if (session?.user) redirect('/member/dashboard')

  return <AuthPage mode="sign-in" />
}
