import {
  COLOR_FIELDS,
  COLOR_PALETTES,
  DEFAULT_MODULE_ORDER,
  PROFILE_LIMITS,
  PROFILE_MODULES,
  PROFILE_TABS,
  normalizeHexColor
} from "./profile.js";
import {
  escapeHtml,
  renderFooter,
  renderMasthead,
  renderNotice
} from "./layout.js";

const SAFE_IMAGE_PATTERN = /^\/(?:media|assets)\/[A-Za-z0-9_./-]+$/;
const DEFAULT_AVATAR = "/assets/avatar-placeholder.svg";

function safeImagePath(value, fallback) {
  return typeof value === "string" && SAFE_IMAGE_PATTERN.test(value) && !value.includes("..")
    ? value
    : fallback;
}

function fieldError(error, fieldId) {
  if (!error) {
    return "";
  }

  return `\n                <div class="account-field-error" id="${fieldId}-error" role="alert">${escapeHtml(error)}</div>`;
}

function describedBy(fieldId, error, extraId) {
  const ids = [];

  if (error) {
    ids.push(fieldId + "-error");
  }

  if (extraId) {
    ids.push(extraId);
  }

  return ids.length ? ` aria-describedby="${ids.join(" ")}"` : "";
}

function invalidAttribute(error) {
  return error ? ' aria-invalid="true"' : "";
}

function renderTextRow(options) {
  const settings = options || {};
  const name = settings.name;
  const error = settings.error || "";
  const value = typeof settings.value === "string" ? settings.value : "";
  const infoId = settings.info ? name + "-info" : "";

  return `              <tr>
                <th class="account-form-label"><label for="${name}">${escapeHtml(settings.label)}:${settings.required ? ' <span class="profile-required">*</span>' : ""}</label></th>
                <td class="account-form-field">
                  <input class="account-text-input profile-text-input" type="${settings.type || "text"}" id="${name}" name="${name}" value="${escapeHtml(value)}" maxlength="${settings.maxlength}"${settings.placeholder ? ` placeholder="${escapeHtml(settings.placeholder)}"` : ""}${settings.autocomplete ? ` autocomplete="${escapeHtml(settings.autocomplete)}"` : ' autocomplete="off"'}${settings.spellcheck === false ? ' spellcheck="false" autocapitalize="off"' : ""}${invalidAttribute(error)}${describedBy(name, error, infoId)}>${fieldError(error, name)}${settings.info ? `\n                  <div class="account-field-info" id="${infoId}">${settings.info}</div>` : ""}
                </td>
              </tr>`;
}

function renderTextareaRow(options) {
  const optionsValue = options || {};
  const name = optionsValue.name;
  const error = optionsValue.error || "";
  const value = typeof optionsValue.value === "string" ? optionsValue.value : "";
  const infoId = optionsValue.info ? name + "-info" : "";

  return `              <tr>
                <th class="account-form-label"><label for="${name}">${escapeHtml(optionsValue.label)}:</label></th>
                <td class="account-form-field">
                  <textarea class="profile-textarea" id="${name}" name="${name}" rows="${optionsValue.rows || 4}" maxlength="${optionsValue.maxlength}"${invalidAttribute(error)}${describedBy(name, error, infoId)}>${escapeHtml(value)}</textarea>${fieldError(error, name)}${optionsValue.info ? `\n                  <div class="account-field-info" id="${infoId}">${optionsValue.info}</div>` : ""}
                </td>
              </tr>`;
}

function renderField(definition, values, errors) {
  if (definition.multiline) {
    return renderTextareaRow({
      name: definition.name,
      label: definition.label,
      value: values[definition.name],
      error: errors[definition.name],
      maxlength: definition.limit,
      rows: definition.name === "about_me" ? 5 : 3,
      info: definition.website ? "" : ""
    });
  }

  const infos = {
    display_name: "This name appears as the heading of your channel. It does not have to be the same as your username.",
    channel_description: "A short introduction shown at the top of your channel and in the About box. Up to 1,000 characters.",
    website_url: "Optional. Use a full web address such as http://www.example.com.",
    location: "Optional. For example: London, England."
  };

  return renderTextRow({
    name: definition.name,
    label: definition.label,
    value: values[definition.name],
    error: errors[definition.name],
    maxlength: definition.limit,
    required: definition.required,
    placeholder: definition.name === "website_url" ? "http://www.example.com" : "",
    autocomplete: definition.name === "display_name" ? "name" : "off",
    info: infos[definition.name] || ""
  });
}

