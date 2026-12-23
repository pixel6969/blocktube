import {
  clearLoginRateLimit,
  clearSessionCookie,
  createSession,
  destroySession,
  getAuth,
  getOrCreateCsrf,
  getRateLimitKeys,
  hashPassword,
  isValidRegistrationUsername,
  normalizeUsername,
  randomToken,
  recordLoginFailure,
  timingSafeEqual,
  validateRegistration,
  verifyAnonymousCsrf,
  verifyPassword,
  verifyUnknownPassword,
  checkLoginRateLimit
} from "./auth.js";
import { ensureDatabase, ensureOwnerAccount } from "./db.js";
import {
  getRecentActivity,
  renderWhatsNew,
  WHATS_NEW_LIMIT
} from "./activity.js";
import { handleAdmin, handleReport, isStaff } from "./admin.js";
import { getSettings, settingEnabled } from "./settings.js";
import { loadHomepageExtras, renderSiteNotice } from "./homepage.js";
import { renderMaintenancePage } from "./admin-template.js";
import {
  getChannelByUsername,
  isValidUsername,
  resolveChannelTab
} from "./channel-data.js";
import {
  renderChannelNotFoundPage,
  renderChannelPage
} from "./channel-template.js";
import {
  renderAccountMessagePage,
  renderLoginPage,
  renderRegisterPage
} from "./account-template.js";
import {
  escapeHtml,
  renderFooter,
  renderSidebarAccount,
  renderUtilityItems
} from "./layout.js";
import {
  DEFAULT_MODULE_ORDER,
  PROFILE_TEXT_FIELDS,
  firstErrorTab,
  profileRowToValues,
  resolveProfileTab,
  validateProfileValues
} from "./profile.js";
import {
  MAX_AVATAR_BYTES,
  MAX_BACKGROUND_BYTES,
  MAX_ORIGINAL_IMAGE_BYTES,
  base64ToBytes,
  fileToBytes,
  validateImageData
} from "./images.js";
import { renderProfileEditorPage } from "./profile-template.js";

const FORM_BODY_LIMIT = 8192;
const PROFILE_BODY_LIMIT = 7 * 1024 * 1024;
const DEFAULT_AVATAR = "/assets/avatar-placeholder.svg";
const IMAGE_PURPOSES = {
  avatar: { kind: "avatar", maxBytes: MAX_AVATAR_BYTES, maxBase64Chars: 260000 },
  background: { kind: "background", maxBytes: MAX_BACKGROUND_BYTES, maxBase64Chars: 1950000 }
};
const GENERIC_LOGIN_ERROR = "Invalid username, email, or password.";

/**
 * BlockTube Worker.
 *
 * Handles the database-backed account routes (/register, /login, /logout),
 * injects the auth-aware header/sidebar/footer into the existing homepage, and
 * renders /user/* channels from D1. Everything else is served by the static
 * assets binding.
 */
export default {
  async fetch(request, env) {
    try {
      return await handleRequest(request, env);
    } catch (error) {
      console.error("BlockTube request failed:", error);
      return htmlResponse(
        renderAccountMessagePage({
          title: "Error",
          heading: "Something Went Wrong",
          message: "BlockTube could not complete that request. Please try again in a moment.",
          links: [{ href: "/", label: "Return to the BlockTube homepage" }]
        }),
        500
      );
    }
  }
};

async function handleRequest(request, env) {
  const url = new URL(request.url);
  const pathname = url.pathname;

  await ensureOwnerAccount(env, request);

  if (pathname === "/admin" || pathname.startsWith("/admin/")) {
    return handleAdmin(request, env, pathname);
  }

  if (pathname === "/report" || pathname === "/report/") {
    const blocked = await maintenanceGate(request, env, pathname);
    return blocked || handleReport(request, env);
  }

  const maintenance = await maintenanceGate(request, env, pathname);
  if (maintenance) {
    return maintenance;
  }

  if (pathname === "/" || pathname === "/index.html") {
    return handleHome(request, env);
  }

  if (pathname === "/register" || pathname === "/register/") {
    return handleRegister(request, env);
  }

  if (pathname === "/login" || pathname === "/login/") {
    return handleLogin(request, env);
  }

  if (pathname === "/logout" || pathname === "/logout/") {
    return handleLogout(request, env);
  }

  if (pathname === "/account" || pathname === "/account/") {
    return redirectResponse("/account/profile", 302, []);
  }

  if (pathname === "/account/profile" || pathname === "/account/profile/") {
    return handleProfileEditor(request, env);
  }

  if (pathname === "/api/username-available") {
    return handleUsernameAvailability(request, env);
  }

  if (pathname.startsWith("/media/")) {
    return handleMedia(request, env, pathname);
  }

  const route = matchChannelRoute(pathname);

  if (route) {
    return handleChannel(request, env, route);
  }

  return env.ASSETS.fetch(request);
}

/**
 * When maintenance mode is enabled, ordinary visitors and members see a
 * period maintenance page instead of the public site. Administrators and the
 * Owner keep full access, and /login stays open so staff can sign in.
 */
