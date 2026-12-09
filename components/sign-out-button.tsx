'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { LogOut } from 'lucide-react'
import { authClient } from '@/lib/auth/client'

export default function SignOutButton() {
  const router = useRouter()
  const [pending, setPending] = useState(false)

  async function handleSignOut() {
    setPending(true)
    try {
      await authClient.signOut()
    } finally {
      router.replace('/')
      router.refresh()
      setPending(false)
    }
  }

  return (
    <button className="auth-signout" type="button" onClick={handleSignOut} disabled={pending}>
      <LogOut size={15} aria-hidden="true" />
      <span>{pending ? 'Signing out…' : 'Sign out'}</span>
    </button>
  )
}