function renderProfileTabs(activeTab) {
  return PROFILE_TABS.map(function (tab) {
    const selected = tab.id === activeTab;

    return `<li${selected ? ' class="selected"' : ""}><a href="/account/profile?tab=${tab.id}" data-profile-tab="${tab.id}"${selected ? ' aria-current="page"' : ""}>${escapeHtml(tab.label)}</a></li>`;
  }).join("\n          ");
}

function renderProfilePanel(values, errors, profile) {
  const avatar = safeImagePath(profile.profilePicture, DEFAULT_AVATAR);
  const definitions = {
    display_name: {
      name: "display_name",
      label: "Display Name",
      limit: PROFILE_LIMITS.displayName,
      required: true
    },
    channel_description: {
      name: "channel_description",
      label: "Channel Description",
      limit: PROFILE_LIMITS.description,
      multiline: true
    }
  };

  return `        <div class="profile-panel" data-profile-panel="profile">
          <div class="profile-panel-heading">Profile</div>
          <table class="account-form-table profile-form-table" cellpadding="0" cellspacing="0" border="0">
            <tr>
              <th class="account-form-label">Profile Picture:</th>
              <td class="account-form-field">
                <div class="profile-avatar-row">
                  <div class="profile-avatar-current">
                    <img id="profile-avatar-current" src="${escapeHtml(avatar)}" width="88" height="88" alt="Current profile picture">
                    <span>Current picture</span>
                  </div>
                  <div class="profile-upload-control">
                    <input type="file" id="profile_picture" name="profile_picture" class="profile-file-input" accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"${invalidAttribute(errors.profile_picture)}${describedBy("profile_picture", errors.profile_picture, "profile-picture-info")}>${fieldError(errors.profile_picture, "profile_picture")}
                    <div class="account-field-info" id="profile-picture-info">JPG, PNG, or WebP only. Maximum 5 MB. After choosing a picture, drag it inside the box below to crop it and use the Zoom slider to resize it to 200 x 200 pixels.</div>
                  </div>
                </div>
                <div class="profile-crop-editor" id="avatar-editor" hidden>
                  <div class="profile-crop-heading">Crop Your Profile Picture</div>
                  <div class="profile-crop-frame">
                    <canvas id="avatar-crop-canvas" width="200" height="200" tabindex="0" aria-label="Profile picture crop area. Drag to reposition the picture."></canvas>
                  </div>
                  <div class="profile-crop-controls">
                    <label for="avatar-zoom">Zoom:</label>
                    <input type="range" id="avatar-zoom" min="1" max="3" step="0.01" value="1">
                    <span id="avatar-zoom-label">1.0x</span>
                    <button type="button" class="profile-small-button" id="avatar-reset-crop">Reset</button>
                  </div>
                  <div class="account-field-info">Drag the picture to reposition it. The square above is exactly what will appear on your channel.</div>
                </div>
                <input type="hidden" id="avatar_processed" name="avatar_processed" value="">
                <div class="account-field-error" id="avatar-file-error" role="alert" hidden></div>
                <label class="profile-checkbox"><input type="checkbox" id="remove_profile_picture" name="remove_profile_picture" value="1"${values.remove_profile_picture ? " checked" : ""}> Remove my profile picture and use the default picture</label>
              </td>
            </tr>
            <tr>
              <th class="account-form-label"><label for="display_name">Display Name: <span class="profile-required">*</span></label></th>
              <td class="account-form-field">
                <input class="account-text-input profile-text-input" type="text" id="display_name" name="display_name" value="${escapeHtml(values.display_name || "")}" maxlength="${PROFILE_LIMITS.displayName}" autocomplete="name"${invalidAttribute(errors.display_name)}${describedBy("display_name", errors.display_name, "display_name-info")}>${fieldError(errors.display_name, "display_name")}
                <div class="account-field-info" id="display_name-info">This name appears as the heading of your channel. It does not have to be the same as your username.</div>
              </td>
            </tr>
            <tr>
              <th class="account-form-label"><label for="username">Username: <span class="profile-required">*</span></label></th>
              <td class="account-form-field">
                <input class="account-text-input profile-text-input" type="text" id="username" name="username" value="${escapeHtml(values.username || "")}" maxlength="${PROFILE_LIMITS.username}" autocomplete="username" autocapitalize="off" spellcheck="false" data-original-username="${escapeHtml(profile.username || "")}"${invalidAttribute(errors.username)} aria-describedby="username-info username-availability${errors.username ? " username-error" : ""}">${fieldError(errors.username, "username")}
                <span class="profile-availability" id="username-availability" aria-live="polite"></span>
                <div class="account-field-info" id="username-info">3-20 characters: letters, numbers, periods, underscores or hyphens. Changing your username changes your channel address to <b id="username-url-preview">/user/${escapeHtml(profile.username || "")}</b>. Your login password stays the same, but you will need to use the new username to log in.</div>
              </td>
            </tr>
            <tr>
              <th class="account-form-label"><label for="channel_description">Channel Description:</label></th>
              <td class="account-form-field">
                <textarea class="profile-textarea" id="channel_description" name="channel_description" rows="5" maxlength="${PROFILE_LIMITS.description}"${invalidAttribute(errors.channel_description)}${describedBy("channel_description", errors.channel_description, "channel_description-info")}>${escapeHtml(values.channel_description || "")}</textarea>${fieldError(errors.channel_description, "channel_description")}
                <div class="account-field-info" id="channel_description-info">A short introduction shown at the top of your channel and in the About box. Up to 1,000 characters.</div>
              </td>
            </tr>
          </table>
        </div>`;
}

