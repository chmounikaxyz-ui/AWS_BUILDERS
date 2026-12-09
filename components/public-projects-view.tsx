'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { ArrowLeft, ArrowRight, ArrowUpRight, Cloud, Code2, ExternalLink, Heart, Paperclip, Search } from 'lucide-react'
import type { ClubProject } from '@/lib/portal-types'
import MemberAvatar from '@/components/member-avatar'

export default function PublicProjectsView({
  projects,
  userName,
}: {
  projects: ClubProject[]
  userName: string | null
}) {
  const isSignedIn = Boolean(userName)
  const [query, setQuery] = useState('')
  const [selectedTag, setSelectedTag] = useState('ALL')

  const allTags = useMemo(() => {
    const set = new Set<string>(['ALL'])
    for (const p of projects) {
      for (const t of p.tags) set.add(t)
    }
    return [...set]
  }, [projects])

  const filtered = useMemo(() => {
    return projects.filter((p) => {
      if (selectedTag !== 'ALL' && !p.tags.includes(selectedTag)) return false
      if (!query.trim()) return true
      const q = query.toLowerCase()
      const coNames = p.collaborators.map((c) => c.name).join(' ')
      return `${p.title} ${p.summary} ${p.authorName} ${coNames} ${p.tags.join(' ')}`.toLowerCase().includes(q)
    })
  }, [projects, selectedTag, query])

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
            <Link href="/events">Events</Link>
            <Link href="/projects" style={{ color: '#c77700' }}>Projects</Link>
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
            <span className="public-eyebrow"><span /> STUDENT SHOWCASE</span>
            <h1>Projects Built by Members</h1>
            <p>Real cloud experiments, open-source tools, and weekend sprint builds shared by our student community.</p>
          </div>
          <Link className="primary-button" style={{ textDecoration: 'none' }} href="/member/dashboard">
            {isSignedIn ? 'Share your project' : 'Sign in to share yours'} <ArrowRight size={15} />
          </Link>
        </div>

        <div className="filter-bar">
          <div className="filter-pills">
            {allTags.slice(0, 7).map((tag) => (
              <button
                key={tag}
                type="button"
                className={`filter-pill ${selectedTag === tag ? 'filter-pill-active' : ''}`}
                onClick={() => setSelectedTag(tag)}
              >
                {tag}
              </button>
            ))}
          </div>
          <label className="search-box" style={{ background: '#fff' }}>
            <Search size={15} />
            <input
              aria-label="Search student projects"
              placeholder="Search projects..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
        </div>

        <div className="public-card-grid">
          {filtered.length ? filtered.map((project) => (
            <article className="panel" key={project.id} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px' }}>
                <span className="activity-symbol tone-blue"><Code2 size={17} /></span>
                <div className="project-tags" style={{ flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                  {project.featured && <span style={{ color: '#c47b00' }}>FEATURED</span>}
                  {project.tags.slice(0, 2).map((t) => <span key={t}>{t}</span>)}
                </div>
              </div>
              <div>
                <h2 style={{ margin: '0 0 6px', fontSize: '16px', color: 'var(--navy)' }}>{project.title}</h2>
                <p style={{ margin: 0, color: '#69798b', fontSize: '12px', lineHeight: 1.6 }}>{project.summary}</p>
                {project.collaborators.length > 0 && (
                  <p style={{ margin: '8px 0 0', fontSize: '11px', color: '#166534', fontWeight: 600 }}>
                    Built with: {[project.authorName, ...project.collaborators.map((c) => c.name)].join(', ')}
                  </p>
                )}
              </div>
              <div className="project-author" style={{ marginTop: 'auto' }}>
                <MemberAvatar
                  initials={project.authorInitials}
                  tone={project.authorColor}
                  size="avatar-sm"
                  avatarId={project.authorAvatarId}
                  avatarUrl={project.authorAvatarUrl}
                />
                <span>
                  <strong>{project.authorName}</strong>
                  <small>{project.authorDept} · {project.authorBatch}</small>
                </span>
                <span style={{ marginLeft: 'auto', display: 'inline-flex', alignItems: 'center', gap: '5px', color: '#708094', fontSize: '11px' }}>
                  <Heart size={13} /> {project.likeCount}
                </span>
              </div>
              {(project.repoUrl || project.demoUrl || project.pptUrl || project.docUrl || project.pptFile || project.docFile) && (
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  {project.repoUrl && (
                    <a className="outline-button" href={project.repoUrl} target="_blank" rel="noopener noreferrer">
                      GitHub <ExternalLink size={12} />
                    </a>
                  )}
                  {project.demoUrl && (
                    <a className="outline-button" href={project.demoUrl} target="_blank" rel="noopener noreferrer">
                      Deployment <ExternalLink size={12} />
                    </a>
                  )}
                  {project.pptFile && (
                    <a className="outline-button" href={`/api/projects/file/${encodeURIComponent(project.pptFile)}`} target="_blank" rel="noopener noreferrer">
                      <Paperclip size={12} /> PPT
                    </a>
                  )}
                  {project.pptUrl && (
                    <a className="outline-button" href={project.pptUrl} target="_blank" rel="noopener noreferrer">
                      Slides <ExternalLink size={12} />
                    </a>
                  )}
                  {project.docFile && (
                    <a className="outline-button" href={`/api/projects/file/${encodeURIComponent(project.docFile)}`} target="_blank" rel="noopener noreferrer">
                      <Paperclip size={12} /> Document
                    </a>
                  )}
                  {project.docUrl && (
                    <a className="outline-button" href={project.docUrl} target="_blank" rel="noopener noreferrer">
                      Document Link <ExternalLink size={12} />
                    </a>
                  )}
                </div>
              )}
            </article>
          )) : (
            <div className="panel" style={{ gridColumn: '1 / -1', textAlign: 'center', padding: '36px 20px', color: '#718096' }}>
              No projects match your search.
            </div>
          )}
        </div>
      </section>
    </main>
  )
}
