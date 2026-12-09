import type { Metadata } from 'next'
import AuthPage from '@/components/auth-page'

export const metadata: Metadata = {
  title: 'Choose a new password — AWS Builders Club',
  description: 'Set a new password for your AWS Builders Club member account.',
}

type ResetPasswordPageProps = {
  searchParams: Promise<{ token?: string | string[] }>
}

export default async function ResetPasswordPage({ searchParams }: ResetPasswordPageProps) {
  const params = await searchParams
  const token = Array.isArray(params.token) ? params.token[0] : params.token
  return <AuthPage mode="reset-password" token={token} />
}
