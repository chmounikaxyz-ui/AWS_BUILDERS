'use client'

import { useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { ArrowRight, LoaderCircle, Shield, Users } from 'lucide-react'
import { authClient, isFirebaseEnabled } from '@/lib/auth/client'
import { CLUB_LEAD_TITLES, type ClubLeadTitle, type UserRole } from '@/lib/portal-types'

type AuthFormProps = {
  mode: 'sign-in' | 'sign-up'
}

export default function AuthForm({ mode }: AuthFormProps) {
  const router = useRouter()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [accountType, setAccountType] = useState<UserRole>('member')
  const [leadTitle, setLeadTitle] = useState<string>(mode === 'sign-in' ? 'Any' : CLUB_LEAD_TITLES[0])
  const [adminCode, setAdminCode] = useState('')
  const isSignUp = mode === 'sign-up'

  function switchRoleTab(nextRole: UserRole) {
    setError('')
    setAccountType(nextRole)
    if (nextRole === 'admin') {
      setLeadTitle(isSignUp ? CLUB_LEAD_TITLES[0] : 'Any')
    }
  }

  async function handleGoogleSignIn() {
    setError('')
    setPending(true)
    try {
      const result = await authClient.signIn.google({
        mode,
        accountType,
        clubTitle: accountType === 'admin' ? leadTitle : undefined,
        adminCode: isSignUp && accountType === 'admin' ? adminCode : undefined,
      })
      if (result.error) {
        setError(result.error.message)
        return
      }
      router.replace('/member/dashboard')
      router.refresh()
    } finally {
      setPending(false)
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setPending(true)

    const formData = new FormData(event.currentTarget)
    const email = String(formData.get('email') ?? '').trim()
    const password = String(formData.get('password') ?? '')

    try {
      if (isSignUp) {
        const name = String(formData.get('name') ?? '').trim()
        const department = String(formData.get('department') ?? 'Computer Science').trim()
        const batch = String(formData.get('batch') ?? 'Batch 2026').trim()
        const confirmPassword = String(formData.get('confirmPassword') ?? '')

        if (password !== confirmPassword) {
          setError('Those passwords do not match.')
          return
        }

        if (accountType === 'admin' && !adminCode.trim()) {
          setError('Please enter the Admin Leadership invite code.')
          return
        }

        const result = await authClient.signUp.email({
          name,
          email,
          password,
          department,
          batch,
          accountType,
          clubTitle: accountType === 'admin' ? (leadTitle as ClubLeadTitle) : undefined,
          adminCode: accountType === 'admin' ? adminCode.trim() : undefined,
        })
        if (result.error) {
          setError(result.error.message || 'We could not create your account. Check your details and try again.')
          return
        }
      } else {
        const result = await authClient.signIn.email({
          email,
          password,
          loginAs: accountType,
          clubTitle: accountType === 'admin' ? leadTitle : undefined,
        })
        if (result.error) {
          setError(result.error.message || 'We could not sign you in with those details. Please try again.')
          return
        }
      }

      router.replace('/member/dashboard')
      router.refresh()
    } catch {
      setError(isSignUp
        ? 'We could not create your account. Check your details and try again.'
        : 'We could not sign you in with those details. Please try again.')
    } finally {
      setPending(false)
    }
  }

  return (
    <form className="auth-form" onSubmit={handleSubmit} aria-busy={pending}>
      <div className="auth-role-tabs" role="tablist" aria-label="Account role">
        <button
          type="button"
          role="tab"
          aria-selected={accountType === 'member'}
          className={`auth-role-tab ${accountType === 'member' ? 'auth-role-tab-active' : ''}`}
          onClick={() => switchRoleTab('member')}
        >
          <Users size={14} />
          <span>Member</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={accountType === 'admin'}
          className={`auth-role-tab ${accountType === 'admin' ? 'auth-role-tab-active' : ''}`}
          onClick={() => switchRoleTab('admin')}
        >
          <Shield size={14} />
          <span>Admin / Club Lead</span>
        </button>
      </div>

      {accountType === 'admin' && (
        <div className={isSignUp ? 'modal-row-2' : ''}>
          <div className="auth-field">
            <label htmlFor="auth-lead-title">Leadership position</label>
            <select
              id="auth-lead-title"
              className="auth-select"
              value={leadTitle}
              onChange={(e) => setLeadTitle(e.target.value)}
            >
              {!isSignUp && <option value="Any">Any Leadership Role</option>}
              {CLUB_LEAD_TITLES.map((title) => (
                <option key={title} value={title}>{title}</option>
              ))}
            </select>
          </div>
          {isSignUp && (
            <div className="auth-field">
              <label htmlFor="auth-admin-code">Admin invite code</label>
              <input
                id="auth-admin-code"
                type="password"
                placeholder="Club lead passcode"
                value={adminCode}
                onChange={(e) => setAdminCode(e.target.value)}
                required
              />
            </div>
          )}
        </div>
      )}

      {isSignUp && (
        <>
          <div className="auth-field">
            <label htmlFor="auth-name">Full name</label>
            <input id="auth-name" name="name" type="text" autoComplete="name" placeholder="e.g. Ananya Sharma" minLength={2} maxLength={80} required />
          </div>
          <div className="modal-row-2">
            <div className="auth-field">
              <label htmlFor="auth-dept">Department</label>
              <input id="auth-dept" name="department" type="text" defaultValue="Computer Science" minLength={2} maxLength={60} required />
            </div>
            <div className="auth-field">
              <label htmlFor="auth-batch">Batch / Year</label>
              <input id="auth-batch" name="batch" type="text" defaultValue="Batch 2026" minLength={2} maxLength={30} required />
            </div>
          </div>
        </>
      )}

      <div className="auth-field">
        <label htmlFor="auth-email">Email address</label>
        <input id="auth-email" name="email" type="email" autoComplete="email" placeholder="you@university.edu" maxLength={254} required />
      </div>

      <div className="auth-field">
        <label htmlFor="auth-password">Password</label>
        <input
          id="auth-password"
          name="password"
          type="password"
          autoComplete={isSignUp ? 'new-password' : 'current-password'}
          minLength={8}
          maxLength={128}
          required
        />
        {isSignUp && <span className="auth-hint">Use at least 8 characters.</span>}
      </div>

      {isSignUp && (
        <div className="auth-field">
          <label htmlFor="auth-confirm-password">Confirm password</label>
          <input id="auth-confirm-password" name="confirmPassword" type="password" autoComplete="new-password" minLength={8} maxLength={128} required />
        </div>
      )}

      {error && <p className="auth-error" role="alert">{error}</p>}

      <button className="auth-submit" type="submit" disabled={pending}>
        {pending ? <LoaderCircle className="auth-spinner" aria-hidden="true" /> : null}
        <span>
          {pending
            ? (isSignUp ? 'Creating account…' : 'Signing in…')
            : accountType === 'admin'
              ? (isSignUp ? `Create ${leadTitle} account` : 'Sign in as Admin Lead')
              : (isSignUp ? 'Create Member account' : 'Sign in as Member')}
        </span>
        {!pending && <ArrowRight size={16} aria-hidden="true" />}
      </button>

      {isFirebaseEnabled && (
        <button
          type="button"
          className="auth-google-btn"
          disabled={pending}
          onClick={handleGoogleSignIn}
        >
          Continue with Google
        </button>
      )}

      {!isSignUp && <Link className="auth-forgot-link" href="/forgot-password">Forgot your password?</Link>}
    </form>
  )
}
