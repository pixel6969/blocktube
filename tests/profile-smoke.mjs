// End-to-end profile editor checks. Run against a local dev server:
//   npm run dev
//   node tests/profile-smoke.mjs
// The script uses fresh usernames each run, so it also works on a reused DB.
import zlib from "node:zlib";

const base = process.env.BLOCKTUBE_URL || "http://127.0.0.1:8787";
const suffix = Date.now().toString(36).slice(-5);
const ALICE = ("alice_" + suffix).slice(0, 20);
const BOB = ("bob_" + suffix).slice(0, 20);
const ALICE_NEW = (ALICE + "_n").slice(0, 20);
const ALICE_CASE = ALICE_NEW.toUpperCase();
let failures = 0;

function ok(name, cond, extra = "") {
  if (cond) {
    console.log("PASS", name);
  } else {
    failures += 1;
    console.log("FAIL", name, extra);
  }
}

function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) {
    c ^= b;
    for (let k = 0; k < 8; k += 1) c = (c >>> 1) ^ ((c & 1) ? 0xedb88320 : 0);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const t = Buffer.from(type);
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([t, data])) >>> 0);
  return Buffer.concat([len, t, data, crc]);
}

function png(w, h, paint) {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y += 1) {
    raw[y * (w * 3 + 1)] = 0;
    for (let x = 0; x < w; x += 1) {
      const [r, g, b] = paint(x, y, w, h);
      const o = y * (w * 3 + 1) + 1 + x * 3;
      raw[o] = r;
      raw[o + 1] = g;
      raw[o + 2] = b;
    }
  }
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  return Buffer.concat([sig, chunk("IHDR", ihdr), chunk("IDAT", zlib.deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}

const avatarPng = png(200, 200, (x, y) => [Math.floor(40 + x * 0.8), Math.floor(80 + y * 0.7), 200]);
const avatarPng2 = png(200, 200, (x, y) => [220 - Math.floor(x * 0.6), 60 + Math.floor(y * 0.6), 120]);
const smallPng = png(100, 100, () => [255, 0, 0]);
const tinyPng = png(32, 32, () => [255, 0, 0]);
const bgPng = png(640, 300, (x, y, w, h) => [(x * 255 / w) | 0, (y * 255 / h) | 0, 150]);
const bgPng2 = png(800, 400, (x, y, w, h) => [180, (x * 255 / w) | 0, (y * 255 / h) | 0]);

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

  postMulti(path, fields, files = {}) {
    const fd = new FormData();
    for (const [k, v] of Object.entries(fields)) fd.append(k, v);
    for (const [k, f] of Object.entries(files)) {
      if (f) fd.append(k, new Blob([f.bytes], { type: f.type }), f.name);
    }
    return this.req(path, { method: "POST", body: fd });
  }
}

function csrf(html) {
  const m = /name="csrf_token" value="([^"]+)"/.exec(html);
  return m ? m[1] : "";
}

async function register(c, username, email) {
  const g = await c.get("/register");
  return c.postForm("/register", {
    csrf_token: csrf(g.t),
    username,
    email,
    password: "Password123",
    confirmPassword: "Password123"
  });
}

async function getEditor(c) {
  const g = await c.get("/account/profile");
  return { g, token: csrf(g.t) };
}

function baseFields(token, over = {}) {
  return {
    csrf_token: token,
    active_tab: "profile",
    display_name: "Alice Wonder",
    username: ALICE,
    channel_description: "Welcome to my channel!\nSecond line.",
    location: "Portland, Oregon",
    website_url: "example.com/alice",
    about_me: "I make videos about <b>crafts</b> & music.\nThanks for visiting!",
    interests: "Crafts, music, photography",
    favorite_music: "The Beatles, Radiohead",
    favorite_movies: "Amelie, The Matrix",
    favorite_books: "Dune, The Hobbit",
    channel_background_color: "#dbeaf7",
    channel_text_color: "#17324d",
    channel_link_color: "#004d99",
    module_about: "3",
    module_statistics: "1",
    module_personal: "2",
    background_action: "none",
    avatar_processed: avatarPng.toString("base64"),
    ...over
  };
}

const alice = new Client();
const bob = new Client();
const anon = new Client();

