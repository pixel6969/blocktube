import { ensureDatabase } from "./db.js";
import {
  DEFAULT_MODULE_ORDER,
  formatProfileDate,
  normalizeHexColor,
  parseLayoutSettings
} from "./profile.js";

export { DEFAULT_MODULE_ORDER };

export const CHANNEL_TABS = [
  { id: "videos", label: "Videos", route: "" },
  { id: "playlists", label: "Playlists", route: "playlists" },
  { id: "channels", label: "Channels", route: "channels" },
  { id: "groups", label: "Groups", route: "groups" },
  { id: "about", label: "About", route: "about" }
];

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

function displayValue(value) {
  const text = typeof value === "string" ? value.trim() : "";
  return text || "Not available";
}

/**
 * Load a user record and its channel data from D1. Each registered user is
 * itself the channel; videos are linked by the user's numeric id. Only public
 * profile fields are selected here; email and password hashes never are.
 */
export async function getChannelByUsername(env, username) {
  if (!isValidUsername(username)) {
    return null;
  }

  await ensureDatabase(env);
  const row = await env.DB.prepare(
    `SELECT id, username, display_name, profile_picture, channel_description,
            created_at, last_sign_in_at, channel_views, subscriber_count,
            total_upload_views,
            background_color, background_image, header_color, text_color,
            link_color, border_color, module_order,
            location, website_url, about_me, interests, favorite_music,
            favorite_movies, favorite_books,
            channel_background_color, channel_background_image,
            channel_text_color, channel_link_color, channel_layout_settings
       FROM users
      WHERE username = ? COLLATE NOCASE
        AND account_status = 'active'
      LIMIT 1`
  ).bind(username).first();

  if (!row) {
    return null;
  }

  const videoResult = await env.DB.prepare(
    `SELECT id, title, description, thumbnail, upload_date, views, rating
       FROM videos
      WHERE user_id = ? AND status = 'active'
      ORDER BY datetime(upload_date) DESC, id DESC`
  ).bind(row.id).all();

  const videos = (videoResult.results || []).map(function (video) {
    return {
      id: video.id,
      title: video.title,
      description: video.description || "description",
      thumbnail: video.thumbnail || "/assets/thumbnail.svg",
      uploadDateLabel: formatProfileDate(video.upload_date),
      views: Number(video.views) || 0,
      rating: Number(video.rating) || 0,
      uploaderUsername: row.username
    };
  });

  const backgroundColor =
    normalizeHexColor(row.channel_background_color) ||
    normalizeHexColor(row.background_color) ||
    "#ffffff";
  const textColor =
    normalizeHexColor(row.channel_text_color) ||
    normalizeHexColor(row.text_color) ||
    "#000000";
  const linkColor =
    normalizeHexColor(row.channel_link_color) ||
    normalizeHexColor(row.link_color) ||
    "#0033cc";

  return {
    userId: row.id,
    username: row.username,
    displayName: row.display_name || row.username,
    profilePicture: row.profile_picture || "/assets/avatar-placeholder.svg",
    accountCreatedAt: row.created_at,
    joinDateLabel: formatProfileDate(row.created_at),
    description: row.channel_description || "No description available.",
    subscriberCount: Number(row.subscriber_count) || 0,
    channelViews: Number(row.channel_views) || 0,
    totalUploadViews: Number(row.total_upload_views) || 0,
    personalInfo: {
      location: displayValue(row.location),
      locationRaw: row.location || "",
      website: displayValue(row.website_url),
      websiteUrl: row.website_url || "",
      aboutMe: displayValue(row.about_me),
      aboutMeRaw: row.about_me || "",
      interests: displayValue(row.interests),
      interestsRaw: row.interests || "",
      favoriteMusic: displayValue(row.favorite_music),
      favoriteMusicRaw: row.favorite_music || "",
      favoriteMovies: displayValue(row.favorite_movies),
      favoriteMoviesRaw: row.favorite_movies || "",
      favoriteBooks: displayValue(row.favorite_books),
      favoriteBooksRaw: row.favorite_books || "",
      lastSignIn: formatProfileDate(row.last_sign_in_at)
    },
    customization: {
      backgroundColor,
      backgroundImage: row.channel_background_image || row.background_image || null,
      headerColor: normalizeHexColor(row.header_color) || "#f2f2f2",
      textColor,
      linkColor,
      borderColor: normalizeHexColor(row.border_color) || "#cccccc",
      moduleOrder: parseLayoutSettings(row.channel_layout_settings, row.module_order)
    },
    videos,
    playlists: [],
    channels: [],
    groups: [],
    isPlaceholder: false
  };
}
