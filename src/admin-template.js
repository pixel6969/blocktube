import { escapeHtml, renderFooter, renderMasthead, renderNotice } from "./layout.js";
import { formatProfileDate } from "./profile.js";

/* ---------- shared helpers ---------- */

export const ADMIN_MESSAGES = {
  saved: ["Changes saved.", false],
  settings_saved: ["Website settings saved.", false],
  announcement_saved: ["Announcement saved.", false],
  announcement_deleted: ["Announcement deleted.", false],
  announcement_toggled: ["Announcement publication updated.", false],
  // Note: the key below is intentionally distinct from the success message.
  announcement_status: ["Announcement publication updated.", false],
  user_updated: ["User information updated.", false],
  user_suspended: ["Account suspended. Their active sessions were signed out.", false],
  user_restored: ["Account restored.", false],
  user_deleted: ["Account deleted.", false],
  video_removed: ["Video removed from the site.", false],
  video_restored: ["Video restored.", false],
  video_featured: ["Video featured on the homepage.", false],
  video_unfeatured: ["Video removed from the featured list.", false],
  comment_removed: ["Comment removed.", false],
  comment_restored: ["Comment restored.", false],
  channel_featured: ["Channel featured.", false],
  channel_unfeatured: ["Channel removed from featured.", false],
  featured_user_saved: ["Featured user updated.", false],
  admin_promoted: ["User promoted to administrator.", false],
  admin_demoted: ["Administrator privileges removed.", false],
  report_resolved: ["Report marked as resolved.", false],
  report_dismissed: ["Report dismissed.", false],
  report_action_done: ["Moderation action applied and report resolved.", false],
  note_added: ["Note saved.", false],
  note_deleted: ["Note deleted.", false],
  password_changed: ["Password changed. Use your new password the next time you sign in.", false],
  confirm_required: ["Please tick the confirmation box before continuing.", true],
  not_allowed: ["You do not have permission to perform that action.", true],
  invalid: ["Some information was missing or invalid. Please check the form and try again.", true],
  not_found: ["That item could not be found.", true],
  csrf: ["Your request could not be verified. Please return to the previous page and try again.", true]
};

export function adminMessage(code) {
  if (!code || !Object.prototype.hasOwnProperty.call(ADMIN_MESSAGES, code)) {
    return { text: "", error: false };
  }

  return { text: ADMIN_MESSAGES[code][0], error: ADMIN_MESSAGES[code][1] };
}

export function formatDateTime(value) {
  if (!value) {
    return "Not available";
  }

  const text = String(value);
  const normalized = text.includes("T") ? text : text.replace(" ", "T") + "Z";
  const date = new Date(normalized);

  if (Number.isNaN(date.getTime())) {
    return "Not available";
  }

  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone: "UTC"
  }).format(date) + " UTC";
}

export function formatDateLabel(value) {
  return formatProfileDate(value);
}

function roleLabel(role) {
  return role === "owner" ? "Owner" : role === "admin" ? "Administrator" : "User";
}

function statusLabel(status) {
  return status === "suspended" ? "Suspended" : "Active";
}

function csrfField(token) {
  return `<input type="hidden" name="csrf_token" value="${escapeHtml(token || "")}">`;
}

function formatCount(value) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? String(Math.floor(number)) : "0";
}

function truncate(value, max) {
  const text = String(value || "");
  return text.length > max ? text.slice(0, max) + "..." : text;
}

function textWithBreaks(value) {
  return escapeHtml(value || "").replace(/\r?\n/g, "<br>");
}

function renderFlash(message) {
  if (!message || !message.text) {
    return "";
  }

  return `      <div class="admin-flash${message.error ? " admin-flash-error" : ""}" role="status">${escapeHtml(message.text)}</div>\n`;
}

function renderFieldError(errors, key) {
  return errors && errors[key]
    ? `<div class="admin-field-error" role="alert">${escapeHtml(errors[key])}</div>`
    : "";
}

const TABS = [
  { id: "overview", href: "/admin", label: "Overview" },
  { id: "users", href: "/admin/users", label: "Users" },
  { id: "videos", href: "/admin/videos", label: "Videos" },
  { id: "comments", href: "/admin/comments", label: "Comments" },
  { id: "homepage", href: "/admin/homepage", label: "Homepage", ownerOnly: true },
  { id: "reports", href: "/admin/reports", label: "Reports" },
  { id: "admins", href: "/admin/admins", label: "Administrators" },
  { id: "settings", href: "/admin/settings", label: "Settings", ownerOnly: true },
  { id: "activity", href: "/admin/activity", label: "Activity Log" },
  { id: "notes", href: "/admin/notes", label: "Admin Notes" }
];

