import { ensureDatabase } from "./db.js";

export const CHANNEL_TABS = [
  { id: "videos", label: "Videos", route: "" },
  { id: "playlists", label: "Playlists", route: "playlists" },
  { id: "channels", label: "Channels", route: "channels" },
  { id: "groups", label: "Groups", route: "groups" },
  { id: "about", label: "About", route: "about" }
];

export const DEFAULT_MODULE_ORDER = ["about", "statistics", "personal"];
const USERNAME_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;

export function isValidUsername(value) {
  return typeof value === "string" && USERNAME_PATTERN.test(value);
}

export function resolveChannelTab(segment) {
  if (segment === undefined || segment === "") {
    return "videos";
  }

  const normalized = String(segment).toLowerCase();
  const tab = CHANNEL_TABS.find(function (item) {
    return item.route === normalized || item.id === normalized;
  });

  return tab ? tab.id : null;
}

function parseModuleOrder(value) {
  try {
    const parsed = JSON.parse(value);
    const valid = Array.isArray(parsed)
      ? parsed.filter(function (item) {
          return DEFAULT_MODULE_ORDER.includes(item);
        })
      : [];

    return valid.length ? valid : DEFAULT_MODULE_ORDER.slice();
  } catch (_error) {
    return DEFAULT_MODULE_ORDER.slice();
  }
}

function formatDateLabel(value) {
  if (!value) {
    return "Not available";
  }

  const normalized = String(value).includes("T") ? String(value) : String(value).replace(" ", "T") + "Z";
  const date = new Date(normalized);

  if (Number.isNaN(date.getTime())) {
    return "Not available";
  }

  return new Intl.DateTimeFormat("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC"
  }).format(date);
}

/**
 * Load a user record and its channel data from D1. Each registered user is
 * itself the channel; videos are linked by the user's numeric id.
 */
export async function getChannelByUsername(env, username) {
  if (!isValidUsername(username)) {
    return null;
  }

  await ensureDatabase(env);
  const row = await env.DB.prepare(
    `SELECT id, username, display_name, profile_picture, channel_description,
            created_at, channel_views, subscriber_count, total_upload_views,
            background_color, background_image, header_color, text_color,
            link_color, border_color, module_order
       FROM users
      WHERE username = ? COLLATE NOCASE
      LIMIT 1`
  ).bind(username).first();

  if (!row) {
    return null;
  }

  const videoResult = await env.DB.prepare(
    `SELECT id, title, description, thumbnail, upload_date, views, rating
       FROM videos
      WHERE user_id = ?
      ORDER BY datetime(upload_date) DESC, id DESC`
  ).bind(row.id).all();

  const videos = (videoResult.results || []).map(function (video) {
    return {
      id: video.id,
      title: video.title,
      description: video.description || "description",
      thumbnail: video.thumbnail || "/assets/thumbnail.svg",
      uploadDateLabel: formatDateLabel(video.upload_date),
      views: Number(video.views) || 0,
      rating: Number(video.rating) || 0,
      uploaderUsername: row.username
    };
  });

  return {
    userId: row.id,
    username: row.username,
    displayName: row.display_name || row.username,
    profilePicture: row.profile_picture || "/assets/avatar-placeholder.svg",
    accountCreatedAt: row.created_at,
    joinDateLabel: formatDateLabel(row.created_at),
    description: row.channel_description || "No description available.",
    subscriberCount: Number(row.subscriber_count) || 0,
    channelViews: Number(row.channel_views) || 0,
    totalUploadViews: Number(row.total_upload_views) || 0,
    personalInfo: {
      gender: "Not available",
      age: "Not available",
      location: "Not available",
      website: "Not available",
      lastSignIn: "Not available",
      videosWatched: "Not available"
    },
    customization: {
      backgroundColor: row.background_color || "#ffffff",
      backgroundImage: row.background_image || null,
      headerColor: row.header_color || "#f2f2f2",
      textColor: row.text_color || "#000000",
      linkColor: row.link_color || "#03c",
      borderColor: row.border_color || "#cccccc",
      moduleOrder: parseModuleOrder(row.module_order)
    },
    videos,
    playlists: [],
    channels: [],
    groups: [],
    isPlaceholder: false
  };
}
