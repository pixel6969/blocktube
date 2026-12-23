// End-to-end Admin Panel checks. Start with a FRESH local database so the
// Owner account is seeded with its initial password ("admin"):
//   rm -rf .wrangler && npm run dev
//   node tests/admin-smoke.mjs
//
// Members are created through the public registration form with unique names.
// A test video and comment are inserted with `wrangler d1 execute --local`
// because public upload and watch pages are still placeholders.
import { execFileSync } from "node:child_process";

const base = process.env.BLOCKTUBE_URL || "http://127.0.0.1:8787";
const suffix = Date.now().toString(36).slice(-5);
const MEM1 = ("mem1_" + suffix).slice(0, 20);
const MEM2 = ("mem2_" + suffix).slice(0, 20);
const MEM3 = ("mem3_" + suffix).slice(0, 20);
const MEM4 = ("mem4_" + suffix).slice(0, 20);
const OWNER_PASSWORD = "OwnerPass123";
const MEMBER_PASSWORD = "Password123";
const VIDEO_TITLE = "Smoke Test Video " + suffix;
const VIDEO_DESC = "Video description " + suffix;
const COMMENT_BODY = "Smoke comment <i>tag</i> & " + suffix;
const ANNOUNCE_TITLE = "Smoke Announcement " + suffix;
const ANNOUNCE_BODY = "Announcement body " + suffix;
const NOTICE_TEXT = "Smoke notice <b>bold</b> & " + suffix;
const WELCOME_TEXT = "Welcome aboard " + suffix;
let failures = 0;

function ok(name, cond, extra = "") {
  if (cond) {
    console.log("PASS", name);
  } else {
    failures += 1;
    console.log("FAIL", name, extra);
  }
}

function escRe(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function sqlStr(value) {
  return "'" + String(value).replace(/'/g, "''") + "'";
}

function d1(sql) {
  let out;
  try {
    out = execFileSync(
      "npx",
      ["wrangler", "d1", "execute", "DB", "--local", "--json", "--command", sql],
      {
        encoding: "utf8",
        env: { ...process.env, WRANGLER_SEND_METRICS: "false", CI: "1" },
        stdio: ["ignore", "pipe", "pipe"]
      }
    );
  } catch (error) {
    throw new Error("wrangler d1 execute failed: " + (error.stderr || error.message));
  }
  const start = out.indexOf("[");
  if (start < 0) {
    throw new Error("Unexpected wrangler d1 output: " + out.slice(0, 300));
  }
  const parsed = JSON.parse(out.slice(start));
  const rows = [];
  (Array.isArray(parsed) ? parsed : [parsed]).forEach(function (entry) {
    (entry.results || []).forEach(function (row) {
      rows.push(row);
    });
  });
  return rows;
}

function utcStampMinutesAgo(minutes) {
  const d = new Date(Date.now() - minutes * 60000);
  const p = (n) => String(n).padStart(2, "0");
  return d.getUTCFullYear() + "-" + p(d.getUTCMonth() + 1) + "-" + p(d.getUTCDate()) + "T" + p(d.getUTCHours()) + ":" + p(d.getUTCMinutes());
}

// Second precision, just in the past: the What's New box shows only the four
// newest items, so the announcement has to be newer than the rows created
// earlier in this test.
function utcStampSecondsAgo(seconds) {
  const d = new Date(Date.now() - seconds * 1000);
  const p = (n) => String(n).padStart(2, "0");
  return d.getUTCFullYear() + "-" + p(d.getUTCMonth() + 1) + "-" + p(d.getUTCDate()) + "T" + p(d.getUTCHours()) + ":" + p(d.getUTCMinutes()) + ":" + p(d.getUTCSeconds());
}

class Client {
  constructor() {
    this.jar = {};
  }

  keep(res) {
    for (const c of res.headers.getSetCookie()) {
      const [p] = c.split(";");
      const i = p.indexOf("=");
      const n = p.slice(0, i);
      const v = p.slice(i + 1);
      if (!v || /Max-Age=0/i.test(c)) delete this.jar[n];
      else this.jar[n] = v;
    }
  }

  cookie() {
    return Object.entries(this.jar).map(([k, v]) => k + "=" + v).join("; ");
  }

  async req(path, opts = {}) {
    const r = await fetch(base + path, {
      redirect: "manual",
      ...opts,
      headers: { ...(opts.headers || {}), cookie: this.cookie() }
    });
    this.keep(r);
    const buf = Buffer.from(await r.arrayBuffer());
    return {
      s: r.status,
      l: r.headers.get("location"),
      ct: r.headers.get("content-type"),
      headers: r.headers,
      buf,
      t: buf.toString("utf8")
    };
  }

  get(path) {
    return this.req(path);
  }

  postForm(path, fields) {
    return this.req(path, {
      method: "POST",
      body: new URLSearchParams(fields),
      headers: { "content-type": "application/x-www-form-urlencoded" }
    });
  }
}

function csrf(html) {
  const m = /name="csrf_token" value="([^"]+)"/.exec(html);
  return m ? m[1] : "";
}

async function register(c, username, extra = {}) {
  const g = await c.get("/register");
  return c.postForm("/register", {
    csrf_token: csrf(g.t),
    username,
    email: username + "@example.com",
    password: MEMBER_PASSWORD,
    confirmPassword: MEMBER_PASSWORD,
    ...extra
  });
}

async function login(c, identifier, password) {
  const g = await c.get("/login");
  return c.postForm("/login", { csrf_token: csrf(g.t), identifier, password });
}

function userIdFrom(html, username) {
  const m = new RegExp('/admin/users/(\\d+)"><b>' + escRe(username) + "</b>").exec(html);
  return m ? Number(m[1]) : 0;
}

// Only the Featured Videos list (not the What's New sidebar, which can also
// mention the same title).
function featuredRegion(html) {
  const start = html.indexOf('<div id="hpFeatured">');
  const end = html.indexOf('<div id="homepage-featured-more-bottom">');
  return start >= 0 && end > start ? html.slice(start, end) : "";
}

/* ---------- 1. Owner sign-in, forced password change, navigation ---------- */

const owner = new Client();
const anon = new Client();
const mem1 = new Client();
const mem2 = new Client();
const mem3 = new Client();
const mem4 = new Client();

let r = await anon.get("/admin");
ok("anonymous /admin returns access denied", r.s === 403 && r.t.includes("Access Denied"), r.s);
r = await anon.get("/admin/api/activity");
ok("anonymous live activity API returns 403", r.s === 403, String(r.s));
r = await anon.get("/admin/users");
ok("anonymous /admin/users returns 403", r.s === 403, String(r.s));
r = await anon.get("/");
ok("anonymous homepage loads", r.s === 200, String(r.s));
ok("anonymous homepage has no Admin Panel link", !r.t.includes("admin-panel-link") && !r.t.includes("Admin Panel"));
ok("anonymous homepage has no admin.css", !r.t.includes("admin.css"));

r = await login(owner, "tyrone", "admin");
ok("owner login with initial password redirects to forced password change", r.s === 303 && r.l === "/admin/password", r.s + " " + r.l);

r = await owner.get("/admin");
ok("owner is redirected from /admin until password changes", r.s === 302 && r.l === "/admin/password", r.s + " " + r.l);
r = await owner.get("/admin/users");
ok("owner is redirected from /admin/users until password changes", r.s === 302 && r.l === "/admin/password", r.s + " " + r.l);
r = await owner.get("/admin/api/activity");
ok("live activity API is blocked until password changes", r.s === 403, String(r.s));