function renderAdminShell(options) {
  const settings = options || {};
  const user = settings.user;
  const isOwner = user && user.role === "owner";
  const activeTab = settings.activeTab || "";
  const tabs = TABS.filter(function (tab) {
    return !tab.ownerOnly || isOwner;
  }).map(function (tab) {
    const selected = tab.id === activeTab;
    return `<li${selected ? ' class="selected"' : ""}><a href="${tab.href}"${selected ? ' aria-current="page"' : ""}>${escapeHtml(tab.label)}</a></li>`;
  }).join("");

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=1000">
  <title>BlockTube - ${escapeHtml(settings.title || "Admin Panel")}</title>
  <link rel="icon" href="/assets/favicon.ico" type="image/x-icon">
  <link rel="shortcut icon" href="/assets/favicon.ico" type="image/x-icon">
  <link rel="stylesheet" href="/styles.css">
  <link rel="stylesheet" href="/admin.css">
</head>
<body class="en_US is-english admin-page" data-page="admin">
<div id="baseDiv">
  <a id="home" name="home"></a>
${renderMasthead({ user: user, csrfToken: settings.csrfToken })}
${renderNotice()}
  <div id="admin-frame">
    <div id="admin-header">
      <h1>${escapeHtml(settings.heading || "BlockTube Administration")}</h1>
      <div id="admin-signed-in">Signed in as <b>${escapeHtml(user ? user.username : "")}</b> (${escapeHtml(roleLabel(user ? user.role : "user"))}) &middot; <a href="/admin/password">Change Password</a> &middot; <a href="/">Back to BlockTube</a></div>
      <div class="clear"></div>
    </div>
    <div id="admin-tabs">
      <ul class="admin-tabs-list">${tabs}</ul>
      <div class="clear"></div>
    </div>
    <div id="admin-content">
${renderFlash(settings.message)}
${settings.content}
    </div>
  </div>
  <div class="clear"></div>
${renderFooter(user)}
  <div id="copyright">&copy; 2026 BlockTube</div>
</div>
<script src="/app.js"></script>
<script src="/admin.js"></script>
</body>
</html>`;
}

function emptyRow(colspan, text) {
  return `<tr><td colspan="${colspan}" class="admin-empty">${escapeHtml(text)}</td></tr>`;
}

function simpleTable(headers, rows, emptyText) {
  const head = headers.map(function (h) {
    return `<th>${escapeHtml(h)}</th>`;
  }).join("");
  const body = rows.length ? rows.join("\n") : emptyRow(headers.length, emptyText);
  return `        <table class="admin-table" cellpadding="0" cellspacing="0">
          <thead><tr>${head}</tr></thead>
          <tbody>${body}</tbody>
        </table>`;
}

/* ---------- dashboard overview ---------- */

export function renderAdminOverview(data, options) {
  const opts = options || {};
  const stats = data.stats || {};
  const extras = data.extras || {};
  const statRows = [
    ["Total registered users", stats.users],
    ["Total uploaded videos", stats.videos],
    ["Total channels", stats.channels],
    ["Total video views", stats.views],
    ["New accounts today", stats.usersToday],
    ["Videos uploaded today", stats.videosToday],
    ["Total comments", stats.comments],
    ["Active administrators", stats.admins]
  ].map(function (row) {
    return `<tr><th>${escapeHtml(row[0])}:</th><td><b>${formatCount(row[1])}</b></td></tr>`;
  }).join("\n");

  const highlightRows = [
    ["Most viewed video", extras.mostViewed
      ? `<a href="/watch?v=${escapeHtml(extras.mostViewed.id)}" data-placeholder="video">${escapeHtml(extras.mostViewed.title)}</a> (${formatCount(extras.mostViewed.views)} views)`
      : "No videos yet"],
    ["Most subscribed channel", extras.mostSubscribed
      ? `<a href="/user/${escapeHtml(encodeURIComponent(extras.mostSubscribed.username))}">${escapeHtml(extras.mostSubscribed.username)}</a> (${formatCount(extras.mostSubscribed.subscriber_count)} subscribers)`
      : "No channels yet"],
    ["Newest registered user", extras.newestUser
      ? `<a href="/user/${escapeHtml(encodeURIComponent(extras.newestUser.username))}">${escapeHtml(extras.newestUser.username)}</a> (${escapeHtml(formatDateLabel(extras.newestUser.created_at))})`
      : "No users yet"]
  ].map(function (row) {
    return `<tr><th>${escapeHtml(row[0])}:</th><td>${row[1]}</td></tr>`;
  }).join("\n");

  const activeRows = (extras.activeUsers || []).map(function (row) {
    return `<tr><td><a href="/user/${escapeHtml(encodeURIComponent(row.username))}">${escapeHtml(row.username)}</a></td><td>${formatCount(row.video_count)} videos</td><td>${formatCount(row.views)} views</td></tr>`;
  });
  const popularRows = (extras.popularWeek || []).map(function (row) {
    return `<tr><td><a href="/watch?v=${escapeHtml(row.id)}" data-placeholder="video">${escapeHtml(row.title)}</a></td><td>${escapeHtml(row.username)}</td><td>${formatCount(row.views)} views</td></tr>`;
  });

  const recentUsersRows = (data.recentUsers || []).map(function (row) {
    return `<tr><td><a href="/admin/users/${row.id}">${escapeHtml(row.username)}</a></td><td>${escapeHtml(formatDateLabel(row.created_at))}</td><td>${escapeHtml(roleLabel(row.role))}</td></tr>`;
  });
  const recentVideosRows = (data.recentVideos || []).map(function (row) {
    return `<tr><td><a href="/admin/videos/${row.id}">${escapeHtml(truncate(row.title, 42))}</a></td><td>${escapeHtml(row.username)}</td><td>${escapeHtml(formatDateLabel(row.upload_date))}</td></tr>`;
  });
  const recentChannelsRows = (data.recentChannels || []).map(function (row) {
    return `<tr><td><a href="/admin/users/${row.id}">${escapeHtml(row.username)}</a></td><td>${escapeHtml(formatDateTime(row.updated_at || row.created_at))}</td></tr>`;
  });
  const recentCommentsRows = (data.recentComments || []).map(function (row) {
    return `<tr><td>${escapeHtml(truncate(row.body, 44))}</td><td>${escapeHtml(row.username)}</td><td>${escapeHtml(formatDateLabel(row.created_at))}</td></tr>`;
  });
  const recentActionsRows = (data.recentActions || []).map(function (row) {
    return `<tr><td>${escapeHtml(row.actor_username)}</td><td>${escapeHtml(row.summary || row.action)}</td><td>${escapeHtml(formatDateTime(row.created_at))}</td></tr>`;
  });
  const liveRows = (data.liveActivity || []).map(function (row) {
    return renderLiveActivityRow(row);
  }).join("\n");

  const content = `    <div class="admin-two-col">
      <div class="admin-col-left">
        <div class="admin-panel">
          <div class="admin-panel-heading">Platform Statistics</div>
          <table class="admin-stat-table" cellpadding="0" cellspacing="0">
${statRows}
          </table>
        </div>
        <div class="admin-panel">
          <div class="admin-panel-heading">Site Highlights</div>
          <table class="admin-stat-table" cellpadding="0" cellspacing="0">
${highlightRows}
          </table>
        </div>
        <div class="admin-panel">
          <div class="admin-panel-heading">Most Active Users</div>
          ${simpleTable(["Username", "Uploads", "Views"], activeRows, "No uploads yet.")}
        </div>
        <div class="admin-panel">
          <div class="admin-panel-heading">Most Popular Videos This Week</div>
          ${simpleTable(["Video", "Uploader", "Views"], popularRows, "No videos uploaded in the last 7 days.")}
        </div>
      </div>
      <div class="admin-col-right">
        <div class="admin-panel">
          <div class="admin-panel-heading">Recently Registered Users</div>
          ${simpleTable(["Username", "Registered", "Role"], recentUsersRows, "No registered users yet.")}
        </div>
        <div class="admin-panel">
          <div class="admin-panel-heading">Recently Uploaded Videos</div>
          ${simpleTable(["Video", "Uploader", "Uploaded"], recentVideosRows, "No videos uploaded yet.")}
        </div>
        <div class="admin-panel">
          <div class="admin-panel-heading">Recently Updated Channels</div>
          ${simpleTable(["Channel", "Last Updated"], recentChannelsRows, "No channel updates yet.")}
        </div>
        <div class="admin-panel">
          <div class="admin-panel-heading">Recent Comments</div>
          ${simpleTable(["Comment", "Author", "Posted"], recentCommentsRows, "No comments yet.")}
        </div>
        <div class="admin-panel">
          <div class="admin-panel-heading">Recent Administrative Actions <a class="admin-more-link" href="/admin/activity">View all</a></div>
          ${simpleTable(["Administrator", "Action", "Date"], recentActionsRows, "No administrative actions recorded yet.")}
        </div>
      </div>
    </div>
    <div class="admin-panel">
      <div class="admin-panel-heading">Website Activity Monitor <span class="admin-live-label" id="admin-live-status">Live &middot; updates every 20 seconds</span></div>
      <table class="admin-table" id="admin-live-activity" cellpadding="0" cellspacing="0">
        <thead><tr><th>Date</th><th>Activity</th><th>User</th><th>Details</th></tr></thead>
        <tbody>${liveRows || emptyRow(4, "No platform activity yet.")}</tbody>
      </table>
    </div>`;

  return renderAdminShell({ title: "Admin Panel", heading: "BlockTube Administration", activeTab: "overview", user: opts.user, csrfToken: opts.csrfToken, content, message: opts.message });
}

export function renderLiveActivityRow(row) {
  const icon = row.type === "video" ? "icon-greeting.gif" : row.type === "comment" ? "icon-captions.gif" : "avatar-placeholder.svg";
  const size = row.type === "user" ? ' width="16" height="16"' : ' width="12" height="15"';
  return `<tr><td>${escapeHtml(formatDateTime(row.timestamp))}</td><td><img class="admin-activity-icon" src="/assets/${icon}"${size} alt=""> ${escapeHtml(row.label)}</td><td>${escapeHtml(row.username || "")}</td><td>${escapeHtml(row.details || "")}</td></tr>`;
}

/* ---------- user management ---------- */

export function renderAdminUsersPage(data, options) {
  const opts = options || {};
  const rows = (data.users || []).map(function (row) {
    const statusClass = row.account_status === "suspended" ? "admin-status-suspended" : "admin-status-active";
    return `<tr>
            <td>${row.id}</td>
            <td><a href="/admin/users/${row.id}"><b>${escapeHtml(row.username)}</b></a></td>
            <td>${escapeHtml(formatDateLabel(row.created_at))}</td>
            <td>${escapeHtml(roleLabel(row.role))}</td>
            <td class="${statusClass}">${escapeHtml(statusLabel(row.account_status))}</td>
            <td>${formatCount(row.video_count)}</td>
            <td class="admin-actions-cell"><a href="/admin/users/${row.id}">View / Edit</a></td>
          </tr>`;
  });

  const content = `    <div class="admin-panel">
      <div class="admin-panel-heading">User Management ${data.q ? "&mdash; Search Results" : ""}</div>
      <form class="admin-search-form" method="get" action="/admin/users">
        <label for="admin-user-search">Search users by username:</label>
        <input id="admin-user-search" type="text" name="q" value="${escapeHtml(data.q || "")}" maxlength="64">
        <input type="submit" class="admin-button" value="Search">
        ${data.q ? '<a class="admin-clear-link" href="/admin/users">Show all users</a>' : ""}
      </form>
      <p class="admin-count-line">${data.total} registered ${data.total === 1 ? "account" : "accounts"} found${data.q ? ' matching "' + escapeHtml(data.q) + '"' : ""}.</p>
      <table class="admin-table" cellpadding="0" cellspacing="0">
        <thead><tr><th>User ID</th><th>Username</th><th>Registration Date</th><th>Account Role</th><th>Account Status</th><th>Videos</th><th>Actions</th></tr></thead>
        <tbody>${rows.length ? rows.join("\n") : emptyRow(7, "No users matched that search.")}</tbody>
      </table>
    </div>`;

  return renderAdminShell({ title: "User Management", heading: "User Management", activeTab: "users", user: opts.user, csrfToken: opts.csrfToken, content, message: opts.message });
}

export function renderAdminUserDetail(data, options) {
  const opts = options || {};
  const target = data.target;
  const viewer = opts.user;
  const isOwner = viewer.role === "owner";
  const errors = data.errors || {};
  const protectedOwner = target.role === "owner";
  const canModerate = !protectedOwner && target.id !== viewer.id && (isOwner || target.role === "user");
  const canEditInfo = target.role !== "owner" && (target.role !== "admin" || target.id === viewer.id || isOwner);

  const videosRows = (data.videos || []).map(function (video) {
    return `<tr>
            <td>${video.id}</td>
            <td><a href="/admin/videos/${video.id}">${escapeHtml(truncate(video.title, 50))}</a></td>
            <td>${escapeHtml(formatDateLabel(video.upload_date))}</td>
            <td>${formatCount(video.views)}</td>
            <td>${video.status === "removed" ? "Removed" : video.featured ? "Featured" : "Active"}</td>
          </tr>`;
  });
  const activityRows = (data.activity || []).map(function (row) {
    return `<tr><td>${escapeHtml(formatDateTime(row.created_at))}</td><td>${escapeHtml(row.actor_username)}</td><td>${escapeHtml(row.summary || row.action)}</td></tr>`;
  });

  const moderation = [];

  if (target.account_status === "active") {
    if (canModerate) {
      moderation.push(`      <form class="admin-inline-form" method="post" action="/admin/users/${target.id}">
        ${csrfField(opts.csrfToken)}
        <input type="hidden" name="action" value="suspend_user">
        <label for="suspend-reason">Reason (optional):</label> <input id="suspend-reason" type="text" name="reason" maxlength="200" value="">
        <label class="admin-confirm-label"><input type="checkbox" name="confirm" value="1"> I understand this signs the user out and blocks access.</label>
        <input type="submit" class="admin-button" value="Suspend Account">
      </form>`);
    }
  } else if (canModerate) {
    moderation.push(`      <form class="admin-inline-form" method="post" action="/admin/users/${target.id}">
        ${csrfField(opts.csrfToken)}
        <input type="hidden" name="action" value="restore_user">
        <input type="submit" class="admin-button" value="Restore Account">
      </form>`);
  }

  if (canModerate) {
    moderation.push(`      <form class="admin-inline-form admin-danger-form" method="post" action="/admin/users/${target.id}">
        ${csrfField(opts.csrfToken)}
        <input type="hidden" name="action" value="delete_user">
        <b>Delete this account:</b> This permanently removes the user, their videos, comments and uploaded images.
        <label class="admin-confirm-label"><input type="checkbox" name="confirm" value="1"> I understand this cannot be undone.</label>
        <input type="submit" class="admin-button admin-button-danger" value="Delete Account">
      </form>`);
  }

  if (!canModerate) {
    moderation.push(`      <p class="admin-note-line">This account is protected from suspension and deletion by administrative rules.</p>`);
  }

  const roleAction = isOwner && target.id !== viewer.id && target.role !== "owner"
    ? `<p class="admin-note-line"><a href="/admin/admins">Manage administrator privileges</a></p>`
    : "";

  const content = `    <div class="admin-panel">
      <div class="admin-panel-heading">Account Information: ${escapeHtml(target.username)} <a class="admin-more-link" href="/admin/users">&laquo; Back to Users</a></div>
      <table class="admin-detail-table" cellpadding="0" cellspacing="0">
        <tr><th>User ID:</th><td>${target.id}</td><th>Username:</th><td><a href="/user/${escapeHtml(encodeURIComponent(target.username))}">${escapeHtml(target.username)}</a></td></tr>
        <tr><th>Display Name:</th><td>${escapeHtml(target.display_name || target.username)}</td><th>Email:</th><td>${escapeHtml(target.email)}</td></tr>
        <tr><th>Account Role:</th><td>${escapeHtml(roleLabel(target.role))}</td><th>Account Status:</th><td>${escapeHtml(statusLabel(target.account_status))}</td></tr>
        <tr><th>Registration Date:</th><td>${escapeHtml(formatDateTime(target.created_at))}</td><th>Last Sign In:</th><td>${escapeHtml(formatDateTime(target.last_sign_in_at))}</td></tr>
        <tr><th>Role Changed:</th><td>${escapeHtml(formatDateTime(target.role_changed_at))}</td><th>Last Profile Update:</th><td>${escapeHtml(formatDateTime(target.updated_at))}</td></tr>
        <tr><th>Subscribers:</th><td>${formatCount(target.subscriber_count)}</td><th>Channel Views:</th><td>${formatCount(target.channel_views)}</td></tr>
        ${target.account_status === "suspended" ? `<tr><th>Suspended:</th><td>${escapeHtml(formatDateTime(target.suspended_at))}</td><th>Reason:</th><td>${escapeHtml(target.suspended_reason || "Not specified")}</td></tr>` : ""}
      </table>
    </div>

    <div class="admin-panel">
      <div class="admin-panel-heading">Edit User Information</div>
      ${canEditInfo ? `<form class="admin-form" method="post" action="/admin/users/${target.id}">
        ${csrfField(opts.csrfToken)}
        <input type="hidden" name="action" value="update_user">
        <table class="admin-form-table" cellpadding="0" cellspacing="0">
          <tr><th><label for="edit-display-name">Display Name:</label></th><td><input id="edit-display-name" type="text" name="display_name" maxlength="100" value="${escapeHtml(data.values ? data.values.display_name : target.display_name || "")}">${renderFieldError(errors, "display_name")}</td></tr>
          <tr><th><label for="edit-email">Email Address:</label></th><td><input id="edit-email" type="text" name="email" maxlength="254" value="${escapeHtml(data.values ? data.values.email : target.email || "")}">${renderFieldError(errors, "email")}</td></tr>
          <tr><th><label for="edit-description">Channel Description:</label></th><td><textarea id="edit-description" name="channel_description" rows="3" cols="50" maxlength="2000">${escapeHtml(data.values ? data.values.channel_description : target.channel_description || "")}</textarea>${renderFieldError(errors, "channel_description")}</td></tr>
          <tr><th></th><td><input type="submit" class="admin-button" value="Save User Information"></td></tr>
        </table>
      </form>` : `<p class="admin-note-line">Only the Owner can edit this account's information.</p>`}
      ${roleAction}
    </div>

    <div class="admin-panel">
      <div class="admin-panel-heading">Moderation Actions</div>
${moderation.join("\n")}
    </div>

    <div class="admin-panel">
      <div class="admin-panel-heading">Uploaded Videos (${(data.videos || []).length})</div>
      ${simpleTable(["ID", "Title", "Upload Date", "Views", "Status"], videosRows, "This user has not uploaded any videos.")}
    </div>

    <div class="admin-panel">
      <div class="admin-panel-heading">Account Activity</div>
      ${simpleTable(["Date", "Administrator", "Action"], activityRows, "No administrative activity recorded for this account.")}
    </div>`;

  return renderAdminShell({ title: "User: " + target.username, heading: "User Account: " + target.username, activeTab: "users", user: opts.user, csrfToken: opts.csrfToken, content, message: opts.message });
}

/* ---------- video management ---------- */

export function renderAdminVideosPage(data, options) {
  const opts = options || {};
  const filter = data.filter || "all";
  const rows = (data.videos || []).map(function (video) {
    const featuredForm = video.status === "active"
      ? `<form class="admin-inline-action" method="post" action="/admin/videos">
          ${csrfField(opts.csrfToken)}
          <input type="hidden" name="action" value="${video.featured ? "unfeature_video" : "feature_video"}">
          <input type="hidden" name="video_id" value="${video.id}">
          <input type="submit" class="admin-small-button" value="${video.featured ? "Unfeature" : "Feature"}">
        </form>`
      : "";
    const status = video.status === "removed" ? '<span class="admin-status-suspended">Removed</span>' : "Active";
    return `<tr>
            <td>${video.id}</td>
            <td><a href="/admin/videos/${video.id}"><b>${escapeHtml(truncate(video.title, 50))}</b></a></td>
            <td><a href="/admin/users/${video.user_id}">${escapeHtml(video.username)}</a></td>
            <td>${escapeHtml(formatDateLabel(video.upload_date))}</td>
            <td>${formatCount(video.views)}</td>
            <td>${status}</td>
            <td>${video.featured ? "Yes" : "No"}</td>
            <td class="admin-actions-cell"><a href="/admin/videos/${video.id}">Details</a>${featuredForm}</td>
          </tr>`;
  });

  const filterOptions = [["all", "All videos"], ["active", "Active"], ["removed", "Removed"], ["featured", "Featured"]].map(function (item) {
    return `<option value="${item[0]}"${filter === item[0] ? " selected" : ""}>${item[1]}</option>`;
  }).join("");

  const content = `    <div class="admin-panel">
      <div class="admin-panel-heading">Video Management</div>
      <form class="admin-search-form" method="get" action="/admin/videos">
        <label for="admin-video-search">Search by video title or uploader:</label>
        <input id="admin-video-search" type="text" name="q" value="${escapeHtml(data.q || "")}" maxlength="100">
        <select name="filter" aria-label="Status filter">${filterOptions}</select>
        <input type="submit" class="admin-button" value="Search">
        ${data.q || filter !== "all" ? '<a class="admin-clear-link" href="/admin/videos">Clear</a>' : ""}
      </form>
      <p class="admin-count-line">${data.total} ${data.total === 1 ? "video" : "videos"} found.</p>
      <table class="admin-table" cellpadding="0" cellspacing="0">
        <thead><tr><th>ID</th><th>Title</th><th>Uploader</th><th>Upload Date</th><th>Views</th><th>Status</th><th>Featured</th><th>Actions</th></tr></thead>
        <tbody>${rows.length ? rows.join("\n") : emptyRow(8, "No videos matched those filters.")}</tbody>
      </table>
    </div>`;

  return renderAdminShell({ title: "Video Management", heading: "Video Management", activeTab: "videos", user: opts.user, csrfToken: opts.csrfToken, content, message: opts.message });
}

export function renderAdminVideoDetail(data, options) {
  const opts = options || {};
  const video = data.video;
  const removed = video.status === "removed";
  const historyRows = (data.history || []).map(function (row) {
    return `<tr><td>${escapeHtml(formatDateTime(row.created_at))}</td><td>${escapeHtml(row.actor_username)}</td><td>${escapeHtml(row.summary || row.action)}</td></tr>`;
  });

  const actions = [];
  if (removed) {
    actions.push(`      <form class="admin-inline-form" method="post" action="/admin/videos/${video.id}">
        ${csrfField(opts.csrfToken)}
        <input type="hidden" name="action" value="restore_video">
        <input type="submit" class="admin-button" value="Restore Video">
      </form>`);
  } else {
    actions.push(`      <form class="admin-inline-form" method="post" action="/admin/videos/${video.id}">
        ${csrfField(opts.csrfToken)}
        <input type="hidden" name="action" value="${video.featured ? "unfeature_video" : "feature_video"}">
        <input type="hidden" name="video_id" value="${video.id}">
        <input type="submit" class="admin-button" value="${video.featured ? "Remove from Featured" : "Feature on Homepage"}">
      </form>`);
    actions.push(`      <form class="admin-inline-form admin-danger-form" method="post" action="/admin/videos/${video.id}">
        ${csrfField(opts.csrfToken)}
        <input type="hidden" name="action" value="remove_video">
        <b>Remove this video:</b> It is hidden from the homepage and channels, and the owner can restore it later.
        <label for="video-remove-reason">Reason (optional):</label> <input id="video-remove-reason" type="text" name="reason" maxlength="200" value="">
        <label class="admin-confirm-label"><input type="checkbox" name="confirm" value="1"> I understand this removes the video from public view.</label>
        <input type="submit" class="admin-button admin-button-danger" value="Remove Video">
      </form>`);
  }

  const content = `    <div class="admin-panel">
      <div class="admin-panel-heading">Video Information <a class="admin-more-link" href="/admin/videos">&laquo; Back to Videos</a></div>
      <table class="admin-detail-table" cellpadding="0" cellspacing="0">
        <tr><th>Video ID:</th><td>${video.id}</td><th>Status:</th><td>${removed ? "Removed" : "Active"}</td></tr>
        <tr><th>Title:</th><td><a href="/watch?v=${video.id}" data-placeholder="video">${escapeHtml(video.title)}</a></td><th>Featured:</th><td>${video.featured ? "Yes" : "No"}</td></tr>
        <tr><th>Uploader:</th><td><a href="/admin/users/${video.user_id}">${escapeHtml(video.username)}</a></td><th>Upload Date:</th><td>${escapeHtml(formatDateTime(video.upload_date))}</td></tr>
        <tr><th>Views:</th><td>${formatCount(video.views)}</td><th>Rating:</th><td>${(Number(video.rating) || 0).toFixed(1)}</td></tr>
        ${removed ? `<tr><th>Removed:</th><td>${escapeHtml(formatDateTime(video.removed_at))}</td><th>Reason:</th><td>${escapeHtml(video.removal_reason || "Not specified")}</td></tr>` : ""}
      </table>
      <div class="admin-description-box"><b>Description:</b><br>${video.description ? textWithBreaks(video.description) : "<span class=\"grayText\">No description.</span>"}</div>
    </div>

    <div class="admin-panel">
      <div class="admin-panel-heading">Moderation Actions</div>
${actions.join("\n")}
    </div>

    <div class="admin-panel">
      <div class="admin-panel-heading">Moderation History</div>
      ${simpleTable(["Date", "Administrator", "Action"], historyRows, "No moderation history for this video.")}
    </div>`;

  return renderAdminShell({ title: "Video: " + truncate(video.title, 40), heading: "Video Details", activeTab: "videos", user: opts.user, csrfToken: opts.csrfToken, content, message: opts.message });
}

/* ---------- comment management ---------- */

export function renderAdminCommentsPage(data, options) {
  const opts = options || {};
  const filter = data.filter || "all";
  const rows = (data.comments || []).map(function (comment) {
    const removed = comment.status === "removed";
    const actionForm = removed
      ? `<form class="admin-inline-action" method="post" action="/admin/comments">
          ${csrfField(opts.csrfToken)}
          <input type="hidden" name="action" value="restore_comment">
          <input type="hidden" name="comment_id" value="${comment.id}">
          <input type="submit" class="admin-small-button" value="Restore">
        </form>`
      : `<form class="admin-inline-action" method="post" action="/admin/comments">
          ${csrfField(opts.csrfToken)}
          <input type="hidden" name="action" value="remove_comment">
          <input type="hidden" name="comment_id" value="${comment.id}">
          <input type="text" name="reason" maxlength="200" value="" placeholder="Reason" aria-label="Removal reason">
          <label class="admin-confirm-inline"><input type="checkbox" name="confirm" value="1"> Confirm</label>
          <input type="submit" class="admin-small-button admin-button-danger" value="Remove">
        </form>`;
    return `<tr>
            <td>${comment.id}</td>
            <td class="admin-comment-cell">${escapeHtml(truncate(comment.body, 160))}</td>
            <td><a href="/admin/users/${comment.user_id}">${escapeHtml(comment.username)}</a></td>
            <td><a href="/admin/videos/${comment.video_id}">${escapeHtml(truncate(comment.video_title, 36))}</a></td>
            <td>${escapeHtml(formatDateLabel(comment.created_at))}</td>
            <td>${removed ? '<span class="admin-status-suspended">Removed</span>' : "Visible"}</td>
            <td class="admin-actions-cell">${actionForm}</td>
          </tr>`;
  });

  const filterOptions = [["all", "All comments"], ["visible", "Visible"], ["removed", "Removed"]].map(function (item) {
    return `<option value="${item[0]}"${filter === item[0] ? " selected" : ""}>${item[1]}</option>`;
  }).join("");

  const content = `    <div class="admin-panel">
      <div class="admin-panel-heading">Comment Management</div>
      <form class="admin-search-form" method="get" action="/admin/comments">
        <label for="admin-comment-search">Search comments by text, author or video:</label>
        <input id="admin-comment-search" type="text" name="q" value="${escapeHtml(data.q || "")}" maxlength="100">
        <select name="filter" aria-label="Status filter">${filterOptions}</select>
        <input type="submit" class="admin-button" value="Search">
        ${data.q || filter !== "all" ? '<a class="admin-clear-link" href="/admin/comments">Clear</a>' : ""}
      </form>
      <p class="admin-count-line">${data.total} ${data.total === 1 ? "comment" : "comments"} found. Removed comments are hidden from videos and the What's New feed.</p>
      <table class="admin-table" cellpadding="0" cellspacing="0">
        <thead><tr><th>ID</th><th>Comment</th><th>Author</th><th>Video</th><th>Posted</th><th>Status</th><th>Actions</th></tr></thead>
        <tbody>${rows.length ? rows.join("\n") : emptyRow(7, "No comments matched those filters.")}</tbody>
      </table>
    </div>`;

  return renderAdminShell({ title: "Comment Management", heading: "Comment Management", activeTab: "comments", user: opts.user, csrfToken: opts.csrfToken, content, message: opts.message });
}

/* ---------- homepage management ---------- */

function datetimeLocalValue(value) {
  if (!value) {
    return "";
  }

  const text = String(value).trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/.exec(text);
  return match ? `${match[1]}-${match[2]}-${match[3]}T${match[4]}:${match[5]}` : "";
}

export function renderAdminHomepagePage(data, options) {
  const opts = options || {};
  const settings = data.settings || {};
  const edit = data.editAnnouncement || null;
  const editValue = function (key, fallback) {
    if (edit && edit[key] !== undefined && edit[key] !== null) {
      return edit[key];
    }
    return fallback;
  };

  const featuredVideoRows = (data.featuredVideos || []).map(function (video) {
    return `<tr><td><a href="/admin/videos/${video.id}">${escapeHtml(truncate(video.title, 50))}</a></td><td>${escapeHtml(video.username)}</td><td>${escapeHtml(formatDateLabel(video.upload_date))}</td>
      <td><form class="admin-inline-action" method="post" action="/admin/homepage">${csrfField(opts.csrfToken)}<input type="hidden" name="action" value="unfeature_video"><input type="hidden" name="video_id" value="${video.id}"><input type="submit" class="admin-small-button" value="Unfeature"></form></td></tr>`;
  });
  const featureVideoOptions = (data.featureableVideos || []).map(function (video) {
    return `<option value="${video.id}">${escapeHtml(truncate(video.title, 50))} &mdash; ${escapeHtml(video.username)}</option>`;
  }).join("");

  const featuredChannelRows = (data.featuredChannels || []).map(function (channel) {
    return `<tr><td><a href="/admin/users/${channel.id}">${escapeHtml(channel.username)}</a></td><td>${formatCount(channel.subscriber_count)} subscribers</td><td>${escapeHtml(formatDateLabel(channel.created_at))}</td>
      <td><form class="admin-inline-action" method="post" action="/admin/homepage">${csrfField(opts.csrfToken)}<input type="hidden" name="action" value="unfeature_channel"><input type="hidden" name="user_id" value="${channel.id}"><input type="submit" class="admin-small-button" value="Unfeature"></form></td></tr>`;
  });
  const featureChannelOptions = (data.featureableChannels || []).map(function (channel) {
    return `<option value="${channel.id}">${escapeHtml(channel.username)}</option>`;
  }).join("");

  const userOptions = (data.users || []).map(function (user) {
    return `<option value="${user.id}"${String(settings.featured_user_id || "") === String(user.id) ? " selected" : ""}>${escapeHtml(user.username)} (${escapeHtml(roleLabel(user.role))})</option>`;
  }).join("");

  const announcementRows = (data.announcements || []).map(function (item) {
    const published = Boolean(item.is_published);
    return `<tr>
      <td>${item.id}</td>
      <td><b>${escapeHtml(item.title)}</b><br><span class="smgrayText">${escapeHtml(truncate(item.body, 120))}</span></td>
      <td>${item.kind === "welcome" ? "Welcome message" : "What's New"}</td>
      <td>${escapeHtml(formatDateTime(item.published_at))}</td>
      <td class="${published ? "admin-status-active" : "admin-status-suspended"}">${published ? "Published" : "Draft"}</td>
      <td class="admin-actions-cell">
        <a href="/admin/homepage?edit=${item.id}#announcement-form">Edit</a>
        <form class="admin-inline-action" method="post" action="/admin/homepage">${csrfField(opts.csrfToken)}<input type="hidden" name="action" value="toggle_announcement"><input type="hidden" name="announcement_id" value="${item.id}"><input type="submit" class="admin-small-button" value="${published ? "Unpublish" : "Publish"}"></form>
        <form class="admin-inline-action" method="post" action="/admin/homepage">${csrfField(opts.csrfToken)}<input type="hidden" name="action" value="delete_announcement"><input type="hidden" name="announcement_id" value="${item.id}"><label class="admin-confirm-inline"><input type="checkbox" name="confirm" value="1"> Confirm</label><input type="submit" class="admin-small-button admin-button-danger" value="Delete"></form>
      </td>
    </tr>`;
  });

  const publishedAtValue = edit ? datetimeLocalValue(edit.published_at) : new Date().toISOString().slice(0, 16);
  const kindValue = editValue("kind", "announcement");
  const publishedChecked = edit ? Boolean(edit.is_published) : true;

  const content = `    <div class="admin-panel">
      <div class="admin-panel-heading">Featured Videos</div>
      <p class="admin-note-line">Featured videos appear at the top of the homepage Featured Videos list with a real link to the video.</p>
      ${simpleTable(["Video", "Uploader", "Upload Date", "Action"], featuredVideoRows, "No videos are currently featured.")}
      <form class="admin-inline-form" method="post" action="/admin/homepage">
        ${csrfField(opts.csrfToken)}
        <input type="hidden" name="action" value="feature_video">
        <label for="feature-video-select">Feature a video:</label>
        <select id="feature-video-select" name="video_id"${featureVideoOptions ? "" : " disabled"}>${featureVideoOptions || '<option value="">No active videos available</option>'}</select>
        <input type="submit" class="admin-button" value="Feature Video"${featureVideoOptions ? "" : " disabled"}>
      </form>
    </div>

    <div class="admin-panel">
      <div class="admin-panel-heading">Featured Channel</div>
      <p class="admin-note-line">Featured channels are marked in the database and can be highlighted on the homepage.</p>
      ${simpleTable(["Channel", "Subscribers", "Joined", "Action"], featuredChannelRows, "No channels are currently featured.")}
      <form class="admin-inline-form" method="post" action="/admin/homepage">
        ${csrfField(opts.csrfToken)}
        <input type="hidden" name="action" value="feature_channel">
        <label for="feature-channel-select">Feature a channel:</label>
        <select id="feature-channel-select" name="user_id"${featureChannelOptions ? "" : " disabled"}>${featureChannelOptions || '<option value="">No channels available</option>'}</select>
        <input type="submit" class="admin-button" value="Feature Channel"${featureChannelOptions ? "" : " disabled"}>
      </form>
    </div>

    <div class="admin-panel">
      <div class="admin-panel-heading">Featured User, Important Notice &amp; Welcome Message</div>
      <form class="admin-form" method="post" action="/admin/homepage">
        ${csrfField(opts.csrfToken)}
        <input type="hidden" name="action" value="save_homepage_settings">
        <table class="admin-form-table" cellpadding="0" cellspacing="0">
          <tr><th><label for="featured-user-select">Featured User (homepage sidebar):</label></th><td><select id="featured-user-select" name="featured_user_id"><option value="">None</option>${userOptions}</select></td></tr>
          <tr><th><label for="homepage-notice">Important Notice (shown at top of homepage):</label></th><td><textarea id="homepage-notice" name="homepage_notice" rows="2" cols="55" maxlength="300">${escapeHtml(settings.homepage_notice || "")}</textarea><div class="admin-help">Leave blank to hide. Shown to every homepage visitor.</div></td></tr>
          <tr><th><label for="welcome-message">BlockTube Welcome Message:</label></th><td><textarea id="welcome-message" name="welcome_message" rows="3" cols="55" maxlength="500">${escapeHtml(settings.welcome_message || "")}</textarea><div class="admin-help">A special message published to all BlockTube users on the homepage.</div></td></tr>
          <tr><th>Publish welcome message:</th><td><label><input type="checkbox" name="welcome_enabled" value="1"${settings.welcome_enabled === "1" ? " checked" : ""}> Show the welcome message on the homepage</label></td></tr>
          <tr><th></th><td><input type="submit" class="admin-button" value="Save Homepage Settings"></td></tr>
        </table>
      </form>
    </div>

    <div class="admin-panel" id="announcement-form">
      <div class="admin-panel-heading">${edit ? "Edit Announcement #" + edit.id : "Create Announcement"}</div>
      <p class="admin-note-line">Published announcements with a publication date in the past appear in the homepage <b>What's New</b> box. Drafts and future-dated announcements stay hidden until published.</p>
      <form class="admin-form" method="post" action="/admin/homepage">
        ${csrfField(opts.csrfToken)}
        <input type="hidden" name="action" value="save_announcement">
        ${edit ? `<input type="hidden" name="announcement_id" value="${edit.id}">` : ""}
        <table class="admin-form-table" cellpadding="0" cellspacing="0">
          <tr><th><label for="announcement-title">Announcement Title:</label></th><td><input id="announcement-title" type="text" name="title" maxlength="200" value="${escapeHtml(editValue("title", ""))}"></td></tr>
          <tr><th><label for="announcement-body">Announcement Message:</label></th><td><textarea id="announcement-body" name="body" rows="4" cols="55" maxlength="3000">${escapeHtml(editValue("body", ""))}</textarea></td></tr>
          <tr><th><label for="announcement-link">Link URL (optional):</label></th><td><input id="announcement-link" type="text" name="link_url" maxlength="300" value="${escapeHtml(editValue("link_url", ""))}" placeholder="/account/profile or https://..."></td></tr>
          <tr><th><label for="announcement-kind">Section:</label></th><td><select id="announcement-kind" name="kind"><option value="announcement"${kindValue === "announcement" ? " selected" : ""}>What's New announcement</option><option value="welcome"${kindValue === "welcome" ? " selected" : ""}>Welcome message (not shown in What's New)</option></select></td></tr>
          <tr><th><label for="announcement-date">Publication Date (UTC):</label></th><td><input id="announcement-date" type="datetime-local" name="published_at" value="${escapeHtml(publishedAtValue)}"> <span class="admin-help">Shown in What's New once this time has passed.</span></td></tr>
          <tr><th>Publish:</th><td><label><input type="checkbox" name="is_published" value="1"${publishedChecked ? " checked" : ""}> Published (untick to save as draft)</label></td></tr>
          <tr><th></th><td><input type="submit" class="admin-button" value="${edit ? "Save Announcement" : "Create Announcement"}">${edit ? ' <a class="admin-clear-link" href="/admin/homepage">Cancel edit</a>' : ""}</td></tr>
        </table>
      </form>
    </div>

    <div class="admin-panel">
      <div class="admin-panel-heading">Website Announcements (${(data.announcements || []).length})</div>
      <table class="admin-table" cellpadding="0" cellspacing="0">
        <thead><tr><th>ID</th><th>Announcement</th><th>Section</th><th>Publication Date</th><th>Status</th><th>Actions</th></tr></thead>
        <tbody>${announcementRows.length ? announcementRows.join("\n") : emptyRow(6, "No announcements have been created yet.")}</tbody>
      </table>
    </div>`;

  return renderAdminShell({ title: "Homepage Management", heading: "Homepage Management", activeTab: "homepage", user: opts.user, csrfToken: opts.csrfToken, content, message: opts.message });
}

/* ---------- administrator management ---------- */

export function renderAdminAdminsPage(data, options) {
  const opts = options || {};
  const isOwner = Boolean(data.isOwner);
  const adminRows = (data.admins || []).map(function (row) {
    const action = isOwner && row.role === "admin"
      ? `<form class="admin-inline-action" method="post" action="/admin/admins">${csrfField(opts.csrfToken)}<input type="hidden" name="action" value="demote_admin"><input type="hidden" name="user_id" value="${row.id}"><label class="admin-confirm-inline"><input type="checkbox" name="confirm" value="1"> Confirm</label><input type="submit" class="admin-small-button admin-button-danger" value="Remove Admin"></form>`
      : "&mdash;";
    return `<tr><td>${row.id}</td><td><a href="/admin/users/${row.id}"><b>${escapeHtml(row.username)}</b></a></td><td>${escapeHtml(roleLabel(row.role))}</td><td>${escapeHtml(formatDateTime(row.role_changed_at || row.created_at))}</td><td>${escapeHtml(formatDateTime(row.last_sign_in_at))}</td><td class="admin-actions-cell">${action}</td></tr>`;
  });

  const candidates = (data.users || []).map(function (user) {
    return `<option value="${user.id}">${escapeHtml(user.username)}</option>`;
  }).join("");

  const promotePanel = isOwner
    ? `      <form class="admin-inline-form" method="post" action="/admin/admins">
        ${csrfField(opts.csrfToken)}
        <input type="hidden" name="action" value="promote_admin">
        <label for="promote-user-select">Promote a user to Administrator:</label>
        <select id="promote-user-select" name="user_id"${candidates ? "" : " disabled"}>${candidates || '<option value="">No eligible users</option>'}</select>
        <input type="submit" class="admin-button" value="Promote to Administrator"${candidates ? "" : " disabled"}>
      </form>`
    : `      <p class="admin-note-line">Only the Owner can grant or revoke administrator privileges.</p>`;

  const activityRows = (data.activity || []).map(function (row) {
    return `<tr><td>${escapeHtml(formatDateTime(row.created_at))}</td><td>${escapeHtml(row.actor_username)}</td><td>${escapeHtml(row.summary || row.action)}</td><td>${escapeHtml(row.target_type ? row.target_type + (row.target_id ? " #" + row.target_id : "") : "")}</td></tr>`;
  });

  const content = `    <div class="admin-panel">
      <div class="admin-panel-heading">Current Administrators</div>
      <p class="admin-note-line">The Owner has full access and can manage administrators. Administrators can moderate users, videos, comments and reports, but cannot change roles or modify the Owner.</p>
      ${simpleTable(["User ID", "Username", "Role", "Added / Role Changed", "Last Sign In", "Action"], adminRows, "No administrators found.")}
