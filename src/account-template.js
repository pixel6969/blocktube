import {
  escapeHtml,
  renderFooter,
  renderMasthead,
  renderNotice
} from "./layout.js";

function renderAccountShell(options) {
  const settings = options || {};
  const title = settings.title || "BlockTube";
  const user = settings.user || null;
  const csrfToken = settings.csrfToken || "";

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
</head>
<body class="en_US is-english account-page" data-page="account">
<div id="baseDiv">
  <a id="home" name="home"></a>
${renderMasthead({ user, csrfToken })}
${renderNotice()}

${settings.content}

  <div class="clear"></div>
${renderFooter(user)}
  <div id="copyright">&copy; 2008 YouTube, LLC</div>
</div>
<script src="/app.js"></script>
</body>
</html>`;
}

function renderSidebar() {
  return `      <div id="account-side">
        <div class="account-side-box">
          <div class="account-side-heading">Your BlockTube Channel</div>
          <p>Every BlockTube account comes with its own channel page. Your username becomes your channel address:</p>
          <p class="account-side-example">blocktube.com/user/<b>yourname</b></p>
          <p>Pick a username you like, because it will also be the name shown on your channel.</p>
        </div>
        <div class="account-side-box account-side-help">
          <div class="account-side-heading">Account Help</div>
          <p><b>Username:</b> 3-20 characters using letters, numbers, periods, underscores or hyphens.</p>
          <p><b>Password:</b> At least 8 characters, including one letter and one number.</p>
          <p>Your email address is used only to identify your account. It is never shown on your public channel.</p>
        </div>
      </div>`;
}

function renderErrorSummary(formError) {
  if (!formError) {
    return "";
  }

  return `      <div class="account-error-box" role="alert">${escapeHtml(formError)}</div>\n`;
}

function renderFieldError(error, fieldId) {
  if (!error) {
    return "";
  }

  return `\n            <div class="account-field-error" id="${fieldId}-error" role="alert">${escapeHtml(error)}</div>`;
}

function inputAttributes(fieldId, error, extra) {
  const invalid = error ? ' aria-invalid="true" aria-describedby="' + fieldId + '-error"' : "";
  return `id="${fieldId}" name="${fieldId}"${invalid}${extra || ""}`;
}

export function renderRegisterPage(options) {
  const settings = options || {};
  const values = settings.values || {};
  const errors = settings.errors || {};
  const username = typeof values.username === "string" ? values.username : "";
  const email = typeof values.email === "string" ? values.email : "";

  const form = `      <div class="account-section-header">
        <h1>Sign Up for BlockTube</h1>
        <div class="account-section-subtitle">It's free and easy. Create your account and your own channel in one step.</div>
      </div>
      <div class="account-panel">
${renderErrorSummary(settings.formError)}        <form id="register-form" class="account-form" method="post" action="/register">
          <input type="hidden" name="csrf_token" value="${escapeHtml(settings.csrfToken || "")}">
          <table class="account-form-table" cellpadding="0" cellspacing="0" border="0">
            <tr>
              <th class="account-form-label"><label for="username">Username:</label></th>
              <td class="account-form-field">
                <input class="account-text-input" type="text" ${inputAttributes("username", errors.username, ` value="${escapeHtml(username)}" maxlength="20" autocomplete="username" autocapitalize="off" spellcheck="false"`)}>${renderFieldError(errors.username, "username")}
                <div class="account-field-info">This will also be your channel name and address. 3-20 characters: letters, numbers, periods, underscores or hyphens.</div>
              </td>
            </tr>
            <tr>
              <th class="account-form-label"><label for="email">Email Address:</label></th>
              <td class="account-form-field">
                <input class="account-text-input" type="text" inputmode="email" ${inputAttributes("email", errors.email, ` value="${escapeHtml(email)}" maxlength="254" autocomplete="email" autocapitalize="off" spellcheck="false"`)}>${renderFieldError(errors.email, "email")}
                <div class="account-field-info">You will use this address to log in. It will not appear on your channel.</div>
              </td>
            </tr>
            <tr>
              <th class="account-form-label"><label for="password">Password:</label></th>
              <td class="account-form-field">
                <input class="account-text-input" type="password" ${inputAttributes("password", errors.password, ' maxlength="72" autocomplete="new-password"')}>${renderFieldError(errors.password, "password")}
                <div class="account-field-info">At least 8 characters, including at least one letter and one number.</div>
              </td>
            </tr>
            <tr>
              <th class="account-form-label"><label for="confirmPassword">Confirm Password:</label></th>
              <td class="account-form-field">
                <input class="account-text-input" type="password" ${inputAttributes("confirmPassword", errors.confirmPassword, ' maxlength="72" autocomplete="new-password"')}>${renderFieldError(errors.confirmPassword, "confirmPassword")}
                <div class="account-field-info">Enter the same password again.</div>
              </td>
            </tr>
            <tr>
              <th class="account-form-label">&nbsp;</th>
              <td class="account-form-field account-form-submit">
                <button type="submit" class="account-submit-button">Sign Up</button>
                <span class="account-submit-note">By clicking Sign Up, you agree to our <a href="#terms" data-placeholder="Terms of Use">Terms of Use</a>.</span>
              </td>
            </tr>
          </table>
        </form>
      </div>
      <div class="account-switch">Already have a BlockTube account? <a href="/login"><b>Log In</b></a></div>`;

  return renderAccountShell({
    title: "BlockTube - Sign Up",
    user: settings.user,
    csrfToken: settings.csrfToken,
    content: `  <div id="account-page">
    <div id="account-main">
${form}
    </div>
${renderSidebar()}
    <div class="clear"></div>
  </div>`
  });
}

export function renderLoginPage(options) {
  const settings = options || {};
  const values = settings.values || {};
  const errors = settings.errors || {};
  const identifier = typeof values.identifier === "string" ? values.identifier : "";

  const form = `      <div class="account-section-header">
        <h1>Log In to BlockTube</h1>
        <div class="account-section-subtitle">Log in with your username or the email address you registered with.</div>
      </div>
      <div class="account-panel">
${renderErrorSummary(settings.formError)}        <form id="login-form" class="account-form" method="post" action="/login">
          <input type="hidden" name="csrf_token" value="${escapeHtml(settings.csrfToken || "")}">
          <table class="account-form-table" cellpadding="0" cellspacing="0" border="0">
            <tr>
              <th class="account-form-label"><label for="identifier">Username or Email:</label></th>
              <td class="account-form-field">
                <input class="account-text-input" type="text" ${inputAttributes("identifier", errors.identifier, ` value="${escapeHtml(identifier)}" maxlength="254" autocomplete="username" autocapitalize="off" spellcheck="false"`)}>${renderFieldError(errors.identifier, "identifier")}
              </td>
            </tr>
            <tr>
              <th class="account-form-label"><label for="password">Password:</label></th>
              <td class="account-form-field">
                <input class="account-text-input" type="password" ${inputAttributes("password", errors.password, ' maxlength="72" autocomplete="current-password"')}>${renderFieldError(errors.password, "password")}
              </td>
            </tr>
            <tr>
              <th class="account-form-label">&nbsp;</th>
              <td class="account-form-field account-form-submit">
                <button type="submit" class="account-submit-button">Log In</button>
                <span class="account-submit-note"><a href="#forgot-password" data-placeholder="Password recovery">Forgot your password?</a></span>
              </td>
            </tr>
          </table>
        </form>
      </div>
      <div class="account-switch">Don't have a BlockTube account yet? <a href="/register"><b>Sign Up</b></a></div>`;

  return renderAccountShell({
    title: "BlockTube - Log In",
    user: settings.user,
    csrfToken: settings.csrfToken,
    content: `  <div id="account-page">
    <div id="account-main">
${form}
    </div>
${renderSidebar()}
    <div class="clear"></div>
  </div>`
  });
}

export function renderAccountMessagePage(options) {
  const settings = options || {};
  const links = Array.isArray(settings.links) && settings.links.length
    ? settings.links
    : [{ href: "/", label: "Return to the BlockTube homepage" }];
  const linkHtml = links.map(function (link) {
    return `<a href="${escapeHtml(link.href)}">${escapeHtml(link.label)}</a>`;
  }).join(" | ");

  return renderAccountShell({
    title: settings.title ? "BlockTube - " + settings.title : "BlockTube",
    user: settings.user,
    csrfToken: settings.csrfToken,
    content: `  <div id="account-page">
    <div id="account-main">
      <div class="account-section-header">
        <h1>${escapeHtml(settings.heading || "Something went wrong")}</h1>
      </div>
      <div class="account-panel account-message-panel">
        <p>${escapeHtml(settings.message || "")}</p>
        <p class="account-message-links">${linkHtml}</p>
      </div>
    </div>
${renderSidebar()}
    <div class="clear"></div>
  </div>`
  });
}