r = await owner.get("/admin/password");
ok("forced password page renders with warning", r.s === 200 && r.t.includes("Password change required."), String(r.s));
let token = csrf(r.t);

r = await owner.postForm("/admin/password", { csrf_token: token, action: "change_password", current_password: "wrong", new_password: OWNER_PASSWORD, confirm_password: OWNER_PASSWORD });
ok("password change rejects wrong current password", r.s === 200 && r.t.includes("Your current password is incorrect."), String(r.s) + " " + r.t.slice(0, 80));
r = await owner.postForm("/admin/password", { csrf_token: token, action: "change_password", current_password: "admin", new_password: "abc", confirm_password: "abc" });
ok("password change rejects weak new password", r.s === 200 && r.t.includes("at least 8 characters"), String(r.s));
r = await owner.postForm("/admin/password", { csrf_token: token, action: "change_password", current_password: "admin", new_password: OWNER_PASSWORD, confirm_password: OWNER_PASSWORD + "x" });
ok("password change rejects mismatched confirmation", r.s === 200 && r.t.includes("The new passwords do not match."), String(r.s));
r = await owner.postForm("/admin/password", { csrf_token: token, action: "change_password", current_password: "admin", new_password: OWNER_PASSWORD });
ok("password change requires matching confirmation", r.s === 200 && r.t.includes("The new passwords do not match."), String(r.s));
r = await owner.postForm("/admin/password", { csrf_token: token, action: "change_password", current_password: "admin", new_password: OWNER_PASSWORD, confirm_password: OWNER_PASSWORD });
ok("owner changes initial password", r.s === 303 && r.l === "/admin?msg=password_changed", r.s + " " + r.l);

r = await owner.get(r.l);
ok("owner dashboard loads after password change", r.s === 200 && r.t.includes("BlockTube Administration") && r.t.includes("Platform Statistics"), String(r.s));
ok("owner dashboard shows welcome flash", r.t.includes("Password changed."));
ok("owner dashboard has no forced-change warning", !r.t.includes("Password change required."));
ok("owner dashboard shows real statistics tables", r.t.includes("Site Highlights") && r.t.includes("Website Activity Monitor") && r.t.includes("Recent Administrative Actions"));
ok("owner dashboard shows owner role", r.t.includes("(Owner)"));
token = csrf(r.t);

r = await owner.get("/admin/users?q=tyrone");
const ownerId = userIdFrom(r.t, "tyrone");
ok("owner account tyrone exists with Owner role", ownerId > 0 && /Owner/.test(r.t), String(ownerId));

r = await owner.get("/admin/password");
token = csrf(r.t);
r = await owner.postForm("/admin/password", { csrf_token: token, action: "change_password", current_password: OWNER_PASSWORD, new_password: OWNER_PASSWORD, confirm_password: OWNER_PASSWORD });
ok("new password must differ from current password", r.s === 200 && r.t.includes("different from your current password"), String(r.s));

r = await owner.postForm("/logout", { csrf_token: token });
ok("owner can sign out", r.s === 303 && r.l === "/", r.s + " " + r.l);
r = await login(owner, "tyrone", "admin");
ok("old initial password no longer works", r.s !== 303 && r.t.includes("Invalid username, email, or password."), r.s + " " + r.l);
r = await login(owner, "tyrone", OWNER_PASSWORD);
ok("owner signs in with new password", r.s === 303 && r.l === "/user/tyrone", r.s + " " + r.l);

r = await owner.get("/");
ok("owner homepage shows Admin Panel nav link", r.t.includes('id="admin-panel-link"') && r.t.includes("Admin Panel"));
ok("owner homepage has no literal old branding", !r.t.includes("YouTube") && !r.t.includes("2008"));
r = await owner.get("/admin/api/activity");
let liveJson = null;
try { liveJson = JSON.parse(r.t); } catch (_e) { liveJson = null; }
ok("owner live activity API returns JSON", r.s === 200 && /application\/json/.test(r.ct || "") && liveJson && typeof liveJson.html === "string" && Array.isArray(liveJson.items), r.s + " " + (r.ct || ""));

/* ---------- 2. Registration & ordinary-member boundaries ---------- */

r = await register(mem1, MEM1, { role: "owner", account_status: "active", must_change_password: "0" });
ok("member 1 registers", r.s === 303 && r.l === "/user/" + MEM1, r.s + " " + r.l);
r = await register(mem2, MEM2, { role: "admin" });
ok("member 2 registers", r.s === 303 && r.l === "/user/" + MEM2, r.s + " " + r.l);
r = await register(mem3, MEM3);
ok("member 3 registers", r.s === 303 && r.l === "/user/" + MEM3, r.s + " " + r.l);

r = await owner.get("/admin/users?q=" + encodeURIComponent(MEM1));
const mem1Id = userIdFrom(r.t, MEM1);
ok("registration ignored injected role fields (user stays User)", mem1Id > 0 && /<td>User<\/td>/.test(r.t) && !r.t.includes("Owner</td>"), String(mem1Id));
r = await owner.get("/admin/users?q=" + encodeURIComponent(MEM2));
const mem2Id = userIdFrom(r.t, MEM2);
ok("member 2 stays a User despite role=admin field", mem2Id > 0 && r.t.includes("<td>User</td>") && !r.t.includes("Administrator</td>"));
r = await owner.get("/admin/users?q=" + encodeURIComponent(MEM3));
const mem3Id = userIdFrom(r.t, MEM3);
ok("member 3 found in admin user search", mem3Id > 0, String(mem3Id));

for (const [label, client] of [["member 1", mem1], ["member 2", mem2], ["member 3", mem3]]) {
  r = await client.get("/admin");
  ok(label + " gets 403 at /admin", r.s === 403 && r.t.includes("Access Denied"), String(r.s));
  r = await client.get("/admin/api/activity");
  ok(label + " gets 403 at live activity API", r.s === 403, String(r.s));
  r = await client.get("/");
  ok(label + " homepage has no Admin Panel link", r.s === 200 && !r.t.includes("admin-panel-link"));
}

r = await mem2.get("/admin/users");
token = csrf(r.t);
r = await mem2.postForm("/admin/users/" + mem3Id, { csrf_token: token, action: "suspend_user", confirm: "1", reason: "self-promotion" });
ok("member cannot POST to admin user actions", r.s === 403 && r.t.includes("Access Denied"), String(r.s));
r = await mem2.postForm("/admin/settings", { csrf_token: token, action: "save_settings", website_name: "Hacked" });
ok("member cannot POST to admin settings", r.s === 403, String(r.s));
r = await mem2.postForm("/admin/homepage", { csrf_token: token, action: "save_announcement", title: "Hacked" });
ok("member cannot POST to homepage management", r.s === 403, String(r.s));
r = await mem2.get("/admin/settings");
ok("member cannot view admin settings", r.s === 403, String(r.s));

/* ---------- 3. Roles, owner protection, CSRF ---------- */

r = await owner.get("/admin/admins");
token = csrf(r.t);
ok("owner sees administrator management", r.s === 200 && r.t.includes("Administrator Management") && r.t.includes("Current Administrators"), String(r.s));