function renderPersonalPanel(values, errors) {
  const fields = [
    { name: "location", label: "Location", limit: PROFILE_LIMITS.location },
    { name: "website_url", label: "Website", limit: PROFILE_LIMITS.website },
    { name: "about_me", label: "About Me", limit: PROFILE_LIMITS.aboutMe, multiline: true, rows: 5, info: "Tell visitors a little about yourself. Line breaks are kept on your channel." },
    { name: "interests", label: "Interests", limit: PROFILE_LIMITS.interests, multiline: true, rows: 3, info: "Hobbies, sports, and other things you enjoy. Separate items with commas." },
    { name: "favorite_music", label: "Favorite Music", limit: PROFILE_LIMITS.favoriteMusic, multiline: true, rows: 3, info: "Bands, singers, or songs you like." },
    { name: "favorite_movies", label: "Favorite Movies", limit: PROFILE_LIMITS.favoriteMovies, multiline: true, rows: 3, info: "Films and TV shows you recommend." },
    { name: "favorite_books", label: "Favorite Books", limit: PROFILE_LIMITS.favoriteBooks, multiline: true, rows: 3, info: "Authors, books, or magazines you enjoy." }
  ];

  const rows = fields.map(function (field) {
    if (field.multiline) {
      return renderTextareaRow({
        name: field.name,
        label: field.label,
        value: values[field.name],
        error: errors[field.name],
        maxlength: field.limit,
        rows: field.rows,
        info: field.info
      });
    }

    return renderTextRow({
      name: field.name,
      label: field.label,
      value: values[field.name],
      error: errors[field.name],
      maxlength: field.limit,
      placeholder: field.name === "website_url" ? "http://www.example.com" : (field.name === "location" ? "City, Country" : ""),
      info:
        field.name === "location"
          ? "Optional. For example: London, England."
          : "Optional. Use a full web address such as http://www.example.com. Only http:// and https:// links are accepted."
    });
  }).join("\n");

  return `        <div class="profile-panel" data-profile-panel="personal" hidden>
          <div class="profile-panel-heading">Personal Information</div>
          <div class="profile-panel-intro">The information below appears on the Personal Information module of your channel sidebar and on your channel's About tab. All fields are optional.</div>
          <table class="account-form-table profile-form-table" cellpadding="0" cellspacing="0" border="0">
${rows}
          </table>
        </div>`;
}

