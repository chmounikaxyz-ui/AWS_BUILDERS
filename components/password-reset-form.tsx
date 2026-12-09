'use client'

import { useState, type FormEvent } from 'react'
import Link from 'next/link'
import { ArrowRight, LoaderCircle } from 'lucide-react'
import { authClient } from '@/lib/auth/client'

type PasswordResetFormProps = {
  mode: 'request' | 'reset'
  token?: string
}

export default function PasswordResetForm({ mode, token }: PasswordResetFormProps) {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [complete, setComplete] = useState(false)
  const [previewResetUrl, setPreviewResetUrl] = useState('')

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setPending(true)

    const formData = new FormData(event.currentTarget)
    try {
      if (mode === 'request') {
        const email = String(formData.get('email') ?? '').trim()
        const result = await authClient.requestPasswordReset({
          email,
          redirectTo: `${window.location.origin}/reset-password`,
        })
        if (result.error) throw new Error(result.error.message || 'Request failed')
        if (result.data?.previewResetUrl) {
          setPreviewResetUrl(result.data.previewResetUrl)
        }
        setComplete(true)
      } else {
        const password = String(formData.get('password') ?? '')
        const confirmPassword = String(formData.get('confirmPassword') ?? '')
        if (password !== confirmPassword) {
          setError('Those passwords do not match.')
          return
        }
        if (!token) {
          setError('This reset link is invalid or has expired. Request a new one to continue.')
          return
        }
        const result = await authClient.resetPassword({ newPassword: password, token })
        if (result.error) throw new Error(result.error.message || 'Reset failed')
        setComplete(true)
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : ''
      setError(msg || (mode === 'request'
        ? 'We could not send a reset link right now. Please try again.'
        : 'We could not reset your password. The link may have expired; request a new one to continue.'))
    } finally {
      setPending(false)
    }
  }

  if (complete) {
    return (
      <div className="auth-success" role="status" aria-live="polite">
        <p>{mode === 'request'
          ? 'If an account exists for that email, a password reset link is ready.'
          : 'Your password has been updated. You can now sign in with your new password.'}</p>
        {previewResetUrl && (
          <div className="auth-preview-reset">
            <small>Local reset link (click to continue):</small>
            <a href={previewResetUrl}>{previewResetUrl}</a>
          </div>
        )}
        <Link className="auth-submit auth-submit-link" href="/sign-in">Return to sign in <ArrowRight size={16} aria-hidden="true" /></Link>
      </div>
    )
  }

  return (
    <form className="auth-form" onSubmit={handleSubmit} aria-busy={pending}>
      {mode === 'request' ? (
        <div className="auth-field">
          <label htmlFor="reset-email">Email address</label>
          <input id="reset-email" name="email" type="email" autoComplete="email" maxLength={254} required />
        </div>
      ) : (
        <>
          <div className="auth-field">
            <label htmlFor="reset-password">New password</label>
            <input id="reset-password" name="password" type="password" autoComplete="new-password" minLength={8} maxLength={128} required />
            <span className="auth-hint">Use at least 8 characters.</span>
          </div>
          <div className="auth-field">
            <label htmlFor="reset-confirm-password">Confirm new password</label>
            <input id="reset-confirm-password" name="confirmPassword" type="password" autoComplete="new-password" minLength={8} maxLength={128} required />
          </div>
        </>
      )}
      {error && <p className="auth-error" role="alert">{error}</p>}
      <button className="auth-submit" type="submit" disabled={pending}>
        {pending ? <LoaderCircle className="auth-spinner" aria-hidden="true" /> : null}
        <span>{pending ? 'Please wait…' : mode === 'request' ? 'Send reset link' : 'Update password'}</span>
        {!pending && <ArrowRight size={16} aria-hidden="true" />}
      </button>
    </form>
  )
}