r = await owner.postForm("/admin/admins", { csrf_token: token, action: "promote_admin", user_id: String(mem1Id) });
ok("owner promotes member 1 to Administrator", r.s === 303 && r.l === "/admin/admins?msg=admin_promoted", r.s + " " + r.l);
r = await mem1.get("/admin");
ok("promoted member can open the Admin Panel", r.s === 200 && r.t.includes("BlockTube Administration"), String(r.s));
ok("administrator dashboard shows Administrator role", r.t.includes("(Administrator)"));
ok("administrator sees moderation tabs", r.t.includes('href="/admin/users"') && r.t.includes('href="/admin/reports"') && r.t.includes('href="/admin/videos"'));
ok("administrator does not see owner-only tabs", !r.t.includes('href="/admin/settings"') && !r.t.includes('href="/admin/homepage"'));
const adminToken = csrf(r.t);
r = await mem1.get("/");
ok("administrator homepage shows Admin Panel nav link", r.t.includes('id="admin-panel-link"'));

r = await mem1.get("/admin/settings");
ok("administrator cannot open settings", r.s === 403 && r.t.includes("Only the BlockTube Owner"), String(r.s));
r = await mem1.get("/admin/homepage");
ok("administrator cannot open homepage management", r.s === 403 && r.t.includes("Only the BlockTube Owner"), String(r.s));
r = await mem1.postForm("/admin/settings", { csrf_token: adminToken, action: "save_settings", website_name: "Hacked" });
ok("administrator POST to settings is rejected", r.s === 303 && r.l === "/admin?msg=not_allowed", r.s + " " + r.l);
r = await mem1.postForm("/admin/homepage", { csrf_token: adminToken, action: "save_announcement", title: "Hacked", body: "x", published_at: utcStampMinutesAgo(1) });
ok("administrator POST to homepage management is rejected", r.s === 303 && r.l === "/admin?msg=not_allowed", r.s + " " + r.l);

r = await mem1.postForm("/admin/admins", { csrf_token: adminToken, action: "promote_admin", user_id: String(mem2Id) });
ok("administrator cannot promote another user", r.s === 303 && r.l === "/admin/admins?msg=not_allowed", r.s + " " + r.l);
r = await mem2.get("/admin");
ok("member 2 was not promoted by administrator", r.s === 403, String(r.s));
r = await mem1.postForm("/admin/admins", { csrf_token: adminToken, action: "demote_admin", user_id: String(ownerId), confirm: "1" });
ok("administrator cannot demote the owner", r.s === 303 && r.l === "/admin/admins?msg=not_allowed", r.s + " " + r.l);
r = await owner.get("/admin");
ok("owner still has full access", r.s === 200 && r.t.includes("(Owner)"), String(r.s));

// Owner protection against an Administrator.
r = await mem1.postForm("/admin/users/" + ownerId, { csrf_token: adminToken, action: "suspend_user", confirm: "1", reason: "nope" });
ok("administrator cannot suspend the owner", r.s === 303 && r.l === "/admin/users/" + ownerId + "?msg=not_allowed", r.s + " " + r.l);
r = await mem1.postForm("/admin/users/" + ownerId, { csrf_token: adminToken, action: "delete_user", confirm: "1" });
ok("administrator cannot delete the owner", r.s === 303 && r.l === "/admin/users/" + ownerId + "?msg=not_allowed", r.s + " " + r.l);
r = await mem1.postForm("/admin/users/" + ownerId, { csrf_token: adminToken, action: "update_user", display_name: "Pwned", email: "tyrone@blocktube.local", channel_description: "x" });
ok("administrator cannot edit the owner", r.s === 303 && r.l === "/admin/users/" + ownerId + "?msg=not_allowed", r.s + " " + r.l);
r = await owner.get("/admin/users/" + ownerId);
ok("owner account is unchanged and not protected against itself wrongly", r.s === 200 && !r.t.includes("Pwned") && r.t.includes("Active") && r.t.includes("Owner"));

// Owner promotes member 2, then administrator 1 cannot moderate a peer.
r = await owner.get("/admin/admins");
token = csrf(r.t);
r = await owner.postForm("/admin/admins", { csrf_token: token, action: "promote_admin", user_id: String(mem2Id) });
ok("owner promotes member 2", r.s === 303 && r.l === "/admin/admins?msg=admin_promoted", r.s + " " + r.l);
r = await mem1.postForm("/admin/users/" + mem2Id, { csrf_token: adminToken, action: "suspend_user", confirm: "1" });
ok("administrator cannot suspend another administrator", r.s === 303 && r.l === "/admin/users/" + mem2Id + "?msg=not_allowed", r.s + " " + r.l);
r = await mem1.postForm("/admin/users/" + mem2Id, { csrf_token: adminToken, action: "delete_user", confirm: "1" });
ok("administrator cannot delete another administrator", r.s === 303 && r.l === "/admin/users/" + mem2Id + "?msg=not_allowed", r.s + " " + r.l);
r = await mem1.postForm("/admin/users/" + mem2Id, { csrf_token: adminToken, action: "update_user", display_name: "Changed", email: MEM2 + "@example.com", channel_description: "x" });
ok("administrator cannot edit another administrator", r.s === 303 && r.l === "/admin/users/" + mem2Id + "?msg=not_allowed", r.s + " " + r.l);
r = await mem2.get("/admin");
ok("member 2 (now Administrator) can open the Admin Panel", r.s === 200, String(r.s));

r = await owner.postForm("/admin/admins", { csrf_token: token, action: "demote_admin", user_id: String(mem2Id) });
ok("demoting an administrator requires confirmation", r.s === 303 && r.l === "/admin/admins?msg=confirm_required", r.s + " " + r.l);
r = await mem2.get("/admin");
ok("member 2 is still an administrator without confirmation", r.s === 200, String(r.s));
r = await owner.postForm("/admin/admins", { csrf_token: token, action: "demote_admin", user_id: String(mem2Id), confirm: "1" });
ok("owner demotes member 2 with confirmation", r.s === 303 && r.l === "/admin/admins?msg=admin_demoted", r.s + " " + r.l);
r = await mem2.get("/admin");
ok("demoted member loses Admin Panel access", r.s === 403, String(r.s));
r = await mem2.get("/");
ok("demoted member loses Admin Panel nav link", !r.t.includes("admin-panel-link"));

// Owner cannot remove or demote itself.
r = await owner.get("/admin/users/" + ownerId);
token = csrf(r.t);
r = await owner.postForm("/admin/users/" + ownerId, { csrf_token: token, action: "suspend_user", confirm: "1" });
ok("owner cannot suspend itself", r.s === 303 && r.l === "/admin/users/" + ownerId + "?msg=not_allowed", r.s + " " + r.l);
r = await owner.postForm("/admin/users/" + ownerId, { csrf_token: token, action: "delete_user", confirm: "1" });
ok("owner cannot delete itself", r.s === 303 && r.l === "/admin/users/" + ownerId + "?msg=not_allowed", r.s + " " + r.l);
r = await owner.postForm("/admin/admins", { csrf_token: token, action: "demote_admin", user_id: String(ownerId), confirm: "1" });
ok("owner cannot demote itself", r.s === 303 && r.l === "/admin/admins?msg=not_allowed", r.s + " " + r.l);
r = await owner.get("/admin");
ok("owner still active after self-protection checks", r.s === 200, String(r.s));
token = csrf(r.t);

