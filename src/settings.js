import { ensureDatabase } from "./db.js";

/**
 * Persistent site-wide settings stored in the site_settings key/value table.
 * Missing rows fall back to these defaults, so the table never needs seeding.
 */
export const DEFAULT_SETTINGS = {
  website_name: "BlockTube",
  website_description: "Share your videos with friends, family, and the world",
  registration_enabled: "1",
  maintenance_mode: "0",
  maintenance_message:
    "BlockTube is down for scheduled maintenance. Please check back again soon.",
  homepage_notice: "",
  welcome_enabled: "0",
  welcome_message: "",
  featured_user_id: "",
  max_upload_mb: "100",
  allowed_upload_formats: "mp4, webm, mov, avi",
  default_user_permissions: "standard"
};

export const SETTING_KEYS = Object.keys(DEFAULT_SETTINGS);

export function settingEnabled(value) {
  return value === "1" || value === "true" || value === "on" || value === true;
}

export function allowedFormatsList(value) {
  return String(value || "")
    .split(",")
    .map(function (item) {
      return item.trim().toLowerCase().replace(/^\./, "");
    })
    .filter(function (item) {
      return /^[a-z0-9]{1,12}$/.test(item);
    });
}

export async function getSettings(env) {
  await ensureDatabase(env);
  const result = await env.DB.prepare("SELECT key, value FROM site_settings").all();
  const settings = Object.assign({}, DEFAULT_SETTINGS);

  (result.results || []).forEach(function (row) {
    if (Object.prototype.hasOwnProperty.call(DEFAULT_SETTINGS, row.key)) {
      settings[row.key] = row.value === null || row.value === undefined ? "" : String(row.value);
    }
  });

  return settings;
}

export async function saveSettings(env, changes) {
  const entries = Object.entries(changes || {}).filter(function (entry) {
    return Object.prototype.hasOwnProperty.call(DEFAULT_SETTINGS, entry[0]);
  });

  if (!entries.length) {
    return;
  }

  await env.DB.batch(entries.map(function (entry) {
    return env.DB.prepare(
      `INSERT INTO site_settings (key, value, updated_at)
       VALUES (?, ?, datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
    ).bind(entry[0], String(entry[1] === null || entry[1] === undefined ? "" : entry[1]));
  }));
}

export function validateSettingsInput(form) {
  const errors = {};
  const values = {};
  const websiteName = String(form.website_name || "").trim();
  const websiteDescription = String(form.website_description || "").trim();
  const maintenanceMessage = String(form.maintenance_message || "").trim();
  const homepageNotice = String(form.homepage_notice || "").trim();
  const welcomeMessage = String(form.welcome_message || "").trim();
  const maxUpload = String(form.max_upload_mb || "").trim();
  const formats = String(form.allowed_upload_formats || "").trim();
  const featuredUser = String(form.featured_user_id || "").trim();
  const permissions = String(form.default_user_permissions || "standard").trim();

  if (!websiteName) {
    errors.website_name = "Please enter a website name.";
  } else if (websiteName.length > 60) {
    errors.website_name = "Website name must be 60 characters or fewer.";
  }

  if (websiteDescription.length > 300) {
    errors.website_description = "Website description must be 300 characters or fewer.";
  }

  if (maintenanceMessage.length > 500) {
    errors.maintenance_message = "Maintenance message must be 500 characters or fewer.";
  }

  if (homepageNotice.length > 300) {
    errors.homepage_notice = "Homepage notice must be 300 characters or fewer.";
  }

  if (welcomeMessage.length > 500) {
    errors.welcome_message = "Welcome message must be 500 characters or fewer.";
  }

  const maxNumber = Number(maxUpload);
  if (!Number.isInteger(maxNumber) || maxNumber < 1 || maxNumber > 2048) {
    errors.max_upload_mb = "Maximum upload size must be a whole number between 1 and 2048 MB.";
  }

  const formatList = formats
    .split(",")
    .map(function (item) {
      return item.trim().toLowerCase().replace(/^\./, "");
    })
    .filter(Boolean);

  if (
    formatList.length === 0 ||
    formatList.length > 12 ||
    !formatList.every(function (item) {
      return /^[a-z0-9]{1,12}$/.test(item);
    })
  ) {
    errors.allowed_upload_formats = "Enter 1-12 comma-separated formats using letters and numbers (for example: mp4, webm, mov).";
  }

  if (!["standard", "read_only"].includes(permissions)) {
    errors.default_user_permissions = "Choose a valid default permission level.";
  }

  if (featuredUser && !/^\d{1,18}$/.test(featuredUser)) {
    errors.featured_user_id = "Choose a valid featured user.";
  }

  values.website_name = websiteName;
  values.website_description = websiteDescription;
  values.maintenance_message = maintenanceMessage;
  values.homepage_notice = homepageNotice;
  values.welcome_message = welcomeMessage;
  values.max_upload_mb = String(maxNumber);
  values.allowed_upload_formats = formatList.join(", ");
  values.default_user_permissions = permissions;
  values.featured_user_id = featuredUser;
  values.registration_enabled = form.registration_enabled === "1" ? "1" : "0";
  values.maintenance_mode = form.maintenance_mode === "1" ? "1" : "0";
  values.welcome_enabled = form.welcome_enabled === "1" ? "1" : "0";

  return { values, errors, valid: Object.keys(errors).length === 0 };
}
