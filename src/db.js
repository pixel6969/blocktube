/**
 * D1 database helpers. The schema is created lazily on the first database
 * request, and older databases are extended in place with additive migrations,
 * so preview and production do not need a separate migration step.
 */

import bcrypt from "bcryptjs";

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
  "CREATE INDEX IF NOT EXISTS idx_media_user_kind ON media_uploads(user_id, kind)",
  // Site-wide announcements for the homepage "What's New" feed. The table
  // stays empty until real announcements are published; nothing is seeded.
  `CREATE TABLE IF NOT EXISTS site_announcements (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    body TEXT NOT NULL DEFAULT '',
    link_url TEXT NOT NULL DEFAULT '',
    published_at TEXT NOT NULL DEFAULT (datetime('now')),
    is_published INTEGER NOT NULL DEFAULT 1,
    kind TEXT NOT NULL DEFAULT 'announcement',
    author_id INTEGER,
    updated_at TEXT
  )`,
  "CREATE INDEX IF NOT EXISTS idx_announcements_published ON site_announcements(published_at DESC, id DESC)",
  // Site-wide settings (key/value). Defaults live in src/settings.js; nothing
  // is seeded here, so a missing row simply falls back to the built-in value.
  `CREATE TABLE IF NOT EXISTS site_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  // Video comments. No public comment form exists yet, but moderation and the
  // What's New feed already read from this table.
  `CREATE TABLE IF NOT EXISTS comments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    video_id INTEGER NOT NULL REFERENCES videos(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    body TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    status TEXT NOT NULL DEFAULT 'visible',
    removed_at TEXT,
    removed_by INTEGER,
    removal_reason TEXT NOT NULL DEFAULT ''
  )`,
  "CREATE INDEX IF NOT EXISTS idx_comments_video ON comments(video_id, created_at DESC, id DESC)",
  "CREATE INDEX IF NOT EXISTS idx_comments_created ON comments(created_at DESC, id DESC)",
  // User-submitted reports for videos, comments, and accounts.
  `CREATE TABLE IF NOT EXISTS reports (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    target_type TEXT NOT NULL CHECK (target_type IN ('video', 'comment', 'user')),
    target_id INTEGER NOT NULL,
    reporter_user_id INTEGER,
    reason TEXT NOT NULL,
    details TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved', 'dismissed')),
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    resolved_at TEXT,
    resolved_by INTEGER,
    resolution_note TEXT NOT NULL DEFAULT ''
  )`,
  "CREATE INDEX IF NOT EXISTS idx_reports_status ON reports(status, created_at DESC, id DESC)",
  // Administrative activity log (who did what, to which item, and when).
  `CREATE TABLE IF NOT EXISTS admin_actions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    actor_id INTEGER,
    actor_username TEXT NOT NULL DEFAULT '',
    action TEXT NOT NULL,
    target_type TEXT NOT NULL DEFAULT '',
    target_id INTEGER,
    summary TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  "CREATE INDEX IF NOT EXISTS idx_admin_actions_created ON admin_actions(created_at DESC, id DESC)",
  "CREATE INDEX IF NOT EXISTS idx_admin_actions_target ON admin_actions(target_type, target_id)",
  // Private notes visible only to administrators.
  `CREATE TABLE IF NOT EXISTS admin_notes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    author_id INTEGER,
    author_username TEXT NOT NULL DEFAULT '',
    body TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT
  )`,
  "CREATE INDEX IF NOT EXISTS idx_admin_notes_created ON admin_notes(created_at DESC, id DESC)"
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
  ["channel_layout_settings", "TEXT NOT NULL DEFAULT '{\"module_order\":[\"about\",\"statistics\",\"personal\"]}'"],
  // Admin / moderation columns.
  ["role", "TEXT NOT NULL DEFAULT 'user'"],
  ["account_status", "TEXT NOT NULL DEFAULT 'active'"],
  ["must_change_password", "INTEGER NOT NULL DEFAULT 0"],
  ["role_changed_at", "TEXT"],
  ["suspended_at", "TEXT"],
  ["suspended_reason", "TEXT NOT NULL DEFAULT ''"],
  ["updated_at", "TEXT"],
  ["featured", "INTEGER NOT NULL DEFAULT 0"],
  ["featured_at", "TEXT"]
];