${promotePanel}
    </div>

    <div class="admin-panel">
      <div class="admin-panel-heading">Administrator Activity</div>
      ${simpleTable(["Date", "Administrator", "Action", "Target"], activityRows, "No administrator activity recorded yet.")}
    </div>`;

  return renderAdminShell({ title: "Administrator Management", heading: "Administrator Management", activeTab: "admins", user: opts.user, csrfToken: opts.csrfToken, content, message: opts.message });
}

/* ---------- website settings ---------- */

export function renderAdminSettingsPage(data, options) {
  const opts = options || {};
  const values = data.values || data.settings || {};
  const errors = data.errors || {};
  const checked = function (key) {
    return values[key] === "1" || values[key] === true ? " checked" : "";
  };

  const content = `    <div class="admin-panel">
      <div class="admin-panel-heading">Website Settings</div>
      <p class="admin-note-line">These settings are stored in the BlockTube database. Server configuration and credentials are never shown here.</p>
      <form class="admin-form" method="post" action="/admin/settings">
        ${csrfField(opts.csrfToken)}
        <input type="hidden" name="action" value="save_settings">
        <div class="admin-section-heading">Site Information</div>
        <table class="admin-form-table" cellpadding="0" cellspacing="0">
          <tr><th><label for="setting-site-name">Website Name:</label></th><td><input id="setting-site-name" type="text" name="website_name" maxlength="60" value="${escapeHtml(values.website_name || "")}">${renderFieldError(errors, "website_name")}</td></tr>
          <tr><th><label for="setting-site-desc">Website Description:</label></th><td><textarea id="setting-site-desc" name="website_description" rows="2" cols="55" maxlength="300">${escapeHtml(values.website_description || "")}</textarea>${renderFieldError(errors, "website_description")}</td></tr>
        </table>
        <div class="admin-section-heading">Access &amp; Registration</div>
        <table class="admin-form-table" cellpadding="0" cellspacing="0">
          <tr><th>Registration:</th><td><label><input type="checkbox" name="registration_enabled" value="1"${checked("registration_enabled")}> Allow new users to register accounts</label></td></tr>
          <tr><th><label for="setting-permissions">Default User Permissions:</label></th><td><select id="setting-permissions" name="default_user_permissions"><option value="standard"${values.default_user_permissions === "standard" ? " selected" : ""}>Standard (browse, upload and comment when available)</option><option value="read_only"${values.default_user_permissions === "read_only" ? " selected" : ""}>Read-only (browse only)</option></select>${renderFieldError(errors, "default_user_permissions")}</td></tr>
        </table>
        <div class="admin-section-heading">Maintenance Mode</div>
        <table class="admin-form-table" cellpadding="0" cellspacing="0">
          <tr><th>Maintenance Mode:</th><td><label><input type="checkbox" name="maintenance_mode" value="1"${checked("maintenance_mode")}> Put BlockTube into maintenance mode</label><div class="admin-help">Visitors see the maintenance message; administrators and the Owner can still sign in and use the site.</div></td></tr>
          <tr><th><label for="setting-maint-msg">Maintenance Message:</label></th><td><textarea id="setting-maint-msg" name="maintenance_message" rows="3" cols="55" maxlength="500">${escapeHtml(values.maintenance_message || "")}</textarea>${renderFieldError(errors, "maintenance_message")}</td></tr>
        </table>
        <div class="admin-section-heading">Homepage Messages</div>
        <table class="admin-form-table" cellpadding="0" cellspacing="0">
          <tr><th><label for="setting-homepage-notice">Homepage Notice:</label></th><td><textarea id="setting-homepage-notice" name="homepage_notice" rows="2" cols="55" maxlength="300">${escapeHtml(values.homepage_notice || "")}</textarea>${renderFieldError(errors, "homepage_notice")}</td></tr>
          <tr><th><label for="setting-welcome">Welcome Message:</label></th><td><textarea id="setting-welcome" name="welcome_message" rows="3" cols="55" maxlength="500">${escapeHtml(values.welcome_message || "")}</textarea>${renderFieldError(errors, "welcome_message")}</td></tr>
          <tr><th>Publish Welcome:</th><td><label><input type="checkbox" name="welcome_enabled" value="1"${checked("welcome_enabled")}> Show the welcome message on the homepage</label></td></tr>
        </table>
        <div class="admin-section-heading">Uploads &amp; Featured User</div>
        <table class="admin-form-table" cellpadding="0" cellspacing="0">
          <tr><th><label for="setting-max-upload">Maximum Upload File Size (MB):</label></th><td><input id="setting-max-upload" type="text" name="max_upload_mb" maxlength="4" value="${escapeHtml(values.max_upload_mb || "")}">${renderFieldError(errors, "max_upload_mb")}</td></tr>
          <tr><th><label for="setting-formats">Allowed Upload Formats:</label></th><td><input id="setting-formats" type="text" name="allowed_upload_formats" maxlength="120" value="${escapeHtml(values.allowed_upload_formats || "")}">${renderFieldError(errors, "allowed_upload_formats")}<div class="admin-help">Comma-separated file extensions, for example: mp4, webm, mov, avi.</div></td></tr>
          <tr><th><label for="setting-featured-user">Featured User ID:</label></th><td><input id="setting-featured-user" type="text" name="featured_user_id" maxlength="18" value="${escapeHtml(values.featured_user_id || "")}">${renderFieldError(errors, "featured_user_id")}<div class="admin-help">Optional. Choose a featured user visually on the <a href="/admin/homepage">Homepage Management</a> page.</div></td></tr>
          <tr><th></th><td><input type="submit" class="admin-button" value="Save Settings"></td></tr>
        </table>
      </form>
    </div>`;

  return renderAdminShell({ title: "Website Settings", heading: "Website Settings", activeTab: "settings", user: opts.user, csrfToken: opts.csrfToken, content, message: opts.message });
}

/* ---------- reports & moderation ---------- */

function reportTargetCell(report) {
  if (report.target_type === "video") {
    const label = report.target_title
      ? `<a href="/admin/videos/${report.target_id}">${escapeHtml(report.target_title)}</a>`
      : `Video #${report.target_id} (deleted)`;
    return label + (report.target_username ? `<br><span class="smgrayText">by ${escapeHtml(report.target_username)}</span>` : "");
  }

  if (report.target_type === "comment") {
    const label = report.target_comment
      ? `"${escapeHtml(truncate(report.target_comment, 80))}"`
      : `Comment #${report.target_id} (deleted)`;
    const video = report.target_video_id
      ? `<br><span class="smgrayText">on <a href="/admin/videos/${report.target_video_id}">${escapeHtml(truncate(report.target_video_title || "video", 40))}</a></span>`
      : "";
    return label + video + (report.target_username ? `<br><span class="smgrayText">by ${escapeHtml(report.target_username)}</span>` : "");
  }

  const label = report.target_username
    ? `<a href="/admin/users/${report.target_id}">${escapeHtml(report.target_username)}</a>`
    : `User #${report.target_id} (deleted)`;
  return label;
}

