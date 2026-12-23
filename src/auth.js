import bcrypt from "bcryptjs";
import { ensureDatabase } from "./db.js";

export const SESSION_COOKIE = "blocktube_session";
export const CSRF_COOKIE = "blocktube_csrf";

const SESSION_TTL_SECONDS = 60 * 60 * 24 * 30;
const CSRF_COOKIE_TTL_SECONDS = 60 * 60 * 12;
const BCRYPT_COST = 10;
const LOGIN_WINDOW_SECONDS = 15 * 60;
const LOGIN_MAX_ATTEMPTS = 10;
const LOGIN_IP_MAX_ATTEMPTS = 100;
const LOGIN_LOCK_SECONDS = 15 * 60;
const USERNAME_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{2,19}$/;
const EMAIL_PATTERN = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;

export function isValidRegistrationUsername(value) {
  return typeof value === "string" && USERNAME_PATTERN.test(value);
}

export function normalizeUsername(value) {
  return typeof value === "string" ? value.trim() : "";
}

export function normalizeEmail(value) {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

export function isValidEmail(value) {
  return typeof value === "string" && value.length <= 254 && EMAIL_PATTERN.test(value);
}

export function validatePassword(password) {
  if (typeof password !== "string") {
    return "Please enter a password.";
  }

  if (password.length < 8) {
    return "Password must be at least 8 characters long.";
  }

  if (new TextEncoder().encode(password).length > 72) {
    return "Password must be no longer than 72 bytes.";
  }

  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
    return "Password must include at least one letter and one number.";
  }

  return "";
}

export function validateRegistration(input) {
  const username = normalizeUsername(input.username);
  const email = normalizeEmail(input.email);
  const password = input.password || "";
  const confirmPassword = input.confirmPassword || "";
  const errors = {};

  if (!username) {
    errors.username = "Please enter a username.";
  } else if (!isValidRegistrationUsername(username)) {
    errors.username = "Username must be 3-20 characters using letters, numbers, periods, underscores or hyphens.";
  }

  if (!email) {
    errors.email = "Please enter an email address.";
  } else if (!isValidEmail(email)) {
    errors.email = "Please enter a valid email address.";
  }

  const passwordError = validatePassword(password);

  if (passwordError) {
    errors.password = passwordError;
  }

  if (!confirmPassword) {
    errors.confirmPassword = "Please confirm your password.";
  } else if (password !== confirmPassword) {
    errors.confirmPassword = "Passwords do not match.";
  }

  return {
    username,
    email,
    password,
    confirmPassword,
    errors,
    valid: Object.keys(errors).length === 0
  };
}

/* ---------- password hashing ---------- */

export async function hashPassword(password) {
  return bcrypt.hash(password, BCRYPT_COST);
}

export async function verifyPassword(password, hash) {
  if (typeof hash !== "string" || hash.length === 0) {
    return false;
  }

  try {
    return await bcrypt.compare(password, hash);
  } catch (_error) {
    return false;
  }
}

// Comparing against a real hash for unknown usernames keeps failed-login
// timing closer for existing and non-existing accounts.
const DUMMY_HASH = "$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy";

export async function verifyUnknownPassword(password) {
  await verifyPassword(password, DUMMY_HASH);
  return false;
}

/* ---------- tokens, cookies and hashing ---------- */

export function timingSafeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string") {
    return false;
  }

  const left = new TextEncoder().encode(a);
  const right = new TextEncoder().encode(b);
  let mismatch = left.length ^ right.length;
  const length = Math.max(left.length, right.length);

  for (let index = 0; index < length; index += 1) {
    mismatch |= (left[index] || 0) ^ (right[index] || 0);
  }

  return mismatch === 0;
}

export function randomToken(byteLength = 32) {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return base64Url(bytes);
}

function base64Url(bytes) {
  let binary = "";

  for (let index = 0; index < bytes.length; index += 1) {
    binary += String.fromCharCode(bytes[index]);
  }

  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

export async function sha256Hex(value) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest)).map(function (byte) {
    return byte.toString(16).padStart(2, "0");
  }).join("");
}