async function maintenanceGate(request, env, pathname) {
  const gated =
    pathname === "/" ||
    pathname === "/index.html" ||
    pathname === "/register" ||
    pathname === "/register/" ||
    pathname === "/account" ||
    pathname === "/account/" ||
    pathname.startsWith("/account/") ||
    pathname === "/report" ||
    pathname === "/report/" ||
    pathname === "/user" ||
    pathname.startsWith("/user/");

  if (!gated) {
    return null;
  }

  const settings = await getSettings(env);

  if (!settingEnabled(settings.maintenance_mode)) {
    return null;
  }

  const auth = await getAuth(request, env);

  if (isStaff(auth.user)) {
    return null;
  }

  const html = renderMaintenancePage({
    settings,
    user: auth.user,
    csrfToken: auth.session ? auth.session.csrfToken : ""
  });

  return htmlResponse(html, 503, authCookies(auth));
}

/* ---------- response helpers ---------- */

function htmlResponse(html, status, options) {
  const settings = options || {};
  const headers = new Headers(settings.headers || {});
  headers.set("content-type", "text/html; charset=utf-8");
  headers.set("cache-control", "no-store");
  headers.set("vary", "Cookie");

  (settings.cookies || []).forEach(function (cookie) {
    if (cookie) {
      headers.append("set-cookie", cookie);
    }
  });

  return new Response(settings.head ? null : html, {
    status: status || 200,
    headers
  });
}

function redirectResponse(location, status, cookies) {
  const headers = new Headers({
    location,
    "cache-control": "no-store",
    vary: "Cookie"
  });

  (cookies || []).forEach(function (cookie) {
    if (cookie) {
      headers.append("set-cookie", cookie);
    }
  });

  return new Response(null, {
    status: status || 303,
    headers
  });
}

function methodNotAllowed(allow) {
  return new Response("Method Not Allowed", {
    status: 405,
    headers: {
      allow,
      "cache-control": "no-store"
    }
  });
}

function channelPath(username) {
  return "/user/" + encodeURIComponent(username);
}

function jsonResponse(payload, status) {
  return new Response(JSON.stringify(payload), {
    status: status || 200,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      vary: "Cookie",
      "x-content-type-options": "nosniff"
    }
  });
}

async function readForm(request) {
  const contentType = request.headers.get("content-type") || "";

  if (
    !/^application\/x-www-form-urlencoded\b/i.test(contentType) &&
    !/^multipart\/form-data\b/i.test(contentType)
  ) {
    return null;
  }

  const contentLength = Number(request.headers.get("content-length") || 0);

  if (Number.isFinite(contentLength) && contentLength > FORM_BODY_LIMIT) {
    return null;
  }

  try {
    const formData = await request.formData();
    const values = {};

    for (const [key, value] of formData.entries()) {
      if (typeof value === "string") {
        values[key] = value;
      }
    }

    return values;
  } catch (_error) {
    return null;
  }
}

function authCookies(auth) {
  const cookies = [];

  if (auth && auth.staleCookie) {
    cookies.push(auth.staleCookie);
  }

  return cookies;
}

/* ---------- homepage ---------- */

async function handleHome(request, env) {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return methodNotAllowed("GET, HEAD");
  }

  const auth = await getAuth(request, env);
  const csrfToken = auth.session ? auth.session.csrfToken : "";
  const assetUrl = new URL("/index.html", request.url);
  const assetResponse = await env.ASSETS.fetch(
    new Request(assetUrl.toString(), {
      method: "GET",
      headers: request.headers
    })
  );

  if (!assetResponse.ok) {
    throw new Error("The homepage asset could not be loaded.");
  }

  let activity = [];
  let settings = null;
  let extras = { featuredVideosHtml: "", featuredUserHtml: "", noticeHtml: "" };

  try {
    activity = await getRecentActivity(env, { limit: WHATS_NEW_LIMIT });
  } catch (error) {
    // The homepage should still render even if the activity feed is unavailable.
    console.error("What's New activity could not be loaded:", error);
  }

  try {
    settings = await getSettings(env);
    extras = await loadHomepageExtras(env, settings);
  } catch (error) {
    console.error("Homepage settings could not be loaded:", error);
  }

  let html = await assetResponse.text();

  if (settings) {
    const siteName = String(settings.website_name || "BlockTube").trim() || "BlockTube";
    const siteDescription = String(settings.website_description || "").trim();

    html = html.replace(/<title>[\s\S]*?<\/title>/, function () {
      return "<title>" + escapeHtml(siteName) + " - Broadcast Yourself.</title>";
    });

    if (siteDescription) {
      html = html.replace(/<meta name="description" content="[^"]*">/, function () {
        return '<meta name="description" content="' + escapeHtml(siteDescription) + '">';
      });
    }
  }

  html = injectHomepageAuth(html, auth.user, csrfToken, renderWhatsNew(activity), extras);

  return htmlResponse(request.method === "HEAD" ? null : html, 200, {
    cookies: authCookies(auth)
  });
}

