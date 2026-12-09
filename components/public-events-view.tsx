'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { ArrowLeft, ArrowRight, ArrowUpRight, CalendarDays, Cloud, ExternalLink, MapPin, Search, Users } from 'lucide-react'
import type { PortalEventItem } from '@/lib/portal-types'
import { formatActivityDate, formatActivityTime } from '@/lib/event-formatting'

export default function PublicEventsView({
  events,
  userName,
}: {
  events: PortalEventItem[]
  userName: string | null
}) {
  const isSignedIn = Boolean(userName)
  const [filter, setFilter] = useState<'All' | 'Workshop' | 'Meetup' | 'Community' | 'Online'>('All')
  const [query, setQuery] = useState('')

  const filtered = useMemo(() => {
    return events.filter((ev) => {
      if (filter === 'Online') {
        if (!ev.location.toLowerCase().includes('online')) return false
      } else if (filter !== 'All' && ev.eventType !== filter) {
        return false
      }
      if (!query.trim()) return true
      const q = query.toLowerCase()
      return `${ev.title} ${ev.location} ${ev.description ?? ''}`.toLowerCase().includes(q)
    })
  }, [events, filter, query])

  return (
    <main className="public-home font-sans" style={{ minHeight: '100vh' }}>
      <header className="public-nav-wrap">
        <nav className="public-nav" aria-label="Public navigation">
          <Link className="public-brand" href="/">
            <span className="public-brand-icon"><Cloud size={20} strokeWidth={2.3} /></span>
            <span className="public-brand-text">
              <strong>BUILDERS CLUB</strong>
              <small>STUDENT CLOUD COMMUNITY</small>
            </span>
          </Link>
          <div className="public-links">
            <Link href="/">Home</Link>
            <Link href="/events" style={{ color: '#c77700' }}>Events</Link>
            <Link href="/projects">Projects</Link>
          </div>
          <div className="public-nav-actions">
            {isSignedIn ? (
              <Link className="public-nav-cta" href="/member/dashboard">
                Member portal <ArrowUpRight size={15} />
              </Link>
            ) : (
              <>
                <Link className="public-nav-signin" href="/sign-in">Sign in</Link>
                <Link className="public-nav-cta" href="/sign-up">
                  Create account <ArrowUpRight size={15} />
                </Link>
              </>
            )}
          </div>
        </nav>
      </header>

      <section className="subpage-shell">
        <Link href="/" className="auth-back-link" style={{ marginBottom: '18px' }}>
          <ArrowLeft size={14} /> Back to home
        </Link>

        <div className="subpage-header">
          <div>
            <span className="public-eyebrow"><span /> CLUB CALENDAR</span>
            <h1>Upcoming Gatherings & Workshops</h1>
            <p>Hands-on labs, peer study sessions, and build sprints open to all students.</p>
          </div>
          <Link className="primary-button" style={{ textDecoration: 'none' }} href="/member/dashboard">
            {isSignedIn ? 'RSVP in member portal' : 'Sign in to RSVP'} <ArrowRight size={15} />
          </Link>
        </div>

        <div className="filter-bar">
          <div className="filter-pills">
            {(['All', 'Workshop', 'Meetup', 'Community', 'Online'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                className={`filter-pill ${filter === tab ? 'filter-pill-active' : ''}`}
                onClick={() => setFilter(tab)}
              >
                {tab}
              </button>
            ))}
          </div>
          <label className="search-box" style={{ background: '#fff' }}>
            <Search size={15} />
            <input
              aria-label="Search upcoming events"
              placeholder="Search sessions..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
        </div>

        <div className="public-card-grid">
          {filtered.length ? filtered.map((ev) => {
            const d = formatActivityDate(ev.date, ev.timezone)
            return (
              <article className="panel" key={ev.slug} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px' }}>
                  <div className={`event-date ${ev.eventType === 'Meetup' ? 'event-blue' : 'event-orange'}`}>
                    <strong>{d.day}</strong>
                    <span>{d.month}</span>
                  </div>
                  <span className="sample-label">{ev.eventType.toUpperCase()}</span>
                </div>
                <div>
                  <h2 style={{ margin: '0 0 6px', fontSize: '16px', color: 'var(--navy)' }}>{ev.title}</h2>
                  {ev.description && <p style={{ margin: 0, color: '#69798b', fontSize: '12px', lineHeight: 1.6 }}>{ev.description}</p>}
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', color: '#708094', fontSize: '11px', marginTop: 'auto' }}>
                  <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}><CalendarDays size={13} /> {formatActivityTime(ev.date, ev.timezone)}</span>
                  <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}><MapPin size={13} /> {ev.location}</span>
                  <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}><Users size={13} /> {ev.rsvpCount} members going</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px', paddingTop: '10px', borderTop: '1px solid var(--line)' }}>
                  <Link href="/member/dashboard" className="text-link" style={{ textDecoration: 'none' }}>
                    {isSignedIn ? 'Manage RSVP' : 'Sign in to RSVP'} <ArrowRight size={13} />
                  </Link>
                  {ev.registrationUrl && (
                    <a className="outline-button" href={ev.registrationUrl} target="_blank" rel="noopener noreferrer">
                      Community link <ExternalLink size={12} />
                    </a>
                  )}
                </div>
              </article>
            )
          }) : (
            <div className="panel" style={{ gridColumn: '1 / -1', textAlign: 'center', padding: '36px 20px', color: '#718096' }}>
              No upcoming gatherings match your filter. Try another category or check back soon.
            </div>
          )}
        </div>
      </section>
    </main>
  )
}
