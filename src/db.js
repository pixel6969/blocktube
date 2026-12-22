/**
 * D1 database helpers. The schema is created lazily on the first database
 * request, so preview and production do not need a separate migration step.
 */

const SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL COLLATE NOCASE UNIQUE,
    email TEXT NOT NULL COLLATE NOCASE UNIQUE,
    password_hash TEXT NOT NULL,
    display_name TEXT NOT NULL,
    profile_picture TEXT NOT NULL DEFAULT '/assets/avatar-placeholder.svg',
    channel_description TEXT NOT NULL DEFAULT 'No description available.',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    channel_views INTEGER NOT NULL DEFAULT 0,
    subscriber_count INTEGER NOT NULL DEFAULT 0,
    total_upload_views INTEGER NOT NULL DEFAULT 0,
    background_color TEXT NOT NULL DEFAULT '#ffffff',
    background_image TEXT,
    header_color TEXT NOT NULL DEFAULT '#f2f2f2',
    text_color TEXT NOT NULL DEFAULT '#000000',
    link_color TEXT NOT NULL DEFAULT '#03c',
    border_color TEXT NOT NULL DEFAULT '#cccccc',
    module_order TEXT NOT NULL DEFAULT '["about","statistics","personal"]',
    last_sign_in_at TEXT
  )`,
  "CREATE UNIQUE INDEX IF NOT EXISTS idx_users_username ON users(username COLLATE NOCASE)",
  "CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email ON users(email COLLATE NOCASE)",
  `CREATE TABLE IF NOT EXISTS videos (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    thumbnail TEXT NOT NULL DEFAULT '/assets/thumbnail.svg',
    upload_date TEXT NOT NULL DEFAULT (datetime('now')),
    views INTEGER NOT NULL DEFAULT 0,
    rating REAL NOT NULL DEFAULT 0
  )`,
  "CREATE INDEX IF NOT EXISTS idx_videos_user_date ON videos(user_id, upload_date DESC, id DESC)",
  `CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    csrf_token TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL
  )`,
  "CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id)",
  "CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires_at)",
  `CREATE TABLE IF NOT EXISTS auth_rate_limits (
    key TEXT PRIMARY KEY,
    attempts INTEGER NOT NULL DEFAULT 0,
    window_started_at INTEGER NOT NULL,
    locked_until INTEGER NOT NULL DEFAULT 0
  )`
];

let schemaReady = false;

export async function ensureDatabase(env) {
  if (!env || !env.DB) {
    throw new Error("The DB binding is not configured.");
  }

  if (!schemaReady) {
    await env.DB.batch(SCHEMA_STATEMENTS.map(function (statement) {
      return env.DB.prepare(statement);
    }));
    schemaReady = true;
  }
}