function renderColorRow(field, values, errors) {
  const value = typeof values[field.name] === "string" ? values[field.name] : field.fallback;
  const safeValue = normalizeHexColor(value) || field.fallback;
  const error = errors[field.name] || "";

  return `              <tr>
                <th class="account-form-label"><label for="${field.name}">${escapeHtml(field.label)}:</label></th>
                <td class="account-form-field">
                  <span class="profile-color-swatch" data-color-swatch="${field.name}" style="background-color:${safeValue}"></span>
                  <input class="account-text-input profile-color-input" type="text" id="${field.name}" name="${field.name}" value="${escapeHtml(value)}" maxlength="7" autocomplete="off" spellcheck="false"${invalidAttribute(error)}${describedBy(field.name, error, field.name + "-info")}>${fieldError(error, field.name)}
                  <div class="account-field-info" id="${field.name}-info">Hex color, for example #336699. You can pick a preset palette above or enter your own colors.</div>
                </td>
              </tr>`;
}

function renderDesignPanel(values, errors, profile) {
  const background = safeImagePath(profile.backgroundImage, "");
  const currentPalette = COLOR_PALETTES.find(function (palette) {
    return (
      palette.background === normalizeHexColor(values.channel_background_color) &&
      palette.text === normalizeHexColor(values.channel_text_color) &&
      palette.link === normalizeHexColor(values.channel_link_color)
    );
  });
  const paletteId = currentPalette ? currentPalette.id : "custom";
  const paletteOptions = COLOR_PALETTES.map(function (palette) {
    return `<option value="${palette.id}"${palette.id === paletteId ? " selected" : ""}>${escapeHtml(palette.label)}</option>`;
  }).join("\n                    ") + `\n                    <option value="custom"${paletteId === "custom" ? " selected" : ""}>Custom Colors</option>`;

  const selectedBackgroundAction = ["keep", "none", "upload"].includes(values.background_action)
    ? values.background_action
    : background ? "keep" : "none";
  const backgroundOptions = [];

  if (background) {
    backgroundOptions.push(`<option value="keep"${selectedBackgroundAction === "keep" ? " selected" : ""}>Keep current background image</option>`);
  }

  backgroundOptions.push(`<option value="none"${selectedBackgroundAction === "none" ? " selected" : ""}>No background image (solid color)</option>`);
  backgroundOptions.push(`<option value="upload"${selectedBackgroundAction === "upload" ? " selected" : ""}>Upload a new background image</option>`);
  const backgroundSelect = backgroundOptions.join("\n                      ");

  const previewHasBackground = Boolean(background && selectedBackgroundAction !== "none");
  // The whole style attribute is escaped once below, so use plain quotes here.
  const backgroundPreviewStyle = previewHasBackground
    ? `background-color:${normalizeHexColor(values.channel_background_color) || "#ffffff"};background-image:url("${background}")`
    : `background-color:${normalizeHexColor(values.channel_background_color) || "#ffffff"}`;

  const positions = PROFILE_MODULES.map(function (module) {
    const selected = String(values["module_" + module.id] || (DEFAULT_MODULE_ORDER.indexOf(module.id) + 1));
    const options = [1, 2, 3].map(function (position) {
      return `<option value="${position}"${selected === String(position) ? " selected" : ""}>${position}${position === 1 ? " (top)" : position === 3 ? " (bottom)" : ""}</option>`;
    }).join("");

    return `              <tr>
                <th class="account-form-label"><label for="module_${module.id}">${escapeHtml(module.label)}:</label></th>
                <td class="account-form-field">
                  <select class="profile-select" id="module_${module.id}" name="module_${module.id}" data-module-position="${module.id}">
                    ${options}
                  </select>
                  <span class="account-field-info profile-inline-info">Position in sidebar</span>
                </td>
              </tr>`;
  }).join("\n");

  const previewBackground = normalizeHexColor(values.channel_background_color) || "#ffffff";
  const previewText = normalizeHexColor(values.channel_text_color) || "#000000";
  const previewLink = normalizeHexColor(values.channel_link_color) || "#0033cc";
  const previewUsername = escapeHtml(values.display_name || profile.username || "yourname");
  const previewDescription = escapeHtml(values.channel_description || "This is how the text on your channel will look.");

  return `        <div class="profile-panel" data-profile-panel="design" hidden>
          <div class="profile-panel-heading">Channel Design</div>
          <div class="profile-panel-intro">Choose the colors for your channel page, upload a background picture, and arrange the modules in your channel sidebar. The preview below updates as you edit.</div>
          <table class="account-form-table profile-form-table" cellpadding="0" cellspacing="0" border="0">
            <tr>
              <th class="account-form-label"><label for="channel-palette">Color Palette:</label></th>
              <td class="account-form-field">
                <select class="profile-select" id="channel-palette" name="channel_palette">
                    ${paletteOptions}
                </select>
                <div class="account-field-info">Pick a ready-made color scheme, or edit the three colors below to make your own.</div>
              </td>
            </tr>
${COLOR_FIELDS.map(function (field) {
  return renderColorRow(field, values, errors);
}).join("\n")}
            <tr>
              <th class="account-form-label"><label for="background_image">Background Image:</label></th>
              <td class="account-form-field">
                <div class="profile-background-current" id="background-current-preview" style="${escapeHtml(backgroundPreviewStyle)}">
                  <span id="background-preview-empty"${previewHasBackground ? " hidden" : ""}>No background image</span>
                </div>
                <select class="profile-select" id="background_action" name="background_action">
                      ${backgroundSelect}
                </select>
                <input type="hidden" id="background_processed" name="background_processed" value="">
                <div class="profile-background-upload" id="background-upload-row"${selectedBackgroundAction === "upload" ? "" : " hidden"}>
                  <label for="background_image">Choose a background picture:</label>
                  <input type="file" id="background_image" name="background_image" class="profile-file-input" accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"${invalidAttribute(errors.background_image)}${describedBy("background_image", errors.background_image, "background-image-info")}>${fieldError(errors.background_image, "background_image")}
                </div>
                <div class="account-field-info" id="background-image-info">JPG, PNG, or WebP only, up to 5 MB. The picture is resized to fit within 1200 x 1200 pixels. It repeats from the top left behind your channel's header and content.</div>
                <div class="account-field-error" id="background-file-error" role="alert" hidden></div>
                <noscript><div class="account-error-box profile-noscript">JavaScript is needed to resize background pictures and crop profile pictures. You can still save text and color changes.</div></noscript>
              </td>
            </tr>
          </table>

          <div class="profile-subheading">Sidebar Module Arrangement</div>
          <div class="profile-panel-intro">Choose the order of the three modules in the right-hand column of your channel. Each position can be used only once.</div>
          <table class="account-form-table profile-form-table" cellpadding="0" cellspacing="0" border="0">
${positions}
            <tr>
              <th class="account-form-label">&nbsp;</th>
              <td class="account-form-field">${fieldError(errors.module_order, "module_order")}</td>
            </tr>
          </table>

          <div class="profile-subheading">Channel Preview</div>
          <div class="profile-live-preview" id="channel-live-preview" style="background-color:${previewBackground};color:${previewText}">
            <div class="profile-preview-title" id="preview-title">${previewUsername}</div>
            <div class="profile-preview-text" id="preview-text">${previewDescription}</div>
            <div class="profile-preview-links"><a href="#preview" data-preview-link style="color:${previewLink}">Videos</a> | <a href="#preview" data-preview-link style="color:${previewLink}">Playlists</a> | <a href="#preview" data-preview-link style="color:${previewLink}">About</a></div>
            <div class="profile-preview-note">Sample preview only. The colors are applied to your whole channel when you save.</div>
          </div>
        </div>`;
}