function injectHomepageAuth(html, user, csrfToken, whatsNewHtml, extras) {
  const content = extras || {};
  const adminNav = isStaff(user)
    ? `<a class="nav-item admin-nav-item" id="admin-panel-link" href="/admin"><span class="admin-nav-icon" aria-hidden="true"></span>Admin Panel</a>`
    : "";

  const blocks = [
    {
      name: "utility links",
      pattern: /[ \t]*<!-- AUTH_UTILITY_START -->[\s\S]*?<!-- AUTH_UTILITY_END -->/,
      content: renderUtilityItems(user, csrfToken)
    },
    {
      name: "admin navigation",
      pattern: /[ \t]*<!-- AUTH_ADMIN_NAV_START -->[\s\S]*?<!-- AUTH_ADMIN_NAV_END -->/,
      content: adminNav
    },
    {
      name: "sidebar account box",
      pattern: /[ \t]*<!-- AUTH_SIDEBAR_START -->[\s\S]*?<!-- AUTH_SIDEBAR_END -->/,
      content: renderSidebarAccount(user, csrfToken)
    },
    {
      name: "site notices",
      pattern: /[ \t]*<!-- SITE_NOTICE_START -->[\s\S]*?<!-- SITE_NOTICE_END -->/,
      content: renderSiteNotice(content.noticeHtml || "")
    },
    {
      name: "featured videos",
      pattern: /[ \t]*<!-- FEATURED_VIDEOS_START -->[\s\S]*?<!-- FEATURED_VIDEOS_END -->/,
      content: content.featuredVideosHtml || ""
    },
    {
      name: "What's New feed",
      pattern: /[ \t]*<!-- WHATS_NEW_START -->[\s\S]*?<!-- WHATS_NEW_END -->/,
      content: whatsNewHtml || renderWhatsNew([])
    },
    {
      name: "featured user",
      pattern: /[ \t]*<!-- FEATURED_USER_START -->[\s\S]*?<!-- FEATURED_USER_END -->/,
      content: content.featuredUserHtml || ""
    },
    {
      name: "footer",
      pattern: /[ \t]*<!-- AUTH_FOOTER_START -->[\s\S]*?<!-- AUTH_FOOTER_END -->/,
      content: renderFooter(user)
    }
  ];

  let output = html;

  blocks.forEach(function (block) {
    if (!block.pattern.test(output)) {
      throw new Error("The homepage " + block.name + " marker is missing.");
    }

    output = output.replace(block.pattern, function () {
      return block.content;
    });
  });

  return output;
}

/* ---------- registration ---------- */

function registrationDisabledResponse(auth, head) {
  const html = renderAccountMessagePage({
    title: "Registration Disabled",
    heading: "Registration Is Currently Disabled",
    message: "New BlockTube accounts cannot be created right now. Please check back again soon.",
    user: auth.user,
    csrfToken: auth.session ? auth.session.csrfToken : "",
    links: [
      { href: "/", label: "Return to the BlockTube homepage" },
      { href: "/login", label: "Log In" }
    ]
  });

  return htmlResponse(head ? null : html, 403, authCookies(auth));
}

async function handleRegister(request, env) {
  if (request.method === "GET" || request.method === "HEAD") {
    const auth = await getAuth(request, env);

    if (auth.user) {
      return redirectResponse(channelPath(auth.user.username), 302, []);
    }

    const csrf = getOrCreateCsrf(request, auth.cookies);
    const cookies = authCookies(auth);

    if (csrf.setCookie) {
      cookies.push(csrf.setCookie);
    }

    const settings = await getSettings(env);

    if (!settingEnabled(settings.registration_enabled)) {
      return registrationDisabledResponse(auth, request.method === "HEAD");
    }

    const html = renderRegisterPage({
      user: null,
      csrfToken: csrf.token
    });

    return htmlResponse(request.method === "HEAD" ? null : html, 200, { cookies });
  }

  if (request.method !== "POST") {
    return methodNotAllowed("GET, HEAD, POST");
  }

  await ensureDatabase(env);
  const auth = await getAuth(request, env);

  if (auth.user) {
    return redirectResponse(channelPath(auth.user.username), 303, []);
  }

  const registrationSettings = await getSettings(env);

  if (!settingEnabled(registrationSettings.registration_enabled)) {
    return registrationDisabledResponse(auth, false);
  }

  const form = await readForm(request);
  const csrf = getOrCreateCsrf(request, auth.cookies);
  const cookies = authCookies(auth);

  if (csrf.setCookie) {
    cookies.push(csrf.setCookie);
  }

  if (!form) {
    return htmlResponse(
      renderRegisterPage({
        csrfToken: csrf.token,
        formError: "The form could not be read. Please check the form and try again."
      }),
      400,
      { cookies }
    );
  }

  const submittedValues = {
    username: typeof form.username === "string" ? form.username : "",
    email: typeof form.email === "string" ? form.email : ""
  };

  if (!verifyAnonymousCsrf(request, auth.cookies, form.csrf_token)) {
    return htmlResponse(
      renderRegisterPage({
        csrfToken: csrf.token,
        values: submittedValues,
        formError: "Your form expired or could not be verified. Please try again."
      }),
      403,
      { cookies }
    );
  }

  const validation = validateRegistration(form);

  if (!validation.valid) {
    return htmlResponse(
      renderRegisterPage({
        csrfToken: csrf.token,
        values: submittedValues,
        errors: validation.errors
      }),
      200,
      { cookies }
    );
  }

  const duplicateErrors = await findDuplicateFields(env, validation.username, validation.email);

  if (Object.keys(duplicateErrors).length > 0) {
    return htmlResponse(
      renderRegisterPage({
        csrfToken: csrf.token,
        values: submittedValues,
        errors: duplicateErrors,
        formError: "An account could not be created with those details."
      }),
      200,
      { cookies }
    );
  }

  const passwordHash = await hashPassword(validation.password);
  let inserted;

  try {
    inserted = await env.DB.prepare(
      `INSERT INTO users (username, email, password_hash, display_name, last_sign_in_at)
       VALUES (?, ?, ?, ?, datetime('now'))
       RETURNING id`
    ).bind(
      validation.username,
      validation.email,
      passwordHash,
      validation.username
    ).first();
  } catch (error) {
    const raceErrors = classifyUniqueError(error);

    if (Object.keys(raceErrors).length > 0) {
      return htmlResponse(
        renderRegisterPage({
          csrfToken: csrf.token,
          values: submittedValues,
          errors: raceErrors,
          formError: "An account could not be created with those details."
        }),
        200,
        { cookies }
      );
    }

    throw error;
  }

  const userId = inserted && inserted.id;

  if (!userId) {
    throw new Error("The new account could not be loaded after registration.");
  }

  const session = await createSession(env, userId, request);
  return redirectResponse(channelPath(validation.username), 303, [session.cookie]);
}