export function renderAdminReportsPage(data, options) {
  const opts = options || {};
  const filter = data.filter || "open";
  const rows = (data.reports || []).map(function (report) {
    let actions = "";
    if (report.status === "open") {
      actions = `<form class="admin-inline-action" method="post" action="/admin/reports">${csrfField(opts.csrfToken)}<input type="hidden" name="action" value="resolve_report"><input type="hidden" name="report_id" value="${report.id}"><input type="text" name="note" maxlength="200" placeholder="Resolution note" aria-label="Resolution note"><input type="submit" class="admin-small-button" value="Resolve"></form>
        <form class="admin-inline-action" method="post" action="/admin/reports">${csrfField(opts.csrfToken)}<input type="hidden" name="action" value="dismiss_report"><input type="hidden" name="report_id" value="${report.id}"><input type="submit" class="admin-small-button" value="Dismiss"></form>`;
      if (report.target_type === "video" && report.target_exists) {
        actions += `<form class="admin-inline-action" method="post" action="/admin/reports">${csrfField(opts.csrfToken)}<input type="hidden" name="action" value="report_remove_content"><input type="hidden" name="report_id" value="${report.id}"><label class="admin-confirm-inline"><input type="checkbox" name="confirm" value="1"> Confirm</label><input type="submit" class="admin-small-button admin-button-danger" value="Remove Video &amp; Resolve"></form>`;
      } else if (report.target_type === "comment" && report.target_exists) {
        actions += `<form class="admin-inline-action" method="post" action="/admin/reports">${csrfField(opts.csrfToken)}<input type="hidden" name="action" value="report_remove_content"><input type="hidden" name="report_id" value="${report.id}"><label class="admin-confirm-inline"><input type="checkbox" name="confirm" value="1"> Confirm</label><input type="submit" class="admin-small-button admin-button-danger" value="Remove Comment &amp; Resolve"></form>`;
      } else if (report.target_type === "user" && report.target_exists && !report.target_protected) {
        actions += `<form class="admin-inline-action" method="post" action="/admin/reports">${csrfField(opts.csrfToken)}<input type="hidden" name="action" value="report_suspend_user"><input type="hidden" name="report_id" value="${report.id}"><label class="admin-confirm-inline"><input type="checkbox" name="confirm" value="1"> Confirm</label><input type="submit" class="admin-small-button admin-button-danger" value="Suspend User &amp; Resolve"></form>`;
      }
    } else {
      actions = `<span class="smgrayText">${escapeHtml(formatDateTime(report.resolved_at))}${report.resolved_by_username ? " by " + escapeHtml(report.resolved_by_username) : ""}${report.resolution_note ? "<br>" + escapeHtml(report.resolution_note) : ""}</span>`;
    }
    return `<tr>
      <td>${report.id}</td>
      <td>${report.target_type === "user" ? "Account" : report.target_type === "video" ? "Video" : "Comment"}</td>
      <td>${reportTargetCell(report)}</td>
      <td>${escapeHtml(report.reason)}${report.details ? '<br><span class="smgrayText">' + escapeHtml(truncate(report.details, 140)) + "</span>" : ""}</td>
      <td>${escapeHtml(report.reporter_username || "Guest")}</td>
      <td>${escapeHtml(formatDateTime(report.created_at))}</td>
      <td>${report.status === "open" ? '<span class="admin-status-suspended">Open</span>' : report.status === "resolved" ? "Resolved" : "Dismissed"}</td>
      <td class="admin-actions-cell">${actions}</td>
    </tr>`;
  });

  const filters = [["open", "Open"], ["resolved", "Resolved"], ["dismissed", "Dismissed"], ["all", "All reports"]].map(function (item) {
    return `<a class="admin-filter-tab${filter === item[0] ? " selected" : ""}" href="/admin/reports?filter=${item[0]}">${item[1]}${data.counts && data.counts[item[0]] !== undefined ? " (" + data.counts[item[0]] + ")" : ""}</a>`;
  }).join(" ");

  const content = `    <div class="admin-panel">
      <div class="admin-panel-heading">Reports &amp; Moderation</div>
      <div class="admin-filter-tabs">${filters}</div>
      <table class="admin-table" cellpadding="0" cellspacing="0">
        <thead><tr><th>ID</th><th>Type</th><th>Reported Content</th><th>Reason</th><th>Reported By</th><th>Date</th><th>Status</th><th>Actions</th></tr></thead>
        <tbody>${rows.length ? rows.join("\n") : emptyRow(8, "No reports in this view.")}</tbody>
      </table>
    </div>`;

  return renderAdminShell({ title: "Reports & Moderation", heading: "Reports & Moderation", activeTab: "reports", user: opts.user, csrfToken: opts.csrfToken, content, message: opts.message });
}

