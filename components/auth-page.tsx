import Image from 'next/image'
import Link from 'next/link'
import { ArrowLeft, Cloud } from 'lucide-react'
import AuthForm from '@/components/auth-form'
import PasswordResetForm from '@/components/password-reset-form'

type AuthPageProps = {
  mode: 'sign-in' | 'sign-up' | 'forgot-password' | 'reset-password'
  token?: string
}

export default function AuthPage({ mode, token }: AuthPageProps) {
  const isSignUp = mode === 'sign-up'
  const isForgotPassword = mode === 'forgot-password'
  const isResetPassword = mode === 'reset-password'
  const isPasswordReset = isForgotPassword || isResetPassword

  return (
    <main className="auth-screen font-sans">
      <header className="auth-header">
        <Link className="public-brand" href="/" aria-label="AWS Builders Club home">
          <span className="public-brand-icon"><Cloud size={20} strokeWidth={2.3} /></span>
          <span className="public-brand-text">
            <strong>BUILDERS CLUB</strong>
            <small>STUDENT CLOUD COMMUNITY</small>
          </span>
        </Link>
        <Link className="auth-back-link" href="/"><ArrowLeft size={14} /> Back to home</Link>
      </header>
      <section className="auth-layout" aria-labelledby="auth-title">
        <div className="auth-visual">
          <Image src="/community-workshop.png" alt="Students sharing ideas around a laptop at a club workshop" fill priority sizes="(max-width: 760px) 100vw, 48vw" className="auth-photo" />
          <div className="auth-visual-shade" />
          <div className="auth-visual-copy">
            <span className="auth-visual-kicker">LEARN TOGETHER · BUILD TOGETHER</span>
            <p>Big ideas start<br />with <em>curiosity.</em></p>
            <span className="auth-visual-caption">A community for students who like to make things real.</span>
          </div>
        </div>
        <div className="auth-content">
          <span className="public-eyebrow"><span /> AWS BUILDERS CLUB</span>
          <h1 id="auth-title">{isForgotPassword ? 'Reset your password.' : isResetPassword ? 'Choose a new password.' : isSignUp ? 'Make room for your next idea.' : 'Welcome back.'}</h1>
          <p className="auth-description">{isForgotPassword
            ? 'Enter the email address on your account and we’ll send a secure reset link.'
            : isResetPassword
              ? 'Choose a new password for your Builders Club account.'
              : isSignUp
                ? 'Create your account to join the member space and keep building.'
                : 'Sign in with your email and password to access your club workspace.'}</p>
          {isPasswordReset
            ? <PasswordResetForm mode={isForgotPassword ? 'request' : 'reset'} token={token} />
            : <AuthForm mode={mode as 'sign-in' | 'sign-up'} />}
          <p className="auth-switch">
            {isPasswordReset ? 'Remembered your password?' : isSignUp ? 'Already have an account?' : 'New to the club?'}{' '}
            <Link href={isPasswordReset || isSignUp ? '/sign-in' : '/sign-up'}>{isPasswordReset || isSignUp ? 'Sign in' : 'Create an account'}</Link>
          </p>
          <p className="auth-disclaimer">An independent student community. Not affiliated with or endorsed by Amazon Web Services.</p>
        </div>
      </section>
    </main>
  )
}