function renderProfileSidebar(profile) {
  const channelHref = "/user/" + encodeURIComponent(profile.username || "");
  const avatar = safeImagePath(profile.profilePicture, DEFAULT_AVATAR);

  return `      <div id="profile-side">
        <div class="account-side-box profile-side-channel">
          <div class="account-side-heading">Your Channel</div>
          <div class="profile-side-identity">
            <img src="${escapeHtml(avatar)}" width="56" height="56" alt="">
            <div><b>${escapeHtml(profile.displayName || profile.username || "")}</b><br><span>/user/${escapeHtml(profile.username || "")}</span></div>
          </div>
          <p><a href="${escapeHtml(channelHref)}"><b>View My Channel</b></a></p>
          <p>Your changes are visible to everyone as soon as you click Save Changes.</p>
        </div>
        <div class="account-side-box account-side-help">
          <div class="account-side-heading">Profile Tips</div>
          <p><b>Display Name</b> is the title visitors see on your channel. Your <b>Username</b> is the address they use to find it.</p>
          <p>Keep your description and personal information friendly and concise. Line breaks in longer fields are shown on your channel.</p>
          <p>Only JPG, PNG, and WebP pictures are accepted. Other file types are rejected for your security.</p>
        </div>
        <div class="account-side-box">
          <div class="account-side-heading">Editor Sections</div>
          <ul class="profile-side-links">
            <li><a href="/account/profile?tab=profile" data-profile-tab="profile">Profile</a></li>
            <li><a href="/account/profile?tab=personal" data-profile-tab="personal">Personal Information</a></li>
            <li><a href="/account/profile?tab=design" data-profile-tab="design">Channel Design</a></li>
          </ul>
        </div>
      </div>`;
}

