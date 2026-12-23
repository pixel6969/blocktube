import { ensureDatabase } from "./db.js";
import {
  getAuth,
  timingSafeEqual,
  verifyAnonymousCsrf,
  getOrCreateCsrf,
  hashPassword,
  verifyPassword,
  validatePassword,
  isValidEmail
} from "./auth.js";
import { getSettings, saveSettings, validateSettingsInput } from "./settings.js";
import { renderAccountMessagePage } from "./account-template.js";
import {
  adminMessage,
  renderAdminOverview,
  renderAdminUsersPage,
  renderAdminUserDetail,
  renderAdminVideosPage,
  renderAdminVideoDetail,
  renderAdminCommentsPage,
  renderAdminHomepagePage,
  renderAdminAdminsPage,
  renderAdminSettingsPage,
  renderAdminReportsPage,
  renderAdminActivityPage,
  renderAdminNotesPage,
  renderAdminPasswordPage,
  renderMaintenancePage,
  renderReportPage,
  renderLiveActivityRow,
  formatDateTime
} from "./admin-template.js";

const ADMIN_FORM_LIMIT = 65536;
const REPORT_REASONS = ["spam", "inappropriate", "harassment", "impersonation", "other"];
const ACTIVE_STATUS = "active";

/* ---------- small helpers ---------- */

function htmlResponse(html, status, cookies) {
  const headers = new Headers({
    "content-type": "text/html; charset=utf-8",
    "cache-control": "no-store",
    vary: "Cookie"
  });

  (cookies || []).forEach(function (cookie) {
    if (cookie) {
      headers.append("set-cookie", cookie);
    }
  });

  return new Response(html, { status: status || 200, headers });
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

  return new Response(null, { status: status || 303, headers });
}

function authCookies(auth) {
  const cookies = [];

  if (auth && auth.staleCookie) {
    cookies.push(auth.staleCookie);
  }

  return cookies;
}

export function isStaff(user) {
  return Boolean(user && (user.role === "owner" || user.role === "admin"));
}

export function isOwner(user) {
  return Boolean(user && user.role === "owner");
}

function parseId(value) {
  const text = typeof value === "number" ? String(value) : String(value || "").trim();
  if (!/^\d{1,18}$/.test(text)) {
    return null;
  }
  const number = Number(text);
  return Number.isSafeInteger(number) && number > 0 ? number : null;
}

function likePattern(query) {
  return "%" + String(query || "").replace(/[\\%_]/g, "\\$&") + "%";
}

function parseTime(value) {
  const text = typeof value === "string" ? value.trim() : "";
  if (!text) {
    return 0;
  }
  const normalized = text.includes("T") ? text : text.replace(" ", "T") + "Z";
  const time = Date.parse(normalized);
  return Number.isNaN(time) ? 0 : time;
}

async function readAdminForm(request) {
  const contentType = request.headers.get("content-type") || "";
  if (!/^application\/x-www-form-urlencoded\b/i.test(contentType) && !/^multipart\/form-data\b/i.test(contentType)) {
    return null;
  }
  const length = Number(request.headers.get("content-length") || 0);
  if (Number.isFinite(length) && length > ADMIN_FORM_LIMIT) {
    return null;
  }
  try {
    const data = await request.formData();
    const values = {};
    for (const [key, value] of data.entries()) {
      if (typeof value === "string") {
        values[key] = value;
      }
    }
    return values;
  } catch (_error) {
    return null;
  }
}