// CSRF and method checks on admin POST endpoints.
r = await mem1.postForm("/admin/users/" + mem3Id, { csrf_token: "not-a-real-token", action: "suspend_user", confirm: "1" });
ok("admin POST with bad CSRF token is refused", r.s === 403 && r.t.includes("could not be verified"), String(r.s));
r = await mem1.postForm("/admin/users/" + mem3Id, { action: "suspend_user", confirm: "1" });
ok("admin POST with missing CSRF token is refused", r.s === 403, String(r.s));
r = await mem1.req("/admin", { method: "PUT" });
ok("unsupported method on /admin returns 405", r.s === 405, String(r.s));

/* ---------- 4. Real content rows for moderation tests ---------- */

const seededVideo = d1(
  "INSERT INTO videos (user_id, title, description, views, rating) VALUES (" + mem3Id + ", " + sqlStr(VIDEO_TITLE) + ", " + sqlStr(VIDEO_DESC) + ", 77, 4.5) RETURNING id"
);
const videoId = seededVideo[0] ? Number(seededVideo[0].id) : 0;
ok("test video inserted for moderation tests", videoId > 0, JSON.stringify(seededVideo));
const seededComment = d1(
  "INSERT INTO comments (video_id, user_id, body) VALUES (" + videoId + ", " + mem3Id + ", " + sqlStr(COMMENT_BODY) + ") RETURNING id"
);
const commentId = seededComment[0] ? Number(seededComment[0].id) : 0;
ok("test comment inserted for moderation tests", commentId > 0, JSON.stringify(seededComment));

/* ---------- 5. Video management & homepage featuring ---------- */

r = await mem1.get("/admin/videos?q=" + encodeURIComponent(VIDEO_TITLE));
ok("administrator can search videos", r.s === 200 && r.t.includes(VIDEO_TITLE), String(r.s));
r = await mem1.get("/admin/videos/" + videoId);
ok("administrator video detail loads", r.s === 200 && r.t.includes(VIDEO_TITLE) && r.t.includes(VIDEO_DESC), String(r.s));

r = await mem1.postForm("/admin/videos", { csrf_token: adminToken, action: "feature_video", video_id: String(videoId) });
ok("administrator features a video", r.s === 303 && r.l === "/admin/videos?msg=video_featured", r.s + " " + r.l);
r = await anon.get("/");
ok("featured video appears on homepage Featured list", r.s === 200 && featuredRegion(r.t).includes(VIDEO_TITLE) && featuredRegion(r.t).includes("/watch?v=" + videoId));
ok("featured video shows real view count", r.t.includes("77 views"));

r = await owner.get("/admin/homepage");
token = csrf(r.t);
ok("owner homepage management lists the featured video", r.s === 200 && r.t.includes("Featured Videos") && r.t.includes(VIDEO_TITLE));
ok("featured video appears in owner featured table", new RegExp('/admin/videos/' + videoId + '">' + escRe(VIDEO_TITLE)).test(r.t));

r = await owner.postForm("/admin/homepage", { csrf_token: token, action: "save_homepage_settings", featured_user_id: String(mem3Id), homepage_notice: NOTICE_TEXT, welcome_message: WELCOME_TEXT, welcome_enabled: "1" });
ok("owner saves featured user, notice and welcome message", r.s === 303 && r.l === "/admin/homepage?msg=featured_user_saved", r.s + " " + r.l);
r = await anon.get("/");
ok("homepage notice is shown and escaped", r.t.includes("Important Notice:") && r.t.includes("Smoke notice &lt;b&gt;bold&lt;/b&gt; &amp; " + suffix), "");
ok("homepage welcome message is shown", r.t.includes("Welcome to BlockTube:") && r.t.includes(WELCOME_TEXT));
ok("homepage featured user block is shown", r.t.includes('id="homepage-featured-user-block"') && r.t.includes('href="/user/' + MEM3 + '"'));
ok("anonymous homepage still has no Admin Panel link after owner setup", !r.t.includes("admin-panel-link"));

r = await owner.postForm("/admin/homepage", { csrf_token: token, action: "feature_channel", user_id: String(mem3Id) });
ok("owner features a channel", r.s === 303 && r.l === "/admin/homepage?msg=channel_featured", r.s + " " + r.l);
r = await owner.get("/admin/homepage");
token = csrf(r.t);
ok("featured channel is marked in admin", new RegExp('name="action" value="unfeature_channel"><input type="hidden" name="user_id" value="' + mem3Id + '"').test(r.t));
r = await owner.postForm("/admin/homepage", { csrf_token: token, action: "unfeature_channel", user_id: String(mem3Id) });
ok("owner unfeatures a channel", r.s === 303 && r.l === "/admin/homepage?msg=channel_unfeatured", r.s + " " + r.l);

r = await owner.postForm("/admin/homepage", { csrf_token: token, action: "unfeature_video", video_id: String(videoId) });
ok("owner unfeatures a video", r.s === 303 && r.l === "/admin/homepage?msg=video_unfeatured", r.s + " " + r.l);
r = await anon.get("/");
ok("unfeatured video leaves the homepage Featured list", !featuredRegion(r.t).includes(VIDEO_TITLE));
r = await mem1.postForm("/admin/videos", { csrf_token: adminToken, action: "feature_video", video_id: String(videoId) });
ok("administrator features the video again", r.s === 303 && r.l === "/admin/videos?msg=video_featured", r.s + " " + r.l);

r = await mem1.postForm("/admin/videos/" + videoId, { csrf_token: adminToken, action: "remove_video", reason: "smoke removal" });
ok("removing a video requires confirmation", r.s === 303 && r.l === "/admin/videos/" + videoId + "?msg=confirm_required", r.s + " " + r.l);
r = await anon.get("/user/" + MEM3);
ok("video is still public without confirmation", r.s === 200 && r.t.includes(VIDEO_TITLE), String(r.s));
r = await mem1.postForm("/admin/videos/" + videoId, { csrf_token: adminToken, action: "remove_video", confirm: "1", reason: "smoke removal" });
ok("administrator removes a video with confirmation", r.s === 303 && r.l === "/admin/videos/" + videoId + "?msg=video_removed", r.s + " " + r.l);
r = await anon.get("/user/" + MEM3);
ok("removed video is hidden from the public channel", r.s === 200 && !r.t.includes(VIDEO_TITLE));
r = await owner.get("/admin/videos?filter=removed&q=" + encodeURIComponent(VIDEO_TITLE));
ok("removed video is listed in admin with Removed status", r.t.includes(VIDEO_TITLE) && r.t.includes("Removed"));
r = await anon.get("/");
ok("removed video is hidden from the homepage", !r.t.includes(VIDEO_TITLE));
r = await mem1.get("/admin/videos/" + videoId);
ok("removed video detail shows removal reason and history", r.s === 200 && r.t.includes("smoke removal") && r.t.includes("Removed video") && r.t.includes("Restore Video"), String(r.s));
r = await mem1.postForm("/admin/videos/" + videoId, { csrf_token: adminToken, action: "restore_video" });
ok("administrator restores a video", r.s === 303 && r.l === "/admin/videos/" + videoId + "?msg=video_restored", r.s + " " + r.l);
r = await anon.get("/user/" + MEM3);
ok("restored video is public again", r.s === 200 && r.t.includes(VIDEO_TITLE), String(r.s));
r = await mem1.postForm("/admin/videos/" + videoId, { csrf_token: adminToken, action: "feature_video", video_id: String(videoId) });
ok("administrator re-features the restored video", r.s === 303 && r.l === "/admin/videos/" + videoId + "?msg=video_featured", r.s + " " + r.l);