export function renderProfileEditorPage(options) {
  const settings = options || {};
  const user = settings.user || {};
  const profile = settings.profile || {};
  const values = settings.values || {};
  const errors = settings.errors || {};
  const activeTab = settings.activeTab || "profile";
  const channelHref = "/user/" + encodeURIComponent(profile.username || user.username || "");
  const errorCount = Object.keys(errors).length;
  const summaryMessage = settings.formError || (errorCount > 0 ? "Please correct the highlighted fields below. Your changes have not been saved yet." : "");
  const title = "BlockTube - Edit Profile";

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=1000">
  <title>${escapeHtml(title)}</title>
  <link rel="icon" href="/assets/favicon.ico" type="image/x-icon">
  <link rel="shortcut icon" href="/assets/favicon.ico" type="image/x-icon">
  <link rel="stylesheet" href="/styles.css">
  <link rel="stylesheet" href="/account.css">
  <link rel="stylesheet" href="/profile.css">
</head>
<body class="en_US is-english account-page profile-page" data-page="profile">
<div id="baseDiv">
  <a id="home" name="home"></a>
${renderMasthead({ user: settings.user, csrfToken: settings.csrfToken })}
${renderNotice()}

  <div id="profile-page">
    <div class="profile-section-header">
      <h1>Edit Profile</h1>
      <div class="profile-section-subtitle">Update your profile, personal information, and channel design. Changes appear on your channel as soon as you save.</div>
    </div>
    <div id="profile-layout">
      <div id="profile-main">
        <ul class="profile-tabs" role="tablist" aria-label="Edit profile sections">
          ${renderProfileTabs(activeTab)}
        </ul>
        <div class="profile-form-frame">
${summaryMessage ? `          <div class="account-error-box" id="profile-error-summary" role="alert">${escapeHtml(summaryMessage)}</div>\n` : ""}          <form id="profile-form" method="post" action="/account/profile" enctype="multipart/form-data" data-channel-url="${escapeHtml(channelHref)}" novalidate>
            <input type="hidden" name="csrf_token" value="${escapeHtml(settings.csrfToken || "")}">
            <input type="hidden" id="profile-active-tab" name="active_tab" value="${escapeHtml(activeTab)}">
            <div class="profile-panels">
${renderProfilePanel(values, errors, profile)}
${renderPersonalPanel(values, errors)}
${renderDesignPanel(values, errors, profile)}
            </div>
            <div class="profile-save-bar">
              <button type="submit" class="account-submit-button profile-save-button" id="profile-save">Save Changes</button>
              <a href="${escapeHtml(channelHref)}" class="profile-cancel-link" id="profile-cancel">Cancel</a>
              <span class="account-submit-note">Fields marked <span class="profile-required">*</span> are required.</span>
            </div>
          </form>
        </div>
        <div class="profile-bottom-note">Looking for your public page? <a href="${escapeHtml(channelHref)}">Return to your channel</a>.</div>
      </div>
${renderProfileSidebar(profile)}
      <div class="clear"></div>
    </div>
  </div>

  <div class="clear"></div>
${renderFooter(settings.user)}
  <div id="copyright">&copy; 2008 YouTube, LLC</div>
</div>
<script src="/app.js"></script>
<script src="/profile.js"></script>
</body>
</html>`;
}
