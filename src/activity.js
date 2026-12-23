/**
 * "What's New" homepage activity feed.
 *
 * Every item comes from the live D1 database or from a registered source, so
 * nothing is hard-coded or invented. To add a future activity type (comments,
 * subscriptions, community announcements, etc.), append a loader to
 * ACTIVITY_SOURCES that returns items shaped like:
 *
 *   {
 *     key: "comment:12",          // unique per activity (used for de-duplication)
 *     type: "comment",            // picks the icon/description layout below
 *     id: 12,
 *     timestamp: "2026-12-22 10:00:00",
 *     title: "Nice video!",
 *     username: "alice",
 *     href: "/user/alice"
 *   }
 *
 * Items from every source are merged, de-duplicated by key, sorted newest
 * first, and then cut to the requested limit.
 */

import { ensureDatabase } from "./db.js";
import { escapeHtml } from "./layout.js";
import { formatProfileDate } from "./profile.js";

export const WHATS_NEW_LIMIT = 4;
export const EMPTY_WHATS_NEW_MESSAGE =
  "No recent BlockTube activity yet. New videos and channels will appear here as they arrive.";

const VIDEO_ICON = "/assets/icon-greeting.gif";
const ANNOUNCEMENT_ICON = "/assets/icon-annotations.gif";
const COMMENT_ICON = "/assets/icon-captions.gif";
const DEFAULT_AVATAR = "/assets/avatar-placeholder.svg";

function parseTimestamp(value) {
  const text = typeof value === "string" ? value.trim() : "";

  if (!text) {
    return null;
  }

  const normalized = text.includes("T") ? text : text.replace(" ", "T") + "Z";
  const time = Date.parse(normalized);
  return Number.isNaN(time) ? null : time;
}

function channelHref(username) {
  return "/user/" + encodeURIComponent(String(username || ""));
}

function safeImagePath(value, fallback) {
  const path = typeof value === "string" ? value.trim() : "";
  return path.startsWith("/") && !path.startsWith("//") ? path : fallback;
}

function safeHref(value) {
  const href = typeof value === "string" ? value.trim() : "";

  if (href.startsWith("/") && !href.startsWith("//")) {
    return href;
  }

  if (/^https?:\/\//i.test(href)) {
    return href;
  }

  return "";
}

/* ---------- activity sources ---------- */

async function loadRecentVideos(env, limit) {
  const result = await env.DB.prepare(
    `SELECT v.id, v.title, v.upload_date, u.username, u.display_name
       FROM videos v
       JOIN users u ON u.id = v.user_id
      WHERE v.status = 'active' AND u.account_status = 'active'
      ORDER BY datetime(v.upload_date) DESC, v.id DESC
      LIMIT ?`
  ).bind(limit).all();

  return (result.results || []).map(function (row) {
    return {
      key: "video:" + row.id,
      type: "video",
      id: Number(row.id) || 0,
      timestamp: row.upload_date,
      title: row.title || "Untitled video",
      username: row.username,
      displayName: row.display_name || row.username,
      href: "/watch?v=" + encodeURIComponent(String(row.id))
    };
  });
}

async function loadNewChannels(env, limit) {
  const result = await env.DB.prepare(
    `SELECT id, username, display_name, profile_picture, created_at
       FROM users
      WHERE account_status = 'active'
      ORDER BY datetime(created_at) DESC, id DESC
      LIMIT ?`
  ).bind(limit).all();

  return (result.results || []).map(function (row) {
    return {
      key: "channel:" + row.id,
      type: "channel",
      id: Number(row.id) || 0,
      timestamp: row.created_at,
      title: row.username,
      username: row.username,
      displayName: row.display_name || row.username,
      avatar: safeImagePath(row.profile_picture, DEFAULT_AVATAR),
      href: channelHref(row.username)
    };
  });
}

async function loadRecentComments(env, limit) {
  const result = await env.DB.prepare(
    `SELECT c.id, c.body, c.created_at, c.video_id,
            u.username, v.title AS video_title
       FROM comments c
       JOIN users u ON u.id = c.user_id
       JOIN videos v ON v.id = c.video_id
      WHERE c.status = 'visible' AND v.status = 'active' AND u.account_status = 'active'
      ORDER BY datetime(c.created_at) DESC, c.id DESC
      LIMIT ?`
  ).bind(limit).all();

  return (result.results || []).map(function (row) {
    return {
      key: "comment:" + row.id,
      type: "comment",
      id: Number(row.id) || 0,
      timestamp: row.created_at,
      title: row.body || "",
      username: row.username,
      videoTitle: row.video_title || "Untitled video",
      href: "/watch?v=" + encodeURIComponent(String(row.video_id))
    };
  });
}

async function loadAnnouncements(env, limit) {
  const result = await env.DB.prepare(
    `SELECT id, title, body, link_url, published_at
       FROM site_announcements
      WHERE is_published = 1
        AND kind = 'announcement'
        AND datetime(published_at) <= datetime('now')
      ORDER BY datetime(published_at) DESC, id DESC
      LIMIT ?`
  ).bind(limit).all();

  return (result.results || []).map(function (row) {
    return {
      key: "announcement:" + row.id,
      type: "announcement",
      id: Number(row.id) || 0,
      timestamp: row.published_at,
      title: row.title || "BlockTube announcement",
      body: row.body || "",
      href: safeHref(row.link_url)
    };
  });
}