/* ---------- 6. Comment moderation & What's New ---------- */

r = await anon.get("/");
ok("What's New shows the latest comment", r.s === 200 && r.t.includes("Smoke comment &lt;i&gt;tag&lt;/i&gt; &amp; " + suffix) && r.t.includes("Commented by"));

r = await mem1.get("/admin/comments?q=" + encodeURIComponent("Smoke comment"));
ok("administrator can search comments", r.s === 200 && r.t.includes("Smoke comment &lt;i&gt;tag&lt;/i&gt;"), String(r.s));
let commentField = /name="comment_id" value="(\d+)"/.exec(r.t);
ok("comment moderation row targets the seeded comment", Boolean(commentField) && Number(commentField[1]) === commentId, commentField ? commentField[1] : "none");
r = await mem1.postForm("/admin/comments", { csrf_token: adminToken, action: "remove_comment", comment_id: String(commentId), reason: "spam" });
ok("removing a comment requires confirmation", r.s === 303 && r.l === "/admin/comments?msg=confirm_required", r.s + " " + r.l);
r = await mem1.postForm("/admin/comments", { csrf_token: adminToken, action: "remove_comment", comment_id: String(commentId), confirm: "1", reason: "spam" });
ok("administrator removes a comment", r.s === 303 && r.l === "/admin/comments?msg=comment_removed", r.s + " " + r.l);
r = await anon.get("/");
ok("removed comment is hidden from What's New", !r.t.includes("Smoke comment &lt;i&gt;tag&lt;/i&gt;"));
r = await mem1.get("/admin/comments?filter=removed&q=" + encodeURIComponent("Smoke comment"));
ok("removed comment is listed as Removed", r.t.includes("Smoke comment") && r.t.includes("Removed"));
r = await mem1.postForm("/admin/comments", { csrf_token: adminToken, action: "restore_comment", comment_id: String(commentId) });
ok("administrator restores a comment", r.s === 303 && r.l === "/admin/comments?msg=comment_restored", r.s + " " + r.l);
r = await anon.get("/");
ok("restored comment returns to What's New", r.t.includes("Smoke comment &lt;i&gt;tag&lt;/i&gt; &amp; " + suffix));

/* ---------- 7. Public reports & moderation from reports ---------- */

function reportIdByDetails(details) {
  const rows = d1("SELECT id FROM reports WHERE details = " + sqlStr(details) + " ORDER BY id DESC LIMIT 1");
  return rows[0] ? Number(rows[0].id) : 0;
}

// Guest reports a video.
const guest = new Client();
r = await guest.get("/report?type=video&id=" + videoId);
ok("anonymous report form loads for a video", r.s === 200 && r.t.includes(VIDEO_TITLE) && r.t.includes("Smoke Test Video"), String(r.s));
let guestToken = csrf(r.t);
r = await guest.postForm("/report", { csrf_token: "bad-token-value", type: "video", target_id: String(videoId), reason: "spam", details: "guest-report-video-" + suffix + " <script>alert(1)</script>" });
ok("guest report with bad CSRF is refused", r.s === 403, String(r.s));
r = await guest.get("/report?type=video&id=" + videoId);
guestToken = csrf(r.t);
r = await guest.postForm("/report", { csrf_token: guestToken, type: "video", target_id: String(videoId), reason: "spam", details: "guest-report-video-" + suffix + " <script>alert(1)</script>" });
ok("guest report submits and redirects to confirmation", r.s === 303 && r.l === "/report?type=video&id=" + videoId + "&submitted=1", r.s + " " + r.l);
r = await guest.get(r.l);
ok("report confirmation page is shown", r.s === 200 && r.t.includes("Thank you. Your report has been sent") && !r.t.includes('action="/report"'), String(r.s));
const videoReportId = reportIdByDetails("guest-report-video-" + suffix + " <script>alert(1)</script>");
ok("video report stored in database", videoReportId > 0, String(videoReportId));

r = await mem1.get("/admin/reports");
ok("report appears in Admin Reports", r.s === 200 && r.t.includes(VIDEO_TITLE) && r.t.includes("guest-report-video-" + suffix), String(r.s));
ok("report details are HTML-escaped in admin", r.t.includes("&lt;script&gt;alert(1)&lt;/script&gt;") && !r.t.includes("<script>alert(1)</script>"));
ok("guest reports are labelled Guest", r.t.includes("Guest"));
r = await mem1.postForm("/admin/reports", { csrf_token: adminToken, action: "report_remove_content", report_id: String(videoReportId) });
ok("removing reported content requires confirmation", r.s === 303 && r.l === "/admin/reports?msg=confirm_required", r.s + " " + r.l);
r = await mem1.postForm("/admin/reports", { csrf_token: adminToken, action: "report_remove_content", report_id: String(videoReportId), confirm: "1" });
ok("administrator removes reported video and resolves report", r.s === 303 && r.l === "/admin/reports?msg=report_action_done", r.s + " " + r.l);
r = await anon.get("/user/" + MEM3);
ok("reported video is hidden after removal", !r.t.includes(VIDEO_TITLE));
r = await mem1.get("/admin/reports?filter=resolved");
ok("resolved report is listed under Resolved", r.t.includes(VIDEO_TITLE) && r.t.includes("Resolved") && r.t.includes("Video removed"));
r = await mem1.get("/admin/videos/" + videoId);
r = await mem1.postForm("/admin/videos/" + videoId, { csrf_token: adminToken, action: "restore_video" });
ok("video restored after report moderation", r.s === 303 && r.l === "/admin/videos/" + videoId + "?msg=video_restored", r.s + " " + r.l);

// Member reports a comment; admin dismisses.
r = await mem2.get("/report?type=comment&id=" + commentId);
ok("member report form loads for a comment", r.s === 200 && r.t.includes("Smoke comment"), String(r.s));
let mem2Token = csrf(r.t);
r = await mem2.postForm("/report", { csrf_token: mem2Token, type: "comment", target_id: String(commentId), reason: "harassment", details: "member-report-comment-" + suffix });
ok("member comment report submits", r.s === 303 && r.l === "/report?type=comment&id=" + commentId + "&submitted=1", r.s + " " + r.l);
const commentReportId = reportIdByDetails("member-report-comment-" + suffix);
r = await mem1.get("/admin/reports");
ok("comment report shows reporter username", r.t.includes("member-report-comment-" + suffix) && r.t.includes(MEM2));
r = await mem1.postForm("/admin/reports", { csrf_token: adminToken, action: "dismiss_report", report_id: String(commentReportId), note: "not a violation" });
ok("administrator dismisses a report", r.s === 303 && r.l === "/admin/reports?msg=report_dismissed", r.s + " " + r.l);
r = await mem1.get("/admin/reports?filter=dismissed");
ok("dismissed report is listed with note", r.t.includes("member-report-comment-" + suffix) && r.t.includes("not a violation") && r.t.includes("Dismissed"));
r = await mem1.postForm("/admin/reports", { csrf_token: adminToken, action: "resolve_report", report_id: String(commentReportId) });
ok("already-closed report cannot be resolved again", r.s === 303 && r.l === "/admin/reports?msg=invalid", r.s + " " + r.l);

