import { CHANNEL_TABS, DEFAULT_MODULE_ORDER } from "./channel-data.js";
import { escapeHtml, renderFooter, renderMasthead, renderNotice } from "./layout.js";

const COLOR_PATTERN = /^#[0-9a-f]{3}(?:[0-9a-f]{3})?$/i;
const LOCAL_IMAGE_PATTERN = /^\/[A-Za-z0-9_./-]+$/;
const DEFAULT_AVATAR = "/assets/avatar-placeholder.svg";

function formatCount(value) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? String(Math.floor(number)) : "0";
}

function safeColor(value, fallback) {
  return typeof value === "string" && COLOR_PATTERN.test(value) ? value : fallback;
}

function safeBackgroundImage(value) {
  return (
    typeof value === "string" &&
    LOCAL_IMAGE_PATTERN.test(value) &&
    !value.includes("..") &&
    (value.startsWith("/media/background/") || value.startsWith("/assets/"))
  )
    ? 'url("' + value + '")'
    : "none";
}

function safeWebsiteUrl(value) {
  if (typeof value !== "string" || !value) {
    return "";
  }

  try {
    const parsed = new URL(value);
    return parsed.protocol === "http:" || parsed.protocol === "https:" ? parsed.href : "";
  } catch (_error) {
    return "";
  }
}

function renderWebsite(info) {
  const href = safeWebsiteUrl(info.websiteUrl);

  if (!href) {
    return escapeHtml(info.website || "Not available");
  }

  return `<a href="${escapeHtml(href)}" rel="nofollow noopener" target="_blank">${escapeHtml(info.website || href)}</a>`;
}

function displayNameOf(channel) {
  return channel.displayName || channel.username;
}

function ratingClass(value) {
  const rating = Number(value);
  const safeRating = Number.isFinite(rating) ? Math.max(0, Math.min(5, rating)) : 0;
  return "ratingVS-" + safeRating.toFixed(1);
}

function channelUrl(channel, tabId) {
  const base = "/user/" + encodeURIComponent(channel.username);
  const tab = CHANNEL_TABS.find(function (item) {
    return item.id === tabId;
  });

  if (!tab || !tab.route) {
    return base;
  }

  return base + "/" + tab.route;
}

function themeStyle(channel) {
  const customization = channel.customization || {};
  return [
    "--channel-bg-color:" + safeColor(customization.backgroundColor, "#ffffff"),
    "--channel-bg-image:" + safeBackgroundImage(customization.backgroundImage),
    "--channel-header-bg:" + safeColor(customization.headerColor, "#f2f2f2"),
    "--channel-text:" + safeColor(customization.textColor, "#000000"),
    "--channel-link:" + safeColor(customization.linkColor, "#03c"),
    "--channel-border:" + safeColor(customization.borderColor, "#cccccc")
  ].join(";");
}

export function renderChannelPage(channel, options) {
  const settings = options || {};
  const activeTab = settings.activeTab || "videos";
  const displayName = displayNameOf(channel);
  const title = escapeHtml("BlockTube - " + displayName + "'s Channel");
  const metaDescription = escapeHtml(String(channel.description || "No description available.").slice(0, 300));

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=1000">
  <title>${title}</title>
  <meta name="description" content="${metaDescription}">
  <link rel="icon" href="/assets/favicon.ico" type="image/x-icon">
  <link rel="shortcut icon" href="/assets/favicon.ico" type="image/x-icon">
  <link rel="stylesheet" href="/styles.css">
  <link rel="stylesheet" href="/channel.css">
</head>
<body class="en_US is-english channel-page" data-page="channel" data-channel-status="live" style="${escapeHtml(themeStyle(channel))}">
<div id="baseDiv">
  <a id="home" name="home"></a>
${renderMasthead({ user: settings.user, csrfToken: settings.csrfToken })}
${renderNotice()}
${settings.updated ? `  <div id="channel-save-notice" class="channel-save-notice" role="status"><strong>Your profile and channel settings have been saved.</strong> These changes are now visible to everyone who visits your channel.</div>\n` : ""}
  <div id="channel-page">
${renderChannelHeader(channel, activeTab, settings.viewer)}
    <div id="channel-content">
      <div id="channel-main">
${renderActiveTab(channel, activeTab)}
      </div>
      <div id="channel-sidebar">
${renderSidebar(channel)}
      </div>
      <div class="clear"></div>
    </div>
  </div>

  <div class="clear"></div>
${renderFooter(settings.user)}
  <div id="copyright">&copy; 2026 BlockTube</div>
</div>
<script src="/app.js"></script>
</body>
</html>`;
}

export function renderChannelNotFoundPage(options) {
  const settings = options || {};
  const message = settings.message || "This channel could not be found.";

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=1000">
  <title>BlockTube - Channel Not Found</title>
  <link rel="icon" href="/assets/favicon.ico" type="image/x-icon">
  <link rel="shortcut icon" href="/assets/favicon.ico" type="image/x-icon">
  <link rel="stylesheet" href="/styles.css">
  <link rel="stylesheet" href="/channel.css">
</head>
<body class="en_US is-english channel-page" data-page="channel">
<div id="baseDiv">
  <a id="home" name="home"></a>
${renderMasthead({ user: settings.user, csrfToken: settings.csrfToken })}
${renderNotice()}
  <div id="channel-page">
    <div id="channel-not-found">
      <h1>Channel Not Found</h1>
      <p>${escapeHtml(message)}</p>
      <p><a href="/">Return to the BlockTube homepage</a></p>
    </div>
  </div>
  <div class="clear"></div>
${renderFooter(settings.user)}
  <div id="copyright">&copy; 2026 BlockTube</div>
</div>
<script src="/app.js"></script>
</body>
</html>`;
}