/* ---------- activity log & notes ---------- */

export function renderAdminActivityPage(data, options) {
  const opts = options || {};
  const rows = (data.actions || []).map(function (row) {
    const target = row.target_type ? `${row.target_type}${row.target_id ? " #" + row.target_id : ""}` : "&mdash;";
    return `<tr><td>${row.id}</td><td>${escapeHtml(formatDateTime(row.created_at))}</td><td>${escapeHtml(row.actor_username)}</td><td>${escapeHtml(row.action)}</td><td>${escapeHtml(target)}</td><td>${escapeHtml(row.summary || "")}</td></tr>`;
  });

  const content = `    <div class="admin-panel">
      <div class="admin-panel-heading">Administrative Activity Log</div>
      <p class="admin-note-line">Every administrative action is recorded with who performed it, what happened, which account or content was affected, and when (UTC).</p>
      <table class="admin-table" cellpadding="0" cellspacing="0">
        <thead><tr><th>ID</th><th>Date &amp; Time</th><th>Administrator</th><th>Action</th><th>Target</th><th>Details</th></tr></thead>
        <tbody>${rows.length ? rows.join("\n") : emptyRow(6, "No administrative actions have been recorded yet.")}</tbody>
      </table>
    </div>`;

  return renderAdminShell({ title: "Activity Log", heading: "Administrative Activity Log", activeTab: "activity", user: opts.user, csrfToken: opts.csrfToken, content, message: opts.message });
}