// Guest reports a member; admin suspends through the report.
const guest2 = new Client();
r = await guest2.get("/report?type=user&id=" + mem3Id);
ok("report form loads for a user account", r.s === 200 && r.t.includes(MEM3), String(r.s));
let guest2Token = csrf(r.t);
r = await guest2.postForm("/report", { csrf_token: guest2Token, type: "user", target_id: String(mem3Id), reason: "impersonation", details: "guest-report-user-" + suffix });
ok("guest user report submits", r.s === 303 && r.l === "/report?type=user&id=" + mem3Id + "&submitted=1", r.s + " " + r.l);
const userReportId = reportIdByDetails("guest-report-user-" + suffix);
r = await mem1.postForm("/admin/reports", { csrf_token: adminToken, action: "report_suspend_user", report_id: String(userReportId) });
ok("suspending a reported user requires confirmation", r.s === 303 && r.l === "/admin/reports?msg=confirm_required", r.s + " " + r.l);
r = await mem1.postForm("/admin/reports", { csrf_token: adminToken, action: "report_suspend_user", report_id: String(userReportId), confirm: "1" });
ok("administrator suspends reported user and resolves report", r.s === 303 && r.l === "/admin/reports?msg=report_action_done", r.s + " " + r.l);
r = await mem3.get("/account/profile");
ok("suspended member's session is signed out", r.s === 302 && r.l === "/login", r.s + " " + r.l);
r = await anon.get("/user/" + MEM3);
ok("suspended member's channel is hidden", r.s === 404, String(r.s));
r = await login(mem3, MEM3, MEMBER_PASSWORD);
ok("suspended member cannot sign in", r.s === 403 && r.t.includes("suspended"), r.s + " " + r.l);
r = await owner.get("/admin/users/" + mem3Id);
ok("owner user detail shows suspended state and reason", r.s === 200 && r.t.includes("Suspended") && r.t.includes("Reported: impersonation"), String(r.s));
token = csrf(r.t);
r = await owner.postForm("/admin/users/" + mem3Id, { csrf_token: token, action: "restore_user" });
ok("owner restores suspended member", r.s === 303 && r.l === "/admin/users/" + mem3Id + "?msg=user_restored", r.s + " " + r.l);
r = await login(mem3, MEM3, MEMBER_PASSWORD);
ok("restored member can sign in again", r.s === 303 && r.l === "/user/" + MEM3, r.s + " " + r.l);

// A report against the Owner cannot be used to suspend the Owner.
const guest3 = new Client();
r = await guest3.get("/report?type=user&id=" + ownerId);
let guest3Token = csrf(r.t);
r = await guest3.postForm("/report", { csrf_token: guest3Token, type: "user", target_id: String(ownerId), reason: "spam", details: "guest-report-owner-" + suffix });
const ownerReportId = reportIdByDetails("guest-report-owner-" + suffix);
r = await mem1.get("/admin/reports");
ok("report against owner hides destructive moderation action", r.s === 200 && !new RegExp('name="report_id" value="' + ownerReportId + '"[^>]*>[\\s\\S]{0,400}?report_suspend_user').test(r.t));
r = await mem1.postForm("/admin/reports", { csrf_token: adminToken, action: "report_suspend_user", report_id: String(ownerReportId), confirm: "1" });
ok("administrator cannot suspend the owner via a report", r.s === 303 && r.l === "/admin/reports?msg=not_allowed", r.s + " " + r.l);
r = await owner.get("/admin");
ok("owner account survives the report", r.s === 200, String(r.s));
token = csrf(r.t);
r = await owner.postForm("/admin/reports", { csrf_token: token, action: "resolve_report", report_id: String(ownerReportId), note: "no action" });
ok("owner resolves the report against itself", r.s === 303 && r.l === "/admin/reports?msg=report_resolved", r.s + " " + r.l);

/* ---------- 8. User management ---------- */

r = await owner.get("/admin/users/" + mem3Id);
token = csrf(r.t);
r = await owner.postForm("/admin/users/" + mem3Id, { csrf_token: token, action: "update_user", display_name: "Member Three " + suffix, email: "not-an-email", channel_description: "desc" });
ok("user update rejects an invalid email", r.s === 200 && r.t.includes("Please enter a valid email address."), String(r.s));
r = await owner.postForm("/admin/users/" + mem3Id, { csrf_token: token, action: "update_user", display_name: "", email: MEM3 + "@example.com", channel_description: "desc" });
ok("user update rejects an empty display name", r.s === 200 && r.t.includes("Please enter a display name."), String(r.s));
r = await owner.postForm("/admin/users/" + mem3Id, { csrf_token: token, action: "update_user", display_name: "Member Three " + suffix, email: "tyrone@blocktube.local", channel_description: "desc" });
ok("user update rejects a duplicate email", r.s === 200 && r.t.includes("already exists"), String(r.s));
r = await owner.postForm("/admin/users/" + mem3Id, { csrf_token: token, action: "update_user", display_name: "Member Three " + suffix, email: MEM3 + "@example.com", channel_description: "Edited by the owner " + suffix });
ok("owner updates user information", r.s === 303 && r.l === "/admin/users/" + mem3Id + "?msg=user_updated", r.s + " " + r.l);
r = await anon.get("/user/" + MEM3);
ok("edited display name and description appear on the channel", r.s === 200 && r.t.includes("Member Three " + suffix) && r.t.includes("Edited by the owner " + suffix), String(r.s));

r = await owner.postForm("/admin/users/" + mem3Id, { csrf_token: token, action: "suspend_user", reason: "No confirmation" });
ok("suspending a user requires confirmation", r.s === 303 && r.l === "/admin/users/" + mem3Id + "?msg=confirm_required", r.s + " " + r.l);
r = await owner.postForm("/admin/users/" + mem3Id, { csrf_token: token, action: "suspend_user", confirm: "1", reason: "Repeated spam" });
ok("owner suspends a member with confirmation", r.s === 303 && r.l === "/admin/users/" + mem3Id + "?msg=user_suspended", r.s + " " + r.l);
r = await owner.get("/admin/users?q=" + encodeURIComponent(MEM3));
ok("suspended user is marked in user list", r.t.includes("Suspended"), "");
r = await owner.postForm("/admin/users/" + mem3Id, { csrf_token: token, action: "restore_user" });
ok("owner restores the member", r.s === 303 && r.l === "/admin/users/" + mem3Id + "?msg=user_restored", r.s + " " + r.l);
r = await login(mem3, MEM3, MEMBER_PASSWORD);
ok("manually restored member can sign in", r.s === 303, r.s + " " + r.l);

// Member 4: register, then delete with confirmation.
r = await register(mem4, MEM4);
ok("member 4 registers for deletion test", r.s === 303 && r.l === "/user/" + MEM4, r.s + " " + r.l);
r = await owner.get("/admin/users?q=" + encodeURIComponent(MEM4));
const mem4Id = userIdFrom(r.t, MEM4);
r = await owner.get("/admin/users/" + mem4Id);
token = csrf(r.t);
r = await owner.postForm("/admin/users/" + mem4Id, { csrf_token: token, action: "delete_user" });
ok("deleting a user requires confirmation", r.s === 303 && r.l === "/admin/users/" + mem4Id + "?msg=confirm_required", r.s + " " + r.l);
r = await owner.postForm("/admin/users/" + mem4Id, { csrf_token: token, action: "delete_user", confirm: "1" });
ok("owner deletes a user with confirmation", r.s === 303 && r.l === "/admin/users?msg=user_deleted", r.s + " " + r.l);
r = await mem4.get("/account/profile");
ok("deleted user's session no longer works", r.s === 302 && r.l === "/login", r.s + " " + r.l);
r = await login(mem4, MEM4, MEMBER_PASSWORD);
ok("deleted user cannot sign in", r.s !== 303 && r.t.includes("Invalid username, email, or password."), r.s + " " + r.l);
r = await owner.get("/admin/users/" + mem4Id);
ok("deleted user detail returns 404", r.s === 404, String(r.s));
r = await owner.get("/admin/users/" + mem3Id);
token = csrf(r.t);

