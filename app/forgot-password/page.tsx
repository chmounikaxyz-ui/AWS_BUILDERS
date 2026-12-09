import type { Metadata } from 'next'
import AuthPage from '@/components/auth-page'

export const metadata: Metadata = {
  title: 'Reset password — AWS Builders Club',
  description: 'Request a secure password reset link for your AWS Builders Club account.',
}

export default function ForgotPasswordPage() {
  return <AuthPage mode="forgot-password" />
}
