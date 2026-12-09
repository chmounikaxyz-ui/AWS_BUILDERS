'use client'

import { useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { authClient } from '@/lib/auth/client'
import {
  ArrowRight, ArrowUpRight, AtSign, CalendarDays, CheckCircle2, Cloud, Code2,
  Compass, ExternalLink, Heart, Layers, Lightbulb, LogOut, MapPin, Menu, MessageCircle,
  Network, Sparkles, Terminal, Users, X,
} from 'lucide-react'
import type { ClubProject, PortalEventItem } from '@/lib/portal-types'
import { formatActivityDate, formatActivityTime } from '@/lib/event-formatting'

const programs = [
  {
    number: '01',
    icon: Compass,
    title: 'Learn by exploring',
    description: 'Follow structured, beginner-friendly paths into cloud computing, IAM, networking, and modern serverless architecture.',
    note: 'LEARNING PATHS',
    highlights: [
      'Weekly beginner-friendly cloud fundamentals & IAM labs',
      'Curated study guides for AWS Cloud Practitioner prep',
      'Peer office hours with zero gatekeeping',
    ],
    ctaLabel: 'Start in Activities',
    ctaHref: '/member/dashboard',
  },
  {
    number: '02',
    icon: Code2,
    title: 'Build things that matter',
    description: 'Turn concepts into real deployments through guided challenges, weekend build sprints, and a live portfolio showcase.',
    note: 'HANDS-ON PROJECTS',
    highlights: [
      'Weekend build sprints using Lambda, API Gateway & S3',
      'Showcase your GitHub repos & live demos to the club',
      'Earn builder points & community applause',
    ],
    ctaLabel: 'Browse student projects',
    ctaHref: '/projects',
  },
  {
    number: '03',
    icon: Network,
    title: 'Grow with your people',
    description: 'Collaborate across departments, review architectures together, and connect with mentors and curious peers.',
    note: 'PEER COMMUNITY',
    highlights: [
      'Cross-department project teams & demo nights',
      'Active WhatsApp & meetup community calendar',
      'Mentorship from senior student builders',
    ],
    ctaLabel: 'See upcoming gatherings',
    ctaHref: '/events',
  },
]

export default function PublicHomepage({
  events,
  projects,
  userName,
}: {
  events: PortalEventItem[]
  projects: ClubProject[]
  userName: string | null
}) {
  const router = useRouter()
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [selectedEvent, setSelectedEvent] = useState<PortalEventItem | null>(null)
  const [selectedProgram, setSelectedProgram] = useState<(typeof programs)[number] | null>(null)
  const [signingOut, setSigningOut] = useState(false)

  const isSignedIn = Boolean(userName)
  const firstName = userName ? userName.trim().split(/\s+/)[0] : ''

  async function handleSignOut() {
    setSigningOut(true)
    try {
      await authClient.signOut()
      router.refresh()
    } finally {
      setSigningOut(false)
    }
  }

  const featuredProject = projects.find((p) => p.featured) ?? projects[0] ?? null
  const secondaryProjects = projects.filter((p) => p.id !== featuredProject?.id).slice(0, 2)
  const nextEvent = events[0] ?? null

  return (
    <main className="public-home font-sans">
      <header className="public-nav-wrap">
        <nav className="public-nav" aria-label="Public navigation">
          <Link className="public-brand" href="/" aria-label="AWS Builders Club home">
            <span className="public-brand-icon"><Cloud size={20} strokeWidth={2.3} /></span>
            <span className="public-brand-text">
              <strong>BUILDERS CLUB</strong>
              <small>STUDENT CLOUD COMMUNITY</small>
            </span>
          </Link>

          <div className="public-links">
            <a href="#about">Community</a>
            <a href="#programs">Tracks</a>
            <Link href="/events">Events</Link>
            <Link href="/projects">Projects</Link>
          </div>

          <div className="public-nav-actions">
            {isSignedIn ? (
              <>
                <span className="public-nav-user">Hi, {firstName}</span>
                <Link className="public-nav-cta" href="/member/dashboard">
                  Member portal <ArrowUpRight size={15} />
                </Link>
                <button type="button" className="public-nav-signout" onClick={handleSignOut} disabled={signingOut} title="Sign out">
                  <LogOut size={15} />
                  <span>{signingOut ? 'Signing out…' : 'Sign out'}</span>
                </button>
              </>
            ) : (
              <>
                <Link className="public-nav-signin" href="/sign-in">Sign in</Link>
                <Link className="public-nav-cta" href="/sign-up">
                  Create account <ArrowUpRight size={15} />
                </Link>
              </>
            )}
            <button
              type="button"
              className="public-mobile-link"
              aria-label={mobileMenuOpen ? 'Close menu' : 'Open menu'}
              onClick={() => setMobileMenuOpen((prev) => !prev)}
            >
              {mobileMenuOpen ? <X size={20} /> : <Menu size={20} />}
            </button>
          </div>
        </nav>

        {mobileMenuOpen && (
          <div className="public-mobile-drawer">
            <a href="#about" onClick={() => setMobileMenuOpen(false)}>Community</a>
            <a href="#programs" onClick={() => setMobileMenuOpen(false)}>Learning Tracks</a>
            <Link href="/events" onClick={() => setMobileMenuOpen(false)}>Upcoming Events</Link>
            <Link href="/projects" onClick={() => setMobileMenuOpen(false)}>Student Projects</Link>
            {!isSignedIn && <Link href="/sign-in" onClick={() => setMobileMenuOpen(false)}>Sign in</Link>}
            {isSignedIn && (
              <button type="button" className="public-mobile-signout" onClick={() => { setMobileMenuOpen(false); void handleSignOut() }}>
                Sign out ({firstName})
              </button>
            )}
            <Link href={isSignedIn ? '/member/dashboard' : '/sign-up'} className="public-mobile-drawer-cta" onClick={() => setMobileMenuOpen(false)}>
              {isSignedIn ? 'Open member portal' : 'Create your account'} <ArrowRight size={15} />
            </Link>
          </div>
        )}
      </header>

      <section className="public-hero-band" aria-labelledby="hero-title">
        <div className="public-hero">
          <div className="public-hero-copy">
            <span className="public-pill-badge">
              <span className="photo-label-dot" />
              INDEPENDENT STUDENT CLOUD COMMUNITY
            </span>
            <h1 id="hero-title">
              Curious minds.<br />
              Cloud ideas <em>made real.</em>
            </h1>
            <p className="public-hero-lede">
              A student-led engineering community where you learn AWS and modern cloud architecture by shipping real projects, joining hands-on workshops, and growing alongside peers.
            </p>
            <div className="public-hero-actions">
              <Link className="public-button public-button-primary" href={isSignedIn ? '/member/dashboard' : '/sign-up'}>
                {isSignedIn ? 'Open member portal' : 'Create free account'} <ArrowRight size={16} />
              </Link>
              {!isSignedIn && (
                <Link className="public-button public-button-secondary" href="/sign-in">
                  Sign in
                </Link>
              )}
              <Link className="public-button public-button-secondary" href="/events">
                Explore events <CalendarDays size={15} />
              </Link>
            </div>
            <div className="public-hero-stats">
              <div>
                <strong>{events.length}</strong>
                <span>Upcoming sessions</span>
              </div>
              <div>
                <strong>{projects.length}</strong>
                <span>Member builds</span>
              </div>
              <div>
                <strong>Student-Led</strong>
                <span>Cloud community</span>
              </div>
            </div>
          </div>

          <div className="public-hero-visual">
            <div className="public-hero-image">
              <Image
                src="/community-workshop.png"
                alt="Students collaborating around laptops at an AWS Builders Club workshop"
                fill
                priority
                sizes="(max-width: 900px) 100vw, 50vw"
                className="workshop-photo"
              />
              <div className="image-scrim" />
              <div className="photo-label"><span className="photo-label-dot" /> HANDS-ON LEARNING</div>
              {nextEvent ? (
                <button type="button" className="photo-note photo-note-btn" onClick={() => setSelectedEvent(nextEvent)}>
                  <span className="photo-note-icon"><CalendarDays size={18} /></span>
                  <span className="photo-note-copy">
                    <small>NEXT SESSION · {formatActivityDate(nextEvent.date, nextEvent.timezone).month} {formatActivityDate(nextEvent.date, nextEvent.timezone).day}</small>
                    <strong>{nextEvent.title}</strong>
                  </span>
                  <ArrowUpRight size={16} />
                </button>
              ) : (
                <Link href="/events" className="photo-note" style={{ textDecoration: 'none' }}>
                  <span className="photo-note-icon"><Cloud size={18} /></span>
                  <span className="photo-note-copy">
                    <small>LEARN BY MAKING</small>
                    <strong>Explore club workshops</strong>
                  </span>
                  <ArrowUpRight size={16} />
                </Link>
              )}
            </div>
          </div>
        </div>
      </section>

      <section className="public-intro" id="about" aria-labelledby="about-title">
        <div className="public-container public-intro-grid">
          <div className="intro-aside">
            <span className="public-eyebrow"><span /> WHO WE ARE</span>
            <h3>Built by students,<br />for curious builders.</h3>
            <p className="independent-note">
              <Lightbulb size={16} />
              <span>An independent student initiative. Not affiliated with or endorsed by Amazon Web Services.</span>
            </p>
          </div>
          <div className="intro-content">
            <h2 id="about-title">
              Technology moves fast.<br />
              <span>It’s better when we build together.</span>
            </h2>
            <p>
              AWS Builders Club bridges the gap between reading documentation and deploying production systems. Bring a question, a weekend experiment, or a project you want feedback on — our workshops, challenges, and peer reviews help you turn curiosity into real engineering confidence.
            </p>
            <div className="intro-pillars">
              <div><CheckCircle2 size={16} /><span>Real cloud sandbox labs</span></div>
              <div><Terminal size={16} /><span>Guided weekly challenges</span></div>
              <div><Layers size={16} /><span>Open student project showcase</span></div>
            </div>
          </div>
        </div>
      </section>

      <section className="public-programs" id="programs" aria-labelledby="programs-title">
        <div className="public-container">
          <div className="public-section-heading">
            <div>
              <span className="public-eyebrow"><span /> HOW WE BUILD</span>
              <h2 id="programs-title">A clear path from<br /><span>first idea to live deploy.</span></h2>
            </div>
            <p>Start with fundamentals, ship real cloud projects, and learn alongside peers who enjoy building.</p>
          </div>

          <div className="program-grid">
            {programs.map((program) => {
              const Icon = program.icon
              return (
                <article className="program-card" key={program.title}>
                  <div className="program-card-top">
                    <span className="program-icon"><Icon size={20} /></span>
                    <span className="program-number">{program.number}</span>
                  </div>
                  <span className="program-note">{program.note}</span>
                  <h3>{program.title}</h3>
                  <p>{program.description}</p>
                  <button type="button" className="program-link program-link-btn" onClick={() => setSelectedProgram(program)}>
                    Explore this track <ArrowRight size={14} />
                  </button>
                </article>
              )
            })}
          </div>
        </div>
      </section>

      <section className="public-events" id="events" aria-labelledby="events-title">
        <div className="public-container public-events-grid">
          <div className="events-copy">
            <span className="public-eyebrow"><span /> ON THE CLUB CALENDAR</span>
            <h2 id="events-title">Good things happen<br />when we <em>build together.</em></h2>
            <p>Interactive workshops, architecture Q&amp;As, and build sprints designed to take you from concept to deployed code in a single session.</p>
            <div className="events-copy-links">
              <Link href="/events" className="public-button public-button-amber">
                View full calendar <ArrowRight size={15} />
              </Link>
              <Link href="/member/dashboard" className="public-text-link">
                RSVP in member portal <ArrowUpRight size={15} />
              </Link>
            </div>
          </div>

          <div className="event-preview-card">
            <div className="event-preview-heading">
              <span>UPCOMING SESSIONS</span>
              <span>{events.length ? `${events.length} published` : 'UPDATED WEEKLY'}</span>
            </div>
            {events.length ? (
              <div className="preview-event-list">
                {events.slice(0, 3).map((activity) => {
                  const date = formatActivityDate(activity.date, activity.timezone)
                  return (
                    <article className="preview-event" key={activity.slug}>
                      <div className="preview-date"><strong>{date.day}</strong><span>{date.month}</span></div>
                      <div className="preview-event-copy">
                        <span className="preview-type">{activity.eventType.toUpperCase()} · {activity.rsvpCount} GOING</span>
                        <h3>{activity.title}</h3>
                        <p>{formatActivityTime(activity.date, activity.timezone)} · {activity.location}</p>
                      </div>
                      <button
                        type="button"
                        className="preview-arrow"
                        aria-label={`View details for ${activity.title}`}
                        onClick={() => setSelectedEvent(activity)}
                      >
                        <ArrowUpRight size={17} />
                      </button>
                    </article>
                  )
                })}
              </div>
            ) : (
              <p className="empty-preview-events">No upcoming activities are published yet. New listings are added here each week.</p>
            )}
            <div className="event-card-footer">
              <span><span className="photo-label-dot" /> Open to all students</span>
              <Link href="/events">All {events.length} sessions <ArrowRight size={14} /></Link>
            </div>
          </div>
        </div>
      </section>

      <section className="public-projects" id="projects" aria-labelledby="projects-title">
        <div className="public-container">
          <div className="public-section-heading project-heading">
            <div>
              <span className="public-eyebrow"><span /> MADE BY MEMBERS</span>
              <h2 id="projects-title">Ideas deserve<br /><span>to leave the notebook.</span></h2>
            </div>
            <div className="project-heading-aside">
              <p>Explore tools, serverless APIs, and cloud experiments built and shared by our student community.</p>
              <Link href="/projects" className="public-text-link-dark">
                Browse all {projects.length} projects <ArrowRight size={15} />
              </Link>
            </div>
          </div>

          <div className="showcase-grid">
            {featuredProject ? (
              <article className="showcase-feature">
                <div className="showcase-art">
                  <div className="showcase-window">
                    <div className="window-dots"><i /><i /><i /></div>
                    <div className="window-cloud"><Cloud size={32} /></div>
                    <span>{featuredProject.tags.slice(0, 3).join(' · ') || 'PROJECT SHOWCASE'}</span>
                  </div>
                  <span className="showcase-art-label">FEATURED BUILD · {featuredProject.likeCount} APPLAUSE</span>
                </div>
                <div className="showcase-caption">
                  <div>
                    <span className="showcase-meta">{featuredProject.authorName.toUpperCase()} · {featuredProject.authorDept.toUpperCase()}</span>
                    <h3>{featuredProject.title}</h3>
                    <p>{featuredProject.summary}</p>
                  </div>
                  <Link href="/projects" className="showcase-open-btn" aria-label={`Explore ${featuredProject.title}`}>
                    <ArrowUpRight size={18} />
                  </Link>
                </div>
              </article>
            ) : (
              <article className="showcase-mini-card" style={{ justifyContent: 'center', minHeight: '220px' }}>
                <span className="showcase-aside-label">MEMBER SHOWCASE</span>
                <h3>No projects published yet</h3>
                <p>Projects submitted by registered club members will appear here once shared.</p>
                <div className="showcase-mini-foot">
                  <span>Open to all members</span>
                  <Link href="/projects">Projects page <ArrowRight size={13} /></Link>
                </div>
              </article>
            )}

            <div className="showcase-stack">
              {secondaryProjects.map((proj) => (
                <article className="showcase-mini-card" key={proj.id}>
                  <div className="showcase-mini-top">
                    <span className="showcase-aside-label">{proj.tags[0] || 'COMMUNITY BUILD'}</span>
                    <span className="showcase-likes"><Heart size={13} /> {proj.likeCount}</span>
                  </div>
                  <h3>{proj.title}</h3>
                  <p>{proj.summary}</p>
                  <div className="showcase-mini-foot">
                    <span>{proj.authorName} · {proj.authorDept}</span>
                    <Link href="/projects">Inspect <ArrowRight size={13} /></Link>
                  </div>
                </article>
              ))}

              <article className="showcase-cta-card">
                <div>
                  <span className="showcase-aside-label">BUILD IN GOOD COMPANY</span>
                  <h3>Built something cool? Share it with the club.</h3>
                </div>
                <Link href="/member/dashboard" className="public-button public-button-primary">
                  Share a project <ArrowUpRight size={15} />
                </Link>
              </article>
            </div>
          </div>
        </div>
      </section>

      <section className="public-join" id="join" aria-labelledby="join-title">
        <div className="public-container public-join-inner">
          <div className="public-join-copy">
            <span className="public-eyebrow"><span /> YOUR NEXT STEP</span>
            <h2 id="join-title">Ready to build your<br /><em>next cloud project?</em></h2>
            <p>Create your free member account to track challenges, RSVP to workshops, earn leaderboard points, and showcase your builds.</p>
            <div className="public-join-badges">
              <span><Sparkles size={14} /> Connect. Build. Share. Get Certified.</span>
            </div>
          </div>

          <div className="join-actions">
            <Link className="public-button public-button-light" href={isSignedIn ? '/member/dashboard' : '/sign-up'}>
              {isSignedIn ? 'Open member portal' : 'Create your free account'} <ArrowRight size={16} />
            </Link>
            <div className="join-social-links">
              <a className="public-text-link" href="https://chat.whatsapp.com/IOserFk7IEFHQY3mzi1UQT" target="_blank" rel="noopener noreferrer">
                <MessageCircle size={15} /> WhatsApp community <ArrowUpRight size={14} />
              </a>
              <a className="public-text-link" href="https://www.instagram.com/aws_builders_club/" target="_blank" rel="noopener noreferrer">
                <AtSign size={15} /> Instagram <ArrowUpRight size={14} />
              </a>
            </div>
          </div>
        </div>
      </section>

      <footer className="public-footer-wrap">
        <div className="public-footer">
          <div className="public-footer-brand">
            <Link className="public-brand" href="/" aria-label="AWS Builders Club home">
              <span className="public-brand-icon"><Cloud size={18} /></span>
              <span className="public-brand-text">
                <strong>BUILDERS CLUB</strong>
                <small>Learn Together. Build Together.</small>
              </span>
            </Link>
            <p className="footer-independence">Independent student community · Not affiliated with or endorsed by Amazon Web Services.</p>
          </div>
          <div className="public-footer-links">
            <Link href="/events">Gatherings</Link>
            <Link href="/projects">Projects</Link>
            <Link href="/member/dashboard">Member Portal</Link>
            <Link href="/sign-in">Sign in</Link>
          </div>
        </div>
      </footer>

      {selectedEvent && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="public-event-modal-title">
          <div className="modal-card">
            <div className="modal-header">
              <div>
                <span className="eyebrow"><span className="eyebrow-line" /> {selectedEvent.eventType.toUpperCase()}</span>
                <h3 id="public-event-modal-title">{selectedEvent.title}</h3>
              </div>
              <button type="button" className="icon-button" aria-label="Close modal" onClick={() => setSelectedEvent(null)}><X size={18} /></button>
            </div>
            <div className="modal-body">
              <p className="modal-meta-line"><CalendarDays size={14} /> {formatActivityDate(selectedEvent.date, selectedEvent.timezone).month} {formatActivityDate(selectedEvent.date, selectedEvent.timezone).day} · {formatActivityTime(selectedEvent.date, selectedEvent.timezone)}</p>
              <p className="modal-meta-line"><MapPin size={14} /> {selectedEvent.location}</p>
              <p className="modal-meta-line"><Users size={14} /> {selectedEvent.rsvpCount} members attending</p>
              {selectedEvent.description && <p className="modal-copy">{selectedEvent.description}</p>}
            </div>
            <div className="modal-actions">
              {selectedEvent.registrationUrl && (
                <a className="outline-button" href={selectedEvent.registrationUrl} target="_blank" rel="noopener noreferrer">
                  External link <ExternalLink size={13} />
                </a>
              )}
              <Link className="primary-button" style={{ textDecoration: 'none' }} href="/member/dashboard">
                {isSignedIn ? 'Manage RSVP in portal' : 'Sign in to RSVP'} <ArrowRight size={14} />
              </Link>
            </div>
          </div>
        </div>
      )}

      {selectedProgram && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="program-modal-title">
          <div className="modal-card">
            <div className="modal-header">
              <div>
                <span className="eyebrow"><span className="eyebrow-line" /> {selectedProgram.note}</span>
                <h3 id="program-modal-title">{selectedProgram.title}</h3>
              </div>
              <button type="button" className="icon-button" aria-label="Close modal" onClick={() => setSelectedProgram(null)}><X size={18} /></button>
            </div>
            <div className="modal-body">
              <p className="modal-copy">{selectedProgram.description}</p>
              <ul className="modal-list">
                {selectedProgram.highlights.map((item) => (
                  <li key={item}><Heart size={13} /> {item}</li>
                ))}
              </ul>
            </div>
            <div className="modal-actions">
              <button type="button" className="outline-button" onClick={() => setSelectedProgram(null)}>Close</button>
              <Link className="primary-button" style={{ textDecoration: 'none' }} href={selectedProgram.ctaHref}>
                {selectedProgram.ctaLabel} <ArrowRight size={14} />
              </Link>
            </div>
          </div>
        </div>
      )}
    </main>
  )
}