/* ---------- 9. Announcements, What's New, and homepage content ---------- */

r = await owner.get("/admin/homepage");
token = csrf(r.t);
r = await owner.postForm("/admin/homepage", { csrf_token: token, action: "save_announcement", title: ANNOUNCE_TITLE, body: ANNOUNCE_BODY, link_url: "javascript:alert(1)", kind: "announcement", published_at: utcStampSecondsAgo(1), is_published: "1" });
ok("announcement rejects unsafe link URLs", r.s === 303 && r.l === "/admin/homepage?msg=invalid", r.s + " " + r.l);
r = await owner.postForm("/admin/homepage", { csrf_token: token, action: "save_announcement", title: "", body: ANNOUNCE_BODY, link_url: "", kind: "announcement", published_at: utcStampSecondsAgo(1), is_published: "1" });
ok("announcement requires a title", r.s === 303 && r.l === "/admin/homepage?msg=invalid", r.s + " " + r.l);
r = await owner.postForm("/admin/homepage", { csrf_token: token, action: "save_announcement", title: ANNOUNCE_TITLE, body: ANNOUNCE_BODY, link_url: "/user/" + MEM3, kind: "announcement", published_at: utcStampSecondsAgo(1), is_published: "1" });
ok("owner publishes an announcement", r.s === 303 && r.l === "/admin/homepage?msg=announcement_saved", r.s + " " + r.l);
r = await anon.get("/");
ok("published announcement appears in What's New", r.t.includes(ANNOUNCE_TITLE) && r.t.includes(ANNOUNCE_BODY));
const annRows = d1("SELECT id FROM site_announcements WHERE title = " + sqlStr(ANNOUNCE_TITLE) + " ORDER BY id DESC LIMIT 1");
const annId = annRows[0] ? Number(annRows[0].id) : 0;
ok("announcement stored in database", annId > 0, String(annId));

r = await owner.postForm("/admin/homepage", { csrf_token: token, action: "toggle_announcement", announcement_id: String(annId) });
ok("owner unpublishes an announcement", r.s === 303 && r.l === "/admin/homepage?msg=announcement_toggled", r.s + " " + r.l);
r = await anon.get("/");
ok("unpublished announcement is hidden from What's New", !r.t.includes(ANNOUNCE_TITLE));
r = await owner.postForm("/admin/homepage", { csrf_token: token, action: "toggle_announcement", announcement_id: String(annId) });
r = await anon.get("/");
ok("republished announcement returns to What's New", r.t.includes(ANNOUNCE_TITLE));
r = await owner.postForm("/admin/homepage", { csrf_token: token, action: "save_announcement", announcement_id: String(annId), title: ANNOUNCE_TITLE + " edited", body: ANNOUNCE_BODY, link_url: "", kind: "welcome", published_at: utcStampSecondsAgo(1), is_published: "1" });
ok("owner edits an announcement", r.s === 303 && r.l === "/admin/homepage?msg=announcement_saved", r.s + " " + r.l);
r = await anon.get("/");
ok("welcome-kind announcement is not shown in What's New", !r.t.includes(ANNOUNCE_TITLE + " edited"));
r = await owner.postForm("/admin/homepage", { csrf_token: token, action: "delete_announcement", announcement_id: String(annId) });
ok("deleting an announcement requires confirmation", r.s === 303 && r.l === "/admin/homepage?msg=confirm_required", r.s + " " + r.l);
r = await owner.postForm("/admin/homepage", { csrf_token: token, action: "delete_announcement", announcement_id: String(annId), confirm: "1" });
ok("owner deletes an announcement", r.s === 303 && r.l === "/admin/homepage?msg=announcement_deleted", r.s + " " + r.l);
r = await owner.get("/admin/homepage");
ok("deleted announcement is gone from owner management", !r.t.includes(ANNOUNCE_TITLE));
token = csrf(r.t);

/* ---------- 10. Website settings, registration toggle, maintenance ---------- */

function settingsFields(over = {}) {
  return {
    csrf_token: token,
    action: "save_settings",
    website_name: "BlockTube",
    website_description: "Share your videos with friends, family, and the world",
    maintenance_message: "BlockTube is down for scheduled maintenance. Please check back again soon.",
    homepage_notice: "",
    welcome_message: "",
    max_upload_mb: "100",
    allowed_upload_formats: "mp4, webm, mov, avi",
    default_user_permissions: "standard",
    registration_enabled: "1",
    ...over
  };
}

r = await owner.get("/admin/settings");
ok("owner can open website settings", r.s === 200 && r.t.includes("Website Settings") && r.t.includes("Maintenance Mode"), String(r.s));
token = csrf(r.t);
r = await owner.postForm("/admin/settings", settingsFields({ website_name: "" }));
ok("settings reject an empty website name", r.s === 200 && r.t.includes("Please enter a website name."), String(r.s));
r = await owner.postForm("/admin/settings", settingsFields({ max_upload_mb: "0" }));
ok("settings reject an invalid upload limit", r.s === 200 && r.t.includes("whole number between 1 and 2048"), String(r.s));
r = await owner.postForm("/admin/settings", settingsFields({ allowed_upload_formats: "exe!!" }));
ok("settings reject invalid upload formats", r.s === 200 && r.t.includes("Enter 1-12 comma-separated formats"), String(r.s));
r = await owner.postForm("/admin/settings", settingsFields({ featured_user_id: "99999999" }));
ok("settings reject an unknown featured user", r.s === 200 && r.t.includes("Choose an active user."), String(r.s));
const settingsSent = settingsFields({ website_name: "BlockTube Test", website_description: "A smoke-test description " + suffix });
delete settingsSent.registration_enabled;
r = await owner.postForm("/admin/settings", settingsSent);
ok("owner saves settings with registration disabled", r.s === 303 && r.l === "/admin/settings?msg=settings_saved", r.s + " " + r.l);
r = await anon.get("/");
ok("site name and description update homepage title/meta", r.s === 200 && r.t.includes("<title>BlockTube Test - Broadcast Yourself.</title>") && r.t.includes('content="A smoke-test description ' + suffix + '"'), "");
ok("saved settings clear the old notice and welcome message", !r.t.includes("Important Notice:") && !r.t.includes("Welcome to BlockTube:"));
r = await anon.get("/register");
ok("registration page shows disabled message", r.s === 403 && r.t.includes("Registration Is Currently Disabled"), String(r.s));
let memX = new Client();
r = await memX.get("/register");
let regToken = csrf(r.t);
r = await memX.postForm("/register", { csrf_token: regToken, username: "blocked_" + suffix, email: "blocked_" + suffix + "@example.com", password: MEMBER_PASSWORD, confirmPassword: MEMBER_PASSWORD });
ok("registration POST is refused while disabled", r.s === 403 && r.t.includes("Registration Is Currently Disabled"), String(r.s));

