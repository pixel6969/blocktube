import {
  clearLoginRateLimit,
  clearSessionCookie,
  createSession,
  destroySession,
  getAuth,
  getOrCreateCsrf,
  getRateLimitKeys,
  hashPassword,
  recordLoginFailure,
  timingSafeEqual,
  validateRegistration,
  verifyAnonymousCsrf,
  verifyPassword,
  verifyUnknownPassword,
  checkLoginRateLimit
} from "./auth.js";
import { ensureDatabase } from "./db.js";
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
  renderFooter,
  renderSidebarAccount,
  renderUtilityItems
} from "./layout.js";

const FORM_BODY_LIMIT = 8192;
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

  const route = matchChannelRoute(pathname);

  if (route) {
    return handleChannel(request, env, route);
  }

  return env.ASSETS.fetch(request);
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

  let html = await assetResponse.text();
  html = injectHomepageAuth(html, auth.user, csrfToken);

  return htmlResponse(request.method === "HEAD" ? null : html, 200, {
    cookies: authCookies(auth)
  });
}

function injectHomepageAuth(html, user, csrfToken) {
  const blocks = [
    {
      name: "utility links",
      pattern: /[ \t]*<!-- AUTH_UTILITY_START -->[\s\S]*?<!-- AUTH_UTILITY_END -->/,
      content: renderUtilityItems(user, csrfToken)
    },
    {
      name: "sidebar account box",
      pattern: /[ \t]*<!-- AUTH_SIDEBAR_START -->[\s\S]*?<!-- AUTH_SIDEBAR_END -->/,
      content: renderSidebarAccount(user, csrfToken)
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

async function handleLogin(request, env) {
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
    return redirectResponse(channelPath(auth.user.username), 303, []);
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
    `SELECT id, username, password_hash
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

  await clearLoginRateLimit(env, keys);
  const session = await createSession(env, account.id, request);

  await env.DB.prepare(
    "UPDATE users SET last_sign_in_at = datetime('now') WHERE id = ?"
  ).bind(account.id).run();

  return redirectResponse(channelPath(account.username), 303, [session.cookie]);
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
    csrfToken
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
