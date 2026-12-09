'use client'

import { useState } from 'react'
import type { AvatarPresetId } from '@/lib/portal-types'

function AvatarGraphic({ preset }: { preset: AvatarPresetId }) {
  switch (preset) {
    case 'cloud-architect':
      return (
        <svg viewBox="0 0 36 36" fill="none" className="avatar-svg" aria-hidden="true">
          <circle cx="18" cy="13.5" r="5.5" fill="currentColor" opacity="0.92" />
          <path d="M8.5 29c1.2-5.2 5-8 9.5-8s8.3 2.8 9.5 8" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
          <path d="M12.5 11.5c.8-2.8 3-4.5 5.5-4.5s4.7 1.7 5.5 4.5" stroke="#ff9900" strokeWidth="2" strokeLinecap="round" />
        </svg>
      )
    case 'terminal-coder':
      return (
        <svg viewBox="0 0 36 36" fill="none" className="avatar-svg" aria-hidden="true">
          <rect x="6" y="8" width="24" height="20" rx="5" stroke="currentColor" strokeWidth="2.2" />
          <path d="M12 15.5l4 3-4 3" stroke="#ff9900" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M18.5 21.5H24" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
        </svg>
      )
    case 'rocket-founder':
      return (
        <svg viewBox="0 0 36 36" fill="none" className="avatar-svg" aria-hidden="true">
          <path d="M18 6c4.2 3.2 6.2 8.2 5.4 14.2l-5.4 3.3-5.4-3.3C11.8 14.2 13.8 9.2 18 6z" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" />
          <circle cx="18" cy="14.5" r="2.2" fill="#ff9900" />
          <path d="M14.5 24.5l-2.5 3.5m9.5-3.5l2.5 3.5M18 25.5v4" stroke="#ff9900" strokeWidth="2" strokeLinecap="round" />
        </svg>
      )
    case 'bot-assistant':
      return (
        <svg viewBox="0 0 36 36" fill="none" className="avatar-svg" aria-hidden="true">
          <path d="M18 6v3.5" stroke="#ff9900" strokeWidth="2.2" strokeLinecap="round" />
          <circle cx="18" cy="5.5" r="1.6" fill="#ff9900" />
          <rect x="8" y="10.5" width="20" height="16" rx="5.5" stroke="currentColor" strokeWidth="2.2" />
          <circle cx="14.5" cy="17.5" r="1.8" fill="currentColor" />
          <circle cx="21.5" cy="17.5" r="1.8" fill="currentColor" />
          <path d="M14 22h8" stroke="#ff9900" strokeWidth="2" strokeLinecap="round" />
        </svg>
      )
    case 'shield-guardian':
      return (
        <svg viewBox="0 0 36 36" fill="none" className="avatar-svg" aria-hidden="true">
          <path d="M18 6.5l9 3.6v7.2c0 5.9-3.8 10.6-9 12.4-5.2-1.8-9-6.5-9-12.4v-7.2l9-3.6z" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" />
          <path d="M14.5 18l2.5 2.5 4.8-5" stroke="#ff9900" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      )
    case 'planet-explorer':
      return (
        <svg viewBox="0 0 36 36" fill="none" className="avatar-svg" aria-hidden="true">
          <circle cx="18" cy="18" r="6.5" stroke="currentColor" strokeWidth="2.2" />
          <ellipse cx="18" cy="18" rx="12.5" ry="4.5" transform="rotate(-24 18 18)" stroke="#ff9900" strokeWidth="2" />
          <circle cx="26.5" cy="12" r="1.6" fill="#ff9900" />
        </svg>
      )
    case 'spark-designer':
      return (
        <svg viewBox="0 0 36 36" fill="none" className="avatar-svg" aria-hidden="true">
          <path d="M18 6.5l2.8 7.9 7.9 2.8-7.9 2.8-2.8 7.9-2.8-7.9-7.9-2.8 7.9-2.8L18 6.5z" stroke="currentColor" strokeWidth="2.1" strokeLinejoin="round" />
          <circle cx="18" cy="17.2" r="2.2" fill="#ff9900" />
        </svg>
      )
    default:
      return null
  }
}

export default function MemberAvatar({
  initials = 'BC',
  tone = 'avatar-orange',
  size = 'avatar-md',
  avatarId = 'cloud-architect',
  avatarUrl = '',
  alt = '',
}: {
  initials?: string
  tone?: string
  size?: string
  avatarId?: AvatarPresetId
  avatarUrl?: string
  alt?: string
}) {
  const [imgFailed, setImgFailed] = useState(false)
  const cleanUrl = avatarUrl.trim()

  if (cleanUrl && !imgFailed) {
    return (
      <span className={`avatar ${tone} ${size} avatar-photo-wrap`}>
        <img
          src={cleanUrl}
          alt={alt}
          className="avatar-photo-img"
          onError={() => setImgFailed(true)}
        />
      </span>
    )
  }

  return (
    <span className={`avatar ${tone} ${size}`} aria-hidden="true">
      {avatarId === 'initials' ? initials : <AvatarGraphic preset={avatarId} />}
    </span>
  )
}