function renderChannelHeader(channel, activeTab, viewer) {
  const avatar = channel.profilePicture && LOCAL_IMAGE_PATTERN.test(channel.profilePicture)
    ? channel.profilePicture
    : DEFAULT_AVATAR;

  const tabs = CHANNEL_TABS.map(function (tab) {
    const isSelected = tab.id === activeTab;
    return `<li${isSelected ? ' class="selected"' : ""}><a href="${escapeHtml(channelUrl(channel, tab.id))}"${isSelected ? ' aria-current="page"' : ""}>${escapeHtml(tab.label)}</a></li>`;
  }).join("\n        ");

  const isOwner = Boolean(
    viewer &&
    typeof viewer.username === "string" &&
    viewer.username.toLowerCase() === channel.username.toLowerCase()
  );

  const actions = isOwner
    ? `<div class="channel-actions">
          <div class="channel-owner-note"><strong>This is your channel.</strong></div>
          <div class="channel-action-links"><a href="/account/profile"><b>Edit Profile</b></a> | <a href="/account/profile?tab=design">Channel Design</a><br><a href="${escapeHtml(channelUrl(channel, "about"))}">View channel information</a></div>
        </div>`
    : `<div class="channel-actions">
          <a class="action-button channel-subscribe-button" href="#subscribe" data-placeholder="Subscribe">
            <span class="action-button-leftcap"></span><span class="action-button-text">Subscribe</span><span class="action-button-rightcap"></span>
          </a>
          <div class="channel-action-links"><a href="#send-message" data-placeholder="Send Message">Send Message</a> | <a href="#add-friend" data-placeholder="Add as Friend">Add as Friend</a>${channel.userId ? ` | <a href="/report?type=user&amp;id=${escapeHtml(String(channel.userId))}">Report this user</a>` : ""}</div>
        </div>`;

  return `    <div id="channel-header">
      <div class="channel-header-main">
        <div class="channel-avatar"><img src="${escapeHtml(avatar)}" width="88" height="88" alt="${escapeHtml(displayNameOf(channel))}"></div>
        <div class="channel-identity">
          <h1 class="channel-title">${escapeHtml(displayNameOf(channel))}</h1>
          <div class="channel-username">Username: ${escapeHtml(channel.username)}</div>
          <div class="channel-description">${escapeHtml(channel.description)}</div>
          <div class="channel-meta">
            <span class="channel-join-date">Join Date: ${escapeHtml(channel.joinDateLabel)}</span>
            <span class="channel-subscriber-count"><strong>${formatCount(channel.subscriberCount)}</strong> subscribers</span>
            <span class="channel-view-count"><strong>${formatCount(channel.channelViews)}</strong> channel views</span>
          </div>
        </div>
        ${actions}
        <div class="clear"></div>
      </div>
      <div id="channel-tabs">
        <ul class="channel-tabs-list" role="navigation" aria-label="Channel">
        ${tabs}
        </ul>
        <div class="clear"></div>
      </div>
    </div>`;
}

