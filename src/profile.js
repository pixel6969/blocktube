import { isValidRegistrationUsername, normalizeUsername } from "./auth.js";

export const PROFILE_TABS = [
  { id: "profile", label: "Profile" },
  { id: "personal", label: "Personal Information" },
  { id: "design", label: "Channel Design" }
];

export const PROFILE_MODULES = [
  { id: "about", label: "About Me" },
  { id: "statistics", label: "Channel Statistics" },
  { id: "personal", label: "Personal Information" }
];

export const DEFAULT_MODULE_ORDER = ["about", "statistics", "personal"];
export const DEFAULT_LAYOUT_SETTINGS = '{"module_order":["about","statistics","personal"]}';

export const COLOR_PALETTES = [
  { id: "classic", label: "Classic White", background: "#ffffff", text: "#000000", link: "#0033cc" },
  { id: "sky", label: "Sky Blue", background: "#dbeaf7", text: "#17324d", link: "#004d99" },
  { id: "mint", label: "Mint Green", background: "#e2f0d9", text: "#1f3d1f", link: "#006633" },
  { id: "sand", label: "Warm Sand", background: "#f7edd5", text: "#4d3b1f", link: "#a33b00" },
  { id: "rose", label: "Dusty Rose", background: "#f9e5ef", text: "#4d1f35", link: "#b30059" },
  { id: "slate", label: "Slate Gray", background: "#e9edf0", text: "#1f2933", link: "#335c81" },
  { id: "midnight", label: "Midnight Blue", background: "#1c2b3a", text: "#f2f2f2", link: "#99ccff" }
];

export const PROFILE_LIMITS = {
  displayName: 50,
  username: 20,
  description: 1000,
  location: 100,
  website: 254,
  aboutMe: 2000,
  interests: 500,
  favoriteMusic: 500,
  favoriteMovies: 500,
  favoriteBooks: 500
};

// Each entry maps a form field name to the users column that stores it.
export const PROFILE_TEXT_FIELDS = [
  { name: "display_name", column: "display_name", label: "Display Name", limit: PROFILE_LIMITS.displayName, tab: "profile", required: true, multiline: false },
  { name: "channel_description", column: "channel_description", label: "Channel Description", limit: PROFILE_LIMITS.description, tab: "profile", multiline: true },
  { name: "location", column: "location", label: "Location", limit: PROFILE_LIMITS.location, tab: "personal", multiline: false },
  { name: "website_url", column: "website_url", label: "Website", limit: PROFILE_LIMITS.website, tab: "personal", multiline: false, website: true },
  { name: "about_me", column: "about_me", label: "About Me", limit: PROFILE_LIMITS.aboutMe, tab: "personal", multiline: true },
  { name: "interests", column: "interests", label: "Interests", limit: PROFILE_LIMITS.interests, tab: "personal", multiline: true },
  { name: "favorite_music", column: "favorite_music", label: "Favorite Music", limit: PROFILE_LIMITS.favoriteMusic, tab: "personal", multiline: true },
  { name: "favorite_movies", column: "favorite_movies", label: "Favorite Movies", limit: PROFILE_LIMITS.favoriteMovies, tab: "personal", multiline: true },
  { name: "favorite_books", column: "favorite_books", label: "Favorite Books", limit: PROFILE_LIMITS.favoriteBooks, tab: "personal", multiline: true }
];

export const COLOR_FIELDS = [
  { name: "channel_background_color", label: "Background Color", fallback: "#ffffff" },
  { name: "channel_text_color", label: "Text Color", fallback: "#000000" },
  { name: "channel_link_color", label: "Link Color", fallback: "#0033cc" }
];

export function resolveProfileTab(value) {
  const tab = PROFILE_TABS.find(function (item) {
    return item.id === String(value || "").toLowerCase();
  });
  return tab ? tab.id : "profile";
}