export function parseCookies(request) {
  const header = request.headers.get("Cookie") || "";
  const cookies = {};

  header.split(";").forEach(function (part) {
    const separator = part.indexOf("=");

    if (separator < 0) {
      return;
    }

    const name = part.slice(0, separator).trim();
    const value = part.slice(separator + 1).trim();

    if (!name) {
      return;
    }

    try {
      cookies[name] = decodeURIComponent(value);
    } catch (_error) {
      cookies[name] = value;
    }
  });

  return cookies;
}

export function serializeCookie(name, value, options) {
  const settings = options || {};
  const maxAge = Number.isFinite(settings.maxAge) ? settings.maxAge : 0;
  const parts = [
    name + "=" + encodeURIComponent(value),
    "Path=/",
    "HttpOnly",
    "SameSite=" + (settings.sameSite || "Lax"),
    "Max-Age=" + Math.max(0, Math.floor(maxAge))
  ];

  if (settings.secure) {
    parts.push("Secure");
  }

  return parts.join("; ");
}

export function isSecureRequest(request) {
  return new URL(request.url).protocol === "https:";
}

export function sessionCookie(token, request) {
  return serializeCookie(SESSION_COOKIE, token, {
    maxAge: SESSION_TTL_SECONDS,
    secure: isSecureRequest(request)
  });
}

export function clearSessionCookie(request) {
  return serializeCookie(SESSION_COOKIE, "", {
    maxAge: 0,
    secure: isSecureRequest(request)
  });
}

export function csrfCookie(token, request) {
  return serializeCookie(CSRF_COOKIE, token, {
    maxAge: CSRF_COOKIE_TTL_SECONDS,
    secure: isSecureRequest(request)
  });
}

export function clearCsrfCookie(request) {
  return serializeCookie(CSRF_COOKIE, "", {
    maxAge: 0,
    secure: isSecureRequest(request)
  });
}

/* ---------- anonymous form CSRF (double-submit cookie) ---------- */

export function getOrCreateCsrf(request, cookies) {
  const existing = cookies && cookies[CSRF_COOKIE];

  if (typeof existing === "string" && /^[A-Za-z0-9_-]{32,128}$/.test(existing)) {
    return { token: existing, setCookie: null };
  }

  const token = randomToken(32);
  return { token, setCookie: csrfCookie(token, request) };
}

export function verifyAnonymousCsrf(request, cookies, submittedToken) {
  const cookieToken = cookies && cookies[CSRF_COOKIE];

  if (typeof cookieToken !== "string" || typeof submittedToken !== "string") {
    return false;
  }

  return timingSafeEqual(cookieToken, submittedToken);
}

/* ---------- sessions ---------- */

export async function createSession(env, userId, request) {
  await ensureDatabase(env);
  const token = randomToken(32);
  const sessionId = await sha256Hex(token);
  const csrfToken = randomToken(32);
  const now = Math.floor(Date.now() / 1000);
  const expiresAt = now + SESSION_TTL_SECONDS;

  await env.DB.batch([
    env.DB.prepare("DELETE FROM sessions WHERE expires_at <= ?").bind(now),
    env.DB.prepare(
      "INSERT INTO sessions (id, user_id, csrf_token, created_at, expires_at) VALUES (?, ?, ?, ?, ?)"
    ).bind(sessionId, userId, csrfToken, now, expiresAt)
  ]);

  return {
    token,
    cookie: sessionCookie(token, request),
    csrfToken,
    expiresAt
  };
}

export async function getAuth(request, env) {
  const cookies = parseCookies(request);
  const token = cookies[SESSION_COOKIE];

  if (!token) {
    return { user: null, session: null, staleCookie: null, cookies };
  }

  await ensureDatabase(env);
  const sessionId = await sha256Hex(token);
  const now = Math.floor(Date.now() / 1000);
  const row = await env.DB.prepare(
    `SELECT s.id AS session_id, s.csrf_token, s.expires_at,
            u.id, u.username, u.email, u.display_name, u.profile_picture,
            u.channel_description, u.created_at, u.role, u.account_status,
            u.must_change_password
       FROM sessions s
       JOIN users u ON u.id = s.user_id
      WHERE s.id = ? AND s.expires_at > ?
      LIMIT 1`
  ).bind(sessionId, now).first();

  if (!row) {
    return { user: null, session: null, staleCookie: clearSessionCookie(request), cookies };
  }

  if (row.account_status !== "active") {
    // Suspended accounts lose existing sessions immediately.
    await env.DB.prepare("DELETE FROM sessions WHERE id = ?").bind(sessionId).run();
    return { user: null, session: null, staleCookie: clearSessionCookie(request), cookies };
  }

  return {
    user: {
      id: row.id,
      username: row.username,
      email: row.email,
      displayName: row.display_name,
      profilePicture: row.profile_picture,
      description: row.channel_description,
      createdAt: row.created_at,
      role: row.role || "user",
      accountStatus: row.account_status || "active",
      mustChangePassword: Boolean(row.must_change_password)
    },
    session: {
      id: row.session_id,
      csrfToken: row.csrf_token,
      expiresAt: row.expires_at
    },
    staleCookie: null,
    cookies
  };
}