/**
 * Future activity types (comments, subscriptions, community posts, ...) can be
 * appended here without touching the merge, sort, or rendering code.
 */
export const ACTIVITY_SOURCES = [
  loadRecentVideos,
  loadNewChannels,
  loadRecentComments,
  loadAnnouncements
];

/* ---------- merge ---------- */

export async function getRecentActivity(env, options) {
  const settings = options || {};
  const requested = Number(settings.limit);
  const limit = Number.isFinite(requested) && requested > 0
    ? Math.min(Math.floor(requested), 20)
    : WHATS_NEW_LIMIT;

  await ensureDatabase(env);

  const batches = await Promise.all(ACTIVITY_SOURCES.map(function (source) {
    return Promise.resolve()
      .then(function () {
        return source(env, limit);
      })
      .catch(function (error) {
        console.error("What's New source failed:", error);
        return [];
      });
  }));

  const seen = new Set();
  const items = [];

  batches.forEach(function (batch) {
    (batch || []).forEach(function (item) {
      if (!item || !item.key || seen.has(item.key)) {
        return;
      }

      const time = parseTimestamp(item.timestamp);

      if (time === null) {
        return;
      }

      seen.add(item.key);
      items.push(Object.assign({}, item, { time: time }));
    });
  });

  items.sort(function (a, b) {
    return (b.time - a.time) || (b.id - a.id);
  });

  return items.slice(0, limit);
}

/* ---------- rendering ---------- */

function renderIcon(linkHref, label, icon, width, height, linkAttrs) {
  const href = linkHref ? ` href="${linkHref}"${linkAttrs || ""}` : "";
  return `          <div class="homepage-whatsnew-image"><a${href} aria-label="${escapeHtml(label)}"><img src="${escapeHtml(icon)}" width="${width}" height="${height}" alt=""></a></div>`;
}

function renderVideoItem(item) {
  const title = escapeHtml(item.title);
  const href = escapeHtml(item.href);
  const profile = channelHref(item.username);
  const username = escapeHtml(item.username);
  const dateLabel = escapeHtml(formatProfileDate(item.timestamp));

  return `        <div class="homepage-whatsnew-entry">
${renderIcon(item.href, item.title, VIDEO_ICON, 30, 37, ' data-placeholder="video"')}
          <div class="homepage-whatsnew-desc"><a href="${href}" data-placeholder="video"><b>${title}</b></a><br>Uploaded by <a href="${profile}">${username}</a> on ${dateLabel}</div>
        </div>
        <div class="clear"></div>`;
}

function renderChannelItem(item) {
  const username = escapeHtml(item.username);
  const href = escapeHtml(item.href);
  const dateLabel = escapeHtml(formatProfileDate(item.timestamp));

  return `        <div class="homepage-whatsnew-entry">
${renderIcon(item.href, item.username + " channel", item.avatar, 30, 30)}
          <div class="homepage-whatsnew-desc"><a href="${href}"><b>${username}</b></a> created a channel<br>Joined BlockTube on ${dateLabel}</div>
        </div>
        <div class="clear"></div>`;
}

function renderAnnouncementItem(item) {
  const title = escapeHtml(item.title);
  const dateLabel = escapeHtml(formatProfileDate(item.timestamp));
  const titleHtml = item.href
    ? `<a href="${escapeHtml(item.href)}"><b>${title}</b></a>`
    : `<b>${title}</b>`;
  const body = item.body ? `<br>${escapeHtml(item.body)}` : "";

  return `        <div class="homepage-whatsnew-entry">
${renderIcon(item.href, item.title, ANNOUNCEMENT_ICON, 30, 37)}
          <div class="homepage-whatsnew-desc">${titleHtml}${body}<br><span class="smgrayText">${dateLabel}</span></div>
        </div>
        <div class="clear"></div>`;
}

function renderCommentItem(item) {
  const body = escapeHtml(item.title);
  const videoHref = escapeHtml(item.href);
  const videoTitle = escapeHtml(item.videoTitle);
  const profile = channelHref(item.username);
  const username = escapeHtml(item.username);
  const dateLabel = escapeHtml(formatProfileDate(item.timestamp));

  return `        <div class="homepage-whatsnew-entry">
${renderIcon(item.href, "Comment on " + item.videoTitle, COMMENT_ICON, 30, 37, ' data-placeholder="video"')}
          <div class="homepage-whatsnew-desc"><a href="${videoHref}" data-placeholder="video"><b>${videoTitle}</b></a><br>${body}<br><span class="smgrayText">Commented by <a href="${profile}">${username}</a> on ${dateLabel}</span></div>
        </div>
        <div class="clear"></div>`;
}

function renderActivityItem(item) {
  if (item.type === "channel") {
    return renderChannelItem(item);
  }

  if (item.type === "announcement") {
    return renderAnnouncementItem(item);
  }

  if (item.type === "comment") {
    return renderCommentItem(item);
  }

  return renderVideoItem(item);
}

export function renderWhatsNew(items) {
  if (!items || items.length === 0) {
    return `        <div class="homepage-whatsnew-empty">${escapeHtml(EMPTY_WHATS_NEW_MESSAGE)}</div>`;
  }

  return items.map(renderActivityItem).join("\n");
}