r = await owner.get("/admin/settings");
token = csrf(r.t);
r = await owner.postForm("/admin/settings", settingsFields({ registration_enabled: "1", homepage_notice: NOTICE_TEXT, welcome_message: WELCOME_TEXT, welcome_enabled: "1", featured_user_id: String(mem3Id), max_upload_mb: "250", allowed_upload_formats: "mp4, .webm, MOV" }));
ok("owner re-enables registration and saves other settings", r.s === 303 && r.l === "/admin/settings?msg=settings_saved", r.s + " " + r.l);
r = await anon.get("/register");
ok("registration page works again", r.s === 200 && r.t.includes('id="register-form"'), String(r.s));
r = await owner.get("/admin/settings");
const formatsValue = /id="setting-formats"[^>]*value="([^"]*)"/.exec(r.t);
const uploadValue = /id="setting-max-upload"[^>]*value="([^"]*)"/.exec(r.t);
const siteNameValue = /id="setting-site-name"[^>]*value="([^"]*)"/.exec(r.t);
ok("saved settings are echoed back with normalized formats", r.s === 200 && siteNameValue && siteNameValue[1] === "BlockTube" && formatsValue && formatsValue[1] === "mp4, webm, mov" && uploadValue && uploadValue[1] === "250", r.s + " name=[" + (siteNameValue ? siteNameValue[1] : "missing") + "] formats=[" + (formatsValue ? formatsValue[1] : "missing") + "] size=[" + (uploadValue ? uploadValue[1] : "missing") + "]");
token = csrf(r.t);
r = await anon.get("/");
ok("notice/welcome/featured user saved through settings appear on homepage", r.t.includes("Important Notice:") && r.t.includes(WELCOME_TEXT) && r.t.includes('id="homepage-featured-user-block"'), "");

// Maintenance mode.
const maintSent = settingsFields({ maintenance_mode: "1", maintenance_message: "Back online shortly (" + suffix + ")." });
r = await owner.postForm("/admin/settings", maintSent);
ok("owner enables maintenance mode", r.s === 303 && r.l === "/admin/settings?msg=settings_saved", r.s + " " + r.l);
r = await anon.get("/");
ok("visitors see maintenance page with 503", r.s === 503 && r.t.includes("Back online shortly (" + suffix + ")"), String(r.s));
r = await anon.get("/user/" + MEM3);
ok("channel pages are gated during maintenance", r.s === 503, String(r.s));
r = await anon.get("/register");
ok("registration is gated during maintenance", r.s === 503, String(r.s));
r = await anon.get("/report?type=video&id=" + videoId);
ok("report form is gated during maintenance", r.s === 503, String(r.s));
r = await anon.get("/login");
ok("login stays open during maintenance", r.s === 200 && r.t.includes('id="login-form"'), String(r.s));
r = await mem1.get("/");
ok("administrator can still browse the site during maintenance", r.s === 200 && r.t.includes("homepage-main-content"), String(r.s));
r = await owner.get("/admin");
ok("owner can still use the Admin Panel during maintenance", r.s === 200, String(r.s));
r = await owner.get("/admin/settings");
token = csrf(r.t);
r = await owner.postForm("/admin/settings", settingsFields());
ok("owner disables maintenance mode", r.s === 303 && r.l === "/admin/settings?msg=settings_saved", r.s + " " + r.l);
r = await anon.get("/");
ok("public site returns after maintenance", r.s === 200 && r.t.includes("homepage-main-content"), String(r.s));

/* ---------- 11. Admin notes, activity log, final RBAC ---------- */

r = await owner.get("/admin/notes");
token = csrf(r.t);
r = await owner.postForm("/admin/notes", { csrf_token: token, action: "add_note", body: "Internal note <b>" + suffix + "</b>" });
ok("administrator adds a private note", r.s === 303 && r.l === "/admin/notes?msg=note_added", r.s + " " + r.l);
r = await owner.get("/admin/notes");
ok("note is shown escaped", r.t.includes("Internal note &lt;b&gt;" + suffix + "&lt;/b&gt;") && !r.t.includes("Internal note <b>"));
const noteRows = d1("SELECT id FROM admin_notes WHERE body LIKE " + sqlStr("%" + suffix + "%") + " ORDER BY id DESC LIMIT 1");
const noteId = noteRows[0] ? Number(noteRows[0].id) : 0;
r = await owner.postForm("/admin/notes", { csrf_token: token, action: "delete_note", note_id: String(noteId) });
ok("deleting a note requires confirmation", r.s === 303 && r.l === "/admin/notes?msg=confirm_required", r.s + " " + r.l);
r = await owner.postForm("/admin/notes", { csrf_token: token, action: "delete_note", note_id: String(noteId), confirm: "1" });
ok("administrator deletes a note", r.s === 303 && r.l === "/admin/notes?msg=note_deleted", r.s + " " + r.l);
r = await mem1.get("/admin/notes");
ok("administrators can view the notes page", r.s === 200 && r.t.includes("Admin Notes"), String(r.s));
r = await anon.get("/admin/notes");
ok("notes are not public", r.s === 403, String(r.s));

r = await owner.get("/admin/activity");
ok("activity log lists administrative actions", r.s === 200 && r.t.includes("user_suspend") && r.t.includes("video_remove") && r.t.includes("settings_update") && r.t.includes("announcement_create"), String(r.s));
r = await mem1.get("/admin/users/" + mem3Id);
ok("user detail shows account activity history", r.t.includes("Suspended " + MEM3) && r.t.includes("Restored " + MEM3));
r = await mem1.get("/admin/videos/" + videoId);
ok("video detail shows moderation history", r.t.includes("Removed video") && r.t.includes("Restored video") && r.t.includes("Featured video"));

r = await mem1.get("/admin/api/activity");
let liveAdmin = null;
try { liveAdmin = JSON.parse(r.t); } catch (_e) { liveAdmin = null; }
ok("administrator live activity API works", r.s === 200 && liveAdmin && typeof liveAdmin.html === "string" && liveAdmin.items.some(function (item) { return item.type === "comment" || item.type === "video" || item.type === "user"; }), String(r.s));

r = await owner.get("/admin");
ok("overview reflects real site data", r.s === 200 && r.t.includes(VIDEO_TITLE) && r.t.includes("Recently Registered Users") && r.t.includes("Recent Comments"), String(r.s));
r = await owner.get("/admin/activity");
ok("activity log escapes user-controlled summaries", !r.t.includes("<script>alert(1)</script>"));

// Final: demote the remaining administrator.
r = await owner.get("/admin/admins");
token = csrf(r.t);
r = await owner.postForm("/admin/admins", { csrf_token: token, action: "demote_admin", user_id: String(mem1Id), confirm: "1" });
ok("owner demotes member 1 at the end", r.s === 303 && r.l === "/admin/admins?msg=admin_demoted", r.s + " " + r.l);
r = await mem1.get("/admin");
ok("demoted administrator loses access", r.s === 403, String(r.s));
r = await mem1.get("/admin/api/activity");
ok("demoted administrator loses live API access", r.s === 403, String(r.s));
r = await mem1.get("/");
ok("demoted administrator keeps normal member homepage", r.s === 200 && !r.t.includes("admin-panel-link"), String(r.s));
r = await owner.get("/admin");
ok("owner retains Admin Panel access", r.s === 200, String(r.s));

console.log(failures === 0 ? "\nALL ADMIN CHECKS PASSED" : "\n" + failures + " ADMIN CHECK(S) FAILED");
process.exit(failures === 0 ? 0 : 1);
