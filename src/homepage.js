import { escapeHtml } from "./layout.js";
import { formatProfileDate } from "./profile.js";
import { settingEnabled } from "./settings.js";

const DEFAULT_AVATAR = "/assets/avatar-placeholder.svg";

function safeLocalImage(value) {
  const path = typeof value === "string" ? value.trim() : "";
  return path.startsWith("/") && !path.startsWith("//") ? path : DEFAULT_AVATAR;
}

function formatCount(value) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? String(Math.floor(number)) : "0";
}

function textWithBreaks(value) {
  return escapeHtml(value || "").replace(/\r?\n/g, "<br>");
}

function renderFeaturedVideo(video) {
  const href = "/watch?v=" + encodeURIComponent(String(video.id));
  const title = escapeHtml(video.title || "Untitled video");
  const description = escapeHtml(video.description || "");
  const rating = Math.max(0, Math.min(5, Math.round((Number(video.rating) || 0) * 2) / 2));
  const profile = "/user/" + encodeURIComponent(String(video.username || ""));
  const username = escapeHtml(video.username || "user");

  return `        <div class="video-entry">
          <div class="v120WideEntry"><div class="v120WrapperOuter"><div class="v120WrapperInner"><a href="${href}" class="video-url" data-placeholder="video" aria-label="${title}"><img src="/assets/thumbnail.svg" class="vimg120" alt="thumbnail" width="120" height="90"></a></div></div></div>
          <div class="video-main-content">
            <div class="video-title">
              <div class="video-short-title"><a href="${href}" data-placeholder="video" title="${title}">${title}</a></div>
              <div class="video-long-title"><a href="${href}" data-placeholder="video" title="${title}">${title}</a></div>
            </div>
            <div class="video-description">${description}</div>
            <div class="video-facets">
              <span class="video-rating-list"><div><img class="ratingVS ratingVS-${rating.toFixed(1)}" alt="${rating.toFixed(1)}" src="/assets/pixel.gif" width="60" height="14"></div></span>
              <span class="video-view-count">${formatCount(video.views)} views</span>
              <span class="video-username"><a class="hLink" href="${escapeHtml(profile)}">${username}</a></span>
            </div>
          </div>
          <div class="video-clear-list-left"></div>
        </div>`;
}

/**
 * Load the owner-managed pieces of the homepage: featured videos, the
 * featured user box, and any active notice / welcome message.
 */
export async function loadHomepageExtras(env, settings) {
  const featuredResult = await env.DB.prepare(
    `SELECT v.id, v.title, v.description, v.views, v.rating, u.username
       FROM videos v
       JOIN users u ON u.id = v.user_id
      WHERE v.featured = 1 AND v.status = 'active' AND u.account_status = 'active'
      ORDER BY datetime(v.featured_at) DESC, v.id DESC
      LIMIT 5`
  ).all();

  const featuredVideosHtml = (featuredResult.results || []).map(renderFeaturedVideo).join("\n");

  let featuredUserHtml = "";
  const featuredUserId = String(settings.featured_user_id || "").trim();

  if (/^\d{1,18}$/.test(featuredUserId)) {
    const user = await env.DB.prepare(
      `SELECT id, username, display_name, profile_picture, channel_description,
              subscriber_count, created_at
         FROM users
        WHERE id = ? AND account_status = 'active'
        LIMIT 1`
    ).bind(Number(featuredUserId)).first();

    if (user) {
      const profile = "/user/" + encodeURIComponent(user.username);
      featuredUserHtml = `    <div class="homepage-side-block" id="homepage-featured-user-block">
      <div class="homepage-yellow-block">
        <div class="homepage-block-heading whats-new-heading">Featured User</div>
        <div class="homepage-whatsnew-entry">
          <div class="homepage-whatsnew-image"><a href="${escapeHtml(profile)}" aria-label="${escapeHtml(user.username)}"><img src="${escapeHtml(safeLocalImage(user.profile_picture))}" width="30" height="30" alt=""></a></div>
          <div class="homepage-whatsnew-desc"><a href="${escapeHtml(profile)}"><b>${escapeHtml(user.display_name || user.username)}</b></a><br>${escapeHtml(user.channel_description || "")}<br><span class="smgrayText">${formatCount(user.subscriber_count)} subscribers &middot; Joined ${escapeHtml(formatProfileDate(user.created_at))}</span></div>
        </div>
        <div class="clear"></div>
      </div><img class="homepage-yellow-block-bot" src="/assets/pixel.gif" alt="">
    </div>`;
    }
  }

  const noticeParts = [];

  if (settings.homepage_notice) {
    noticeParts.push(
      `      <div class="homepage-owner-notice"><b>Important Notice:</b> ${textWithBreaks(settings.homepage_notice)}</div>`
    );
  }

  if (settingEnabled(settings.welcome_enabled) && settings.welcome_message) {
    noticeParts.push(
      `      <div class="homepage-owner-notice homepage-welcome-notice"><b>Welcome to ${escapeHtml(settings.website_name || "BlockTube")}:</b> ${textWithBreaks(settings.welcome_message)}</div>`
    );
  }

  return {
    featuredVideosHtml,
    featuredUserHtml,
    noticeHtml: noticeParts.join("\n")
  };
}

export function renderSiteNotice(html) {
  if (!html) {
    return "";
  }

  return `  <div id="homepage-owner-notices" class="homepage-owner-notices">\n${html}\n  </div>`;
}
