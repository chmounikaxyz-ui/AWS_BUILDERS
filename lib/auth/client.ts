'use client'

import {
  firebaseResetPassword,
  firebaseSignInEmail,
  firebaseSignInGoogle,
  firebaseSignOut,
  firebaseSignUpEmail,
  isFirebaseConfigured,
} from '@/lib/firebase/client'
import type { ClubLeadTitle, UserRole } from '@/lib/portal-types'

type AuthResult<T = Record<string, unknown>> = {
  data: T | null
  error: { message: string } | null
}

function mapFirebaseError(err: unknown): string {
  const code = (err as { code?: string })?.code ?? ''
  if (code === 'auth/email-already-in-use') return 'An account with this email already exists. Try signing in instead.'
  if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
    return 'Incorrect email or password. Please check your details and try again.'
  }
  if (code === 'auth/weak-password') return 'Password is too weak. Use at least 8 characters.'
  if (code === 'auth/popup-closed-by-user') return 'Google sign-in window was closed before completing.'
  if (code === 'auth/too-many-requests') return 'Too many attempts. Please wait a moment and try again.'
  return err instanceof Error ? err.message : 'Authentication failed. Please try again.'
}

async function postAuth<T = Record<string, unknown>>(path: string, body?: unknown): Promise<AuthResult<T>> {
  try {
    const response = await fetch(`/api/auth/${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: body !== undefined ? JSON.stringify(body) : '{}',
    })
    const payload = await response.json().catch(() => ({}))
    if (!response.ok) {
      const msg = typeof payload?.message === 'string'
        ? payload.message
        : typeof payload?.error?.message === 'string'
          ? payload.error.message
          : 'Authentication request failed.'
      return { data: null, error: { message: msg } }
    }
    return { data: payload as T, error: null }
  } catch {
    return { data: null, error: { message: 'Network error. Please try again.' } }
  }
}

export const isFirebaseEnabled = isFirebaseConfigured()

export const authClient = {
  signIn: {
    email: async (input: { email: string; password: string; loginAs?: UserRole; clubTitle?: string }) => {
      if (isFirebaseConfigured()) {
        try {
          const idToken = await firebaseSignInEmail(input.email, input.password)
          return postAuth('firebase-session', {
            idToken,
            mode: 'sign-in',
            accountType: input.loginAs ?? 'member',
            clubTitle: input.clubTitle,
          })
        } catch (err) {
          return { data: null, error: { message: mapFirebaseError(err) } }
        }
      }
      return postAuth('sign-in/email', input)
    },
    google: async (opts?: { mode?: 'sign-in' | 'sign-up'; accountType?: UserRole; clubTitle?: string; adminCode?: string }) => {
      if (!isFirebaseConfigured()) {
        return { data: null, error: { message: 'Google sign-in requires Firebase configuration.' } }
      }
      try {
        const { idToken, name } = await firebaseSignInGoogle()
        return postAuth('firebase-session', {
          idToken,
          name,
          mode: opts?.mode ?? 'sign-in',
          accountType: opts?.accountType ?? 'member',
          clubTitle: opts?.clubTitle,
          adminCode: opts?.adminCode,
        })
      } catch (err) {
        return { data: null, error: { message: mapFirebaseError(err) } }
      }
    },
  },
  signUp: {
    email: async (input: {
      name: string
      email: string
      password: string
      department?: string
      batch?: string
      accountType?: UserRole
      clubTitle?: ClubLeadTitle
      adminCode?: string
    }) => {
      if (isFirebaseConfigured()) {
        try {
          const idToken = await firebaseSignUpEmail(input.name, input.email, input.password)
          return postAuth('firebase-session', {
            idToken,
            name: input.name,
            department: input.department,
            batch: input.batch,
            mode: 'sign-up',
            accountType: input.accountType ?? 'member',
            clubTitle: input.clubTitle,
            adminCode: input.adminCode,
          })
        } catch (err) {
          return { data: null, error: { message: mapFirebaseError(err) } }
        }
      }
      return postAuth('sign-up/email', input)
    },
  },
  signOut: async () => {
    try {
      await firebaseSignOut()
    } catch {
      // ignore firebase sign-out cleanup error
    }
    return postAuth('sign-out')
  },
  requestPasswordReset: async (input: { email: string; redirectTo?: string }) => {
    if (isFirebaseConfigured()) {
      try {
        await firebaseResetPassword(input.email)
        return { data: { status: true }, error: null }
      } catch (err) {
        return { data: null, error: { message: mapFirebaseError(err) } }
      }
    }
    return postAuth<{ status?: boolean; previewResetUrl?: string }>('request-password-reset', input)
  },
  resetPassword: (input: { newPassword: string; token: string }) =>
    postAuth('reset-password', input),
}