let r = await register(alice, ALICE, ALICE + "@example.com");
ok("register alice", r.s === 303 && r.l === "/user/" + ALICE, r.s + " " + r.l);
r = await register(bob, BOB, BOB + "@example.com");
ok("register bob", r.s === 303 && r.l === "/user/" + BOB, r.s + " " + r.l);

// Authentication boundaries.
r = await anon.get("/account/profile");
ok("logged-out GET editor redirects to login", r.s === 302 && r.l === "/login", r.s + " " + r.l);
r = await anon.postMulti("/account/profile", { display_name: "Hacker", username: "hacker_1" });
ok("logged-out POST editor redirects to login", r.s === 302 && r.l === "/login", r.s + " " + r.l);

// Editor and availability API.
let ed = await getEditor(alice);
ok("editor GET 200", ed.g.s === 200 && ed.g.t.includes("Edit Profile") && ed.g.t.includes("Channel Design"));
ok("editor has crop tool & palette", ed.g.t.includes("avatar-crop-canvas") && ed.g.t.includes("channel-palette"));
r = await alice.get("/api/username-available?username=" + BOB);
let j = JSON.parse(r.t);
ok("availability taken", j.valid && !j.available, JSON.stringify(j));
r = await alice.get("/api/username-available?username=" + ALICE);
j = JSON.parse(r.t);
ok("availability own username", j.available, JSON.stringify(j));
r = await alice.get("/api/username-available?username=ab");
j = JSON.parse(r.t);
ok("availability invalid", !j.valid && !j.available, JSON.stringify(j));

// Validation failures.
const bad = baseFields(ed.token, {
  display_name: "",
  username: "bad name",
  website_url: "javascript:alert(1)",
  channel_background_color: "red",
  channel_text_color: "#12345",
  channel_link_color: "#fff",
  module_about: "1",
  module_statistics: "1",
  module_personal: "2"
});
r = await alice.postMulti("/account/profile", bad);
ok(
  "validation errors return 200 with messages",
  r.s === 200 &&
    r.t.includes("Please enter a display name") &&
    r.t.includes("Website addresses must start with http:// or https://") &&
    r.t.includes("hex value") &&
    r.t.includes("different position"),
  r.s
);
ok("validation failure preserves text", r.t.includes("Portland, Oregon") && r.t.includes("bad name"));
ok("invalid colors not applied", !r.t.includes('style="background-color:red"'));
r = await alice.get("/user/" + ALICE);
ok("validation failure did not save", r.t.includes("No description available.") && !r.t.includes("Welcome to my channel!"));

// CSRF.
r = await alice.postMulti("/account/profile", baseFields("wrong-token"));
ok("bad CSRF returns 403", r.s === 403 && r.t.includes("Could Not Save Your Profile"), String(r.s));
r = await alice.get("/user/" + ALICE);
ok("bad CSRF did not save", !r.t.includes("Welcome to my channel!"));