async function findDuplicateFields(env, username, email) {
  const result = await env.DB.prepare(
    `SELECT username, email
       FROM users
      WHERE username = ? COLLATE NOCASE OR email = ? COLLATE NOCASE`
  ).bind(username, email).all();

  const rows = result && result.results ? result.results : [];
  const errors = {};

  rows.forEach(function (row) {
    if (String(row.username).toLowerCase() === username.toLowerCase()) {
      errors.username = "That username is already taken. Please choose another one.";
    }

    if (String(row.email).toLowerCase() === email.toLowerCase()) {
      errors.email = "An account with that email address already exists.";
    }
  });

  return errors;
}

function classifyUniqueError(error) {
  const message = String(error && error.message ? error.message : "").toLowerCase();
  const errors = {};

  if (message.includes("users.username") || message.includes("idx_users_username")) {
    errors.username = "That username is already taken. Please choose another one.";
  }

  if (message.includes("users.email") || message.includes("idx_users_email")) {
    errors.email = "An account with that email address already exists.";
  }

  if (Object.keys(errors).length === 0 && message.includes("unique")) {
    errors.username = "That username is already taken. Please choose another one.";
    errors.email = "An account with that email address already exists.";
  }

  return errors;
}

/* ---------- login ---------- */

function loginDestination(user) {
  const mustChange = Boolean(user.mustChangePassword || user.must_change_password);
  const role = user.role;

  if ((role === "admin" || role === "owner") && mustChange) {
    return "/admin/password";
  }

  return channelPath(user.username);
}

async function handleLogin(request, env) {
  if (request.method === "GET" || request.method === "HEAD") {
    const auth = await getAuth(request, env);

    if (auth.user) {
      return redirectResponse(loginDestination(auth.user), 302, []);
    }

    const csrf = getOrCreateCsrf(request, auth.cookies);
    const cookies = authCookies(auth);

    if (csrf.setCookie) {
      cookies.push(csrf.setCookie);
    }

    const html = renderLoginPage({
      user: null,
      csrfToken: csrf.token
    });

    return htmlResponse(request.method === "HEAD" ? null : html, 200, { cookies });
  }

  if (request.method !== "POST") {
    return methodNotAllowed("GET, HEAD, POST");
  }

  await ensureDatabase(env);
  const auth = await getAuth(request, env);

  if (auth.user) {
    return redirectResponse(loginDestination(auth.user), 303, []);
  }

  const form = await readForm(request);
  const csrf = getOrCreateCsrf(request, auth.cookies);
  const cookies = authCookies(auth);

  if (csrf.setCookie) {
    cookies.push(csrf.setCookie);
  }

  if (!form) {
    return htmlResponse(
      renderLoginPage({
        csrfToken: csrf.token,
        formError: "The form could not be read. Please check the form and try again."
      }),
      400,
      { cookies }
    );
  }

  const submittedIdentifier =
    typeof form.identifier === "string"
      ? form.identifier
      : typeof form.username === "string"
        ? form.username
        : typeof form.email === "string"
          ? form.email
          : "";
  const identifier = submittedIdentifier.trim();
  const password = typeof form.password === "string" ? form.password : "";

  if (!verifyAnonymousCsrf(request, auth.cookies, form.csrf_token)) {
    return htmlResponse(
      renderLoginPage({
        csrfToken: csrf.token,
        values: { identifier: submittedIdentifier },
        formError: "Your form expired or could not be verified. Please try again."
      }),
      403,
      { cookies }
    );
  }

  if (!identifier || !password) {
    return htmlResponse(
      renderLoginPage({
        csrfToken: csrf.token,
        values: { identifier: submittedIdentifier },
        formError: "Please enter your username or email and your password."
      }),
      200,
      { cookies }
    );
  }

  const keys = await getRateLimitKeys(request, identifier);
  const initialLimit = await checkLoginRateLimit(env, keys);

  if (initialLimit.limited) {
    return rateLimitedLogin(csrf.token, submittedIdentifier, initialLimit.retryAfter, cookies);
  }

  const account = await env.DB.prepare(
    `SELECT id, username, password_hash, role, account_status, must_change_password
       FROM users
      WHERE username = ? COLLATE NOCASE OR email = ? COLLATE NOCASE
      LIMIT 1`
  ).bind(identifier, identifier.toLowerCase()).first();

  let passwordValid = false;

  if (!account) {
    await verifyUnknownPassword(password);
  } else {
    passwordValid = await verifyPassword(password, account.password_hash);
  }

  if (!account || !passwordValid) {
    await recordLoginFailure(env, keys);
    const limitAfterFailure = await checkLoginRateLimit(env, keys);

    if (limitAfterFailure.limited) {
      return rateLimitedLogin(csrf.token, submittedIdentifier, limitAfterFailure.retryAfter, cookies);
    }

    return htmlResponse(
      renderLoginPage({
        csrfToken: csrf.token,
        values: { identifier: submittedIdentifier },
        formError: GENERIC_LOGIN_ERROR
      }),
      200,
      { cookies }
    );
  }

  if (account.account_status !== "active") {
    return htmlResponse(
      renderLoginPage({
        csrfToken: csrf.token,
        values: { identifier: submittedIdentifier },
        formError: "This account has been suspended. Please contact a BlockTube administrator."
      }),
      403,
      { cookies }
    );
  }

  await clearLoginRateLimit(env, keys);
  const session = await createSession(env, account.id, request);

  await env.DB.prepare(
    "UPDATE users SET last_sign_in_at = datetime('now') WHERE id = ?"
  ).bind(account.id).run();

  return redirectResponse(loginDestination(account), 303, [session.cookie]);
}