function renderActiveTab(channel, activeTab) {
  switch (activeTab) {
    case "playlists":
      return renderEmptyCollectionTab("Playlists", "No playlists available.");
    case "channels":
      return renderEmptyCollectionTab("Channels", "No channels available.");
    case "groups":
      return renderEmptyCollectionTab("Groups", "No groups available.");
    case "about":
      return renderAboutTab(channel);
    case "videos":
    default:
      return renderVideosTab(channel);
  }
}

function renderSectionHeader(heading, countText) {
  return `        <div class="channel-section-header">
          <h2>${escapeHtml(heading)}</h2>${countText ? `\n          <span class="channel-section-count">${escapeHtml(countText)}</span>` : ""}
          <div class="clear"></div>
        </div>`;
}

function renderVideosTab(channel) {
  const videos = Array.isArray(channel.videos) ? channel.videos : [];
  const rows = videos.map(function (video) {
    return renderVideoRow(channel, video);
  }).join("\n");
  const body = rows || `        <div class="channel-module-empty">No videos available.</div>`;

  return `${renderSectionHeader("Uploaded Videos", videos.length + (videos.length === 1 ? " video" : " videos"))}
        <div class="channel-video-list list-view">
${body}
        </div>`;
}

function renderVideoRow(channel, video) {
  const title = escapeHtml(video.title);
  const uploader = escapeHtml(video.uploaderUsername || channel.username);
  const uploaderUrl = channelUrl({ username: video.uploaderUsername || channel.username }, "videos");
  const thumbnail = video.thumbnail && LOCAL_IMAGE_PATTERN.test(video.thumbnail)
    ? video.thumbnail
    : "/assets/thumbnail.svg";
  const views = formatCount(video.views);
  const uploadDate = escapeHtml(video.uploadDateLabel || "Not available");

  return `          <div class="video-entry">
            <div class="v120WideEntry"><div class="v120WrapperOuter"><div class="v120WrapperInner"><a href="#watch" class="video-url" data-placeholder="video" aria-label="${title}"><img src="${escapeHtml(thumbnail)}" class="vimg120" alt="thumbnail" width="120" height="90"></a></div></div></div>
            <div class="video-main-content">
              <div class="video-title">
                <div class="video-short-title"><a href="#watch" data-placeholder="video" title="${title}">${title}</a></div>
                <div class="video-long-title"><a href="#watch" data-placeholder="video" title="${title}">${title}</a></div>
              </div>
              <div class="video-description">${escapeHtml(video.description || "description")}</div>
              <div class="video-facets">
                <span class="video-rating-list"><div><img class="ratingVS ${ratingClass(video.rating)}" alt="${escapeHtml(Number(video.rating || 0).toFixed(1))}" src="/assets/pixel.gif" width="60" height="14"></div></span>
                <span class="video-view-count">${views} views</span>
                <span class="video-uploaded">Uploaded: ${uploadDate}</span>
                <span class="video-username"><a class="hLink" href="${escapeHtml(uploaderUrl)}">${uploader}</a></span>
              </div>
            </div>
            <div class="video-clear-list-left"></div>
          </div>`;
}

function renderEmptyCollectionTab(heading, message) {
  return `${renderSectionHeader(heading, "")}
        <div class="channel-module-empty">${escapeHtml(message)}</div>`;
}