// Unsafe or invalid uploads.
ed = await getEditor(alice);
const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
const exe = Buffer.from("MZ\x90\x00This program cannot be run in DOS mode");
r = await alice.postMulti("/account/profile", baseFields(ed.token, { avatar_processed: "", background_action: "keep" }), {
  profile_picture: { bytes: svg, name: "evil.jpg", type: "image/jpeg" }
});
ok("SVG disguised as JPG rejected", r.s === 200 && r.t.includes("JPG, PNG, or WebP picture"));
r = await alice.postMulti("/account/profile", baseFields(ed.token, { avatar_processed: "", background_action: "keep" }), {
  profile_picture: { bytes: exe, name: "evil.exe", type: "application/octet-stream" }
});
ok("executable rejected", r.s === 200 && r.t.includes("JPG, PNG, or WebP picture"));
r = await alice.postMulti("/account/profile", baseFields(ed.token, { avatar_processed: "", background_action: "keep" }), {
  profile_picture: { bytes: smallPng, name: "small.png", type: "image/png" }
});
ok("uncropped avatar dimensions rejected", r.s === 200 && r.t.includes("200 x 200 pixels"));
r = await alice.postMulti("/account/profile", baseFields(ed.token, {
  avatar_processed: "%%% not valid base64 %%%",
  background_action: "keep"
}));
ok("malformed processed avatar rejected", r.s === 200 && r.t.includes("cropped profile picture could not be read"), String(r.s));
r = await alice.postMulti("/account/profile", baseFields(ed.token, {
  avatar_processed: Buffer.from("not an image at all, just text").toString("base64"),
  background_action: "keep"
}));
ok("non-image processed avatar rejected", r.s === 200 && r.t.includes("JPG, PNG, or WebP picture"), String(r.s));
r = await alice.postMulti("/account/profile", baseFields(ed.token, {
  avatar_processed: "",
  background_action: "upload",
  background_processed: "%%% not valid base64 %%%"
}));
ok("malformed processed background rejected", r.s === 200 && r.t.includes("resized background picture could not be read"), String(r.s));
r = await alice.postMulti("/account/profile", baseFields(ed.token, {
  avatar_processed: "",
  background_action: "upload",
  background_processed: svg.toString("base64")
}));
ok("SVG processed background rejected", r.s === 200 && r.t.includes("JPG, PNG, or WebP picture"), String(r.s));
r = await alice.postMulti("/account/profile", baseFields(ed.token, { avatar_processed: "", background_action: "upload" }), {
  background_image: { bytes: tinyPng, name: "tiny.png", type: "image/png" }
});
ok("too-small background rejected", r.s === 200 && r.t.includes("between 48 x 48 and 1200 x 1200"), String(r.s));
r = await alice.get("/user/" + ALICE);
ok("rejected background uploads did not save", !r.t.includes("/media/background/") && r.t.includes("--channel-bg-image:none"));
r = await alice.postMulti("/account/profile", baseFields(ed.token, { avatar_processed: "", background_action: "upload" }));
ok("upload action without a picture rejected", r.s === 200 && r.t.includes("Please choose a background picture to upload"), String(r.s));