function rateLimitedLogin(csrfToken, identifier, retryAfter, cookies) {
  const minutes = Math.max(1, Math.ceil(Number(retryAfter) / 60));
  const message =
    "Too many failed login attempts. Please wait " +
    minutes +
    (minutes === 1 ? " minute" : " minutes") +
    " before trying again.";

  return htmlResponse(
    renderLoginPage({
      csrfToken,
      values: { identifier },
      formError: message
    }),
    429,
    {
      cookies,
      headers: { "retry-after": String(Math.max(1, Math.floor(retryAfter))) }
    }
  );
}

/* ---------- logout ---------- */

async function handleLogout(request, env) {
  if (request.method !== "POST") {
    return methodNotAllowed("POST");
  }

  await ensureDatabase(env);
  const auth = await getAuth(request, env);

  if (!auth.user || !auth.session) {
    return redirectResponse("/", 303, [clearSessionCookie(request)]);
  }

  const form = await readForm(request);
  const submittedToken = form && typeof form.csrf_token === "string" ? form.csrf_token : "";

  if (!form || !timingSafeEqual(submittedToken, auth.session.csrfToken)) {
    const html = renderAccountMessagePage({
      title: "Log Out",
      heading: "Could Not Log You Out",
      message: "Your request could not be verified. Please return to the previous page and try again.",
      user: auth.user,
      csrfToken: auth.session.csrfToken,
      links: [
        { href: channelPath(auth.user.username), label: "Return to your channel" },
        { href: "/", label: "BlockTube homepage" }
      ]
    });

    return htmlResponse(html, 403);
  }

  const clearCookie = await destroySession(env, auth.session.id, request);
  return redirectResponse("/", 303, [clearCookie]);
}

/* ---------- edit profile ---------- */

const PROFILE_ROW_COLUMNS = `id, username, display_name, profile_picture, channel_description,
  location, website_url, about_me, interests, favorite_music, favorite_movies,
  favorite_books, background_color, background_image, text_color, link_color,
  module_order, channel_background_color, channel_background_image,
  channel_text_color, channel_link_color, channel_layout_settings`;

async function loadProfileRow(env, userId) {
  return env.DB.prepare(
    "SELECT " + PROFILE_ROW_COLUMNS + " FROM users WHERE id = ? LIMIT 1"
  ).bind(userId).first();
}

function editorProfileFromRow(row) {
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name || row.username,
    profilePicture: row.profile_picture || DEFAULT_AVATAR,
    backgroundImage: row.channel_background_image || row.background_image || ""
  };
}

function renderEditorResponse(row, auth, options) {
  const settings = options || {};
  const values = settings.values || profileRowToValues(row);
  const html = renderProfileEditorPage({
    user: auth.user,
    csrfToken: auth.session.csrfToken,
    profile: editorProfileFromRow(row),
    values,
    errors: settings.errors || {},
    formError: settings.formError || "",
    activeTab: settings.activeTab || "profile"
  });

  return htmlResponse(settings.head ? null : html, settings.status || 200, {
    cookies: authCookies(auth)
  });
}

