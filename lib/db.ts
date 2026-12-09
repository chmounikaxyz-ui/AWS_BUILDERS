import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import path from 'node:path'
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'

const DATA_DIR = path.join(process.cwd(), '.data')
const DB_PATH = path.join(DATA_DIR, 'builders-club.db')

type GlobalWithDb = typeof globalThis & {
  __buildersClubDb?: DatabaseSync
}

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex')
  const derived = scryptSync(password, salt, 64).toString('hex')
  return `${salt}:${derived}`
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const [salt, keyHex] = storedHash.split(':')
  if (!salt || !keyHex) return false
  const derived = scryptSync(password, salt, 64)
  const storedBuf = Buffer.from(keyHex, 'hex')
  if (derived.length !== storedBuf.length) return false
  return timingSafeEqual(derived, storedBuf)
}

function initSchema(db: DatabaseSync) {
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'member',
      club_title TEXT NOT NULL DEFAULT 'Member',
      department TEXT NOT NULL DEFAULT 'Computer Science',
      batch TEXT NOT NULL DEFAULT 'Batch 2026',
      bio TEXT NOT NULL DEFAULT '',
      github_url TEXT NOT NULL DEFAULT '',
      linkedin_url TEXT NOT NULL DEFAULT '',
      avatar_color TEXT NOT NULL DEFAULT 'avatar-orange',
      avatar_id TEXT NOT NULL DEFAULT 'cloud-architect',
      avatar_url TEXT NOT NULL DEFAULT '',
      streak_weeks INTEGER NOT NULL DEFAULT 0,
      active_days TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS password_reset_tokens (
      token TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      expires_at INTEGER NOT NULL,
      used INTEGER NOT NULL DEFAULT 0,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS activities (
      id TEXT PRIMARY KEY,
      category TEXT NOT NULL,
      title TEXT NOT NULL,
      detail TEXT NOT NULL,
      due_label TEXT NOT NULL,
      points INTEGER NOT NULL,
      icon_name TEXT NOT NULL DEFAULT 'cloud',
      tone TEXT NOT NULL DEFAULT 'tone-orange',
      submission_mode TEXT NOT NULL DEFAULT 'review',
      created_by TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS user_activities (
      user_id TEXT NOT NULL,
      activity_id TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Open',
      submission_note TEXT NOT NULL DEFAULT '',
      submission_url TEXT NOT NULL DEFAULT '',
      submission_file TEXT NOT NULL DEFAULT '',
      submission_file_name TEXT NOT NULL DEFAULT '',
      review_feedback TEXT NOT NULL DEFAULT '',
      reviewed_by TEXT NOT NULL DEFAULT '',
      reviewed_at TEXT,
      points_awarded INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL,
      completed_at TEXT,
      PRIMARY KEY (user_id, activity_id),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (activity_id) REFERENCES activities(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS event_rsvps (
      event_slug TEXT NOT NULL,
      user_id TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'going',
      created_at TEXT NOT NULL,
      PRIMARY KEY (event_slug, user_id),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS projects (
      id TEXT PRIMARY KEY,
      author_id TEXT NOT NULL,
      title TEXT NOT NULL,
      summary TEXT NOT NULL,
      tags TEXT NOT NULL DEFAULT '[]',
      repo_url TEXT NOT NULL DEFAULT '',
      demo_url TEXT NOT NULL DEFAULT '',
      ppt_url TEXT NOT NULL DEFAULT '',
      doc_url TEXT NOT NULL DEFAULT '',
      ppt_file TEXT NOT NULL DEFAULT '',
      ppt_file_name TEXT NOT NULL DEFAULT '',
      doc_file TEXT NOT NULL DEFAULT '',
      doc_file_name TEXT NOT NULL DEFAULT '',
      featured INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      FOREIGN KEY (author_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS project_likes (
      project_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      created_at TEXT NOT NULL,
      PRIMARY KEY (project_id, user_id),
      FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS member_follows (
      follower_id TEXT NOT NULL,
      following_id TEXT NOT NULL,
      created_at TEXT NOT NULL,
      PRIMARY KEY (follower_id, following_id),
      FOREIGN KEY (follower_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (following_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS project_collaborations (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      requester_id TEXT NOT NULL,
      owner_id TEXT NOT NULL,
      role_wanted TEXT NOT NULL DEFAULT '',
      message TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE (project_id, requester_id),
      FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
      FOREIGN KEY (requester_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS announcements (
      id TEXT PRIMARY KEY,
      category TEXT NOT NULL,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      author_id TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (author_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      link_section TEXT NOT NULL DEFAULT 'Overview',
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS point_ledger (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      source TEXT NOT NULL,
      source_id TEXT NOT NULL,
      points INTEGER NOT NULL,
      created_at TEXT NOT NULL,
      UNIQUE (user_id, source, source_id),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );
  `)

  const userCols = db.prepare('PRAGMA table_info(users)').all() as Array<{ name: string }>
  if (!userCols.some((c) => c.name === 'club_title')) {
    db.exec(`ALTER TABLE users ADD COLUMN club_title TEXT NOT NULL DEFAULT 'Member'`)
    db.exec(`UPDATE users SET club_title = 'President' WHERE role = 'admin' AND club_title = 'Member'`)
  }
  if (!userCols.some((c) => c.name === 'avatar_id')) {
    db.exec(`ALTER TABLE users ADD COLUMN avatar_id TEXT NOT NULL DEFAULT 'cloud-architect'`)
  }
  if (!userCols.some((c) => c.name === 'avatar_url')) {
    db.exec(`ALTER TABLE users ADD COLUMN avatar_url TEXT NOT NULL DEFAULT ''`)
  }
  if (!userCols.some((c) => c.name === 'linkedin_url')) {
    db.exec(`ALTER TABLE users ADD COLUMN linkedin_url TEXT NOT NULL DEFAULT ''`)
  }

  const actCols = db.prepare('PRAGMA table_info(activities)').all() as Array<{ name: string }>
  if (!actCols.some((c) => c.name === 'submission_mode')) {
    db.exec(`ALTER TABLE activities ADD COLUMN submission_mode TEXT NOT NULL DEFAULT 'review'`)
  }

  const uaCols = db.prepare('PRAGMA table_info(user_activities)').all() as Array<{ name: string }>
  if (!uaCols.some((c) => c.name === 'submission_file')) {
    db.exec(`ALTER TABLE user_activities ADD COLUMN submission_file TEXT NOT NULL DEFAULT ''`)
  }
  if (!uaCols.some((c) => c.name === 'submission_file_name')) {
    db.exec(`ALTER TABLE user_activities ADD COLUMN submission_file_name TEXT NOT NULL DEFAULT ''`)
  }
  if (!uaCols.some((c) => c.name === 'review_feedback')) {
    db.exec(`ALTER TABLE user_activities ADD COLUMN review_feedback TEXT NOT NULL DEFAULT ''`)
  }
  if (!uaCols.some((c) => c.name === 'reviewed_by')) {
    db.exec(`ALTER TABLE user_activities ADD COLUMN reviewed_by TEXT NOT NULL DEFAULT ''`)
  }
  if (!uaCols.some((c) => c.name === 'reviewed_at')) {
    db.exec(`ALTER TABLE user_activities ADD COLUMN reviewed_at TEXT`)
  }

  const projCols = db.prepare('PRAGMA table_info(projects)').all() as Array<{ name: string }>
  for (const col of ['ppt_url', 'doc_url', 'ppt_file', 'ppt_file_name', 'doc_file', 'doc_file_name', 'looking_for']) {
    if (!projCols.some((c) => c.name === col)) {
      db.exec(`ALTER TABLE projects ADD COLUMN ${col} TEXT NOT NULL DEFAULT ''`)
    }
  }
  if (!projCols.some((c) => c.name === 'collab_open')) {
    db.exec(`ALTER TABLE projects ADD COLUMN collab_open INTEGER NOT NULL DEFAULT 1`)
  }
}

export function getDb(): DatabaseSync {
  const g = globalThis as GlobalWithDb
  if (!g.__buildersClubDb) {
    mkdirSync(DATA_DIR, { recursive: true })
    const db = new DatabaseSync(DB_PATH)
    initSchema(db)
    g.__buildersClubDb = db
  }
  return g.__buildersClubDb
}