// Full save.
ed = await getEditor(alice);
r = await alice.postMulti("/account/profile", baseFields(ed.token, {
  avatar_processed: avatarPng.toString("base64"),
  background_action: "upload",
  background_processed: bgPng.toString("base64"),
  username: ALICE_NEW
}));
ok("full save redirects to new channel", r.s === 303 && r.l === "/user/" + ALICE_NEW + "?updated=1", r.s + " " + (r.l || r.t.slice(0, 160)));
let ch = await alice.get("/user/" + ALICE_NEW + "?updated=1");
let html = ch.t;
ok("saved confirmation shown", ch.s === 200 && html.includes("profile and channel settings have been saved"));
ok("display name shown", html.includes('<h1 class="channel-title">Alice Wonder</h1>'));
ok("new username shown in header", html.includes("Username: " + ALICE_NEW));
ok("description + linebreak preserved", html.includes("Welcome to my channel!") && html.includes("Second line."));
ok("escaped personal info", html.includes("&lt;b&gt;crafts&lt;/b&gt; &amp; music.") && !html.includes("I make videos about <b>crafts</b>"));
ok("personal fields shown", ["Portland, Oregon", "Crafts, music, photography", "The Beatles, Radiohead", "Amelie, The Matrix", "Dune, The Hobbit"].every((x) => html.includes(x)));
ok("website normalized and linked", html.includes('href="https://example.com/alice"') && html.includes('rel="nofollow noopener"'));
ok("theme colors applied", html.includes("--channel-bg-color:#dbeaf7") && html.includes("--channel-text:#17324d") && html.includes("--channel-link:#004d99"));
ok(
  "module order applied",
  html.indexOf('id="channel-statistics"') < html.indexOf('id="channel-personal-info"') &&
    html.indexOf('id="channel-personal-info"') < html.indexOf('id="channel-about"')
);
const avatarPath = (/<div class="channel-avatar"><img src="([^"]+)"/.exec(html) || [])[1];
ok("avatar media path in channel", Boolean(avatarPath) && /^\/media\/avatar\/\d+\/[A-Za-z0-9_-]+\.png$/.test(avatarPath), avatarPath);
// The style attribute is HTML-escaped, so CSS url("...") appears as url(&quot;...&quot;).
const bgPath = (/--channel-bg-image:url\((?:&quot;|")([^"&]+)(?:&quot;|")\)/.exec(html) || [])[1];
ok("background media path in channel", Boolean(bgPath) && /^\/media\/background\/\d+\/[A-Za-z0-9_-]+\.png$/.test(bgPath), bgPath);
if (!avatarPath || !bgPath) {
  console.log("Aborting media checks: expected uploaded avatar and background paths on the channel.");
  console.log("\nTOTAL FAILURES:", failures + 1);
  process.exit(1);
}
r = await anon.get(avatarPath);
ok("avatar media served with correct type", r.s === 200 && r.ct === "image/png" && r.headers.get("x-content-type-options") === "nosniff" && r.buf.equals(avatarPng), r.s + " " + r.ct);
ok("media cache headers", Boolean(r.headers.get("cache-control")) && r.headers.get("cache-control").includes("immutable"));
r = await anon.get(bgPath);
ok("background media served", r.s === 200 && r.ct === "image/png" && r.buf.equals(bgPng));
r = await anon.get(avatarPath.replace(".png", ".jpg"));
ok("nonexistent media 404", r.s === 404);
r = await anon.get("/user/" + ALICE);
ok("old username channel now 404", r.s === 404);
r = await anon.get("/user/" + ALICE_NEW + "/about");
ok("guest sees profile and personal info on About", r.s === 200 && r.t.includes("Alice Wonder") && r.t.includes("Dune, The Hobbit") && r.t.includes("https://example.com/alice") && r.t.includes("Subscribe") && !r.t.includes("This is your channel."));

// Reload and other-account visibility.
r = await alice.get("/account/profile");
ok(
  "editor reloads saved values",
  r.s === 200 &&
    r.t.includes("Alice Wonder") &&
    r.t.includes('value="' + ALICE_NEW + '"') &&
    r.t.includes('value="Portland, Oregon"') &&
    r.t.includes("Dune, The Hobbit") &&
    r.t.includes("background-current-preview") &&
    r.t.includes("background-image:url(&quot;/media/background/")
);
ok("saved palette detected", r.t.includes('<option value="sky" selected>Sky Blue</option>'));
r = await bob.get("/user/" + ALICE_NEW);
ok("another account sees visitor view with changes", r.s === 200 && r.t.includes("Alice Wonder") && r.t.includes("Send Message") && !r.t.includes("This is your channel."));
r = await bob.get("/");
ok("bob homepage stays bob with Edit Profile", r.t.includes("Welcome, " + BOB + "!") && r.t.includes('href="/account/profile"'));

// Image replacement and spoofed ownership fields.
ed = await getEditor(alice);
r = await alice.postMulti("/account/profile", baseFields(ed.token, {
  avatar_processed: avatarPng2.toString("base64"),
  background_action: "upload",
  background_processed: bgPng2.toString("base64"),
  username: ALICE_NEW
}));
ok("replace images saves", r.s === 303, r.s + " " + r.t.slice(0, 160));
ch = await alice.get("/user/" + ALICE_NEW);
html = ch.t;
const avatarPath2 = (/<div class="channel-avatar"><img src="([^"]+)"/.exec(html) || [])[1];
const bgPath2 = (/--channel-bg-image:url\((?:&quot;|")([^"&]+)(?:&quot;|")\)/.exec(html) || [])[1];
ok("avatar path changed after replacement", avatarPath2 !== avatarPath && Boolean(avatarPath2) && avatarPath2.endsWith(".png"), avatarPath2);
ok("background path changed after replacement", bgPath2 !== bgPath && Boolean(bgPath2) && bgPath2.endsWith(".png"), bgPath2);
r = await anon.get(avatarPath);
ok("old avatar media removed", r.s === 404, String(r.s));
r = await anon.get(bgPath);
ok("old background media removed", r.s === 404, String(r.s));
r = await anon.get(avatarPath2);
ok("new avatar media works", r.s === 200 && r.buf.equals(avatarPng2));
r = await anon.get(bgPath2);
ok("new background media works", r.s === 200 && r.buf.equals(bgPng2));

const bobEd = await getEditor(bob);
const attack = baseFields(bobEd.token, {
  display_name: "Bobby",
  username: BOB,
  channel_description: "Bob channel",
  avatar_processed: "",
  background_action: "none",
  user_id: "1",
  target_user_id: "1",
  id: "1"
});
r = await bob.postMulti("/account/profile", attack);
ok("bob saves own profile even with spoofed ids", r.s === 303 && r.l === "/user/" + BOB + "?updated=1", r.s + " " + r.l);
r = await bob.get("/user/" + BOB);
ok("bob profile updated", r.t.includes('<h1 class="channel-title">Bobby</h1>') && r.t.includes("Bob channel"));
r = await anon.get("/user/" + ALICE_NEW);
ok("alice was not changed by bob request", r.t.includes("Alice Wonder") && r.t.includes("Dune, The Hobbit") && !r.t.includes("Bobby") && !r.t.includes("Bob channel"));
r = await alice.get("/user/" + ALICE_NEW);
ok("alice still owns channel after bob attempt", r.t.includes("This is your channel."));
r = await alice.get("/user/" + BOB);
ok("alice visitor on bob channel", r.t.includes("Send Message") && !r.t.includes("This is your channel."));

// Removing pictures, then direct background upload.
ed = await getEditor(alice);
r = await alice.postMulti("/account/profile", baseFields(ed.token, {
  avatar_processed: "",
  remove_profile_picture: "1",
  background_action: "none",
  username: ALICE_NEW
}));
ok("remove background and avatar reset", r.s === 303, r.s + " " + r.t.slice(0, 160));
ch = await alice.get("/user/" + ALICE_NEW);
ok("default avatar restored", ch.t.includes('src="/assets/avatar-placeholder.svg"'));
ok("background removed", ch.t.includes("--channel-bg-image:none"));
r = await anon.get(avatarPath2);
ok("removed avatar media deleted", r.s === 404, String(r.s));
r = await anon.get(bgPath2);
ok("removed background media deleted", r.s === 404, String(r.s));
ed = await getEditor(alice);
r = await alice.postMulti("/account/profile", baseFields(ed.token, {
  avatar_processed: "",
  background_action: "upload",
  username: ALICE_NEW
}), {
  background_image: { bytes: bgPng, name: "tile.png", type: "image/png" }
});
ok("direct background upload accepted after dimension check", r.s === 303, r.s + " " + r.t.slice(0, 160));
ch = await alice.get("/user/" + ALICE_NEW);
ok("direct background path applied", /--channel-bg-image:url\((?:&quot;|")\/media\/background\//.test(ch.t));

// Username availability after rename, login with new name, case-only change.
r = await anon.get("/api/username-available?username=" + ALICE_NEW);
j = JSON.parse(r.t);
ok("renamed username reported taken to anon", j.valid && !j.available, JSON.stringify(j));
const alice2 = new Client();
const lg = await alice2.get("/login");
const lr = await alice2.postForm("/login", { csrf_token: csrf(lg.t), identifier: ALICE_NEW, password: "Password123" });
ok("login with new username works", lr.s === 303 && lr.l === "/user/" + ALICE_NEW, lr.s + " " + lr.l);
ed = await getEditor(alice2);
r = await alice2.postMulti("/account/profile", baseFields(ed.token, {
  avatar_processed: "",
  background_action: "keep",
  username: ALICE_CASE
}));
ok("case-only username change works", r.s === 303 && r.l === "/user/" + ALICE_CASE + "?updated=1", r.s + " " + r.l + " " + r.t.slice(0, 160));
r = await alice2.get("/user/" + ALICE_CASE);
ok("case-updated channel loads and owner persists", r.s === 200 && r.t.includes("Username: " + ALICE_CASE) && r.t.includes("This is your channel."));

// Homepage "What's New" activity feed (latest channel activity first).
r = await anon.get("/");
const wnStart = r.t.indexOf('id="homepage-whats-new-block"');
const wnBlock = wnStart === -1 ? "" : r.t.slice(wnStart, r.t.indexOf('class="homepage-yellow-block-bot"', wnStart));
ok("homepage What's New block renders", r.s === 200 && wnStart !== -1);
ok("What's New lists new channels", wnBlock.includes('href="/user/' + BOB + '"') && wnBlock.includes('href="/user/' + ALICE_CASE + '"'));
ok("What's New orders newest channel first", wnBlock.indexOf('href="/user/' + BOB + '"') < wnBlock.indexOf('href="/user/' + ALICE_CASE + '"'));
ok("What's New has no static fallback content", !/Greeting Cards|Guest Editors|Captions and Subtitles|Video Annotations/.test(wnBlock));
ok("What's New hides empty state when activity exists", !wnBlock.includes("homepage-whatsnew-empty") && wnBlock.includes("created a channel"));

console.log("\nTOTAL FAILURES:", failures);
process.exit(failures ? 1 : 0);