async function readProfileBody(request) {
  const contentType = request.headers.get("content-type") || "";

  if (
    !/^multipart\/form-data\b/i.test(contentType) &&
    !/^application\/x-www-form-urlencoded\b/i.test(contentType)
  ) {
    return { error: "type" };
  }

  const contentLength = Number(request.headers.get("content-length") || 0);

  if (Number.isFinite(contentLength) && contentLength > PROFILE_BODY_LIMIT) {
    return { error: "tooLarge" };
  }

  try {
    const formData = await request.formData();
    const values = {};
    const files = {};

    for (const [key, value] of formData.entries()) {
      if (typeof value === "string") {
        values[key] = value;
      } else if (
        value &&
        typeof value === "object" &&
        typeof value.arrayBuffer === "function" &&
        typeof value.name === "string"
      ) {
        files[key] = value;
      }
    }

    return { values, files };
  } catch (_error) {
    return { error: "invalid" };
  }
}

async function isUsernameTaken(env, username, excludeUserId) {
  const row = await env.DB.prepare(
    `SELECT id
       FROM users
      WHERE username = ? COLLATE NOCASE
        AND id <> ?
      LIMIT 1`
  ).bind(username, excludeUserId).first();

  return Boolean(row);
}

async function decodeSubmittedImage(values, files, fieldName, processedFieldName, purpose, errors, errorField) {
  const processed = values[processedFieldName];

  if (typeof processed === "string" && processed.trim() !== "") {
    const bytes = base64ToBytes(processed, purpose.maxBase64Chars);

    if (!bytes) {
      errors[errorField] = errorField === "profile_picture"
        ? "The cropped profile picture could not be read. Please choose the picture again."
        : "The resized background picture could not be read. Please choose the picture again.";
      return null;
    }

    const info = validateImageData(bytes, purpose.kind);

    if (!info.valid) {
      errors[errorField] = info.error;
      return null;
    }

    return Object.assign({ bytes }, info);
  }

  const file = files[fieldName];

  if (!file || !file.size) {
    return null;
  }

  const bytes = await fileToBytes(file);

  if (!bytes) {
    errors[errorField] = "That picture is larger than 5 MB. Please choose a smaller " + (purpose.kind === "avatar" ? "profile picture." : "background picture.");
    return null;
  }

  const info = validateImageData(bytes, purpose.kind);

  if (!info.valid) {
    errors[errorField] = info.error;
    return null;
  }

  return Object.assign({ bytes }, info);
}

async function resolveProfileImages(values, files, errors) {
  const images = {
    avatarAction: "keep",
    avatarUpload: null,
    backgroundAction: "keep",
    backgroundUpload: null
  };

  if (values.remove_profile_picture === "1") {
    images.avatarAction = "remove";
  } else {
    const avatar = await decodeSubmittedImage(values, files, "profile_picture", "avatar_processed", IMAGE_PURPOSES.avatar, errors, "profile_picture");

    if (avatar) {
      images.avatarAction = "upload";
      images.avatarUpload = avatar;
    }
  }

  const submittedAction = typeof values.background_action === "string" ? values.background_action : "";

  if (submittedAction && !["keep", "none", "upload"].includes(submittedAction)) {
    errors.background_image = "Please choose a valid background image option.";
  } else if (submittedAction === "none") {
    images.backgroundAction = "remove";
  } else if (submittedAction === "upload") {
    const background = await decodeSubmittedImage(values, files, "background_image", "background_processed", IMAGE_PURPOSES.background, errors, "background_image");

    if (background) {
      images.backgroundAction = "upload";
      images.backgroundUpload = background;
    } else if (!errors.background_image) {
      errors.background_image = "Please choose a background picture to upload, or keep your current background.";
    }
  }

  return images;
}

function newMediaPath(kind, userId, extension) {
  return "/media/" + kind + "/" + userId + "/" + randomToken(10) + "." + extension;
}