const VIDEO_COLUMN_MIGRATIONS = [
  ["status", "TEXT NOT NULL DEFAULT 'active'"],
  ["removed_at", "TEXT"],
  ["removed_by", "INTEGER"],
  ["removal_reason", "TEXT NOT NULL DEFAULT ''"],
  ["featured", "INTEGER NOT NULL DEFAULT 0"],
  ["featured_at", "TEXT"],
  ["featured_by", "INTEGER"]
];

const ANNOUNCEMENT_COLUMN_MIGRATIONS = [
  ["is_published", "INTEGER NOT NULL DEFAULT 1"],
  ["kind", "TEXT NOT NULL DEFAULT 'announcement'"],
  ["author_id", "INTEGER"],
  ["updated_at", "TEXT"]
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

async function addMissingColumns(env, table, migrations) {
  const info = await env.DB.prepare("PRAGMA table_info(" + table + ")").all();
  const existing = new Set((info.results || []).map(function (column) {
    return column.name;
  }));
  const missing = migrations.filter(function (migration) {
    return !existing.has(migration[0]);
  });

  for (const migration of missing) {
    await env.DB.prepare(
      "ALTER TABLE " + table + " ADD COLUMN " + migration[0] + " " + migration[1]
    ).run();
  }
}

async function migrateUsersTable(env) {
  await addMissingColumns(env, "users", USER_COLUMN_MIGRATIONS);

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
    await addMissingColumns(env, "videos", VIDEO_COLUMN_MIGRATIONS);
    await addMissingColumns(env, "site_announcements", ANNOUNCEMENT_COLUMN_MIGRATIONS);
    // Earlier databases stored announcements without publication state; treat
    // them as already published so the What's New feed keeps working.
    await env.DB.prepare(
      "UPDATE site_announcements SET is_published = 0 WHERE is_published IS NULL"
    ).run();
    schemaReady = true;
  }
}

function isLocalOrPreviewHost(hostname) {
  const host = String(hostname || "").toLowerCase();
  return (
    host === "localhost" ||
    host === "127.0.0.1" ||
    host === "[::1]" ||
    host === "::1" ||
    host.endsWith(".freecode.build") ||
    host.endsWith(".workers.dev")
  );
}

/**
 * Create the built-in owner account (username "tyrone") when no owner exists.
 *
 * The well-known initial password ("admin") is only used on local development
 * and preview hosts. Anywhere else an owner is only seeded when the
 * OWNER_INITIAL_PASSWORD secret is configured. In every case the account is
 * flagged must_change_password so the Admin Panel forces a new password on
 * the first sign-in. Passwords are only ever stored as a bcrypt hash.
 */
export async function ensureOwnerAccount(env, request) {
  await ensureDatabase(env);
  const existingOwner = await env.DB.prepare(
    "SELECT id FROM users WHERE role = 'owner' LIMIT 1"
  ).first();

  if (existingOwner) {
    return;
  }

  let hostname = "";
  try {
    hostname = new URL(request.url).hostname;
  } catch (_error) {
    hostname = "";
  }

  let initialPassword =
    typeof env.OWNER_INITIAL_PASSWORD === "string" ? env.OWNER_INITIAL_PASSWORD : "";

  if (!initialPassword && isLocalOrPreviewHost(hostname)) {
    initialPassword = "admin";
  }

  if (!initialPassword) {
    console.warn(
      "BlockTube owner was not seeded: set the OWNER_INITIAL_PASSWORD secret before the first production request."
    );
    return;
  }

  const passwordHash = await bcrypt.hash(initialPassword, 10);
  const existingTyrone = await env.DB.prepare(
    "SELECT id FROM users WHERE username = 'tyrone' COLLATE NOCASE LIMIT 1"
  ).first();

  if (existingTyrone) {
    await env.DB.prepare(
      `UPDATE users
          SET role = 'owner', account_status = 'active', must_change_password = 1,
              role_changed_at = datetime('now'), updated_at = datetime('now')
        WHERE id = ?`
    ).bind(existingTyrone.id).run();
    return;
  }

  await env.DB.prepare(
    `INSERT OR IGNORE INTO users
       (username, email, password_hash, display_name, role, account_status,
        must_change_password, role_changed_at, updated_at)
     VALUES ('tyrone', 'tyrone@blocktube.local', ?, 'Tyrone', 'owner', 'active', 1,
             datetime('now'), datetime('now'))`
  ).bind(passwordHash).run();
}