export function renderAdminNotesPage(data, options) {
  const opts = options || {};
  const rows = (data.notes || []).map(function (note) {
    return `<tr>
      <td>${note.id}</td>
      <td><div class="admin-note-body">${textWithBreaks(note.body)}</div></td>
      <td>${escapeHtml(note.author_username || "Administrator")}</td>
      <td>${escapeHtml(formatDateTime(note.created_at))}</td>
      <td class="admin-actions-cell"><form class="admin-inline-action" method="post" action="/admin/notes">${csrfField(opts.csrfToken)}<input type="hidden" name="action" value="delete_note"><input type="hidden" name="note_id" value="${note.id}"><label class="admin-confirm-inline"><input type="checkbox" name="confirm" value="1"> Confirm</label><input type="submit" class="admin-small-button admin-button-danger" value="Delete"></form></td>
    </tr>`;
  });

  const content = `    <div class="admin-panel">
      <div class="admin-panel-heading">Admin Notes</div>
      <p class="admin-note-line">Private notes for BlockTube administrators. Ordinary users cannot see this page.</p>
      <form class="admin-form" method="post" action="/admin/notes">
        ${csrfField(opts.csrfToken)}
        <input type="hidden" name="action" value="add_note">
        <label for="admin-note-body"><b>New note:</b></label><br>
        <textarea id="admin-note-body" name="body" rows="4" cols="80" maxlength="2000"></textarea><br>
        <input type="submit" class="admin-button" value="Save Note">
      </form>
    </div>
    <div class="admin-panel">
      <div class="admin-panel-heading">Saved Notes (${(data.notes || []).length})</div>
      <table class="admin-table" cellpadding="0" cellspacing="0">
        <thead><tr><th>ID</th><th>Note</th><th>Author</th><th>Date</th><th>Action</th></tr></thead>
        <tbody>${rows.length ? rows.join("\n") : emptyRow(5, "No admin notes yet.")}</tbody>
      </table>
    </div>`;

  return renderAdminShell({ title: "Admin Notes", heading: "Admin Notes", activeTab: "notes", user: opts.user, csrfToken: opts.csrfToken, content, message: opts.message });
}