function mediaInsertStatement(env, userId, kind, publicPath, image) {
  return env.DB.prepare(
    `INSERT INTO media_uploads
       (user_id, kind, public_path, mime_type, byte_size, width, height, data)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).bind(
    userId,
    kind,
    publicPath,
    image.mimeType,
    image.byteSize,
    image.width,
    image.height,
    image.bytes
  );
}

async function handleProfileEditor(request, env) {
  if (request.method !== "GET" && request.method !== "HEAD" && request.method !== "POST") {
    return methodNotAllowed("GET, HEAD, POST");
  }

  await ensureDatabase(env);
  const auth = await getAuth(request, env);

  if (!auth.user || !auth.session) {
    return redirectResponse("/login", 302, authCookies(auth));
  }

  const row = await loadProfileRow(env, auth.user.id);

  if (!row) {
    return redirectResponse("/login", 302, [clearSessionCookie(request)]);
  }

  if (request.method === "GET" || request.method === "HEAD") {
    const url = new URL(request.url);
    return renderEditorResponse(row, auth, {
      activeTab: resolveProfileTab(url.searchParams.get("tab")),
      head: request.method === "HEAD"
    });
  }

  const body = await readProfileBody(request);

  if (body.error === "tooLarge") {
    return renderEditorResponse(row, auth, {
      status: 413,
      formError: "That upload is too large. Profile pictures and background pictures must be 5 MB or smaller."
    });
  }

  if (body.error) {
    return renderEditorResponse(row, auth, {
      status: 400,
      formError: "The form could not be read. Please check the form and try again."
    });
  }

  const submitted = body.values;

  if (!timingSafeEqual(submitted.csrf_token, auth.session.csrfToken)) {
    const html = renderAccountMessagePage({
      title: "Edit Profile",
      heading: "Could Not Save Your Profile",
      message: "Your request could not be verified. Please return to the Edit Profile page and try again.",
      user: auth.user,
      csrfToken: auth.session.csrfToken,
      links: [
        { href: "/account/profile", label: "Return to Edit Profile" },
        { href: channelPath(auth.user.username), label: "Return to your channel" }
      ]
    });

    return htmlResponse(html, 403, { cookies: authCookies(auth) });
  }

  const validation = validateProfileValues(submitted);
  const values = validation.values;
  const errors = validation.errors;

  values.remove_profile_picture = submitted.remove_profile_picture === "1" ? "1" : "";
  values.background_action = typeof submitted.background_action === "string" ? submitted.background_action : "keep";

  if (
    !errors.username &&
    values.username.toLowerCase() !== String(row.username).toLowerCase()
  ) {
    if (await isUsernameTaken(env, values.username, row.id)) {
      errors.username = "That username is already taken. Please choose another one.";
    }
  }

  const images = await resolveProfileImages(submitted, body.files, errors);

  if (Object.keys(errors).length > 0) {
    return renderEditorResponse(row, auth, {
      status: 200,
      values,
      errors,
      activeTab: firstErrorTab(errors),
      formError: "Please correct the highlighted fields below. Your changes have not been saved yet."
    });
  }

  const newAvatarPath = images.avatarUpload
    ? newMediaPath("avatar", row.id, images.avatarUpload.extension)
    : null;
  const newBackgroundPath = images.backgroundUpload
    ? newMediaPath("background", row.id, images.backgroundUpload.extension)
    : null;
  const currentBackground = row.channel_background_image || row.background_image || null;
  const finalProfilePicture =
    newAvatarPath ||
    (images.avatarAction === "remove" ? DEFAULT_AVATAR : row.profile_picture || DEFAULT_AVATAR);
  const finalBackgroundImage =
    newBackgroundPath ||
    (images.backgroundAction === "remove" ? null : currentBackground);
  const layoutSettings = JSON.stringify({ module_order: values.moduleOrder });
  const legacyModuleOrder = JSON.stringify(values.moduleOrder);
  const statements = [];

  if (newAvatarPath) {
    statements.push(mediaInsertStatement(env, row.id, "avatar", newAvatarPath, images.avatarUpload));
  }

  if (newBackgroundPath) {
    statements.push(mediaInsertStatement(env, row.id, "background", newBackgroundPath, images.backgroundUpload));
  }

  statements.push(
    env.DB.prepare(
      `UPDATE users
          SET username = ?,
              display_name = ?,
              channel_description = ?,
              location = ?,
              website_url = ?,
              about_me = ?,
              interests = ?,
              favorite_music = ?,
              favorite_movies = ?,
              favorite_books = ?,
              profile_picture = ?,
              channel_background_color = ?,
              channel_background_image = ?,
              channel_text_color = ?,
              channel_link_color = ?,
              channel_layout_settings = ?,
              background_color = ?,
              background_image = ?,
              text_color = ?,
              link_color = ?,
              module_order = ?,
              updated_at = datetime('now')
        WHERE id = ?`
    ).bind(
      values.username,
      values.display_name,
      values.channel_description,
      values.location,
      values.website_url,
      values.about_me,
      values.interests,
      values.favorite_music,
      values.favorite_movies,
      values.favorite_books,
      finalProfilePicture,
      values.channel_background_color,
      finalBackgroundImage,
      values.channel_text_color,
      values.channel_link_color,
      layoutSettings,
      values.channel_background_color,
      finalBackgroundImage,
      values.channel_text_color,
      values.channel_link_color,
      legacyModuleOrder,
      row.id
    )
  );

  if (newAvatarPath) {
    statements.push(
      env.DB.prepare(
        "DELETE FROM media_uploads WHERE user_id = ? AND kind = 'avatar' AND public_path <> ?"
      ).bind(row.id, newAvatarPath)
    );
  } else if (images.avatarAction === "remove") {
    statements.push(
      env.DB.prepare(
        "DELETE FROM media_uploads WHERE user_id = ? AND kind = 'avatar'"
      ).bind(row.id)
    );
  }

  if (newBackgroundPath) {
    statements.push(
      env.DB.prepare(
        "DELETE FROM media_uploads WHERE user_id = ? AND kind = 'background' AND public_path <> ?"
      ).bind(row.id, newBackgroundPath)
    );
  } else if (images.backgroundAction === "remove") {
    statements.push(
      env.DB.prepare(
        "DELETE FROM media_uploads WHERE user_id = ? AND kind = 'background'"
      ).bind(row.id)
    );
  }

  try {
    await env.DB.batch(statements);
  } catch (error) {
    const message = String(error && error.message ? error.message : "").toLowerCase();

    if (message.includes("users.username") || message.includes("idx_users_username")) {
      errors.username = "That username is already taken. Please choose another one.";
      return renderEditorResponse(row, auth, {
        status: 200,
        values,
        errors,
        activeTab: "profile",
        formError: "That username is already taken. Please choose another one."
      });
    }

    throw error;
  }

  return redirectResponse(channelPath(values.username) + "?updated=1", 303, []);
}

async function handleUsernameAvailability(request, env) {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return methodNotAllowed("GET, HEAD");
  }

  await ensureDatabase(env);
  const auth = await getAuth(request, env);
  const url = new URL(request.url);
  const username = normalizeUsername(url.searchParams.get("username") || "");

  let result;

  if (!isValidRegistrationUsername(username)) {
    result = {
      valid: false,
      available: false,
      username,
      message: "Use 3-20 letters, numbers, periods, underscores or hyphens, starting with a letter or number."
    };
  } else {
    const taken = await isUsernameTaken(env, username, auth.user ? auth.user.id : 0);
    result = {
      valid: true,
      available: !taken,
      username,
      message: taken ? "That username is already taken. Please choose another one." : "That username is available."
    };
  }

  if (request.method === "HEAD") {
    return new Response(null, {
      status: 200,
      headers: {
        "content-type": "application/json; charset=utf-8",
        "cache-control": "no-store",
        vary: "Cookie",
        "x-content-type-options": "nosniff"
      }
    });
  }

  return jsonResponse(result);
}

/* ---------- uploaded media ---------- */

function mediaBytes(value) {
  if (value instanceof ArrayBuffer) {
    return new Uint8Array(value);
  }

  if (ArrayBuffer.isView(value)) {
    return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
  }

  if (Array.isArray(value)) {
    return new Uint8Array(value);
  }

  return null;
}

async function handleMedia(request, env, pathname) {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return methodNotAllowed("GET, HEAD");
  }

  const match = /^\/media\/(avatar|background)\/(\d{1,18})\/([A-Za-z0-9_-]{8,64}\.(?:jpg|png|webp))$/.exec(pathname);

  if (!match) {
    return new Response("Not Found", {
      status: 404,
      headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" }
    });
  }

  await ensureDatabase(env);
  const kind = match[1];
  const userId = Number(match[2]);
  const row = await env.DB.prepare(
    `SELECT mime_type, byte_size, data
       FROM media_uploads
      WHERE kind = ? AND user_id = ? AND public_path = ?
      LIMIT 1`
  ).bind(kind, userId, pathname).first();
  const bytes = row ? mediaBytes(row.data) : null;
  const allowedTypes = ["image/jpeg", "image/png", "image/webp"];

  if (!row || !bytes || !bytes.length || !allowedTypes.includes(row.mime_type)) {
    return new Response("Not Found", {
      status: 404,
      headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" }
    });
  }

  return new Response(request.method === "HEAD" ? null : bytes, {
    status: 200,
    headers: {
      "content-type": row.mime_type,
      "content-length": String(bytes.length),
      "cache-control": "public, max-age=31536000, immutable",
      "x-content-type-options": "nosniff",
      "content-disposition": "inline",
      "cross-origin-resource-policy": "same-origin"
    }
  });
}

/* ---------- channels ---------- */

async function handleChannel(request, env, route) {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return methodNotAllowed("GET, HEAD");
  }

  const auth = await getAuth(request, env);
  const cookies = authCookies(auth);
  const csrfToken = auth.session ? auth.session.csrfToken : "";

  const notFound = function (message) {
    const html = renderChannelNotFoundPage({
      message,
      user: auth.user,
      csrfToken
    });

    return htmlResponse(request.method === "HEAD" ? null : html, 404, { cookies });
  };

  if (!route.validEncoding || !route.username || !isValidUsername(route.username)) {
    return notFound("This channel could not be found.");
  }

  const tab = resolveChannelTab(route.tabSegment);

  if (!tab) {
    return notFound("The requested channel page could not be found.");
  }

  const channel = await getChannelByUsername(env, route.username);

  if (!channel || !isValidUsername(channel.username)) {
    return notFound("This channel could not be found.");
  }

  const html = renderChannelPage(channel, {
    activeTab: tab,
    user: auth.user,
    viewer: auth.user,
    csrfToken,
    updated: new URL(request.url).searchParams.get("updated") === "1"
  });

  return htmlResponse(request.method === "HEAD" ? null : html, 200, { cookies });
}

/**
 * Match:
 *   /user/<username>
 *   /user/<username>/
 *   /user/<username>/<tab>
 */
function matchChannelRoute(pathname) {
  const match = /^\/user(?:\/(.*))?$/.exec(pathname);

  if (!match) {
    return null;
  }

  const rawSegments = match[1] ? match[1].split("/") : [];

  if (rawSegments.length > 0 && rawSegments[rawSegments.length - 1] === "") {
    rawSegments.pop();
  }

  if (rawSegments.length < 1 || rawSegments.length > 2) {
    return { validEncoding: true, username: null, tabSegment: null };
  }

  let segments;

  try {
    segments = rawSegments.map(function (segment) {
      return decodeURIComponent(segment);
    });
  } catch (_error) {
    return { validEncoding: false, username: null, tabSegment: null };
  }

  return {
    validEncoding: true,
    username: segments[0],
    tabSegment: segments[1]
  };
}