export async function destroySession(env, sessionId, request) {
  if (sessionId) {
    await env.DB.prepare("DELETE FROM sessions WHERE id = ?").bind(sessionId).run();
  }

  return clearSessionCookie(request);
}

/* ---------- login rate limiting ---------- */

export async function getRateLimitKeys(request, identifier) {
  const forwarded = (request.headers.get("X-Forwarded-For") || "").split(",")[0].trim();
  const ip = request.headers.get("CF-Connecting-IP") || forwarded || "unknown";

  // The per-account limit is strict (10 failed attempts) while the per-IP
  // limit is much higher, so one person mistyping a password cannot lock out
  // everybody else sharing the same connection.
  return [
    { key: "login-ip:" + await sha256Hex(ip), maxAttempts: LOGIN_IP_MAX_ATTEMPTS },
    { key: "login-account:" + await sha256Hex(identifier.toLowerCase()), maxAttempts: LOGIN_MAX_ATTEMPTS }
  ];
}

export async function checkLoginRateLimit(env, keys) {
  const now = Math.floor(Date.now() / 1000);
  const placeholders = keys.map(function () { return "?"; }).join(", ");
  const result = await env.DB.prepare(
    "SELECT key, locked_until FROM auth_rate_limits WHERE key IN (" + placeholders + ")"
  ).bind(...keys.map(function (item) { return item.key; })).all();

  const rows = result && result.results ? result.results : [];
  const lockedUntil = rows.reduce(function (latest, row) {
    return Math.max(latest, Number(row.locked_until) || 0);
  }, 0);

  if (lockedUntil > now) {
    return { limited: true, retryAfter: lockedUntil - now };
  }

  return { limited: false, retryAfter: 0 };
}

export async function recordLoginFailure(env, keys) {
  const now = Math.floor(Date.now() / 1000);
  const statements = keys.map(function (item) {
    return env.DB.prepare(
      `INSERT INTO auth_rate_limits (key, attempts, window_started_at, locked_until)
       VALUES (?, 1, ?, 0)
       ON CONFLICT(key) DO UPDATE SET
         attempts = CASE
           WHEN auth_rate_limits.window_started_at <= ? THEN 1
           ELSE auth_rate_limits.attempts + 1
         END,
         window_started_at = CASE
           WHEN auth_rate_limits.window_started_at <= ? THEN ?
           ELSE auth_rate_limits.window_started_at
         END,
         locked_until = CASE
           WHEN auth_rate_limits.window_started_at > ? AND auth_rate_limits.attempts + 1 >= ? THEN ?
           WHEN auth_rate_limits.window_started_at <= ? THEN 0
           ELSE auth_rate_limits.locked_until
         END`
    ).bind(
      item.key,
      now,
      now - LOGIN_WINDOW_SECONDS,
      now - LOGIN_WINDOW_SECONDS,
      now,
      now - LOGIN_WINDOW_SECONDS,
      item.maxAttempts,
      now + LOGIN_LOCK_SECONDS,
      now - LOGIN_WINDOW_SECONDS
    );
  });

  await env.DB.batch(statements);
}

export async function clearLoginRateLimit(env, keys) {
  const placeholders = keys.map(function () { return "?"; }).join(", ");
  await env.DB.prepare(
    "DELETE FROM auth_rate_limits WHERE key IN (" + placeholders + ")"
  ).bind(...keys.map(function (item) { return item.key; })).run();
}