/* ---------- password ---------- */

export function renderAdminPasswordPage(data, options) {
  const opts = options || {};
  const errors = data.errors || {};
  const forced = Boolean(opts.user.mustChangePassword);
  const notice = forced
    ? `<div class="admin-warning-box" role="alert"><b>Password change required.</b> This account is still using its initial development password. Choose a new password before using the Admin Panel.</div>`
    : "";

  const content = `${notice}    <div class="admin-panel">
      <div class="admin-panel-heading">Change Password</div>
      <form class="admin-form" method="post" action="/admin/password">
        ${csrfField(opts.csrfToken)}
        <input type="hidden" name="action" value="change_password">
        <table class="admin-form-table" cellpadding="0" cellspacing="0">
          <tr><th><label for="current-password">Current Password:</label></th><td><input id="current-password" type="password" name="current_password" autocomplete="current-password">${renderFieldError(errors, "current_password")}</td></tr>
          <tr><th><label for="new-password">New Password:</label></th><td><input id="new-password" type="password" name="new_password" autocomplete="new-password">${renderFieldError(errors, "new_password")}<div class="admin-help">At least 8 characters, including one letter and one number.</div></td></tr>
          <tr><th><label for="confirm-password">Confirm New Password:</label></th><td><input id="confirm-password" type="password" name="confirm_password" autocomplete="new-password">${renderFieldError(errors, "confirm_password")}</td></tr>
          <tr><th></th><td><input type="submit" class="admin-button" value="Change Password"></td></tr>
        </table>
      </form>
    </div>`;

  return renderAdminShell({ title: "Change Password", heading: "Change Administrator Password", activeTab: "", user: opts.user, csrfToken: opts.csrfToken, content, message: opts.message });
}

