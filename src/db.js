/**
 * D1 database helpers. The schema is created lazily on the first database
 * request, and older databases are extended in place with additive migrations,
 * so preview and production do not need a separate migration step.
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
  )`,
  `CREATE TABLE IF NOT EXISTS media_uploads (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK (kind IN ('avatar', 'background')),
    public_path TEXT NOT NULL UNIQUE,
    mime_type TEXT NOT NULL,
    byte_size INTEGER NOT NULL,
    width INTEGER NOT NULL,
    height INTEGER NOT NULL,
    data BLOB NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  "CREATE INDEX IF NOT EXISTS idx_media_user_kind ON media_uploads(user_id, kind)"
];

// Columns added after the first account release. Each is nullable or has a
// constant default, which keeps ALTER TABLE safe on databases with live data.
const USER_COLUMN_MIGRATIONS = [
  ["location", "TEXT NOT NULL DEFAULT ''"],
  ["website_url", "TEXT NOT NULL DEFAULT ''"],
  ["about_me", "TEXT NOT NULL DEFAULT ''"],
  ["interests", "TEXT NOT NULL DEFAULT ''"],
  ["favorite_music", "TEXT NOT NULL DEFAULT ''"],
  ["favorite_movies", "TEXT NOT NULL DEFAULT ''"],
  ["favorite_books", "TEXT NOT NULL DEFAULT ''"],
  ["channel_background_color", "TEXT NOT NULL DEFAULT '#ffffff'"],
  ["channel_background_image", "TEXT"],
  ["channel_text_color", "TEXT NOT NULL DEFAULT '#000000'"],
  ["channel_link_color", "TEXT NOT NULL DEFAULT '#03c'"],
  ["channel_layout_settings", "TEXT NOT NULL DEFAULT '{\"module_order\":[\"about\",\"statistics\",\"personal\"]}'"]
];

const DEFAULT_LAYOUT_JSON = '{"module_order":["about","statistics","personal"]}';

let schemaReady = false;

function parseLegacyModuleOrder(value) {
  try {
    const parsed = JSON.parse(value);
    const allowed = ["about", "statistics", "personal"];
    const order = [];

    if (Array.isArray(parsed)) {
      parsed.forEach(function (item) {
        if (allowed.includes(item) && !order.includes(item)) {
          order.push(item);
        }
      });
    }

    allowed.forEach(function (item) {
      if (!order.includes(item)) {
        order.push(item);
      }
    });

    return order;
  } catch (_error) {
    return ["about", "statistics", "personal"];
  }
}

async function migrateUsersTable(env) {
  const info = await env.DB.prepare("PRAGMA table_info(users)").all();
  const existing = new Set((info.results || []).map(function (column) {
    return column.name;
  }));
  const missing = USER_COLUMN_MIGRATIONS.filter(function (migration) {
    return !existing.has(migration[0]);
  });

  for (const migration of missing) {
    await env.DB.prepare(
      "ALTER TABLE users ADD COLUMN " + migration[0] + " " + migration[1]
    ).run();
  }

  // Copy the old colour columns into the new channel_* columns once. Saves
  // keep both sets in sync, so this never overwrites a newer choice.
  await env.DB.prepare(
    `UPDATE users
        SET channel_background_color = background_color
      WHERE channel_background_color = '#ffffff'
        AND background_color GLOB '#[0-9a-fA-F]*'
        AND background_color <> '#ffffff'`
  ).run();

  await env.DB.prepare(
    `UPDATE users
        SET channel_text_color = text_color
      WHERE channel_text_color = '#000000'
        AND text_color GLOB '#[0-9a-fA-F]*'
        AND text_color <> '#000000'`
  ).run();

  await env.DB.prepare(
    `UPDATE users
        SET channel_link_color = link_color
      WHERE channel_link_color = '#03c'
        AND link_color GLOB '#[0-9a-fA-F]*'
        AND link_color <> '#03c'`
  ).run();

  await env.DB.prepare(
    `UPDATE users
        SET channel_background_image = background_image
      WHERE channel_background_image IS NULL
        AND background_image IS NOT NULL
        AND background_image <> ''`
  ).run();

  const layouts = await env.DB.prepare(
    `SELECT id, module_order
       FROM users
      WHERE channel_layout_settings = ?`
  ).bind(DEFAULT_LAYOUT_JSON).all();

  for (const row of layouts.results || []) {
    const order = parseLegacyModuleOrder(row.module_order);
    const serialized = JSON.stringify({ module_order: order });

    if (serialized !== DEFAULT_LAYOUT_JSON) {
      await env.DB.prepare(
        "UPDATE users SET channel_layout_settings = ? WHERE id = ?"
      ).bind(serialized, row.id).run();
    }
  }
}

export async function ensureDatabase(env) {
  if (!env || !env.DB) {
    throw new Error("The DB binding is not configured.");
  }

  if (!schemaReady) {
    await env.DB.batch(SCHEMA_STATEMENTS.map(function (statement) {
      return env.DB.prepare(statement);
    }));
    await migrateUsersTable(env);
    schemaReady = true;
  }
}
