import { mkdirSync } from 'node:fs'
import path from 'node:path'
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'
import type { SQLInputValue } from 'node:sqlite'
import { Pool } from 'pg'

const DATA_DIR = path.join(process.cwd(), '.data')
const DB_PATH = path.join(DATA_DIR, 'builders-club.db')

export interface DbClient {
  readonly dialect: 'postgres' | 'sqlite'
  get<T = Record<string, unknown>>(sql: string, ...params: unknown[]): Promise<T | undefined>
  all<T = Record<string, unknown>>(sql: string, ...params: unknown[]): Promise<T[]>
  run(sql: string, ...params: unknown[]): Promise<{ changes: number }>
  exec(sql: string): Promise<void>
}

type GlobalWithDb = typeof globalThis & {
  __buildersClubDbPromise?: Promise<DbClient>
  __buildersClubPgPool?: Pool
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

function getPostgresConnectionString(): string | null {
  const candidates = [
    process.env.DATABASE_URL,
    process.env.POSTGRES_URL,
    process.env.NEON_DATABASE_URL,
  ]
  for (const raw of candidates) {
    const trimmed = raw?.trim()
    if (trimmed && /^postgres(ql)?:\/\//i.test(trimmed)) {
      return trimmed
    }
  }
  return null
}

function translateSqlForPostgres(sql: string): string {
  let out = ''
  let paramIdx = 1
  let inSingleQuote = false

  for (let i = 0; i < sql.length; i += 1) {
    const ch = sql[i]
    if (ch === "'") {
      out += ch
      if (inSingleQuote && sql[i + 1] === "'") {
        out += "'"
        i += 1
      } else {
        inSingleQuote = !inSingleQuote
      }
      continue
    }

    if (!inSingleQuote && ch === '?') {
      out += `$${paramIdx}`
      paramIdx += 1
      continue
    }

    out += ch
  }

  return out
}

function normalizePgParams(params: unknown[]): unknown[] {
  return params.map((p) => (p === undefined ? null : p))
}

function normalizeSqliteParams(params: unknown[]): SQLInputValue[] {
  return params.map((p) => {
    if (p === undefined || p === null) return null
    if (typeof p === 'boolean') return p ? 1 : 0
    if (typeof p === 'number' || typeof p === 'bigint' || typeof p === 'string') return p
    if (p instanceof Uint8Array) return p
    return String(p)
  })
}

async function initPostgresSchema(pool: Pool): Promise<void> {
  await pool.query(`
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
      aws_builder_url TEXT NOT NULL DEFAULT '',
      avatar_color TEXT NOT NULL DEFAULT 'avatar-orange',
      avatar_id TEXT NOT NULL DEFAULT 'cloud-architect',
      avatar_url TEXT NOT NULL DEFAULT '',
      streak_weeks INTEGER NOT NULL DEFAULT 0,
      active_days TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS password_reset_tokens (
      token TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at BIGINT NOT NULL,
      used INTEGER NOT NULL DEFAULT 0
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
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      activity_id TEXT NOT NULL REFERENCES activities(id) ON DELETE CASCADE,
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
      PRIMARY KEY (user_id, activity_id)
    );

    CREATE TABLE IF NOT EXISTS events (
      slug TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      event_type TEXT NOT NULL,
      event_date TEXT NOT NULL,
      timezone TEXT NOT NULL,
      location TEXT NOT NULL,
      registration_url TEXT NOT NULL DEFAULT '',
      description TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'published',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS event_rsvps (
      event_slug TEXT NOT NULL,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      status TEXT NOT NULL DEFAULT 'going',
      created_at TEXT NOT NULL,
      PRIMARY KEY (event_slug, user_id)
    );

    CREATE TABLE IF NOT EXISTS projects (
      id TEXT PRIMARY KEY,
      author_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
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
      looking_for TEXT NOT NULL DEFAULT '',
      collab_open INTEGER NOT NULL DEFAULT 1,
      featured INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS project_likes (
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL,
      PRIMARY KEY (project_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS member_follows (
      follower_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      following_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL,
      PRIMARY KEY (follower_id, following_id)
    );

    CREATE TABLE IF NOT EXISTS project_collaborations (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      requester_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      role_wanted TEXT NOT NULL DEFAULT '',
      message TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE (project_id, requester_id)
    );

    CREATE TABLE IF NOT EXISTS announcements (
      id TEXT PRIMARY KEY,
      category TEXT NOT NULL,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      author_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS session_notes (
      id TEXT PRIMARY KEY,
      topic TEXT NOT NULL DEFAULT 'WORKSHOP',
      title TEXT NOT NULL,
      session_date TEXT NOT NULL DEFAULT '',
      speaker TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      youtube_url TEXT NOT NULL DEFAULT '',
      notes_url TEXT NOT NULL DEFAULT '',
      notes_file TEXT NOT NULL DEFAULT '',
      notes_file_name TEXT NOT NULL DEFAULT '',
      author_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      link_section TEXT NOT NULL DEFAULT 'Overview',
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS direct_messages (
      id TEXT PRIMARY KEY,
      sender_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      recipient_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      body TEXT NOT NULL,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS point_ledger (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      source TEXT NOT NULL,
      source_id TEXT NOT NULL,
      points INTEGER NOT NULL,
      created_at TEXT NOT NULL,
      UNIQUE (user_id, source, source_id)
    );

    CREATE TABLE IF NOT EXISTS uploaded_files (
      stored_name TEXT PRIMARY KEY,
      original_name TEXT NOT NULL,
      content_type TEXT NOT NULL DEFAULT 'application/octet-stream',
      size_bytes INTEGER NOT NULL,
      data BYTEA,
      blob_url TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_notifications_user_created ON notifications (user_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_point_ledger_user_created ON point_ledger (user_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_projects_created ON projects (featured DESC, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_session_notes_created ON session_notes (created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_direct_messages_recipient ON direct_messages (recipient_id, is_read, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_direct_messages_sender ON direct_messages (sender_id, recipient_id, created_at);

    ALTER TABLE users ADD COLUMN IF NOT EXISTS aws_builder_url TEXT NOT NULL DEFAULT '';
  `)
}

function initSqliteSchema(db: import('node:sqlite').DatabaseSync) {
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
      aws_builder_url TEXT NOT NULL DEFAULT '',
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

    CREATE TABLE IF NOT EXISTS events (
      slug TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      event_type TEXT NOT NULL,
      event_date TEXT NOT NULL,
      timezone TEXT NOT NULL,
      location TEXT NOT NULL,
      registration_url TEXT NOT NULL DEFAULT '',
      description TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'published',
      created_at TEXT NOT NULL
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
      looking_for TEXT NOT NULL DEFAULT '',
      collab_open INTEGER NOT NULL DEFAULT 1,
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

    CREATE TABLE IF NOT EXISTS session_notes (
      id TEXT PRIMARY KEY,
      topic TEXT NOT NULL DEFAULT 'WORKSHOP',
      title TEXT NOT NULL,
      session_date TEXT NOT NULL DEFAULT '',
      speaker TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      youtube_url TEXT NOT NULL DEFAULT '',
      notes_url TEXT NOT NULL DEFAULT '',
      notes_file TEXT NOT NULL DEFAULT '',
      notes_file_name TEXT NOT NULL DEFAULT '',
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

    CREATE TABLE IF NOT EXISTS direct_messages (
      id TEXT PRIMARY KEY,
      sender_id TEXT NOT NULL,
      recipient_id TEXT NOT NULL,
      body TEXT NOT NULL,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      FOREIGN KEY (sender_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (recipient_id) REFERENCES users(id) ON DELETE CASCADE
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

    CREATE TABLE IF NOT EXISTS uploaded_files (
      stored_name TEXT PRIMARY KEY,
      original_name TEXT NOT NULL,
      content_type TEXT NOT NULL DEFAULT 'application/octet-stream',
      size_bytes INTEGER NOT NULL,
      data BLOB,
      blob_url TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL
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
  if (!userCols.some((c) => c.name === 'aws_builder_url')) {
    db.exec(`ALTER TABLE users ADD COLUMN aws_builder_url TEXT NOT NULL DEFAULT ''`)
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

async function createDbClient(): Promise<DbClient> {
  const g = globalThis as GlobalWithDb
  const pgUrl = getPostgresConnectionString()

  if (pgUrl) {
    const isLocalPg = /localhost|127\.0\.0\.1/.test(pgUrl) && !pgUrl.includes('sslmode=require')
    const pool =
      g.__buildersClubPgPool ??
      new Pool({
        connectionString: pgUrl,
        max: 5,
        ssl: isLocalPg ? undefined : { rejectUnauthorized: false },
      })
    g.__buildersClubPgPool = pool

    await initPostgresSchema(pool)

    return {
      dialect: 'postgres',
      async get<T = Record<string, unknown>>(sql: string, ...params: unknown[]): Promise<T | undefined> {
        const res = await pool.query(translateSqlForPostgres(sql), normalizePgParams(params))
        return res.rows[0] as T | undefined
      },
      async all<T = Record<string, unknown>>(sql: string, ...params: unknown[]): Promise<T[]> {
        const res = await pool.query(translateSqlForPostgres(sql), normalizePgParams(params))
        return res.rows as T[]
      },
      async run(sql: string, ...params: unknown[]): Promise<{ changes: number }> {
        const res = await pool.query(translateSqlForPostgres(sql), normalizePgParams(params))
        return { changes: res.rowCount ?? 0 }
      },
      async exec(sql: string): Promise<void> {
        await pool.query(sql)
      },
    }
  }

  if (process.env.VERCEL === '1') {
    throw new Error(
      'Missing DATABASE_URL / POSTGRES_URL environment variable. Connect Neon Postgres in Vercel Storage or add DATABASE_URL in Project Settings.',
    )
  }

  const { DatabaseSync } = await import('node:sqlite')
  mkdirSync(DATA_DIR, { recursive: true })
  const sqlite = new DatabaseSync(DB_PATH)
  initSqliteSchema(sqlite)

  return {
    dialect: 'sqlite',
    async get<T = Record<string, unknown>>(sql: string, ...params: unknown[]): Promise<T | undefined> {
      return sqlite.prepare(sql).get(...normalizeSqliteParams(params)) as T | undefined
    },
    async all<T = Record<string, unknown>>(sql: string, ...params: unknown[]): Promise<T[]> {
      return sqlite.prepare(sql).all(...normalizeSqliteParams(params)) as T[]
    },
    async run(sql: string, ...params: unknown[]): Promise<{ changes: number }> {
      const info = sqlite.prepare(sql).run(...normalizeSqliteParams(params))
      return { changes: Number(info.changes ?? 0) }
    },
    async exec(sql: string): Promise<void> {
      sqlite.exec(sql)
    },
  }
}

export async function getDb(): Promise<DbClient> {
  const g = globalThis as GlobalWithDb
  if (!g.__buildersClubDbPromise) {
    g.__buildersClubDbPromise = createDbClient().catch((err) => {
      g.__buildersClubDbPromise = undefined
      throw err
    })
  }
  return g.__buildersClubDbPromise
}