/* ---------- maintenance & report pages ---------- */

export function renderMaintenancePage(options) {
  const opts = options || {};
  const settings = opts.settings || {};
  const siteName = settings.website_name || "BlockTube";
  const message = settings.maintenance_message || "BlockTube is down for scheduled maintenance. Please check back again soon.";

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=1000">
  <title>${escapeHtml(siteName)} - Maintenance</title>
  <link rel="icon" href="/assets/favicon.ico" type="image/x-icon">
  <link rel="shortcut icon" href="/assets/favicon.ico" type="image/x-icon">
  <link rel="stylesheet" href="/styles.css">
  <link rel="stylesheet" href="/account.css">
</head>
<body class="en_US is-english account-page">
<div id="baseDiv">
  <a id="home" name="home"></a>
${renderMasthead({ user: opts.user || null, csrfToken: opts.csrfToken || "" })}
${renderNotice()}
  <div id="account-page">
    <div id="account-main">
      <div class="account-section-header">
        <h1>${escapeHtml(siteName)} Is Down for Maintenance</h1>
      </div>
      <div class="account-panel account-message-panel">
        <p>${textWithBreaks(message)}</p>
        <p class="account-message-links"><a href="/login">Administrator Log In</a> | <a href="/">Try again</a></p>
      </div>
    </div>
  </div>
  <div class="clear"></div>
${renderFooter(opts.user || null)}
  <div id="copyright">&copy; 2026 BlockTube</div>
</div>
<script src="/app.js"></script>
</body>
</html>`;
}

export function renderReportPage(options) {
  const opts = options || {};
  const type = opts.type;
  const typeLabel = type === "video" ? "Video" : type === "comment" ? "Comment" : "User Account";
  const target = opts.target || {};
  const values = opts.values || {};
  const reasons = [
    ["spam", "Spam or misleading"],
    ["inappropriate", "Inappropriate content"],
    ["harassment", "Harassment or bullying"],
    ["impersonation", "Impersonation"],
    ["other", "Other"]
  ];
  const selectedReason = values.reason || "spam";
  const reasonOptions = reasons.map(function (item) {
    return `<option value="${item[0]}"${selectedReason === item[0] ? " selected" : ""}>${item[1]}</option>`;
  }).join("");

  let body;
  if (opts.submitted) {
    body = `      <div class="account-panel account-message-panel">
        <p><b>Thank you. Your report has been sent to the BlockTube administrators.</b></p>
        <p>Reports are reviewed as quickly as possible. You do not need to submit the same report again.</p>
        <p class="account-message-links"><a href="/">Return to the BlockTube homepage</a></p>
      </div>`;
  } else {
    body = `      <div class="account-panel">
        ${opts.error ? `<div class="account-error-box" role="alert">${escapeHtml(opts.error)}</div>` : ""}
        <p><b>Reported ${escapeHtml(typeLabel)}:</b> ${escapeHtml(target.title || "")}${target.subtitle ? '<br><span class="smgrayText">' + escapeHtml(target.subtitle) + "</span>" : ""}</p>
        <form method="post" action="/report">
          <input type="hidden" name="csrf_token" value="${escapeHtml(opts.csrfToken || "")}">
          <input type="hidden" name="type" value="${escapeHtml(type)}">
          <input type="hidden" name="target_id" value="${escapeHtml(String(opts.targetId || ""))}">
          <table class="account-form-table" cellpadding="0" cellspacing="0">
            <tr><th><label for="report-reason">Reason:</label></th><td><select id="report-reason" name="reason">${reasonOptions}</select></td></tr>
            <tr><th><label for="report-details">Details (optional):</label></th><td><textarea id="report-details" name="details" rows="4" cols="50" maxlength="1000">${escapeHtml(values.details || "")}</textarea></td></tr>
            <tr><th></th><td><input type="submit" class="account-submit" value="Submit Report"></td></tr>
          </table>
        </form>
      </div>`;
  }

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=1000">
  <title>BlockTube - Report ${escapeHtml(typeLabel)}</title>
  <link rel="icon" href="/assets/favicon.ico" type="image/x-icon">
  <link rel="shortcut icon" href="/assets/favicon.ico" type="image/x-icon">
  <link rel="stylesheet" href="/styles.css">
  <link rel="stylesheet" href="/account.css">
</head>
<body class="en_US is-english account-page">
<div id="baseDiv">
  <a id="home" name="home"></a>
${renderMasthead({ user: opts.user || null, csrfToken: opts.csrfToken || "" })}
${renderNotice()}
  <div id="account-page">
    <div id="account-main">
      <div class="account-section-header">
        <h1>Report a ${escapeHtml(typeLabel)}</h1>
      </div>
${body}
    </div>
  </div>
  <div class="clear"></div>
${renderFooter(opts.user || null)}
  <div id="copyright">&copy; 2026 BlockTube</div>
</div>
<script src="/app.js"></script>
</body>
</html>`;
}