export function normalizeModuleOrder(value) {
  const result = [];

  if (Array.isArray(value)) {
    value.forEach(function (item) {
      if (DEFAULT_MODULE_ORDER.includes(item) && !result.includes(item)) {
        result.push(item);
      }
    });
  }

  DEFAULT_MODULE_ORDER.forEach(function (item) {
    if (!result.includes(item)) {
      result.push(item);
    }
  });

  return result;
}

export function parseLayoutSettings(layoutValue, legacyValue) {
  try {
    const parsed = JSON.parse(layoutValue);

    if (parsed && Array.isArray(parsed.module_order)) {
      return normalizeModuleOrder(parsed.module_order);
    }
  } catch (_error) {
    // Fall through to the legacy module_order array.
  }

  try {
    const legacy = JSON.parse(legacyValue);
    return normalizeModuleOrder(legacy);
  } catch (_error) {
    return DEFAULT_MODULE_ORDER.slice();
  }
}

export function normalizeHexColor(value) {
  if (typeof value !== "string") {
    return null;
  }

  const trimmed = value.trim().toLowerCase();
  const match = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/.exec(trimmed);

  if (!match) {
    return null;
  }

  let hex = match[1];

  if (hex.length === 3) {
    hex = hex[0] + hex[0] + hex[1] + hex[1] + hex[2] + hex[2];
  }

  return "#" + hex;
}

function clampText(value, max) {
  const text = typeof value === "string" ? value : "";
  return text.length > max ? text.slice(0, max) : text;
}

function cleanSingleLine(value, max) {
  return clampText(
    String(value || "")
      .replace(/\r\n?/g, " ")
      .replace(/[\t\n]+/g, " ")
      .trim(),
    max
  );
}

function cleanMultiline(value, max) {
  return clampText(
    String(value || "")
      .replace(/\r\n?/g, "\n")
      .replace(/\u0000/g, "")
      .trim(),
    max
  );
}

function hasDisallowedControlCharacters(value) {
  // Tab and newline are allowed; other C0 controls and DEL are rejected.
  return /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(value);
}

export function normalizeWebsiteUrl(rawValue) {
  const raw = cleanSingleLine(rawValue, PROFILE_LIMITS.website);

  if (!raw) {
    return { value: "", error: "" };
  }

  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(raw) ? raw : "https://" + raw;
  let parsed;

  try {
    parsed = new URL(withScheme);
  } catch (_error) {
    return { value: raw, error: "Please enter a valid website address, for example http://www.example.com." };
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return { value: raw, error: "Website addresses must start with http:// or https://." };
  }

  if (!parsed.hostname || parsed.username || parsed.password) {
    return { value: raw, error: "Please enter a valid website address, for example http://www.example.com." };
  }

  if (parsed.href.length > PROFILE_LIMITS.website) {
    return { value: raw, error: "That website address is too long." };
  }

  return { value: parsed.href, error: "" };
}

export function emptyProfileValues() {
  const values = {
    display_name: "",
    username: "",
    channel_description: "",
    location: "",
    website_url: "",
    about_me: "",
    interests: "",
    favorite_music: "",
    favorite_movies: "",
    favorite_books: "",
    channel_background_color: "#ffffff",
    channel_text_color: "#000000",
    channel_link_color: "#0033cc",
    module_about: "1",
    module_statistics: "2",
    module_personal: "3"
  };

  return values;
}

export function profileRowToValues(row) {
  const order = parseLayoutSettings(row.channel_layout_settings, row.module_order);
  const values = emptyProfileValues();

  PROFILE_TEXT_FIELDS.forEach(function (field) {
    if (field.name === "display_name") {
      values[field.name] = row.display_name || row.username || "";
    } else {
      values[field.name] = row[field.column] || "";
    }
  });

  values.username = row.username || "";
  values.channel_background_color =
    normalizeHexColor(row.channel_background_color) ||
    normalizeHexColor(row.background_color) ||
    "#ffffff";
  values.channel_text_color =
    normalizeHexColor(row.channel_text_color) ||
    normalizeHexColor(row.text_color) ||
    "#000000";
  values.channel_link_color =
    normalizeHexColor(row.channel_link_color) ||
    normalizeHexColor(row.link_color) ||
    "#0033cc";

  PROFILE_MODULES.forEach(function (module) {
    values["module_" + module.id] = String(order.indexOf(module.id) + 1);
  });

  return values;
}

