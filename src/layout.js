const HTML_ESCAPES = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;"
};

export function escapeHtml(value) {
  return String(value === null || value === undefined ? "" : value).replace(
    /[&<>"']/g,
    function (character) {
      return HTML_ESCAPES[character];
    }
  );
}

export function renderUtilityItems(user, csrfToken) {
  if (user) {
    const profileUrl = escapeHtml("/user/" + encodeURIComponent(user.username));
    const username = escapeHtml(user.username);

    return `<span class="util-item first"><b><a class="hLink" id="nav-username" href="${profileUrl}">${username}</a></b></span>
            <span class="util-item"><a class="hLink" href="${profileUrl}">My Channel</a></span>
            <span class="util-item"><a class="hLink" href="/account/profile">Edit Profile</a></span>
            <span class="util-item"><a class="hLink" href="#quicklist" data-placeholder="QuickList">QuickList</a> (<span id="quicklist-utility">0</span>)</span>
            <span class="util-item"><a class="hLink" href="#help" data-placeholder="Help">Help</a></span>
            <span class="util-item"><form class="logout-form" method="post" action="/logout"><input type="hidden" name="csrf_token" value="${escapeHtml(csrfToken || "")}"><button type="submit" class="logout-button hLink">Log Out</button></form></span>`;
  }

  return `<span class="util-item first"><b><a class="hLink" href="/register">Sign Up</a></b></span>
            <span class="util-item"><a class="hLink" href="#quicklist" data-placeholder="QuickList">QuickList</a> (<span id="quicklist-utility">0</span>)</span>
            <span class="util-item"><a class="hLink" href="#help" data-placeholder="Help">Help</a></span>
            <span class="util-item"><a class="hLink" href="/login">Log In</a></span>`;
}

export function renderSidebarAccount(user, csrfToken) {
  if (user) {
    const profileUrl = escapeHtml("/user/" + encodeURIComponent(user.username));

    return `      <div class="signInBoxBorder">
        <div class="signInBoxContent">
          <strong>Welcome, ${escapeHtml(user.username)}!</strong><br>
          <a href="${profileUrl}"><strong>My Channel</strong></a> | <a href="/account/profile"><strong>Edit Profile</strong></a>
          <div class="homepage-border-dotted"></div>
          <form class="logout-form" method="post" action="/logout">
            <input type="hidden" name="csrf_token" value="${escapeHtml(csrfToken || "")}">
            <button type="submit" class="sidebar-link-button">Log Out</button>
          </form>
        </div>
      </div>`;
  }

  return `      <div class="signInBoxBorder">
        <div class="signInBoxContent">
          <strong>Want to personalize this homepage?</strong><br>
          <a href="/register"><strong>Sign up for a YouTube Account</strong></a>
          <div class="homepage-border-dotted"></div>
          <span class="smgrayText"><a href="/login">Log in to your BlockTube Account!</a></span>
          <a href="#login-help" class="gaia-help" data-placeholder="Login help" aria-label="Login help"><img src="/assets/pixel.gif" alt="" width="16" height="16"></a>
        </div>
      </div>`;
}

export function renderMasthead(options) {
  const settings = options || {};
  const user = settings.user || null;
  const csrfToken = settings.csrfToken || "";
  const homeHref = settings.homeHref || "/";

  return `  <div id="masthead">
    <a href="${escapeHtml(homeHref)}" class="logo" aria-label="BlockTube home"><img src="/assets/blocktube-logo.png" alt=""></a>

    <div id="non-logo-masthead">
      <div id="top-margin-links-wrapper">
        <div id="lang-locale-picker-links-wrapper">
          <img class="slogan" src="/assets/pixel.gif" alt="">
          <span class="util-item first with-flag"><a href="#worldwide" class="hLink" data-placeholder="The country picker">Worldwide</a></span>
          <span class="util-item"><a href="#english" class="hLink" data-placeholder="The language picker">English</a></span>
        </div>

        <div class="user-info">
          <div id="util-links" class="normal-utility-links">
            ${renderUtilityItems(user, csrfToken)}
          </div>
        </div>
      </div>
    </div>

    <div class="bar">
      <div id="upload-wrapper">
        <span id="upload-button" class="action-button">
          <a href="#upload" data-placeholder="upload">
            <span class="action-button-leftcap"></span>
            <span class="action-button-text">Upload</span>
          </a>
          <span class="action-button-dropcap" role="button" tabindex="0" aria-label="Upload options" aria-haspopup="true">
            <img src="/assets/pixel.gif" alt="">
            <span id="upload-menu" class="action-button-menu">
              <a href="#upload-file" data-placeholder="upload">Video File</a>
              <a href="#quick-capture" data-placeholder="upload">Quick Capture</a>
            </span>
          </span>
        </span>
      </div>

      <form autocomplete="off" class="search-form" action="#" method="get" name="searchForm" role="search">
        <div class="search-wrapper">
          <input id="masthead-search-term" class="search-term" name="search_query" type="text" tabindex="1" value="" maxlength="128" aria-label="Search videos">
          <div id="masthead-search-container">
            <a href="#" class="search-button" role="button" aria-label="Search">
              <span class="search-left-cap"></span>
              <span class="search-button-text">Search</span>
              <span class="search-right-cap"></span>
            </a>
          </div>
        </div>
      </form>

      <a class="nav-item" id="home-link" href="${escapeHtml(homeHref)}">Home</a>
      <a class="nav-item" href="#videos" data-placeholder="Videos">Videos</a>
      <a class="nav-item" href="#channels" data-placeholder="Channels">Channels</a>
      <a class="nav-item" href="#community" data-placeholder="Community">Community</a>
    </div>

    <div class="clear"></div>
  </div>`;
}

export function renderNotice() {
  return `  <div id="site-notice" class="site-notice" role="status" aria-live="polite" hidden>
    <a href="#close" id="site-notice-close" class="notice-close">Close</a>
    <span id="site-notice-text"></span>
  </div>`;
}

export function renderFooter(user) {
  const profileUrl = user ? "/user/" + encodeURIComponent(user.username) : "/login";
  const videosHref = user ? profileUrl : "/login";
  const accountHref = user ? "/account/profile" : "/login";

  return `  <div id="footer">
    <div class="search">
      <table width="100%" cellspacing="0" cellpadding="0">
        <tr>
          <td>
            <div id="igoogle-footer">
              <a href="#igoogle" data-placeholder="Add to iGoogle"><img src="/assets/pixel.gif" alt=""><span class="hLink">Add to iGoogle</span></a>
            </div>
          </td>
          <td>
            <form autocomplete="off" class="search-form" action="#" method="get" id="footer-search-form" role="search">
              <div class="search-wrapper">
                <input id="footer-search-term" class="search-term" name="search_query" type="text" value="" maxlength="128" aria-label="Search videos">
                <div id="footer-search-container">
                  <a href="#" class="search-button" role="button" aria-label="Search">
                    <span class="search-left-cap"></span>
                    <span class="search-button-text">Search</span>
                    <span class="search-right-cap"></span>
                  </a>
                </div>
              </div>
            </form>
          </td>
          <td>
            <div class="promo">
              <a href="#symphony" data-placeholder="YouTube Symphony Orchestra" aria-label="YouTube Symphony Orchestra"><img src="/assets/pixel.gif" alt=""></a><br>
              <a href="#symphony" class="hLink smallText" data-placeholder="YouTube Symphony Orchestra">YouTube Symphony Orchestra</a>
            </div>
          </td>
        </tr>
      </table>
    </div>

    <div class="links">
      <table cellpadding="0" cellspacing="0">
        <tr>
          <th colspan="2">Your Account</th>
          <th class="separator" colspan="2">Help &amp; Info</th>
          <th class="separator" colspan="2">YouTube</th>
        </tr>
        <tr>
          <td><a href="${videosHref}">Videos</a></td>
          <td><a href="#inbox" data-placeholder="Your inbox">Inbox</a></td>
          <td class="separator"><a href="#help-resources" data-placeholder="Help Resources">Help Resources</a></td>
          <td><a href="#help-forums" data-placeholder="Community Help Forums">Community Help Forums</a></td>
          <td class="separator"><a href="#company-info" data-placeholder="Company Info">Company Info</a></td>
          <td><a href="#press" data-placeholder="Press">Press</a></td>
        </tr>
        <tr>
          <td><a href="#my-favorites" data-placeholder="Your favorites">Favorites</a></td>
          <td><a href="#my-subscriptions" data-placeholder="Your subscriptions">Subscriptions</a></td>
          <td class="separator"><a href="#abuse-safety" data-placeholder="Abuse and Safety Center">Abuse and Safety Center</a></td>
          <td><a href="#copyright" data-placeholder="Copyright Notices">Copyright Notices</a></td>
          <td class="separator"><a href="#testtube" data-placeholder="TestTube">TestTube</a></td>
          <td><a href="#contact" data-placeholder="Contact">Contact</a></td>
        </tr>
        <tr>
          <td><a href="#my-playlists" data-placeholder="Your playlists">Playlists</a></td>
          <td><a href="${accountHref}">${user ? "My Account" : "more..."}</a></td>
          <td class="separator"><a href="#developer-apis" data-placeholder="Developer APIs">Developer APIs</a></td>
          <td><a href="#community-guidelines" data-placeholder="Community Guidelines">Community Guidelines</a></td>
          <td class="separator"><a href="#terms" data-placeholder="Terms of Use">Terms of Use</a></td>
          <td><a href="#blog" data-placeholder="The YouTube blog">Blog</a></td>
        </tr>
        <tr>
          <td colspan="2">&nbsp;</td>
          <td class="separator"><a href="#advertising" data-placeholder="Advertising">Advertising</a></td>
          <td><a href="#youtube-on-your-site" data-placeholder="YouTube On Your Site">YouTube On Your Site</a></td>
          <td class="separator"><a href="#privacy" data-placeholder="Privacy Policy">Privacy Policy</a></td>
          <td><a href="#jobs" data-placeholder="Jobs">Jobs</a></td>
        </tr>
        <tr>
          <td colspan="2">&nbsp;</td>
          <td class="separator" colspan="2"><a href="#handbook" data-placeholder="YouTube Handbook">YouTube Handbook</a></td>
          <td class="separator" colspan="2">&nbsp;</td>
        </tr>
      </table>
    </div>
  </div>`;
}