function renderAboutTab(channel) {
  const info = channel.personalInfo || {};
  const videos = Array.isArray(channel.videos) ? channel.videos : [];

  return `${renderSectionHeader("About " + displayNameOf(channel), "")}
        <div class="channel-about-box">
          <div class="channel-about-section">
            <h3>Channel Information</h3>
            <table class="channel-about-table" cellpadding="0" cellspacing="0">
              <tr><th>Display Name:</th><td>${escapeHtml(displayNameOf(channel))}</td></tr>
              <tr><th>Username:</th><td>${escapeHtml(channel.username)}</td></tr>
              <tr><th>Description:</th><td>${escapeHtml(channel.description)}</td></tr>
              <tr><th>Join Date:</th><td>${escapeHtml(channel.joinDateLabel)}</td></tr>
              <tr><th>Subscribers:</th><td>${formatCount(channel.subscriberCount)}</td></tr>
              <tr><th>Channel Views:</th><td>${formatCount(channel.channelViews)}</td></tr>
              <tr><th>Total Upload Views:</th><td>${formatCount(channel.totalUploadViews)}</td></tr>
              <tr><th>Videos Uploaded:</th><td>${videos.length}</td></tr>
            </table>
          </div>
          <div class="channel-about-section">
            <h3>Personal Information</h3>
            <table class="channel-about-table" cellpadding="0" cellspacing="0">
              <tr><th>Location:</th><td>${escapeHtml(info.location)}</td></tr>
              <tr><th>Website:</th><td>${renderWebsite(info)}</td></tr>
              <tr><th>About Me:</th><td>${escapeHtml(info.aboutMe)}</td></tr>
              <tr><th>Interests:</th><td>${escapeHtml(info.interests)}</td></tr>
              <tr><th>Favorite Music:</th><td>${escapeHtml(info.favoriteMusic)}</td></tr>
              <tr><th>Favorite Movies:</th><td>${escapeHtml(info.favoriteMovies)}</td></tr>
              <tr><th>Favorite Books:</th><td>${escapeHtml(info.favoriteBooks)}</td></tr>
              <tr><th>Last Sign In:</th><td>${escapeHtml(info.lastSignIn)}</td></tr>
            </table>
          </div>
        </div>`;
}

function renderSidebar(channel) {
  const customization = channel.customization || {};
  const moduleOrder = Array.isArray(customization.moduleOrder) && customization.moduleOrder.length
    ? customization.moduleOrder
    : DEFAULT_MODULE_ORDER;
  const modules = {
    about: renderSidebarAbout,
    statistics: renderSidebarStatistics,
    personal: renderSidebarPersonal
  };

  return moduleOrder.map(function (moduleName) {
    const render = modules[moduleName];
    return render ? render(channel) : "";
  }).filter(Boolean).join("\n");
}

function renderSidebarAbout(channel) {
  return `        <div class="channel-side-box" id="channel-about">
          <div class="channel-side-heading">About ${escapeHtml(displayNameOf(channel))}</div>
          <p class="channel-side-description">${escapeHtml(channel.description)}</p>
          <table class="channel-info-table" cellpadding="0" cellspacing="0">
            <tr><th>Join Date:</th><td>${escapeHtml(channel.joinDateLabel)}</td></tr>
            <tr><th>Subscribers:</th><td>${formatCount(channel.subscriberCount)}</td></tr>
            <tr><th>Channel Views:</th><td>${formatCount(channel.channelViews)}</td></tr>
          </table>
        </div>`;
}

function renderSidebarStatistics(channel) {
  const videos = Array.isArray(channel.videos) ? channel.videos : [];

  return `        <div class="channel-side-box" id="channel-statistics">
          <div class="channel-side-heading">Channel Statistics</div>
          <table class="channel-info-table" cellpadding="0" cellspacing="0">
            <tr><th>Subscribers:</th><td>${formatCount(channel.subscriberCount)}</td></tr>
            <tr><th>Channel Views:</th><td>${formatCount(channel.channelViews)}</td></tr>
            <tr><th>Total Upload Views:</th><td>${formatCount(channel.totalUploadViews)}</td></tr>
            <tr><th>Videos Uploaded:</th><td>${videos.length}</td></tr>
          </table>
        </div>`;
}

function renderSidebarPersonal(channel) {
  const info = channel.personalInfo || {};
  const aboutMe = info.aboutMeRaw
    ? `<p class="channel-side-about-text">${escapeHtml(info.aboutMeRaw)}</p>`
    : "";

  return `        <div class="channel-side-box" id="channel-personal-info">
          <div class="channel-side-heading">Personal Information</div>
          ${aboutMe}
          <table class="channel-info-table" cellpadding="0" cellspacing="0">
            <tr><th>Location:</th><td>${escapeHtml(info.location)}</td></tr>
            <tr><th>Website:</th><td>${renderWebsite(info)}</td></tr>
            <tr><th>Interests:</th><td>${escapeHtml(info.interests)}</td></tr>
            <tr><th>Favorite Music:</th><td>${escapeHtml(info.favoriteMusic)}</td></tr>
            <tr><th>Favorite Movies:</th><td>${escapeHtml(info.favoriteMovies)}</td></tr>
            <tr><th>Favorite Books:</th><td>${escapeHtml(info.favoriteBooks)}</td></tr>
          </table>
        </div>`;
}