async function logAdminAction(env, actor, action, targetType, targetId, summary) {
  await env.DB.prepare(
    `INSERT INTO admin_actions (actor_id, actor_username, action, target_type, target_id, summary)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).bind(
    actor ? actor.id : null,
    actor ? actor.username : "system",
    action,
    targetType || "",
    targetId || null,
    String(summary || "").slice(0, 500)
  ).run();
}

function accessDenied(request, auth, message, status) {
  const html = renderAccountMessagePage({
    title: "Access Denied",
    heading: "Access Denied",
    message: message || "You do not have permission to view the BlockTube Admin Panel.",
    user: auth.user,
    csrfToken: auth.session ? auth.session.csrfToken : "",
    links: [
      { href: "/", label: "Return to the BlockTube homepage" },
      { href: "/login", label: "Log In" }
    ]
  });
  return htmlResponse(html, status || 403, authCookies(auth));
}

function adminShellOptions(auth, extra) {
  return Object.assign(
    {
      user: auth.user,
      csrfToken: auth.session.csrfToken,
      message: adminMessage(extra && extra.msg)
    },
    extra || {}
  );
}

function messageFromUrl(url) {
  return adminMessage(url.searchParams.get("msg"));
}

function withMessage(path, code) {
  return path + (path.includes("?") ? "&" : "?") + "msg=" + encodeURIComponent(code);
}

/* ---------- entry point ---------- */

export async function handleAdmin(request, env, pathname) {
  await ensureDatabase(env);
  const auth = await getAuth(request, env);

  if (!auth.user || !auth.session) {
    return accessDenied(request, auth, "The BlockTube Admin Panel is only available to signed-in administrators.", 403);
  }

  if (!isStaff(auth.user)) {
    return accessDenied(request, auth, "You do not have permission to view the BlockTube Admin Panel.", 403);
  }

  const url = new URL(request.url);

  if (auth.user.mustChangePassword && pathname !== "/admin/password") {
    if (pathname.startsWith("/admin/api/")) {
      return jsonResponse({ error: "Password change required" }, 403);
    }
    return redirectResponse("/admin/password", 302, authCookies(auth));
  }

  const rest = pathname.replace(/^\/admin\/?/, "");
  const segments = rest ? rest.split("/").filter(Boolean) : [];

  if (segments.length === 0) {
    return adminOverview(request, env, auth, url);
  }

  const section = segments[0];

  if (section === "api" && segments[1] === "activity" && segments.length === 2) {
    return adminActivityApi(request, env, auth);
  }

  if (section === "password" && segments.length === 1) {
    return adminPassword(request, env, auth, url);
  }

  if (section === "users") {
    if (segments.length === 1) {
      return adminUsers(request, env, auth, url);
    }
    if (segments.length === 2) {
      return adminUserDetail(request, env, auth, url, segments[1]);
    }
  }

  if (section === "videos") {
    if (segments.length === 1) {
      return adminVideos(request, env, auth, url);
    }
    if (segments.length === 2) {
      return adminVideoDetail(request, env, auth, url, segments[1]);
    }
  }

  if (section === "comments" && segments.length === 1) {
    return adminComments(request, env, auth, url);
  }

  if (section === "homepage" && segments.length === 1) {
    return adminHomepage(request, env, auth, url);
  }

  if (section === "admins" && segments.length === 1) {
    return adminAdmins(request, env, auth, url);
  }

  if (section === "settings" && segments.length === 1) {
    return adminSettings(request, env, auth, url);
  }

  if (section === "reports" && segments.length === 1) {
    return adminReports(request, env, auth, url);
  }

  if (section === "activity" && segments.length === 1) {
    return adminActivityLog(request, env, auth, url);
  }

  if (section === "notes" && segments.length === 1) {
    return adminNotes(request, env, auth, url);
  }

  return accessDenied(request, auth, "That Admin Panel page could not be found.", 404);
}

function requireMethod(request, allowed) {
  if (!allowed.includes(request.method)) {
    return new Response("Method Not Allowed", {
      status: 405,
      headers: { allow: allowed.join(", "), "cache-control": "no-store" }
    });
  }
  return null;
}

/* ---------- overview ---------- */

async function loadLiveActivity(env) {
  const [users, videoRows, comments] = await Promise.all([
    env.DB.prepare("SELECT id, username, display_name, created_at FROM users ORDER BY datetime(created_at) DESC, id DESC LIMIT 6").all(),
    env.DB.prepare(
      `SELECT v.id, v.title, v.upload_date, u.username
         FROM videos v JOIN users u ON u.id = v.user_id
        ORDER BY datetime(v.upload_date) DESC, v.id DESC LIMIT 6`
    ).all(),
    env.DB.prepare("SELECT c.id, c.body, c.created_at, u.username, v.title AS video_title FROM comments c JOIN users u ON u.id = c.user_id JOIN videos v ON v.id = c.video_id ORDER BY datetime(c.created_at) DESC, c.id DESC LIMIT 6").all()
  ]);

  const items = [];
  (users.results || []).forEach(function (row) {
    items.push({ timestamp: row.created_at, type: "user", label: "New channel registered", username: row.username, details: row.display_name || "" });
  });
  (videoRows.results || []).forEach(function (row) {
    items.push({ timestamp: row.upload_date, type: "video", label: "Video uploaded: " + String(row.title || "Untitled").slice(0, 60), username: row.username, details: "Video #" + row.id });
  });
  (comments.results || []).forEach(function (row) {
    items.push({ timestamp: row.created_at, type: "comment", label: "Comment posted: " + String(row.body || "").slice(0, 50), username: row.username, details: "on " + String(row.video_title || "video").slice(0, 50) });
  });

  items.sort(function (a, b) {
    return parseTime(b.timestamp) - parseTime(a.timestamp);
  });
  return items.slice(0, 15);
}

function liveActivityRowsHtml(items) {
  if (!items.length) {
    return '<tr><td colspan="4" class="admin-empty">No platform activity yet.</td></tr>';
  }
  return items.map(renderLiveActivityRow).join("\n");
}

async function adminActivityApi(request, env, auth) {
  if (request.method !== "GET") {
    return jsonResponse({ error: "Method not allowed" }, 405);
  }
  if (auth.user.mustChangePassword) {
    return jsonResponse({ error: "Password change required" }, 403);
  }
  const items = await loadLiveActivity(env);
  return jsonResponse({
    items: items,
    html: liveActivityRowsHtml(items),
    generated_at: new Date().toISOString()
  });
}

async function adminOverview(request, env, auth, url) {
  const blocked = requireMethod(request, ["GET", "HEAD"]);
  if (blocked) return blocked;

  const [
    usersRow, videosRow, commentsRow, adminsRow, usersTodayRow, videosTodayRow, viewsRow,
    mostViewed, mostSubscribed, newestUser, activeUsers, popularWeek,
    recentUsers, recentVideos, recentChannels, recentComments, recentActions, live
  ] = await Promise.all([
    env.DB.prepare("SELECT COUNT(*) AS c FROM users").first(),
    env.DB.prepare("SELECT COUNT(*) AS c FROM videos").first(),
    env.DB.prepare("SELECT COUNT(*) AS c FROM comments").first(),
    env.DB.prepare("SELECT COUNT(*) AS c FROM users WHERE role IN ('admin','owner') AND account_status = 'active'").first(),
    env.DB.prepare("SELECT COUNT(*) AS c FROM users WHERE date(created_at) = date('now')").first(),
    env.DB.prepare("SELECT COUNT(*) AS c FROM videos WHERE date(upload_date) = date('now')").first(),
    env.DB.prepare("SELECT COALESCE(SUM(views), 0) AS c FROM videos").first(),
    env.DB.prepare("SELECT v.id, v.title, v.views, u.username FROM videos v JOIN users u ON u.id = v.user_id WHERE v.status = 'active' ORDER BY v.views DESC, v.id ASC LIMIT 1").first(),
    env.DB.prepare("SELECT id, username, subscriber_count FROM users WHERE account_status = 'active' ORDER BY subscriber_count DESC, id ASC LIMIT 1").first(),
    env.DB.prepare("SELECT id, username, created_at FROM users ORDER BY datetime(created_at) DESC, id DESC LIMIT 1").first(),
    env.DB.prepare("SELECT u.id, u.username, COUNT(v.id) AS video_count, COALESCE(SUM(v.views), 0) AS views FROM users u JOIN videos v ON v.user_id = u.id WHERE v.status = 'active' GROUP BY u.id ORDER BY video_count DESC, views DESC LIMIT 5").all(),
    env.DB.prepare("SELECT v.id, v.title, v.views, u.username FROM videos v JOIN users u ON u.id = v.user_id WHERE v.status = 'active' AND datetime(v.upload_date) >= datetime('now', '-7 days') ORDER BY v.views DESC, v.id DESC LIMIT 5").all(),
    env.DB.prepare("SELECT id, username, role, created_at FROM users ORDER BY datetime(created_at) DESC, id DESC LIMIT 5").all(),
    env.DB.prepare("SELECT v.id, v.title, v.upload_date, u.username FROM videos v JOIN users u ON u.id = v.user_id ORDER BY datetime(v.upload_date) DESC, v.id DESC LIMIT 5").all(),
    env.DB.prepare("SELECT id, username, updated_at, created_at FROM users WHERE updated_at IS NOT NULL ORDER BY datetime(updated_at) DESC, id DESC LIMIT 5").all(),
    env.DB.prepare("SELECT c.id, c.body, c.created_at, u.username FROM comments c JOIN users u ON u.id = c.user_id ORDER BY datetime(c.created_at) DESC, c.id DESC LIMIT 5").all(),
    env.DB.prepare("SELECT id, actor_username, action, summary, created_at FROM admin_actions ORDER BY datetime(created_at) DESC, id DESC LIMIT 5").all(),
    loadLiveActivity(env)
  ]);

  const data = {
    stats: {
      users: usersRow && usersRow.c,
      videos: videosRow && videosRow.c,
      channels: usersRow && usersRow.c,
      views: viewsRow && viewsRow.c,
      usersToday: usersTodayRow && usersTodayRow.c,
      videosToday: videosTodayRow && videosTodayRow.c,
      comments: commentsRow && commentsRow.c,
      admins: adminsRow && adminsRow.c
    },
    extras: {
      mostViewed: mostViewed || null,
      mostSubscribed: mostSubscribed || null,
      newestUser: newestUser || null,
      activeUsers: activeUsers.results || [],
      popularWeek: popularWeek.results || []
    },
    recentUsers: recentUsers.results || [],
    recentVideos: recentVideos.results || [],
    recentChannels: recentChannels.results || [],
    recentComments: recentComments.results || [],
    recentActions: recentActions.results || [],
    liveActivity: live
  };

  const html = renderAdminOverview(data, adminShellOptions(auth, { msg: url.searchParams.get("msg") }));
  return htmlResponse(request.method === "HEAD" ? "" : html, 200, authCookies(auth));
}

/* ---------- users ---------- */

async function adminUsers(request, env, auth, url) {
  const blocked = requireMethod(request, ["GET", "HEAD"]);
  if (blocked) return blocked;

  const rawQ = String(url.searchParams.get("q") || "").trim().slice(0, 64);
  let result;

  if (rawQ) {
    result = await env.DB.prepare(
      `SELECT u.id, u.username, u.role, u.account_status, u.created_at,
              (SELECT COUNT(*) FROM videos v WHERE v.user_id = u.id) AS video_count
         FROM users u
        WHERE u.username LIKE ? ESCAPE '\\'
        ORDER BY u.id ASC LIMIT 200`
    ).bind(likePattern(rawQ)).all();
  } else {
    result = await env.DB.prepare(
      `SELECT u.id, u.username, u.role, u.account_status, u.created_at,
              (SELECT COUNT(*) FROM videos v WHERE v.user_id = u.id) AS video_count
         FROM users u
        ORDER BY u.id ASC LIMIT 200`
    ).all();
  }

  const users = result.results || [];
  const html = renderAdminUsersPage(
    { users, q: rawQ, total: users.length },
    adminShellOptions(auth, { msg: url.searchParams.get("msg") })
  );
  return htmlResponse(request.method === "HEAD" ? "" : html, 200, authCookies(auth));
}

async function loadUserDetailData(env, userId, extra) {
  const target = await env.DB.prepare("SELECT * FROM users WHERE id = ? LIMIT 1").bind(userId).first();
  if (!target) {
    return null;
  }
  const [videos, activity] = await Promise.all([
    env.DB.prepare(
      "SELECT id, title, upload_date, views, status, featured FROM videos WHERE user_id = ? ORDER BY datetime(upload_date) DESC, id DESC LIMIT 100"
    ).bind(userId).all(),
    env.DB.prepare(
      "SELECT id, actor_username, action, summary, created_at FROM admin_actions WHERE target_type = 'user' AND target_id = ? ORDER BY datetime(created_at) DESC, id DESC LIMIT 30"
    ).bind(userId).all()
  ]);
  return Object.assign({ target, videos: videos.results || [], activity: activity.results || [] }, extra || {});
}

async function adminUserDetail(request, env, auth, url, rawId) {
  const blocked = requireMethod(request, ["GET", "HEAD", "POST"]);
  if (blocked) return blocked;

  const userId = parseId(rawId);
  if (!userId) {
    return accessDenied(request, auth, "That user could not be found.", 404);
  }

  if (request.method === "POST") {
    return adminUserDetailPost(request, env, auth, userId);
  }

  const data = await loadUserDetailData(env, userId);
  if (!data) {
    return accessDenied(request, auth, "That user could not be found.", 404);
  }

  const html = renderAdminUserDetail(data, adminShellOptions(auth, { msg: url.searchParams.get("msg") }));
  return htmlResponse(request.method === "HEAD" ? "" : html, 200, authCookies(auth));
}

async function adminUserDetailPost(request, env, auth, userId) {
  const form = await readAdminForm(request);
  if (!form || !timingSafeEqual(form.csrf_token, auth.session.csrfToken)) {
    return accessDenied(request, auth, "Your request could not be verified. Please return and try again.", 403);
  }

  const target = await env.DB.prepare("SELECT * FROM users WHERE id = ? LIMIT 1").bind(userId).first();
  if (!target) {
    return redirectResponse(withMessage("/admin/users", "not_found"), 303, authCookies(auth));
  }

  const actor = auth.user;
  const actorIsOwner = isOwner(actor);
  const back = "/admin/users/" + userId;
  const action = String(form.action || "");

  // Administrators may edit their own account and ordinary members, but never
  // the Owner or a fellow Administrator. Only the Owner can edit those.
  if (
    action === "update_user" &&
    (target.role === "owner" ||
      (target.role === "admin" && target.id !== actor.id && !actorIsOwner))
  ) {
    return redirectResponse(withMessage(back, "not_allowed"), 303, authCookies(auth));
  }

  if (action === "update_user") {
    const values = {
      display_name: String(form.display_name || "").trim(),
      email: String(form.email || "").trim().toLowerCase(),
      channel_description: String(form.channel_description || "").trim()
    };
    const errors = {};

    if (!values.display_name) {
      errors.display_name = "Please enter a display name.";
    } else if (values.display_name.length > 100) {
      errors.display_name = "Display name must be 100 characters or fewer.";
    }
    if (!isValidEmail(values.email)) {
      errors.email = "Please enter a valid email address.";
    }
    if (values.channel_description.length > 2000) {
      errors.channel_description = "Channel description must be 2,000 characters or fewer.";
    }

    if (Object.keys(errors).length === 0) {
      const duplicate = await env.DB.prepare(
        "SELECT id FROM users WHERE email = ? COLLATE NOCASE AND id <> ? LIMIT 1"
      ).bind(values.email, userId).first();
      if (duplicate) {
        errors.email = "An account with that email address already exists.";
      }
    }

    if (Object.keys(errors).length) {
      const data = await loadUserDetailData(env, userId, { values, errors });
      const html = renderAdminUserDetail(data, adminShellOptions(auth, { msg: "invalid" }));
      return htmlResponse(html, 200, authCookies(auth));
    }

    await env.DB.prepare(
      `UPDATE users
          SET display_name = ?, email = ?, channel_description = ?, updated_at = datetime('now')
        WHERE id = ?`
    ).bind(values.display_name, values.email, values.channel_description, userId).run();
    await logAdminAction(env, actor, "user_update", "user", userId, "Updated account information for " + target.username);
    return redirectResponse(withMessage(back, "user_updated"), 303, authCookies(auth));
  }

  const targetProtected = target.role === "owner" || target.id === actor.id || (target.role === "admin" && !actorIsOwner);

  if (targetProtected && action !== "update_user") {
    return redirectResponse(withMessage(back, "not_allowed"), 303, authCookies(auth));
  }

  if (action === "suspend_user") {
    if (String(form.confirm || "") !== "1") {
      return redirectResponse(withMessage(back, "confirm_required"), 303, authCookies(auth));
    }
    const reason = String(form.reason || "").trim().slice(0, 200);
    await env.DB.batch([
      env.DB.prepare(
        `UPDATE users SET account_status = 'suspended', suspended_at = datetime('now'),
                suspended_reason = ?, updated_at = datetime('now')
          WHERE id = ?`
      ).bind(reason, userId),
      env.DB.prepare("DELETE FROM sessions WHERE user_id = ?").bind(userId)
    ]);
    await logAdminAction(env, actor, "user_suspend", "user", userId, "Suspended " + target.username + (reason ? ": " + reason : ""));
    return redirectResponse(withMessage(back, "user_suspended"), 303, authCookies(auth));
  }

  if (action === "restore_user") {
    await env.DB.prepare(
      `UPDATE users SET account_status = 'active', suspended_at = NULL, suspended_reason = '',
              updated_at = datetime('now')
        WHERE id = ?`
    ).bind(userId).run();
    await logAdminAction(env, actor, "user_restore", "user", userId, "Restored " + target.username);
    return redirectResponse(withMessage(back, "user_restored"), 303, authCookies(auth));
  }

  if (action === "delete_user") {
    if (String(form.confirm || "") !== "1") {
      return redirectResponse(withMessage(back, "confirm_required"), 303, authCookies(auth));
    }
    await env.DB.batch([
      env.DB.prepare("DELETE FROM media_uploads WHERE user_id = ?").bind(userId),
      env.DB.prepare("DELETE FROM sessions WHERE user_id = ?").bind(userId),
      env.DB.prepare("DELETE FROM comments WHERE user_id = ?").bind(userId),
      env.DB.prepare("DELETE FROM videos WHERE user_id = ?").bind(userId),
      env.DB.prepare("DELETE FROM users WHERE id = ?").bind(userId)
    ]);
    await logAdminAction(env, actor, "user_delete", "user", userId, "Deleted account " + target.username + " (@" + target.username + ")");
    return redirectResponse(withMessage("/admin/users", "user_deleted"), 303, authCookies(auth));
  }

  return redirectResponse(withMessage(back, "invalid"), 303, authCookies(auth));
}

/* ---------- videos ---------- */

async function adminVideos(request, env, auth, url) {
  const blocked = requireMethod(request, ["GET", "HEAD", "POST"]);
  if (blocked) return blocked;

  if (request.method === "POST") {
    const form = await readAdminForm(request);
    if (!form || !timingSafeEqual(form.csrf_token, auth.session.csrfToken)) {
      return accessDenied(request, auth, "Your request could not be verified. Please return and try again.", 403);
    }
    const action = String(form.action || "");
    const videoId = parseId(form.video_id);
    if ((action === "feature_video" || action === "unfeature_video") && videoId) {
      return setVideoFeatured(request, env, auth, videoId, action === "feature_video", url.pathname);
    }
    return redirectResponse(withMessage("/admin/videos", "invalid"), 303, authCookies(auth));
  }

  const rawQ = String(url.searchParams.get("q") || "").trim().slice(0, 100);
  const filter = ["all", "active", "removed", "featured"].includes(url.searchParams.get("filter"))
    ? url.searchParams.get("filter")
    : "all";

  const where = [];
  const binds = [];

  if (rawQ) {
    where.push("(v.title LIKE ? ESCAPE '\\' OR u.username LIKE ? ESCAPE '\\')");
    binds.push(likePattern(rawQ), likePattern(rawQ));
  }
  if (filter === "active") where.push("v.status = 'active'");
  if (filter === "removed") where.push("v.status = 'removed'");
  if (filter === "featured") where.push("v.featured = 1 AND v.status = 'active'");

  const sql = `SELECT v.id, v.title, v.user_id, v.upload_date, v.views, v.status, v.featured, u.username
                 FROM videos v JOIN users u ON u.id = v.user_id
                ${where.length ? "WHERE " + where.join(" AND ") : ""}
                ORDER BY datetime(v.upload_date) DESC, v.id DESC LIMIT 200`;
  const statement = env.DB.prepare(sql);
  const result = binds.length ? await statement.bind(...binds).all() : await statement.all();
  const videos = result.results || [];

  const html = renderAdminVideosPage(
    { videos, q: rawQ, filter, total: videos.length },
    adminShellOptions(auth, { msg: url.searchParams.get("msg") })
  );
  return htmlResponse(request.method === "HEAD" ? "" : html, 200, authCookies(auth));
}

async function setVideoFeatured(request, env, auth, videoId, featured, redirectBase) {
  const video = await env.DB.prepare("SELECT id, title, status FROM videos WHERE id = ? LIMIT 1").bind(videoId).first();
  if (!video) {
    return redirectResponse(withMessage(redirectBase, "not_found"), 303, authCookies(auth));
  }
  if (featured && video.status !== "active") {
    return redirectResponse(withMessage(redirectBase, "invalid"), 303, authCookies(auth));
  }
  await env.DB.prepare(
    `UPDATE videos
        SET featured = ?, featured_at = ${featured ? "datetime('now')" : "NULL"},
            featured_by = ${featured ? "?" : "NULL"}
      WHERE id = ?`
  ).bind(...(featured ? [1, auth.user.id, videoId] : [0, videoId])).run();
  await logAdminAction(
    env,
    auth.user,
    featured ? "video_feature" : "video_unfeature",
    "video",
    videoId,
    (featured ? "Featured video \"" : "Removed from featured: \"") + String(video.title || "Untitled").slice(0, 120) + "\""
  );
  return redirectResponse(withMessage(redirectBase, featured ? "video_featured" : "video_unfeatured"), 303, authCookies(auth));
}

async function loadVideoDetail(env, videoId) {
  const video = await env.DB.prepare(
    `SELECT v.*, u.username FROM videos v JOIN users u ON u.id = v.user_id WHERE v.id = ? LIMIT 1`
  ).bind(videoId).first();
  if (!video) return null;
  const history = await env.DB.prepare(
    "SELECT id, actor_username, action, summary, created_at FROM admin_actions WHERE target_type = 'video' AND target_id = ? ORDER BY datetime(created_at) DESC, id DESC LIMIT 30"
  ).bind(videoId).all();
  return { video, history: history.results || [] };
}

async function adminVideoDetail(request, env, auth, url, rawId) {
  const blocked = requireMethod(request, ["GET", "HEAD", "POST"]);
  if (blocked) return blocked;

  const videoId = parseId(rawId);
  if (!videoId) {
    return accessDenied(request, auth, "That video could not be found.", 404);
  }

  const video = await env.DB.prepare("SELECT id, title, status FROM videos WHERE id = ? LIMIT 1").bind(videoId).first();
  if (!video) {
    return accessDenied(request, auth, "That video could not be found.", 404);
  }

  const back = "/admin/videos/" + videoId;

  if (request.method === "POST") {
    const form = await readAdminForm(request);
    if (!form || !timingSafeEqual(form.csrf_token, auth.session.csrfToken)) {
      return accessDenied(request, auth, "Your request could not be verified. Please return and try again.", 403);
    }
    const action = String(form.action || "");

    if (action === "feature_video" || action === "unfeature_video") {
      return setVideoFeatured(request, env, auth, videoId, action === "feature_video", back);
    }
    if (action === "remove_video") {
      if (String(form.confirm || "") !== "1") {
        return redirectResponse(withMessage(back, "confirm_required"), 303, authCookies(auth));
      }
      const reason = String(form.reason || "").trim().slice(0, 200);
      await env.DB.prepare(
        `UPDATE videos SET status = 'removed', removed_at = datetime('now'), removed_by = ?,
                removal_reason = ?, featured = 0, featured_at = NULL, featured_by = NULL
          WHERE id = ?`
      ).bind(auth.user.id, reason, videoId).run();
      await logAdminAction(env, auth.user, "video_remove", "video", videoId, "Removed video \"" + String(video.title).slice(0, 120) + "\"" + (reason ? ": " + reason : ""));
      return redirectResponse(withMessage(back, "video_removed"), 303, authCookies(auth));
    }
    if (action === "restore_video") {
      await env.DB.prepare(
        "UPDATE videos SET status = 'active', removed_at = NULL, removed_by = NULL, removal_reason = '' WHERE id = ?"
      ).bind(videoId).run();
      await logAdminAction(env, auth.user, "video_restore", "video", videoId, "Restored video \"" + String(video.title).slice(0, 120) + "\"");
      return redirectResponse(withMessage(back, "video_restored"), 303, authCookies(auth));
    }
    return redirectResponse(withMessage(back, "invalid"), 303, authCookies(auth));
  }

  const data = await loadVideoDetail(env, videoId);
  const html = renderAdminVideoDetail(data, adminShellOptions(auth, { msg: url.searchParams.get("msg") }));
  return htmlResponse(request.method === "HEAD" ? "" : html, 200, authCookies(auth));
}

/* ---------- comments ---------- */

async function adminComments(request, env, auth, url) {
  const blocked = requireMethod(request, ["GET", "HEAD", "POST"]);
  if (blocked) return blocked;

  if (request.method === "POST") {
    const form = await readAdminForm(request);
    if (!form || !timingSafeEqual(form.csrf_token, auth.session.csrfToken)) {
      return accessDenied(request, auth, "Your request could not be verified. Please return and try again.", 403);
    }
    const action = String(form.action || "");
    const commentId = parseId(form.comment_id);
    const comment = commentId
      ? await env.DB.prepare("SELECT id, body, video_id, user_id FROM comments WHERE id = ? LIMIT 1").bind(commentId).first()
      : null;
    if (!comment) {
      return redirectResponse(withMessage("/admin/comments", "not_found"), 303, authCookies(auth));
    }
    if (action === "remove_comment") {
      if (String(form.confirm || "") !== "1") {
        return redirectResponse(withMessage("/admin/comments", "confirm_required"), 303, authCookies(auth));
      }
      const reason = String(form.reason || "").trim().slice(0, 200);
      await env.DB.prepare(
        `UPDATE comments SET status = 'removed', removed_at = datetime('now'), removed_by = ?, removal_reason = ? WHERE id = ?`
      ).bind(auth.user.id, reason, commentId).run();
      await logAdminAction(env, auth.user, "comment_remove", "comment", commentId, "Removed comment #" + commentId + " on video #" + comment.video_id + (reason ? ": " + reason : ""));
      return redirectResponse(withMessage("/admin/comments", "comment_removed"), 303, authCookies(auth));
    }
    if (action === "restore_comment") {
      await env.DB.prepare(
        "UPDATE comments SET status = 'visible', removed_at = NULL, removed_by = NULL, removal_reason = '' WHERE id = ?"
      ).bind(commentId).run();
      await logAdminAction(env, auth.user, "comment_restore", "comment", commentId, "Restored comment #" + commentId + " on video #" + comment.video_id);
      return redirectResponse(withMessage("/admin/comments", "comment_restored"), 303, authCookies(auth));
    }
    return redirectResponse(withMessage("/admin/comments", "invalid"), 303, authCookies(auth));
  }

  const rawQ = String(url.searchParams.get("q") || "").trim().slice(0, 100);
  const filter = ["all", "visible", "removed"].includes(url.searchParams.get("filter"))
    ? url.searchParams.get("filter")
    : "all";
  const where = [];
  const binds = [];

  if (rawQ) {
    where.push("(c.body LIKE ? ESCAPE '\\' OR u.username LIKE ? ESCAPE '\\' OR v.title LIKE ? ESCAPE '\\')");
    binds.push(likePattern(rawQ), likePattern(rawQ), likePattern(rawQ));
  }
  if (filter === "visible") where.push("c.status = 'visible'");
  if (filter === "removed") where.push("c.status = 'removed'");

  const sql = `SELECT c.id, c.body, c.created_at, c.status, c.video_id, c.user_id,
                      u.username, v.title AS video_title
                 FROM comments c
                 JOIN users u ON u.id = c.user_id
                 JOIN videos v ON v.id = c.video_id
                ${where.length ? "WHERE " + where.join(" AND ") : ""}
                ORDER BY datetime(c.created_at) DESC, c.id DESC LIMIT 200`;
  const statement = env.DB.prepare(sql);
  const result = binds.length ? await statement.bind(...binds).all() : await statement.all();
  const comments = result.results || [];

  const html = renderAdminCommentsPage(
    { comments, q: rawQ, filter, total: comments.length },
    adminShellOptions(auth, { msg: url.searchParams.get("msg") })
  );
  return htmlResponse(request.method === "HEAD" ? "" : html, 200, authCookies(auth));
}

/* ---------- homepage management (owner only) ---------- */

function normalizePublishedAt(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?$/.exec(String(value || "").trim());
  if (!match) {
    return null;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6] || "0");
  const date = new Date(Date.UTC(year, month - 1, day, hour, minute, second));
  if (
    date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day ||
    date.getUTCHours() !== hour || date.getUTCMinutes() !== minute || date.getUTCSeconds() !== second
  ) {
    return null;
  }
  return `${match[1]}-${match[2]}-${match[3]} ${match[4]}:${match[5]}:${String(second).padStart(2, "0")}`;
}

function safeLinkUrl(value) {
  const href = String(value || "").trim();
  if (!href) {
    return "";
  }
  if ((href.startsWith("/") && !href.startsWith("//")) || /^https?:\/\//i.test(href)) {
    return href.slice(0, 300);
  }
  return null;
}

async function loadHomepageData(env, url) {
  const settings = await getSettings(env);
  const editId = parseId(url.searchParams.get("edit"));
  const [featuredVideos, featureableVideos, featuredChannels, featureableChannels, users, announcements, editRow] = await Promise.all([
    env.DB.prepare(
      `SELECT v.id, v.title, v.upload_date, u.username
         FROM videos v JOIN users u ON u.id = v.user_id
        WHERE v.featured = 1 AND v.status = 'active' AND u.account_status = 'active'
        ORDER BY datetime(v.featured_at) DESC, v.id DESC`
    ).all(),
    env.DB.prepare(
      `SELECT v.id, v.title, u.username
         FROM videos v JOIN users u ON u.id = v.user_id
        WHERE v.featured = 0 AND v.status = 'active' AND u.account_status = 'active'
        ORDER BY datetime(v.upload_date) DESC, v.id DESC LIMIT 200`
    ).all(),
    env.DB.prepare(
      "SELECT id, username, subscriber_count, created_at FROM users WHERE featured = 1 AND account_status = 'active' ORDER BY datetime(featured_at) DESC, id DESC"
    ).all(),
    env.DB.prepare(
      "SELECT id, username FROM users WHERE featured = 0 AND account_status = 'active' ORDER BY username COLLATE NOCASE ASC LIMIT 300"
    ).all(),
    env.DB.prepare(
      "SELECT id, username, role FROM users WHERE account_status = 'active' ORDER BY username COLLATE NOCASE ASC LIMIT 500"
    ).all(),
    env.DB.prepare(
      "SELECT id, title, body, link_url, published_at, is_published, kind FROM site_announcements ORDER BY datetime(published_at) DESC, id DESC LIMIT 200"
    ).all(),
    editId
      ? env.DB.prepare(
          "SELECT id, title, body, link_url, published_at, is_published, kind FROM site_announcements WHERE id = ? LIMIT 1"
        ).bind(editId).first()
      : Promise.resolve(null)
  ]);

  return {
    settings,
    featuredVideos: featuredVideos.results || [],
    featureableVideos: featureableVideos.results || [],
    featuredChannels: featuredChannels.results || [],
    featureableChannels: featureableChannels.results || [],
    users: users.results || [],
    announcements: announcements.results || [],
    editAnnouncement: editRow || null
  };
}

async function adminHomepage(request, env, auth, url) {
  const blocked = requireMethod(request, ["GET", "HEAD", "POST"]);
  if (blocked) return blocked;

  if (!isOwner(auth.user)) {
    if (request.method === "POST") {
      return redirectResponse(withMessage("/admin", "not_allowed"), 303, authCookies(auth));
    }
    return accessDenied(request, auth, "Only the BlockTube Owner can manage homepage content.", 403);
  }

  if (request.method === "POST") {
    const form = await readAdminForm(request);
    if (!form || !timingSafeEqual(form.csrf_token, auth.session.csrfToken)) {
      return accessDenied(request, auth, "Your request could not be verified. Please return and try again.", 403);
    }
    const action = String(form.action || "");

    if (action === "feature_video" || action === "unfeature_video") {
      const videoId = parseId(form.video_id);
      if (!videoId) {
        return redirectResponse(withMessage("/admin/homepage", "invalid"), 303, authCookies(auth));
      }
      return setVideoFeatured(request, env, auth, videoId, action === "feature_video", "/admin/homepage");
    }

    if (action === "feature_channel" || action === "unfeature_channel") {
      const userId = parseId(form.user_id);
      const target = userId
        ? await env.DB.prepare("SELECT id, username FROM users WHERE id = ? AND account_status = 'active' LIMIT 1").bind(userId).first()
        : null;
      if (!target) {
        return redirectResponse(withMessage("/admin/homepage", "not_found"), 303, authCookies(auth));
      }
      const featured = action === "feature_channel";
      await env.DB.prepare(
        `UPDATE users SET featured = ?, featured_at = ${featured ? "datetime('now')" : "NULL"} WHERE id = ?`
      ).bind(featured ? 1 : 0, userId).run();
      await logAdminAction(env, auth.user, featured ? "channel_feature" : "channel_unfeature", "user", userId, (featured ? "Featured channel " : "Removed featured channel ") + target.username);
      return redirectResponse(withMessage("/admin/homepage", featured ? "channel_featured" : "channel_unfeatured"), 303, authCookies(auth));
    }

    if (action === "save_homepage_settings") {
      const notice = String(form.homepage_notice || "").trim();
      const welcomeMessage = String(form.welcome_message || "").trim();
      const welcomeEnabled = String(form.welcome_enabled || "") === "1" ? "1" : "0";
      const rawFeatured = String(form.featured_user_id || "").trim();
      if (notice.length > 300 || welcomeMessage.length > 500) {
        return redirectResponse(withMessage("/admin/homepage", "invalid"), 303, authCookies(auth));
      }
      let featuredUserId = "";
      if (rawFeatured) {
        const featuredId = parseId(rawFeatured);
        const featured = featuredId
          ? await env.DB.prepare("SELECT id FROM users WHERE id = ? AND account_status = 'active' LIMIT 1").bind(featuredId).first()
          : null;
        if (!featured) {
          return redirectResponse(withMessage("/admin/homepage", "invalid"), 303, authCookies(auth));
        }
        featuredUserId = String(featuredId);
      }
      await saveSettings(env, {
        homepage_notice: notice,
        welcome_message: welcomeMessage,
        welcome_enabled: welcomeEnabled,
        featured_user_id: featuredUserId
      });
      await logAdminAction(env, auth.user, "homepage_settings", "settings", null, "Updated homepage notice, welcome message or featured user");
      return redirectResponse(withMessage("/admin/homepage", "featured_user_saved"), 303, authCookies(auth));
    }

    if (action === "save_announcement") {
      const title = String(form.title || "").trim();
      const body = String(form.body || "").trim();
      const linkUrl = safeLinkUrl(form.link_url);
      const kind = form.kind === "welcome" ? "welcome" : "announcement";
      const publishedAt = normalizePublishedAt(form.published_at);
      const isPublished = String(form.is_published || "") === "1" ? 1 : 0;
      const announcementId = form.announcement_id ? parseId(form.announcement_id) : null;

      if (!title || title.length > 200 || !body || body.length > 3000 || linkUrl === null || !publishedAt) {
        return redirectResponse(withMessage("/admin/homepage", "invalid"), 303, authCookies(auth));
      }

      if (announcementId) {
        const existing = await env.DB.prepare("SELECT id FROM site_announcements WHERE id = ? LIMIT 1").bind(announcementId).first();
        if (!existing) {
          return redirectResponse(withMessage("/admin/homepage", "not_found"), 303, authCookies(auth));
        }
        await env.DB.prepare(
          `UPDATE site_announcements
              SET title = ?, body = ?, link_url = ?, published_at = ?, is_published = ?, kind = ?,
                  updated_at = datetime('now')
            WHERE id = ?`
        ).bind(title, body, linkUrl, publishedAt, isPublished, kind, announcementId).run();
        await logAdminAction(env, auth.user, "announcement_update", "announcement", announcementId, "Updated announcement \"" + title.slice(0, 100) + "\"");
      } else {
        const inserted = await env.DB.prepare(
          `INSERT INTO site_announcements (title, body, link_url, published_at, is_published, kind, author_id)
           VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id`
        ).bind(title, body, linkUrl, publishedAt, isPublished, kind, auth.user.id).first();
        await logAdminAction(env, auth.user, "announcement_create", "announcement", inserted ? inserted.id : null, "Created announcement \"" + title.slice(0, 100) + "\"");
      }
      return redirectResponse(withMessage("/admin/homepage", "announcement_saved"), 303, authCookies(auth));
    }

    if (action === "toggle_announcement") {
      const announcementId = parseId(form.announcement_id);
      const existing = announcementId
        ? await env.DB.prepare("SELECT id, title, is_published FROM site_announcements WHERE id = ? LIMIT 1").bind(announcementId).first()
        : null;
      if (!existing) {
        return redirectResponse(withMessage("/admin/homepage", "not_found"), 303, authCookies(auth));
      }
      await env.DB.prepare(
        "UPDATE site_announcements SET is_published = CASE WHEN is_published = 1 THEN 0 ELSE 1 END, updated_at = datetime('now') WHERE id = ?"
      ).bind(announcementId).run();
      await logAdminAction(env, auth.user, "announcement_toggle", "announcement", announcementId, (existing.is_published ? "Unpublished" : "Published") + " announcement \"" + String(existing.title).slice(0, 100) + "\"");
      return redirectResponse(withMessage("/admin/homepage", "announcement_toggled"), 303, authCookies(auth));
    }

    if (action === "delete_announcement") {
      const announcementId = parseId(form.announcement_id);
      const existing = announcementId
        ? await env.DB.prepare("SELECT id, title FROM site_announcements WHERE id = ? LIMIT 1").bind(announcementId).first()
        : null;
      if (!existing) {
        return redirectResponse(withMessage("/admin/homepage", "not_found"), 303, authCookies(auth));
      }
      if (String(form.confirm || "") !== "1") {
        return redirectResponse(withMessage("/admin/homepage", "confirm_required"), 303, authCookies(auth));
      }
      await env.DB.prepare("DELETE FROM site_announcements WHERE id = ?").bind(announcementId).run();
      await logAdminAction(env, auth.user, "announcement_delete", "announcement", announcementId, "Deleted announcement \"" + String(existing.title).slice(0, 100) + "\"");
      return redirectResponse(withMessage("/admin/homepage", "announcement_deleted"), 303, authCookies(auth));
    }

    return redirectResponse(withMessage("/admin/homepage", "invalid"), 303, authCookies(auth));
  }

  const data = await loadHomepageData(env, url);
  const html = renderAdminHomepagePage(data, adminShellOptions(auth, { msg: url.searchParams.get("msg") }));
  return htmlResponse(request.method === "HEAD" ? "" : html, 200, authCookies(auth));
}

/* ---------- administrator management ---------- */

async function adminAdmins(request, env, auth, url) {
  const blocked = requireMethod(request, ["GET", "HEAD", "POST"]);
  if (blocked) return blocked;

  if (request.method === "POST") {
    const form = await readAdminForm(request);
    if (!form || !timingSafeEqual(form.csrf_token, auth.session.csrfToken)) {
      return accessDenied(request, auth, "Your request could not be verified. Please return and try again.", 403);
    }
    if (!isOwner(auth.user)) {
      return redirectResponse(withMessage("/admin/admins", "not_allowed"), 303, authCookies(auth));
    }
    const action = String(form.action || "");
    const userId = parseId(form.user_id);
    const target = userId
      ? await env.DB.prepare("SELECT id, username, role, account_status FROM users WHERE id = ? LIMIT 1").bind(userId).first()
      : null;
    if (!target) {
      return redirectResponse(withMessage("/admin/admins", "not_found"), 303, authCookies(auth));
    }
    if (target.role === "owner") {
      return redirectResponse(withMessage("/admin/admins", "not_allowed"), 303, authCookies(auth));
    }

    if (action === "promote_admin") {
      if (target.role !== "user" || target.account_status !== "active") {
        return redirectResponse(withMessage("/admin/admins", "invalid"), 303, authCookies(auth));
      }
      await env.DB.prepare(
        "UPDATE users SET role = 'admin', role_changed_at = datetime('now'), updated_at = datetime('now') WHERE id = ?"
      ).bind(userId).run();
      await logAdminAction(env, auth.user, "admin_promote", "user", userId, "Promoted " + target.username + " to Administrator");
      return redirectResponse(withMessage("/admin/admins", "admin_promoted"), 303, authCookies(auth));
    }

    if (action === "demote_admin") {
      if (String(form.confirm || "") !== "1") {
        return redirectResponse(withMessage("/admin/admins", "confirm_required"), 303, authCookies(auth));
      }
      if (target.role !== "admin") {
        return redirectResponse(withMessage("/admin/admins", "invalid"), 303, authCookies(auth));
      }
      await env.DB.prepare(
        "UPDATE users SET role = 'user', role_changed_at = datetime('now'), updated_at = datetime('now') WHERE id = ?"
      ).bind(userId).run();
      await logAdminAction(env, auth.user, "admin_demote", "user", userId, "Removed Administrator privileges from " + target.username);
      return redirectResponse(withMessage("/admin/admins", "admin_demoted"), 303, authCookies(auth));
    }

    return redirectResponse(withMessage("/admin/admins", "invalid"), 303, authCookies(auth));
  }

  const [admins, users, activity] = await Promise.all([
    env.DB.prepare(
      "SELECT id, username, role, role_changed_at, created_at, last_sign_in_at FROM users WHERE role IN ('admin','owner') ORDER BY CASE role WHEN 'owner' THEN 0 ELSE 1 END, username COLLATE NOCASE ASC"
    ).all(),
    env.DB.prepare(
      "SELECT id, username FROM users WHERE role = 'user' AND account_status = 'active' ORDER BY username COLLATE NOCASE ASC LIMIT 300"
    ).all(),
    env.DB.prepare(
      "SELECT id, actor_username, action, target_type, target_id, summary, created_at FROM admin_actions ORDER BY datetime(created_at) DESC, id DESC LIMIT 50"
    ).all()
  ]);

  const html = renderAdminAdminsPage(
    {
      admins: admins.results || [],
      users: users.results || [],
      activity: activity.results || [],
      isOwner: isOwner(auth.user)
    },
    adminShellOptions(auth, { msg: url.searchParams.get("msg") })
  );
  return htmlResponse(request.method === "HEAD" ? "" : html, 200, authCookies(auth));
}

/* ---------- settings (owner only) ---------- */

async function adminSettings(request, env, auth, url) {
  const blocked = requireMethod(request, ["GET", "HEAD", "POST"]);
  if (blocked) return blocked;

  if (!isOwner(auth.user)) {
    if (request.method === "POST") {
      return redirectResponse(withMessage("/admin", "not_allowed"), 303, authCookies(auth));
    }
    return accessDenied(request, auth, "Only the BlockTube Owner can change website settings.", 403);
  }

  if (request.method === "POST") {
    const form = await readAdminForm(request);
    if (!form || !timingSafeEqual(form.csrf_token, auth.session.csrfToken)) {
      return accessDenied(request, auth, "Your request could not be verified. Please return and try again.", 403);
    }
    if (String(form.action || "") !== "save_settings") {
      return redirectResponse(withMessage("/admin/settings", "invalid"), 303, authCookies(auth));
    }
    const validation = validateSettingsInput(form);
    if (!validation.valid) {
      const html = renderAdminSettingsPage({ settings: validation.values, values: validation.values, errors: validation.errors }, adminShellOptions(auth, { msg: "invalid" }));
      return htmlResponse(html, 200, authCookies(auth));
    }
    if (validation.values.featured_user_id) {
      const featured = await env.DB.prepare("SELECT id FROM users WHERE id = ? AND account_status = 'active' LIMIT 1").bind(Number(validation.values.featured_user_id)).first();
      if (!featured) {
        const html = renderAdminSettingsPage(
          { settings: validation.values, values: validation.values, errors: { featured_user_id: "Choose an active user." } },
          adminShellOptions(auth, { msg: "invalid" })
        );
        return htmlResponse(html, 200, authCookies(auth));
      }
    }
    await saveSettings(env, validation.values);
    await logAdminAction(
      env,
      auth.user,
      "settings_update",
      "settings",
      null,
      "Updated website settings (registration " + (validation.values.registration_enabled === "1" ? "enabled" : "disabled") +
        ", maintenance " + (validation.values.maintenance_mode === "1" ? "enabled" : "disabled") + ")"
    );
    return redirectResponse(withMessage("/admin/settings", "settings_saved"), 303, authCookies(auth));
  }

  const settings = await getSettings(env);
  const html = renderAdminSettingsPage(
    { settings, values: settings, errors: {} },
    adminShellOptions(auth, { msg: url.searchParams.get("msg") })
  );
  return htmlResponse(request.method === "HEAD" ? "" : html, 200, authCookies(auth));
}

/* ---------- reports & moderation ---------- */

async function enrichReport(env, report) {
  const enriched = Object.assign({}, report, {
    target_exists: false,
    target_protected: false,
    target_title: "",
    target_username: "",
    target_comment: "",
    target_video_id: null,
    target_video_title: ""
  });

  if (report.target_type === "video") {
    const video = await env.DB.prepare(
      "SELECT v.id, v.title, v.status, u.username FROM videos v JOIN users u ON u.id = v.user_id WHERE v.id = ? LIMIT 1"
    ).bind(report.target_id).first();
    if (video) {
      enriched.target_exists = true;
      enriched.target_title = video.title;
      enriched.target_username = video.username;
    }
  } else if (report.target_type === "comment") {
    const comment = await env.DB.prepare(
      "SELECT c.id, c.body, c.status, c.video_id, u.username, v.title AS video_title FROM comments c JOIN users u ON u.id = c.user_id JOIN videos v ON v.id = c.video_id WHERE c.id = ? LIMIT 1"
    ).bind(report.target_id).first();
    if (comment) {
      enriched.target_exists = true;
      enriched.target_comment = comment.body;
      enriched.target_username = comment.username;
      enriched.target_video_id = comment.video_id;
      enriched.target_video_title = comment.video_title;
    }
  } else if (report.target_type === "user") {
    const user = await env.DB.prepare("SELECT id, username, role, account_status FROM users WHERE id = ? LIMIT 1").bind(report.target_id).first();
    if (user) {
      enriched.target_exists = true;
      enriched.target_username = user.username;
      enriched.target_protected = user.role === "owner" || user.role === "admin";
    }
  }

  return enriched;
}

async function adminReports(request, env, auth, url) {
  const blocked = requireMethod(request, ["GET", "HEAD", "POST"]);
  if (blocked) return blocked;

  if (request.method === "POST") {
    const form = await readAdminForm(request);
    if (!form || !timingSafeEqual(form.csrf_token, auth.session.csrfToken)) {
      return accessDenied(request, auth, "Your request could not be verified. Please return and try again.", 403);
    }
    const action = String(form.action || "");
    const reportId = parseId(form.report_id);
    const report = reportId
      ? await env.DB.prepare("SELECT * FROM reports WHERE id = ? LIMIT 1").bind(reportId).first()
      : null;
    if (!report) {
      return redirectResponse(withMessage("/admin/reports", "not_found"), 303, authCookies(auth));
    }
    if (report.status !== "open") {
      return redirectResponse(withMessage("/admin/reports", "invalid"), 303, authCookies(auth));
    }

    if (action === "resolve_report" || action === "dismiss_report") {
      const status = action === "resolve_report" ? "resolved" : "dismissed";
      const note = String(form.note || "").trim().slice(0, 200);
      await env.DB.prepare(
        "UPDATE reports SET status = ?, resolved_at = datetime('now'), resolved_by = ?, resolution_note = ? WHERE id = ?"
      ).bind(status, auth.user.id, note, reportId).run();
      await logAdminAction(
        env,
        auth.user,
        status === "resolved" ? "report_resolve" : "report_dismiss",
        "report",
        reportId,
        (status === "resolved" ? "Resolved" : "Dismissed") + " report #" + reportId + " (" + report.target_type + " #" + report.target_id + ")" + (note ? ": " + note : "")
      );
      return redirectResponse(withMessage("/admin/reports", status === "resolved" ? "report_resolved" : "report_dismissed"), 303, authCookies(auth));
    }

    if (action === "report_remove_content") {
      if (String(form.confirm || "") !== "1") {
        return redirectResponse(withMessage("/admin/reports", "confirm_required"), 303, authCookies(auth));
      }
      if (report.target_type === "video") {
        const video = await env.DB.prepare("SELECT id, title FROM videos WHERE id = ? LIMIT 1").bind(report.target_id).first();
        if (!video) {
          return redirectResponse(withMessage("/admin/reports", "not_found"), 303, authCookies(auth));
        }
        await env.DB.prepare(
          "UPDATE videos SET status = 'removed', removed_at = datetime('now'), removed_by = ?, removal_reason = ?, featured = 0, featured_at = NULL, featured_by = NULL WHERE id = ?"
        ).bind(auth.user.id, "Reported: " + String(report.reason).slice(0, 150), report.target_id).run();
        await env.DB.prepare(
          "UPDATE reports SET status = 'resolved', resolved_at = datetime('now'), resolved_by = ?, resolution_note = ? WHERE id = ?"
        ).bind(auth.user.id, "Video removed", reportId).run();
        await logAdminAction(env, auth.user, "report_remove_video", "video", report.target_id, "Removed video \"" + String(video.title).slice(0, 100) + "\" from report #" + reportId);
      } else if (report.target_type === "comment") {
        const comment = await env.DB.prepare("SELECT id, video_id FROM comments WHERE id = ? LIMIT 1").bind(report.target_id).first();
        if (!comment) {
          return redirectResponse(withMessage("/admin/reports", "not_found"), 303, authCookies(auth));
        }
        await env.DB.prepare(
          "UPDATE comments SET status = 'removed', removed_at = datetime('now'), removed_by = ?, removal_reason = ? WHERE id = ?"
        ).bind(auth.user.id, "Reported: " + String(report.reason).slice(0, 150), report.target_id).run();
        await env.DB.prepare(
          "UPDATE reports SET status = 'resolved', resolved_at = datetime('now'), resolved_by = ?, resolution_note = ? WHERE id = ?"
        ).bind(auth.user.id, "Comment removed", reportId).run();
        await logAdminAction(env, auth.user, "report_remove_comment", "comment", report.target_id, "Removed comment #" + report.target_id + " on video #" + comment.video_id + " from report #" + reportId);
      } else {
        return redirectResponse(withMessage("/admin/reports", "invalid"), 303, authCookies(auth));
      }
      return redirectResponse(withMessage("/admin/reports", "report_action_done"), 303, authCookies(auth));
    }

    if (action === "report_suspend_user") {
      if (String(form.confirm || "") !== "1") {
        return redirectResponse(withMessage("/admin/reports", "confirm_required"), 303, authCookies(auth));
      }
      if (report.target_type !== "user") {
        return redirectResponse(withMessage("/admin/reports", "invalid"), 303, authCookies(auth));
      }
      const target = await env.DB.prepare("SELECT id, username, role FROM users WHERE id = ? LIMIT 1").bind(report.target_id).first();
      if (!target) {
        return redirectResponse(withMessage("/admin/reports", "not_found"), 303, authCookies(auth));
      }
      if (target.role === "owner" || target.id === auth.user.id || (target.role === "admin" && !isOwner(auth.user))) {
        return redirectResponse(withMessage("/admin/reports", "not_allowed"), 303, authCookies(auth));
      }
      const reason = "Reported: " + String(report.reason).slice(0, 150);
      await env.DB.batch([
        env.DB.prepare(
          "UPDATE users SET account_status = 'suspended', suspended_at = datetime('now'), suspended_reason = ?, updated_at = datetime('now') WHERE id = ?"
        ).bind(reason, target.id),
        env.DB.prepare("DELETE FROM sessions WHERE user_id = ?").bind(target.id),
        env.DB.prepare(
          "UPDATE reports SET status = 'resolved', resolved_at = datetime('now'), resolved_by = ?, resolution_note = ? WHERE id = ?"
        ).bind(auth.user.id, "Account suspended", reportId)
      ]);
      await logAdminAction(env, auth.user, "report_suspend_user", "user", target.id, "Suspended " + target.username + " from report #" + reportId + ": " + reason);
      return redirectResponse(withMessage("/admin/reports", "report_action_done"), 303, authCookies(auth));
    }

    return redirectResponse(withMessage("/admin/reports", "invalid"), 303, authCookies(auth));
  }

  const filter = ["open", "resolved", "dismissed", "all"].includes(url.searchParams.get("filter"))
    ? url.searchParams.get("filter")
    : "open";

  const [reportResult, countsResult] = await Promise.all([
    env.DB.prepare(
      `SELECT r.*, rep.username AS reporter_username, res.username AS resolved_by_username
         FROM reports r
         LEFT JOIN users rep ON rep.id = r.reporter_user_id
         LEFT JOIN users res ON res.id = r.resolved_by
        ${filter === "all" ? "" : "WHERE r.status = ?"}
        ORDER BY CASE r.status WHEN 'open' THEN 0 ELSE 1 END, datetime(r.created_at) DESC, r.id DESC
        LIMIT 200`
    ).bind(...(filter === "all" ? [] : [filter])).all(),
    env.DB.prepare("SELECT status, COUNT(*) AS c FROM reports GROUP BY status").all()
  ]);

  const counts = { open: 0, resolved: 0, dismissed: 0, all: 0 };
  (countsResult.results || []).forEach(function (row) {
    if (Object.prototype.hasOwnProperty.call(counts, row.status)) {
      counts[row.status] = Number(row.c) || 0;
    }
    counts.all += Number(row.c) || 0;
  });

  const reports = [];
  for (const row of reportResult.results || []) {
    reports.push(await enrichReport(env, row));
  }

  const html = renderAdminReportsPage(
    { reports, filter, counts },
    adminShellOptions(auth, { msg: url.searchParams.get("msg") })
  );
  return htmlResponse(request.method === "HEAD" ? "" : html, 200, authCookies(auth));
}

/* ---------- activity log, notes, password ---------- */

async function adminActivityLog(request, env, auth, url) {
  const blocked = requireMethod(request, ["GET", "HEAD"]);
  if (blocked) return blocked;

  const result = await env.DB.prepare(
    "SELECT id, actor_username, action, target_type, target_id, summary, created_at FROM admin_actions ORDER BY datetime(created_at) DESC, id DESC LIMIT 200"
  ).all();
  const html = renderAdminActivityPage(
    { actions: result.results || [] },
    adminShellOptions(auth, { msg: url.searchParams.get("msg") })
  );
  return htmlResponse(request.method === "HEAD" ? "" : html, 200, authCookies(auth));
}

async function adminNotes(request, env, auth, url) {
  const blocked = requireMethod(request, ["GET", "HEAD", "POST"]);
  if (blocked) return blocked;

  if (request.method === "POST") {
    const form = await readAdminForm(request);
    if (!form || !timingSafeEqual(form.csrf_token, auth.session.csrfToken)) {
      return accessDenied(request, auth, "Your request could not be verified. Please return and try again.", 403);
    }
    const action = String(form.action || "");

    if (action === "add_note") {
      const body = String(form.body || "").trim();
      if (!body || body.length > 2000) {
        return redirectResponse(withMessage("/admin/notes", "invalid"), 303, authCookies(auth));
      }
      const inserted = await env.DB.prepare(
        "INSERT INTO admin_notes (author_id, author_username, body) VALUES (?, ?, ?) RETURNING id"
      ).bind(auth.user.id, auth.user.username, body).first();
      await logAdminAction(env, auth.user, "note_add", "note", inserted ? inserted.id : null, "Added an admin note");
      return redirectResponse(withMessage("/admin/notes", "note_added"), 303, authCookies(auth));
    }

    if (action === "delete_note") {
      const noteId = parseId(form.note_id);
      const note = noteId
        ? await env.DB.prepare("SELECT id FROM admin_notes WHERE id = ? LIMIT 1").bind(noteId).first()
        : null;
      if (!note) {
        return redirectResponse(withMessage("/admin/notes", "not_found"), 303, authCookies(auth));
      }
      if (String(form.confirm || "") !== "1") {
        return redirectResponse(withMessage("/admin/notes", "confirm_required"), 303, authCookies(auth));
      }
      await env.DB.prepare("DELETE FROM admin_notes WHERE id = ?").bind(noteId).run();
      await logAdminAction(env, auth.user, "note_delete", "note", noteId, "Deleted admin note #" + noteId);
      return redirectResponse(withMessage("/admin/notes", "note_deleted"), 303, authCookies(auth));
    }

    return redirectResponse(withMessage("/admin/notes", "invalid"), 303, authCookies(auth));
  }

  const result = await env.DB.prepare(
    "SELECT id, author_username, body, created_at FROM admin_notes ORDER BY datetime(created_at) DESC, id DESC LIMIT 100"
  ).all();
  const html = renderAdminNotesPage(
    { notes: result.results || [] },
    adminShellOptions(auth, { msg: url.searchParams.get("msg") })
  );
  return htmlResponse(request.method === "HEAD" ? "" : html, 200, authCookies(auth));
}

async function adminPassword(request, env, auth, url) {
  const blocked = requireMethod(request, ["GET", "HEAD", "POST"]);
  if (blocked) return blocked;

  if (request.method === "GET" || request.method === "HEAD") {
    const html = renderAdminPasswordPage({ errors: {} }, adminShellOptions(auth, { msg: url.searchParams.get("msg") }));
    return htmlResponse(request.method === "HEAD" ? "" : html, 200, authCookies(auth));
  }

  const form = await readAdminForm(request);
  if (!form || !timingSafeEqual(form.csrf_token, auth.session.csrfToken)) {
    return accessDenied(request, auth, "Your request could not be verified. Please return and try again.", 403);
  }

  if (String(form.action || "") !== "change_password") {
    return redirectResponse("/admin/password?msg=invalid", 303, authCookies(auth));
  }

  const currentPassword = typeof form.current_password === "string" ? form.current_password : "";
  const newPassword = typeof form.new_password === "string" ? form.new_password : "";
  const confirmPassword = typeof form.confirm_password === "string" ? form.confirm_password : "";
  const errors = {};

  const row = await env.DB.prepare("SELECT password_hash FROM users WHERE id = ? LIMIT 1").bind(auth.user.id).first();
  const currentValid = row ? await verifyPassword(currentPassword, row.password_hash) : false;

  if (!currentValid) {
    errors.current_password = "Your current password is incorrect.";
  }
  const newError = validatePassword(newPassword);
  if (newError) {
    errors.new_password = newError;
  } else if (newPassword === currentPassword) {
    errors.new_password = "Please choose a password that is different from your current password.";
  }
  if (newPassword !== confirmPassword) {
    errors.confirm_password = "The new passwords do not match.";
  }

  if (Object.keys(errors).length) {
    const html = renderAdminPasswordPage({ errors }, adminShellOptions(auth, { msg: "invalid" }));
    return htmlResponse(html, 200, authCookies(auth));
  }

  const passwordHash = await hashPassword(newPassword);
  await env.DB.prepare(
    "UPDATE users SET password_hash = ?, must_change_password = 0, updated_at = datetime('now') WHERE id = ?"
  ).bind(passwordHash, auth.user.id).run();
  await logAdminAction(env, auth.user, "password_change", "user", auth.user.id, "Changed own administrator password");
  return redirectResponse("/admin?msg=password_changed", 303, authCookies(auth));
}

/* ---------- public report form ---------- */

async function resolveReportTarget(env, type, id) {
  if (type === "video") {
    const row = await env.DB.prepare(
      "SELECT v.id, v.title, u.username FROM videos v JOIN users u ON u.id = v.user_id WHERE v.id = ? LIMIT 1"
    ).bind(id).first();
    return row ? { title: row.title, subtitle: "Video by " + row.username } : null;
  }
  if (type === "comment") {
    const row = await env.DB.prepare(
      "SELECT c.id, c.body, u.username, v.title AS video_title FROM comments c JOIN users u ON u.id = c.user_id JOIN videos v ON v.id = c.video_id WHERE c.id = ? LIMIT 1"
    ).bind(id).first();
    return row ? { title: "\"" + String(row.body || "").slice(0, 120) + "\"", subtitle: "Posted by " + row.username + " on " + row.video_title } : null;
  }
  if (type === "user") {
    const row = await env.DB.prepare("SELECT id, username, display_name FROM users WHERE id = ? LIMIT 1").bind(id).first();
    return row ? { title: row.display_name || row.username, subtitle: "Channel /user/" + row.username } : null;
  }
  return null;
}

export async function handleReport(request, env) {
  if (request.method !== "GET" && request.method !== "HEAD" && request.method !== "POST") {
    return new Response("Method Not Allowed", { status: 405, headers: { allow: "GET, HEAD, POST", "cache-control": "no-store" } });
  }

  await ensureDatabase(env);
  const auth = await getAuth(request, env);
  const cookies = authCookies(auth);
  const url = new URL(request.url);

  if (request.method === "POST") {
    const form = await readAdminForm(request);
    if (!form) {
      return htmlResponse(renderAccountMessagePage({
        title: "Report",
        heading: "Could Not Send Report",
        message: "The report form could not be read. Please return and try again.",
        user: auth.user,
        csrfToken: auth.session ? auth.session.csrfToken : "",
        links: [{ href: "/", label: "Return to the BlockTube homepage" }]
      }), 400, cookies);
    }

    let csrfOk = false;
    if (auth.session) {
      csrfOk = timingSafeEqual(form.csrf_token, auth.session.csrfToken);
    } else {
      csrfOk = verifyAnonymousCsrf(request, auth.cookies, form.csrf_token);
    }
    if (!csrfOk) {
      return htmlResponse(renderAccountMessagePage({
        title: "Report",
        heading: "Could Not Send Report",
        message: "Your form expired or could not be verified. Please return and try again.",
        user: auth.user,
        csrfToken: auth.session ? auth.session.csrfToken : "",
        links: [{ href: "/", label: "Return to the BlockTube homepage" }]
      }), 403, cookies);
    }

    const type = String(form.type || "");
    const targetId = parseId(form.target_id);
    const reason = String(form.reason || "");
    const details = String(form.details || "").trim().slice(0, 1000);
    const target = targetId ? await resolveReportTarget(env, type, targetId) : null;

    if (!["video", "comment", "user"].includes(type) || !targetId || !target || !REPORT_REASONS.includes(reason)) {
      const html = renderAccountMessagePage({
        title: "Report",
        heading: "Could Not Send Report",
        message: "The reported content or reason was not valid. Please return and try again.",
        user: auth.user,
        csrfToken: auth.session ? auth.session.csrfToken : "",
        links: [{ href: "/", label: "Return to the BlockTube homepage" }]
      });
      return htmlResponse(html, 400, cookies);
    }

    await env.DB.prepare(
      `INSERT INTO reports (target_type, target_id, reporter_user_id, reason, details)
       VALUES (?, ?, ?, ?, ?)`
    ).bind(type, targetId, auth.user ? auth.user.id : null, reason, details).run();

    return redirectResponse("/report?type=" + encodeURIComponent(type) + "&id=" + targetId + "&submitted=1", 303, cookies);
  }

  const type = String(url.searchParams.get("type") || "user");
  const targetId = parseId(url.searchParams.get("id"));
  const target = targetId ? await resolveReportTarget(env, type, targetId) : null;

  if (!["video", "comment", "user"].includes(type) || !targetId || !target) {
    const html = renderAccountMessagePage({
      title: "Report",
      heading: "Content Not Found",
      message: "The content you tried to report could not be found. It may have been removed already.",
      user: auth.user,
      csrfToken: auth.session ? auth.session.csrfToken : "",
      links: [{ href: "/", label: "Return to the BlockTube homepage" }]
    });
    return htmlResponse(html, 404, cookies);
  }

  let csrfToken;
  if (auth.session) {
    csrfToken = auth.session.csrfToken;
  } else {
    const csrf = getOrCreateCsrf(request, auth.cookies);
    csrfToken = csrf.token;
    if (csrf.setCookie) {
      cookies.push(csrf.setCookie);
    }
  }

  const html = renderReportPage({
    type,
    targetId,
    target,
    user: auth.user,
    csrfToken,
    submitted: url.searchParams.get("submitted") === "1"
  });
  return htmlResponse(request.method === "HEAD" ? "" : html, 200, cookies);
}