/**
 * Validate and normalize the text fields of the profile editor. Username
 * uniqueness is checked separately against the database.
 */
export function validateProfileValues(input) {
  const errors = {};
  const values = {};
  const messages = Object.assign({}, input || {});

  PROFILE_TEXT_FIELDS.forEach(function (field) {
    let raw = typeof messages[field.name] === "string" ? messages[field.name] : "";

    if (!field.multiline) {
      raw = cleanSingleLine(raw, field.limit + 1);
    } else {
      raw = cleanMultiline(raw, field.limit + 1);
    }

    if (hasDisallowedControlCharacters(raw)) {
      errors[field.name] = field.label + " contains characters that are not allowed.";
      values[field.name] = raw.slice(0, field.limit);
      return;
    }

    if (field.website) {
      const website = normalizeWebsiteUrl(raw);
      values[field.name] = website.value;
      if (website.error) {
        errors[field.name] = website.error;
      }
      return;
    }

    values[field.name] = raw;

    if (field.required && !raw) {
      errors[field.name] = "Please enter a " + field.label.toLowerCase() + ".";
    } else if (raw.length > field.limit) {
      errors[field.name] = field.label + " must be " + field.limit + " characters or fewer.";
    }
  });

  const username = normalizeUsername(messages.username);

  if (!username) {
    errors.username = "Please enter a username.";
    values.username = "";
  } else if (!isValidRegistrationUsername(username)) {
    errors.username = "Username must be 3-20 characters using letters, numbers, periods, underscores or hyphens.";
    values.username = username.slice(0, PROFILE_LIMITS.username);
  } else {
    values.username = username;
  }

  COLOR_FIELDS.forEach(function (field) {
    const raw = cleanSingleLine(messages[field.name], 16);
    const normalized = normalizeHexColor(raw);

    if (!normalized) {
      errors[field.name] = "Enter a color as a 3- or 6-digit hex value, such as #336699.";
      values[field.name] = raw.slice(0, 7);
    } else {
      values[field.name] = normalized;
    }
  });

  const positionValues = {};
  const positions = [];

  PROFILE_MODULES.forEach(function (module) {
    const value = cleanSingleLine(messages["module_" + module.id], 4);
    positionValues[module.id] = ["1", "2", "3"].includes(value) ? value : "";
    positions.push(positionValues[module.id]);
  });

  if (
    positions.some(function (position) { return !position; }) ||
    new Set(positions).size !== PROFILE_MODULES.length
  ) {
    errors.module_order = "Choose a different position (1, 2, or 3) for each module.";
    values.moduleOrder = DEFAULT_MODULE_ORDER.slice();
  } else {
    values.moduleOrder = PROFILE_MODULES
      .slice()
      .sort(function (left, right) {
        return Number(positionValues[left.id]) - Number(positionValues[right.id]);
      })
      .map(function (module) { return module.id; });
  }

  PROFILE_MODULES.forEach(function (module) {
    values["module_" + module.id] = positionValues[module.id] || "1";
  });

  return {
    values,
    errors,
    valid: Object.keys(errors).length === 0
  };
}

export function firstErrorTab(errors) {
  const keys = Object.keys(errors || {});

  for (const field of PROFILE_TEXT_FIELDS) {
    if (keys.includes(field.name)) {
      return field.tab;
    }
  }

  if (keys.includes("username")) {
    return "profile";
  }

  if (
    keys.some(function (key) {
      return key.startsWith("channel_") || key.startsWith("module_") || key === "background_image" || key === "module_order";
    })
  ) {
    return "design";
  }

  if (keys.includes("profile_picture")) {
    return "profile";
  }

  return "profile";
}

export function formatProfileDate(value) {
  if (!value) {
    return "Not available";
  }

  const normalized = String(value).includes("T")
    ? String(value)
    : String(value).replace(" ", "T") + "Z";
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
