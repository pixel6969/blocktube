# BlockTube

BlockTube is a **late-2000s video-sharing revival**: a working account and channel site with the late-2000s page layout, typography, tabs, and community features.

The project contains a period homepage, a reusable **user channel page** with late-2000s channel tabs, a complete **Edit Profile & Channel Customization** editor, a working account system (registration, login, logout, persistent sessions, and a real channel for every registered user at `/user/<username>`), and a database-connected **Admin Control Panel** at `/admin` with an Owner account, Administrators, moderation tools, public content reports, site settings, and maintenance mode.

The app is a **Cloudflare Worker** with static assets in `public/` and a **Cloudflare D1** (SQLite) database binding named `DB`. You do not need a Cloudflare account just to run it on your own computer: local development uses Wrangler's built-in local database.

---

## Setup and run tutorial

### 1. What you need

- **Node.js 20 or newer** (includes `npm`). Check with:

  ```sh
  node -v
  npm -v
  ```

  If Node is missing or older than 20, install the current LTS version from <https://nodejs.org/>.

- A terminal (Terminal on macOS, PowerShell or Windows Terminal on Windows, or any shell on Linux).
- An internet connection for the first `npm install`.
- Optional: a free Cloudflare account, only if you want to publish the site online.

### 2. Unzip the project and install dependencies

Extract the ZIP, then open a terminal **inside the extracted `blocktube` folder** — the folder that contains `package.json`, `wrangler.jsonc`, `src/`, and `public/`.

```sh
cd path/to/blocktube
npm install
```

For example, on Windows:

```powershell
cd C:\Users\YourName\Downloads\blocktube
npm install
```

`npm install` downloads the runtime dependency `bcryptjs` and the development tool `wrangler` (Cloudflare's local Worker runner). It creates a `node_modules` folder; that folder is not included in the ZIP and does not need to be edited.

### 3. Start the local server

```sh
npm run dev
```

This runs `wrangler dev` and serves the app at:

**<http://localhost:8787>**

What happens automatically:

- `public/` is served as the website's static files (CSS, images, `app.js`).
- `src/worker.js` handles `/`, `/register`, `/login`, `/logout`, `/account/profile`, `/api/username-available`, `/media/*`, `/user/*`, `/admin/*`, and `/report`.
- A local D1 database is created for the `DB` binding, normally under `.wrangler/state/`.
- On the first database request, `src/db.js` creates the `users`, `videos`, `sessions`, `auth_rate_limits`, `media_uploads`, `site_announcements`, `site_settings`, `comments`, `reports`, `admin_actions`, and `admin_notes` tables. Existing databases are upgraded automatically with additive `ALTER TABLE` migrations, so profile, channel, and admin columns are added without erasing accounts. There is no separate migration command to run.
- The built-in **Owner** account (username `tyrone`, initial password `admin`) is created automatically on local and preview hosts. See [Admin Control Panel](#admin-control-panel).

Keep that terminal open while using the site. Press `Ctrl+C` to stop the server. The local database persists between restarts.

> **Important:** open `http://localhost:8787`, not `public/index.html`. Double-clicking `public/index.html` only shows the static homepage shell; registration, login, sessions, and channels all require the Worker to be running.

If port `8787` is already in use, choose another port:

```sh
npm run dev -- --port 8788
```

Then open `http://localhost:8788`.

### 4. Create your first account and try every flow

1. Open <http://localhost:8787>. The header should show **Sign Up**, QuickList, Help, and **Log In**.
2. Click **Sign Up** (or go to `/register`).
3. Register with, for example:
   - Username: `my_channel`
   - Email: `me@example.com`
   - Password: `Password123`
   - Confirm Password: `Password123`

   Username rules: 3–20 characters, starting with a letter or number, then letters, numbers, periods, underscores, or hyphens. Password rules: at least 8 characters (and at most 72 bytes), including at least one letter and one number.
4. After signing up you are logged in automatically and redirected to `/user/my_channel`. Because this is your own channel, it shows **"This is your channel."** instead of the Subscribe / Send Message controls.
5. Click the BlockTube logo or **Home**. The homepage header now shows your username, **My Channel**, **Edit Profile**, and **Log Out**, and the sidebar shows **"Welcome, my_channel!"**.
6. Refresh the page. You should still be logged in (the session is stored in the database and referenced by an HttpOnly cookie).
7. Click **Edit Profile** in the top navigation or the **Edit Profile** link on your channel. The editor has three late-2000s-style tabs:
   - **Profile:** choose a JPG, PNG, or WebP profile picture (maximum 5 MB), drag it inside the crop box and use the Zoom slider, then save. The picture is cropped to exactly 200 × 200 pixels. You can also remove your picture to restore the default, change your display name, check username availability, and write a channel description.
   - **Personal Information:** add a location, website, about me, interests, favorite music, favorite movies, and favorite books. All fields are optional. Website addresses are normalized and only `http://` or `https://` links are kept.
   - **Channel Design:** pick a color palette or enter custom hex colors, keep/remove/upload a background picture (JPG, PNG, or WebP, resized to fit within 1200 × 1200 pixels), and choose the sidebar module order. The sample channel preview updates as you edit.
8. Click **Save Changes**. You are returned to your channel with a confirmation message. Your display name, picture, description, personal information, colors, background, and module order are now visible there to you and to visitors. Refresh the page to confirm the changes persist.
9. Click **Cancel** instead of saving to return to your channel and discard unsaved edits.
10. If you changed your username, your channel moves to `/user/<new-username>` and you must use the new username to log in. Your password stays the same.
11. Click **Log Out**. You are returned to the homepage in the logged-out state, and your channel (at its current username) returns to the visitor view.
12. Go to `/login` and log in with either your username (`my_channel`) or email (`me@example.com`). You are redirected back to your channel.
13. Try these error cases:
   - Register again with the same username or email → clear duplicate-field error.
   - Register with mismatched passwords → "Passwords do not match."
   - Log in with a wrong password or an unknown username → the same generic message: "Invalid username, email, or password."
   - Visit `/user/not_a_real_user` → the styled "Channel Not Found" page.
   - Register a second account → it gets its own `/user/<username>` channel and only shows that account's public data. Viewing your channel from the second account shows the visitor view with your saved changes.
14. Try the Admin Panel: log out, then go to `/login` and sign in with `tyrone` / `admin`. You are taken to `/admin/password`, where you must choose a new password (at least 8 characters with a letter and a number) before the dashboard opens. See [Admin Control Panel](#admin-control-panel) for the tour.

### 5. Reset the local database (optional)

If you want a clean slate during development (for example, to remove test accounts or clear a login lockout):

1. Stop the dev server with `Ctrl+C`.
2. Delete the local Wrangler state folder:

   macOS / Linux:

   ```sh
   rm -rf .wrangler/state
   ```

   Windows PowerShell:

   ```powershell
   Remove-Item -Recurse -Force .wrangler\state
   ```

3. Run `npm run dev` again. The tables are recreated empty on the next database request, and the built-in Owner account is seeded again with its initial password (`admin` on local/preview hosts).

**Warning:** this permanently deletes all local accounts, profile settings, uploaded pictures, sessions, videos, reports, admin notes, and the admin activity log in your development database. It does not affect a published Cloudflare database.

### 6. Publish online (optional)

If the project is still inside a **Freecode** workspace, pressing **Publish** in the workspace Site panel deploys it with the declared `DB` binding; you do not need the manual steps below there. Before the first publish, add the **`OWNER_INITIAL_PASSWORD`** secret in the workspace Project Secrets panel — the built-in `admin` password is only used on local and preview hosts, so a published site needs this secret to create the `tyrone` Owner account (see [Owner account and initial password](#owner-account-and-initial-password)).

To deploy from your own computer to your own Cloudflare account:

1. Sign in to Cloudflare with Wrangler:

   ```sh
   npx wrangler login
   ```

   This opens a browser window to authorize Wrangler. A free Cloudflare account is enough.

2. Create the production D1 database:

   ```sh
   npx wrangler d1 create blocktube
   ```

   Copy the `database_id` printed by the command.

3. Open `wrangler.jsonc` and add the database name and ID to the existing `d1_databases` entry. Keep `"binding": "DB"` exactly as it is:

   ```jsonc
   "d1_databases": [
     {
       "binding": "DB",
       "database_name": "blocktube",
       "database_id": "PASTE-YOUR-DATABASE-ID-HERE"
     }
   ]
   ```

4. Set the Owner's initial password as a **secret** (never in a file). The built-in `admin` password is only used on local and preview hosts; a published site only creates the `tyrone` Owner account when this secret exists on the first request:

   ```sh
   npx wrangler secret put OWNER_INITIAL_PASSWORD
   ```

   Choose a strong value when prompted. On the first sign-in the Admin Panel still forces you to pick a new password. If you skip this secret, the site works normally but there is no Owner account and no way to open the Admin Panel.

5. Deploy:

   ```sh
   npm run deploy
   ```

   Wrangler prints the deployed URL (typically `https://blocktube.<your-subdomain>.workers.dev`).

6. Open the deployed URL and register an account. The tables and any missing profile/channel/admin columns are created automatically on first use, so deploying over an older version of this project keeps existing accounts. All accounts registered locally stay local; a new production database starts empty apart from the Owner account seeded from the secret above.

7. Optional check that the tables now exist in the remote database:

   ```sh
   npx wrangler d1 execute blocktube --remote --command "SELECT id, username, email, created_at FROM users;"
   ```

After future code changes, run `npm run dev` to test locally and `npm run deploy` to update the live site. The lazy schema only creates missing tables; existing production data is preserved.

### 7. Troubleshooting

| Problem | Fix |
| --- | --- |
| `wrangler: command not found` or `npm run dev` fails | Run `npm install` in the project folder first, and confirm `node -v` is 20 or newer. You can also run `npx wrangler dev` directly. |
| Port 8787 is already in use | Run `npm run dev -- --port 8788` and open `http://localhost:8788`. |
| Page says "The DB binding is not configured" or similar database error | Make sure `wrangler.jsonc` still contains `"d1_databases": [{ "binding": "DB" }]` and that you are running the app through `npm run dev`, not a static file server. |
| Sign Up / Log In links show "not available yet" or do nothing | You are probably viewing `public/index.html` directly. Open `http://localhost:8787` instead. |
| `wrangler deploy` complains about a missing `database_id` | Follow step 6 above: run `npx wrangler d1 create blocktube` and paste the returned ID into `wrangler.jsonc`. |
| "Too many failed login attempts" | Login is rate limited to 10 failed attempts per username/identifier in 15 minutes, with a 15-minute lock. Wait 15 minutes, or reset the local database (step 5) during development. |
| Registration says the password is invalid | Use at least 8 characters (max 72 bytes) with at least one letter and one number, and make both password fields match. |
| Registered username cannot be found at `/user/<name>` | Usernames are case-insensitive but must match what was registered. Visit `/user/` + the exact username shown in the header after signup. If you renamed the account in Edit Profile, use the new username. |
| Profile picture is rejected | Use a JPG, PNG, or WebP file no larger than 5 MB. Choose the file in the editor and let the crop box and Zoom slider prepare the 200 × 200 version before saving. SVG, HTML, executables, and other formats are deliberately rejected. |
| Background picture is rejected | Use a JPG, PNG, or WebP file no larger than 5 MB and at least 48 × 48 pixels. Large pictures are resized in the browser to fit within 1200 × 1200 pixels. Select **Upload a new background image** before choosing the file, or change the option to keep/remove the background. |
| Save Changes says the username is taken or unavailable | Usernames are unique regardless of capitalization. Choose another one; the availability message updates as you type, and the server checks again when you save. |
| Edit Profile redirects to Log In | The editor requires a signed-in account. Log in first; if your session expired, sign in again and reopen **Edit Profile**. |
| I cannot sign in as `tyrone` with `admin` | The default password only works on local and preview hosts, and only before the first password change. If you already changed it, use the new password; if you forgot it, reset the local database (step 5) to reseed `tyrone` / `admin`. On a published site the Owner is seeded from the `OWNER_INITIAL_PASSWORD` secret instead. |
| The Admin Panel link is missing from the homepage | The **Admin Panel** link and `/admin` are only available to signed-in Owners and Administrators. Sign in as an administrator; ordinary members and visitors never see the link and get "Access Denied" at `/admin`. |
| `/admin` keeps sending me to `/admin/password` | The account is still using its initial password. Choose a new password (at least 8 characters with a letter and a number, different from the current one) to unlock the rest of the Admin Panel. |
| The site shows a maintenance page | Maintenance mode is switched on in **Admin → Settings**. Sign in as an Owner or Administrator to keep using the site (including `/login` and `/admin`), then untick **Put BlockTube into maintenance mode**. |
| `/register` says registration is disabled | An Owner turned off **Allow new users to register accounts** in **Admin → Settings**. Tick it and save to accept new sign-ups again. |
| What's New does not show a new announcement | Only published announcements of the kind **What's New announcement** whose publication date is in the past are shown, and only the four newest items fit in the box. Check the draft/Published state and the date. |
| Changes do not appear in the browser | Stop and restart `npm run dev`, then hard-refresh (Ctrl+Shift+R or Cmd+Shift+R). Make sure you edited files in this project folder. |

---

## Routes

| URL | Page |
| --- | --- |
| `/` | Late-2000s homepage with an auth-aware header and sidebar |
| `/register` | Late-2000s-style Sign Up form |
| `/login` | Late-2000s-style Log In form (username or email) |
| `POST /logout` | Destroys the session, clears the cookie, redirects to `/` |
| `/account` | Redirects to `/account/profile` |
| `/account/profile` | Edit Profile editor (GET), save profile and channel settings (POST); requires login |
| `/api/username-available?username=<name>` | JSON username validation and availability check |
| `/media/<kind>/<userId>/<file>` | Serves an uploaded profile picture or background (`avatar` or `background` kind) |
| `/user/<username>` | The user's channel (Videos tab) |
| `/user/<username>/videos` | Uploaded Videos tab |
| `/user/<username>/playlists` | Playlists tab |
| `/user/<username>/channels` | Channels tab |
| `/user/<username>/groups` | Groups tab |
| `/user/<username>/about` | About tab with channel and personal information |
| `/report?type=<video\|comment\|user>&id=<id>` | Public report form for a video, comment, or account (GET), submit a report (POST) |
| `/admin` | Admin Control Panel dashboard (GET); Staff only, otherwise 403 "Access Denied" |
| `/admin/users`, `/admin/users/<id>` | User list/search and user detail with edit, suspend, restore, delete (GET/POST) |
| `/admin/videos`, `/admin/videos/<id>` | Video list/search and video detail with feature, remove, restore (GET/POST) |
| `/admin/comments` | Comment list/search with remove and restore (GET/POST) |
| `/admin/reports` | Reports queue with resolve, dismiss, remove content, suspend reported user (GET/POST) |
| `/admin/admins` | Administrators list, promote and demote (GET/POST; promoting/demoting is Owner only) |
| `/admin/homepage` | Homepage management: featured videos/channel/user, notice, welcome message, announcements (Owner only) |
| `/admin/settings` | Website settings: name, description, registration, maintenance, uploads (Owner only) |
| `/admin/activity` | Administrative activity log (GET) |
| `/admin/notes` | Private administrator notes (GET/POST) |
| `/admin/password` | Change own administrator password; forced after first Owner sign-in (GET/POST) |
| `/admin/api/activity` | Live activity monitor JSON feed for the dashboard (Staff only) |

Channels are loaded from D1 by username. An unregistered or invalid username shows the styled "Channel Not Found" 404 page. After a successful save, `/account/profile` redirects to `/user/<username>?updated=1`, which shows the saved confirmation notice. Account emails and password hashes are never included in channel output.

`GET` and `POST` requests to `/account/profile` while logged out redirect to `/login`. A POST with an invalid CSRF token returns 403 with an account message page. Validation errors re-render the editor with status 200, keep the submitted text, and highlight the fields that need attention.

## Account system

### Database

The Worker uses a Cloudflare D1 binding named `DB`. The schema is created lazily by `ensureDatabase(env)` in `src/db.js`, so no manual migration step is needed for preview or publish.

`users` contains:

- **Identity and login:** `id`, `username` (unique, case-insensitive), `email` (unique, case-insensitive), `password_hash`, `created_at`, `last_sign_in_at`
- **Profile:** `display_name`, `profile_picture`, `channel_description`
- **Personal information:** `location`, `website_url`, `about_me`, `interests`, `favorite_music`, `favorite_movies`, `favorite_books`
- **Channel appearance:** `channel_background_color`, `channel_background_image`, `channel_text_color`, `channel_link_color`, `channel_layout_settings` (JSON such as `{"module_order":["about","statistics","personal"]}`)
- **Channel counters and legacy fields:** subscribers, channel views, total upload views, plus the older `background_color`, `background_image`, `text_color`, `link_color`, and `module_order` columns
- **Administration:** `role` (`user`, `admin`, or `owner`; default `user`), `account_status` (`active` or `suspended`; default `active`), `must_change_password` (1 forces a new password before the Admin Panel opens), `role_changed_at`, `suspended_at`, `suspended_reason`, `updated_at`, and `featured` / `featured_at` (featured channel)

Supporting tables:

- `videos` — linked to `users.id`, powers the channel video list. It also has `status` (`active` or `removed`; removed videos are hidden from channels, the homepage, and What's New), `removed_at`, `removed_by`, `removal_reason`, and `featured` / `featured_at` / `featured_by` (homepage Featured Videos)
- `sessions` — session id, user id, CSRF token, issue and expiry times
- `auth_rate_limits` — login throttling counters
- `media_uploads` — uploaded profile pictures and backgrounds: `user_id`, `kind` (`avatar` or `background`), unique `public_path`, `mime_type`, `byte_size`, `width`, `height`, and the image bytes in `data`
- `site_announcements` — homepage "What's New" announcements: `title`, `body`, `link_url`, `published_at`, `is_published` (0 keeps a draft hidden), `kind` (`announcement` shows in What's New, `welcome` does not), `author_id`, `updated_at`
- `site_settings` — key/value website settings (see [Settings](#settings)); missing rows fall back to the defaults in `src/settings.js`, so the table never needs seeding
- `comments` — `video_id`, `user_id`, `body`, `created_at`, `status` (`visible` or `removed`), `removed_at`, `removed_by`, `removal_reason`. There is no public comment form yet; the Admin Panel and the What's New feed read from this table
- `reports` — public content reports: `target_type` (`video`, `comment`, or `user`), `target_id`, `reporter_user_id` (NULL for guests), `reason`, `details`, `status` (`open`, `resolved`, or `dismissed`), `created_at`, `resolved_at`, `resolved_by`, `resolution_note`
- `admin_actions` — append-only administrative activity log: `actor_id`, `actor_username`, `action`, `target_type`, `target_id`, `summary`, `created_at`
- `admin_notes` — private notes visible only to staff: `author_id`, `author_username`, `body`, `created_at`, `updated_at`

### Automatic migrations

`ensureDatabase(env)` creates any missing tables and then checks `PRAGMA table_info(users)`. Any missing profile or appearance column is added with `ALTER TABLE users ADD COLUMN ...`, so existing accounts are preserved. When the new appearance columns are first added, legacy `background_color`, `background_image`, `text_color`, `link_color`, and `module_order` values are copied into the new fields. Saves update both the new columns and the legacy columns to keep older data consistent.

The schema is safe to run on every cold start: existing tables and columns are left alone, and backfills only touch rows whose new appearance fields are empty. The Admin Panel columns and tables are added the same way, so upgrading an older database keeps every account and announcement (older announcements default to published `announcement` rows).

### Registration

- Fields: username, email, password, confirm password.
- Username: 3-20 characters, starting with a letter or number, then letters, numbers, periods, underscores or hyphens.
- Email: normalized to lowercase; one account per email address.
- Password: at least 8 characters and 72 bytes, including a letter and a number; confirmation must match.
- Duplicate usernames and emails are rejected with clear field errors.
- On success the account is inserted, a session is created, and the browser is redirected to `/user/<username>`.

### Passwords and sessions

- Passwords are hashed with **bcrypt** (`bcryptjs`, cost 10). Plain-text passwords are never stored or logged.
- Unknown usernames still run a bcrypt comparison against a dummy hash so failed logins take similar time.
- Sessions use a random 256-bit token in the `blocktube_session` cookie. The database stores only its SHA-256 hash. Sessions last 30 days and survive server restarts and page refreshes.
- Cookies are `HttpOnly`, `SameSite=Lax`, `Path=/` and add `Secure` on HTTPS requests.
- Login accepts either username or email and always returns the same generic error ("Invalid username, email, or password.") for a wrong password or unknown account.

### CSRF protection

- Registration and login forms use a double-submit token: a `blocktube_csrf` cookie paired with a hidden form field, compared in constant time.
- Logout and any signed-in form use the CSRF token stored with the session and embedded as a hidden field. Logout is `POST` only.

### Login rate limiting

- 10 failed attempts per 15 minutes locks that username / identifier for 15 minutes (HTTP 429 with `Retry-After`).
- A much higher per-IP limit (100 failures per 15 minutes) limits password spraying without letting one person's typos lock out everyone on the same connection.
- A successful login clears the counters.

### Authenticated homepage header

The Worker renders the homepage by taking `public/index.html` from the static assets and replacing marked blocks (`AUTH_UTILITY_START`, `AUTH_ADMIN_NAV_START`, `AUTH_SIDEBAR_START`, `SITE_NOTICE_START`, `FEATURED_VIDEOS_START`, `WHATS_NEW_START`, `FEATURED_USER_START`, `AUTH_FOOTER_START`):

- Logged out: **Sign Up**, QuickList, Help, **Log In** and the account sign-up box in the sidebar.
- Logged in: **username** (links to the channel), **My Channel**, **Edit Profile**, QuickList, Help, **Log Out** (POST form), and a "Welcome, username!" sidebar box.
- Owners and Administrators additionally get the **Admin Panel** link (with the `master.gif` gear sprite) in the main navigation.
- The site notice/welcome boxes, featured videos (above the static placeholder rows), and the Featured User sidebar box come from Website Settings and Homepage Management. The site name and description also replace the homepage `<title>` and meta description when changed.

The rest of the homepage markup and styling is unchanged; when no admin content is configured the placeholder blocks match the previous output.

### Channel ownership

A signed-in user viewing their own channel sees "This is your channel." and links to **Edit Profile**, **Channel Design**, and channel information instead of the Subscribe / Send Message / Add as Friend controls. Viewing someone else's channel shows the normal visitor view. Each channel page only contains that user's public channel fields and videos.

Profile saves are always applied to the signed-in user's own row (`WHERE id = <authenticated user id>`). Any `id`, `user_id`, or `target_user_id` field sent by the browser is ignored, so one account cannot edit another account's channel.

### Edit Profile and channel customization

The editor is available at `/account/profile` through **Edit Profile** in the top navigation, the link on the owner's channel, and the footer account links. It uses late-2000s settings-page conventions: period tabs, a grey bordered settings frame, table-aligned labels and fields, square buttons, compact dropdowns, and no modern dashboard cards or rounded UI.

The three tabs are:

- **Profile** — profile picture with crop/zoom tool, button to remove the picture and use the default, display name, username with live availability feedback, and channel description.
- **Personal Information** — location, website, about me, interests, favorite music, favorite movies, and favorite books. All are optional; line breaks are preserved.
- **Channel Design** — color palette presets (Classic White, Sky Blue, Mint Green, Warm Sand, Dusty Rose, Slate Gray, Midnight Blue) or custom hex values for background, text, and link colors; background image with keep / no image / upload choices; sidebar module positions; and a live sample preview.

**Save and Cancel behavior:**

- **Save Changes** authenticates the session, verifies the session CSRF token, validates every field and picture on the server, updates D1, and redirects to `/user/<new-username>?updated=1`. The channel then shows "Your profile and channel settings have been saved."
- Changing the username updates the channel address and the login username. The password stays the same. Username availability is checked case-insensitively both while typing and again on save.
- Display name is required (up to 50 characters). Channel description allows up to 1,000 characters, about me up to 2,000, and interests/favorites up to 500 each. Website addresses must resolve to `http://` or `https://` after normalization and are rendered with `rel="nofollow noopener" target="_blank"`.
- **Cancel** is a normal link back to the user's channel, so unsaved edits are discarded without touching D1.
- Sidebar modules are ordered as positions 1–3. The browser swaps duplicate selections, and the server requires each module to have a different position before saving. The order is stored in `channel_layout_settings` and synced to the legacy `module_order` column.

**Pictures and uploads:**

- Accepted input types are **JPG, PNG, and WebP only**, up to **5 MB** per original file. SVG, HTML, executables, and other formats are rejected even if renamed or given an image MIME type.
- The browser crops profile pictures to exactly **200 × 200 pixels** (JPEG) and resizes backgrounds to fit within **1200 × 1200 pixels** (minimum 48 × 48). The Worker does not trust the browser: it decodes the submitted bytes, checks the real file signature and dimensions, and enforces its own size limits (180 KB for the processed avatar, 1.4 MB for the processed background, 7 MB for the whole profile POST).
- Valid pictures are stored as BLOBs in D1's `media_uploads` table and the public path is saved on the user record (`profile_picture` or `channel_background_image`, with the legacy `background_image` column kept in sync). Replacing or removing a picture deletes the previous `media_uploads` row.
- `/media/avatar/<userId>/<file>` and `/media/background/<userId>/<file>` serve the stored bytes with the allowlisted image MIME type, `X-Content-Type-Options: nosniff`, `Cross-Origin-Resource-Policy: same-origin`, and immutable caching. Missing or malformed media paths return 404.
- The crop and background-resize tools require JavaScript. Without it, the editor shows a note and text/color changes can still be saved.

**Channel integration:**

- There is one shared channel template (`src/channel-template.js`) for owners and visitors. After saving, the display name, picture, description, personal information, colors, background, and module order all render from D1 on `/user/<username>` and its tabs.
- Appearance settings become CSS custom properties on the channel page. Background paths are restricted to local `/media/background/...` or `/assets/...` paths, and colors are normalized to 6-digit lowercase hex before use.
- Personal information appears on the main channel sidebar's **Personal Information** module and in full on the **About** tab; long text is displayed with line breaks preserved and HTML escaped.

## What's New activity feed

The homepage **What's New** box is a live feed built from the D1 database on every request:
- **Recent videos** — `videos` joined with `users`, showing the title linking to `/watch?v=<id>`, the uploader's channel link, and the upload date.
- **New channels** — the newest `users` rows by `created_at`, showing the channel's avatar (or the default placeholder), a link to `/user/<username>`, and the join date.
- **Recent comments** — visible `comments` joined with `users` and `videos`, showing the video title, the comment text, the author, and the date.
- **Announcements** — `site_announcements` (`title`, `body`, optional `link_url`, `published_at`). Only rows that are published (`is_published = 1`), of the kind `announcement`, and dated in the past appear. The table is created empty and nothing is seeded; rows only appear once real announcements are inserted or created in **Admin → Homepage**.

`src/activity.js` merges the sources, de-duplicates by key (`video:<id>`, `channel:<id>`, `comment:<id>`, `announcement:<id>`), drops removed videos, removed comments, and suspended accounts, sorts newest first, and keeps the 4 most recent items. A single failing source is logged and skipped so the homepage still renders. When there is no parseable activity the block shows a plain empty-state line instead of sample content.

Future activity types (subscriptions, community posts, etc.) plug in by adding a loader to `ACTIVITY_SOURCES` that returns `{ key, type, id, timestamp, ... }` items; the merge, ordering, and limit logic stays the same. Until video pages exist, video links use the site-wide placeholder notice (`data-placeholder="video"`).

## Admin Control Panel

BlockTube has a real, database-connected administration area at `/admin`, styled like a late-2000s site control panel (plain tables, grey borders, blue links, small square buttons) and built on the same masthead, footer, and `master.gif` icon sprite as the rest of the site.

### Owner account and initial password

- The built-in **Owner** is username `tyrone` (display name "Tyrone", role `owner`, full access).
- On local development and preview hosts the initial password is `admin`. It is only used when no Owner exists yet.
- On any other host (including a published site) the initial password comes from the **`OWNER_INITIAL_PASSWORD`** Worker secret. Without that secret no Owner is created and a warning is logged. The well-known `admin` password is never used in production.
- The password is stored only as a bcrypt hash. Every newly seeded Owner has `must_change_password = 1`: after signing in you are redirected to `/admin/password`, every other `/admin` page (and the live API) is blocked until you choose a new password (at least 8 characters, one letter and one number, different from the current one), and then the dashboard opens.
- Once an Owner row exists it is never reseeded, so a changed password sticks. If the username `tyrone` already exists as an ordinary account and there is no Owner yet, that account is promoted to Owner and forced to change its password.
- The **Admin Panel** link in the homepage navigation appears only for signed-in Owners and Administrators. Visitors and ordinary members never see it, and `/admin` returns a 403 "Access Denied" page for them.

### Roles and permissions

| Action | Owner | Administrator | Member |
| --- | --- | --- | --- |
| Open `/admin` and the dashboard | Yes | Yes | No (403) |
| Moderate members: edit info, suspend, restore, delete | Yes | Yes (ordinary members only) | No |
| Moderate videos and comments: feature, remove, restore | Yes | Yes | No |
| Work the Reports queue | Yes | Yes | No |
| Read the Activity Log, add/delete Admin Notes | Yes | Yes | No |
| Change own administrator password | Yes | Yes | No |
| Promote a member to Administrator / demote an Administrator | Yes | No | No |
| Edit, suspend, delete, or demote the Owner | No (owner cannot act on itself) | No | No |
| Edit or moderate another Administrator | Yes | No | No |
| Homepage management (featured content, notice, welcome, announcements) | Yes | No | No |
| Website settings (including registration and maintenance mode) | Yes | No | No |
| Submit a public content report | Yes | Yes | Yes |

Rules that are enforced on the server for every request, not just hidden in the interface:

- Only the Owner can grant or revoke Administrator privileges. Members cannot choose a role at registration; any `role` or `account_status` field sent to `/register` is ignored.
- The Owner can never be suspended, deleted, demoted, or edited by anybody (including itself), whether from the user page or through a report.
- Administrators can act on ordinary members and their own account only; other Administrators and the Owner are protected. Owner-only tabs are not rendered for Administrators and their direct requests are refused.
- Suspending an account, or a member being deleted or suspended, immediately deletes that user's sessions so they are signed out; suspended accounts are rejected at login with a 403 message and their public channel disappears.

### Dashboard

`/admin` shows real figures computed from D1 on every request:

- **Platform Statistics** — total users/channels, videos, total views, new users and videos today, comments, active administrators.
- **Site Highlights** — most viewed video, most subscribed channel, newest member.
- **Most Active Users** and **Most Popular Videos This Week** (uploads in the last 7 days).
- **Recently Registered Users**, **Recently Uploaded Videos**, **Recently Updated Channels**, **Recent Comments**, and **Recent Administrative Actions**.
- **Website Activity Monitor** — a compact live table of the newest users, videos, and comments. `public/admin.js` polls `/admin/api/activity` every 20 seconds and refreshes the table body; the endpoint is Staff-only and returns JSON (`items`, `html`, `generated_at`).

### Sections

- **Users** (`/admin/users`) — search by username, view role/status/video count, open a user to edit display name, email, and channel description (validated; duplicate emails rejected), or to suspend (with optional reason and confirmation), restore, or permanently delete the account. Deletion removes the user's media uploads, sessions, comments, videos, and the user row. The detail page shows the user's videos and their administrative history.
- **Videos** (`/admin/videos`) — search by title or uploader, filter All / Active / Removed / Featured, open a video to feature it on the homepage, remove it from public view (reason optional, confirmation required), or restore it. History of actions is shown on the detail page. Removed videos disappear from channels, the homepage Featured list, and What's New.
- **Comments** (`/admin/comments`) — search by text, author, or video; remove a comment (confirmation required, reason optional) or restore it. Removed comments disappear from What's New.
- **Reports** (`/admin/reports`) — public reports from the `/report` form, with Open / Resolved / Dismissed / All filters. Open reports can be resolved with a note, dismissed, or used for one-click confirmed moderation: remove the reported video or comment, or suspend the reported member. Reports against the Owner or another Administrator never offer suspension and the server refuses it.
- **Homepage** (`/admin/homepage`, Owner only) — choose which active videos are featured in the homepage **Featured Videos** list (they are inserted above the static placeholder rows with real `/watch?v=<id>` links), feature/unfeature a channel, pick the **Featured User** shown in the homepage sidebar, write the yellow **Important Notice** and the **Welcome Message** (with a publish checkbox), and create, edit, publish/unpublish, or delete announcements. Announcements have a title, body, optional link (local path or `http(s)://` only), section (`What's New announcement` or `Welcome message`), UTC publication date, and a Published/Draft checkbox.
- **Administrators** (`/admin/admins`) — list Owners and Administrators with the date their role changed and last sign-in, promote an active member to Administrator, and demote an Administrator (with confirmation). Only the Owner sees the promote/demote controls. Recent administrator activity is listed below.
- **Settings** (`/admin/settings`, Owner only) — see Settings below.
- **Activity Log** (`/admin/activity`) — every administrative action with date/time (UTC), administrator, action code, target type/id, and a readable summary. Entries are written whenever an admin action succeeds and are never editable from the site.
- **Admin Notes** (`/admin/notes`) — private shared notes for staff, with add and delete (confirmation required).
- **Change Password** (`/admin/password`) — current password is verified, the new password must pass the normal password rules and differ from the current one, and the account's `must_change_password` flag is cleared.

All destructive actions (suspend, delete user, remove video, remove comment, remove reported content, suspend reported user, delete announcement, demote administrator, delete note) require a `confirm=1` checkbox that is checked again on the server; without it the action is not performed and a "Please tick the confirmation box" message is shown.

### Settings

Stored in `site_settings`; defaults live in `src/settings.js`:

| Key | Default | Effect |
| --- | --- | --- |
| `website_name` | `BlockTube` | Homepage `<title>` and the welcome notice heading |
| `website_description` | `Share your videos with friends, family, and the world` | Homepage meta description |
| `registration_enabled` | `1` | When off, `/register` GET and POST return a 403 "Registration Is Currently Disabled" page while login still works |
| `maintenance_mode` | `0` | When on, visitors and ordinary members see a 503 maintenance page for `/`, `/register`, `/account*`, `/report*`, and `/user*`. `/login`, `/logout`, `/admin*`, and static assets stay open so staff can sign in and switch it off |
| `maintenance_message` | `BlockTube is down for scheduled maintenance. Please check back again soon.` | Text shown on the maintenance page |
| `homepage_notice` | empty | Yellow "Important Notice" box at the top of the homepage (up to 300 characters, escaped, line breaks kept) |
| `welcome_enabled` / `welcome_message` | `0` / empty | Blue "Welcome to BlockTube" box at the top of the homepage when enabled (up to 500 characters) |
| `featured_user_id` | empty | User shown in the homepage **Featured User** sidebar box |
| `max_upload_mb` | `100` | Upload limit stored for future upload features (whole number 1–2048) |
| `allowed_upload_formats` | `mp4, webm, mov, avi` | Comma-separated formats, normalized to lowercase without dots (1–12 entries) |
| `default_user_permissions` | `standard` | `standard` or `read_only`, stored for future permission checks |

Settings are validated on the server: an empty website name, non-numeric or out-of-range upload size, invalid format list, unknown featured user, or over-long text re-renders the form with field errors and saves nothing. The settings page never displays environment variables, secrets, or password hashes.

### Public reporting

- `/report?type=video|comment|user&id=<id>` renders a period-style report form for the target; `/user/<username>` includes a **Report this user** link on other people's channels.
- Reasons: `spam`, `inappropriate`, `harassment`, `impersonation`, `other`; optional details up to 1,000 characters.
- Logged-in users use their session CSRF token; guests get an anonymous `blocktube_csrf` cookie token. Both are verified in constant time on POST. Invalid targets return 404/400 without writing to the database, and successful reports redirect to a thank-you confirmation.
- Report text is shown HTML-escaped in the admin queue, and reporters are labelled **Guest** when not signed in.

### Security model

- Every `/admin*` request re-checks the session, role, and account status on the server; hiding a tab or button is only cosmetic.
- Every admin POST compares the hidden `csrf_token` with the session's CSRF token using a constant-time comparison; a missing or wrong token returns 403 and changes nothing.
- Admin POST bodies must be form-encoded and are capped at 64 KB; unsupported methods return 405.
- All SQL is parameterized. Admin-controlled identifiers (role, status, action) are chosen from server-side lists rather than taken from user text.
- Names, descriptions, comments, report details, notes, and summaries are escaped on output; announcement links are restricted to local paths or `http(s)://` URLs.
- Suspended accounts and removed content are filtered out of every public query (channels, homepage, What's New, featured lists).
- Admin responses are sent with `Cache-Control: no-store` and `Vary: Cookie`.

## Validation and security notes

- All SQL uses prepared statements with bound parameters.
- All user-provided text is HTML-escaped before rendering, including display names, descriptions, personal information, and error messages. Channel theme values are normalized hex colors, website links are limited to `http:`/`https:`, and background image URLs are restricted to local upload or asset paths before being placed in CSS.
- Edit Profile requires a valid session and the session's CSRF token. The signed-in user id alone determines which row is updated; no ownership information is accepted from the form.
- Request bodies for account forms are size-limited and only `application/x-www-form-urlencoded` or `multipart/form-data` submissions are read; JSON is not accepted for account actions. Profile submissions are capped at 7 MB, and original picture files at 5 MB each.
- Uploaded pictures are validated from their actual bytes (magic numbers, structure, and pixel dimensions), not from the file name or declared MIME type. Only JPEG, PNG, and WebP pass, and stored media is served only with an allowlisted image type plus `nosniff`.
- Responses that depend on cookies are sent with `Cache-Control: no-store` and `Vary: Cookie`.
- Validation errors re-render the form with a 200 status (matching period behaviour); true CSRF failures return 403 and rate limits return 429.
- Admin routes repeat every authorization check on the server (role, account status, forced password change, owner/admin protections), require the session CSRF token on POST, and record each successful action in `admin_actions`. See [Admin Control Panel → Security model](#security-model).

## Historical notes

- The 960px centered frame, masthead, navigation bar, search field, Upload button, list-view video rows, thumbnail crop, and footer follow the late-2000s homepage design.
- All site branding reads **BlockTube** (masthead, page titles, sign-up copy, What's New, footer columns, and copyright `© 2026 BlockTube`), including the favicon and the interface sprites.
- The What's New box keeps its late-2000s yellow panel, heading, 30×37 period icons, and text layout; only its entries are now generated from live database activity.
- The footer keeps its three-column search row, but the left and right promo blocks have been removed and left empty; the search bar and footer height stay in their original positions.
- Channel tabs follow the late-2000s set: Videos, Playlists, Channels, Groups, About.
- The channel profile image uses the period 88×88 large-user-thumbnail treatment; video thumbnails keep the 120×90 crop.
- Registration and login pages reuse the masthead, search, navigation, footer, and typography, with table-based form labels, a 640px main column, and a 300px sidebar rather than modern cards.
- The Edit Profile editor follows the same late-2000s settings style: horizontal period tabs, a grey bordered frame, aligned table rows, plain square buttons, compact selects, a crop tool, and a simple sample channel preview.
- The Admin Control Panel reuses that language: a bordered frame with a grey header, horizontal tabs (owner-only tabs hidden for Administrators), plain striped tables, small square buttons, red confirmation checkboxes for destructive actions, and classic blue links. Its navigation icon is cut from the original `public/assets/master.gif` sprite.
- Channel colors are exposed as CSS variables, with a neutral grey default.
- The page is intentionally fixed-width; it does not reflow for phones.
- Placeholder links (video pages, upload, search results, subscribe, friend/message actions, playlist management, etc.) show a temporary "not available yet - coming soon." notice. Registration, login, logout, sessions, channels, profile editing, uploads, and channel customization are real.

## Testing

`tests/profile-smoke.mjs` is an end-to-end check of the account, profile editor, upload, and channel flows against a real local Worker and D1 database. It generates its own PNG test pictures, so no sample files are needed.

1. In one terminal, start the local server:

   ```sh
   npm run dev
   ```

2. In a second terminal, from the same project folder, run:

   ```sh
   node tests/profile-smoke.mjs
   ```

   To test a different port, set `BLOCKTUBE_URL` first:

   ```sh
   BLOCKTUBE_URL=http://127.0.0.1:8788 node tests/profile-smoke.mjs
   ```

   PowerShell equivalent:

   ```powershell
   $env:BLOCKTUBE_URL="http://127.0.0.1:8788"; node tests/profile-smoke.mjs
   ```

The script prints `PASS` for each check and exits with a non-zero code if anything fails. It covers:

- Logged-out redirects, session authentication, CSRF rejection, and ownership enforcement (including spoofed `user_id` fields)
- Username availability, validation failures, renaming, logging in with the new username, and case-only username changes
- Rejection of SVG, executables, malformed base64, mismatched dimensions, oversized/too-small pictures, and missing uploads
- Full saves of profile, personal information, colors, background, sidebar order, XSS escaping, confirmation message, and refresh persistence
- Media serving with the right headers, picture replacement and removal cleanup, default avatar restoration, and behavior for a second account and guests

The script uses fresh timestamped usernames on each run, so it can run repeatedly against the same local database. It does create test accounts and images; reset `.wrangler/state` (step 5) when you want a clean local database again.

### Admin Panel checks

`tests/admin-smoke.mjs` is an end-to-end check of the Owner account, forced password change, roles, moderation, reports, homepage management, settings, maintenance mode, notes, and the live activity API.

1. Start from a **fresh local database** so the Owner is seeded with its initial password (`admin`): stop the dev server, delete `.wrangler` (or `.wrangler/state`), then run `npm run dev`.
2. In a second terminal, from the same project folder, run:

   ```sh
   node tests/admin-smoke.mjs
   ```

   Use `BLOCKTUBE_URL` to point at a different port, as with the profile checks.

The script signs in as `tyrone` / `admin`, changes the password to a temporary value, registers its own members through the public form, and inserts one test video and one test comment with `npx wrangler d1 execute DB --local --json --command "..."` (public upload and watch pages are still placeholders, so there is no other way to create them). It leaves the Owner's password changed and adds test accounts, a video, and a comment; reset the database again when you want a clean slate. It checks, among other things:

- Anonymous and member access to `/admin`, `/admin/settings`, and `/admin/api/activity` returns 403; the Admin Panel nav link appears only for staff.
- The initial password only reaches `/admin/password`, the old password stops working after the change, and the new one unlocks the dashboard.
- Owner-only actions (settings, homepage, promote/demote) are refused for Administrators; Administrators cannot edit, suspend, or delete the Owner or each other; the Owner cannot act on itself.
- Missing or wrong CSRF tokens are refused; destructive actions without `confirm=1` change nothing.
- Video feature/remove/restore, comment remove/restore, featured user/channel, notices, welcome message, announcements (safe links, drafts, What's New visibility, delete confirmation), settings validation, registration toggle, and maintenance mode (503 for visitors, staff still in).
- Public reports from guests and members, including resolution, dismissal, one-click removal/suspension, and protection of the Owner.
- Admin notes, the activity log, and the live activity JSON feed.

## Files

- `package.json` — npm scripts (`npm run dev`, `npm run deploy`), `bcryptjs`, and the Wrangler dev dependency
- `wrangler.jsonc` — Worker entry, static assets binding, `run_worker_first: true`, and D1 binding `DB`
- `src/worker.js` — routing, homepage auth/admin/notice injection, register/login/logout, Edit Profile save and validation, username availability, media serving, channel rendering, maintenance and registration gates, form parsing, and CSRF checks
- `src/activity.js` — dynamic homepage "What's New" feed: D1 activity sources (videos, new channels, comments, announcements), merge/sort/dedupe, and period HTML rendering
- `src/db.js` — lazy D1 schema and additive migrations for all tables, including legacy appearance backfill and `ensureOwnerAccount` (Owner seeding and initial password policy)
- `src/settings.js` — default website settings, D1 key/value read/upsert helpers, and server-side settings validation
- `src/homepage.js` — owner-managed homepage extras: featured videos, featured user box, important notice, and welcome message
- `src/admin.js` — Admin Panel router: staff/auth/CSRF checks, dashboard data, users, videos, comments, homepage management, administrators, settings, reports and moderation, activity log, notes, password change, live activity JSON API, and the public `/report` handler
- `src/admin-template.js` — late-2000s Admin Panel markup (shell, tabs, dashboard, all management pages), flash messages, maintenance page, and public report page
- `src/auth.js` — validation, bcrypt hashing/verification, cookies, sessions, CSRF, login rate limiting, role/status/forced-password session data
- `src/profile.js` — editor tab and module definitions, palettes, limits, text/URL/hex/module validation, layout parsing, and row-to-form mapping
- `src/images.js` — JPEG/PNG/WebP signature and dimension inspection, base64 decoding, and upload limits
- `src/profile-template.js` — Edit Profile page markup (tabs, form rows, crop tool, design controls, live preview, save/cancel bar, sidebar)
- `src/layout.js` — shared escaping, auth-aware masthead/utility links/sidebar account box/footer
- `src/account-template.js` — register, login, and account message pages
- `src/channel-data.js` — D1 channel, profile, appearance, and video lookup, plus username/tab resolution
- `src/channel-template.js` — shared channel page (header, tabs, video rows, sidebar modules, About tab, appearance variables, saved notice) and 404 page
- `public/index.html` — homepage markup with auth injection markers and static logged-out fallback
- `public/styles.css` — shared 960px layout, masthead, footer, and logout button styles
- `public/account.css` — late-2000s-style registration/login page layout
- `public/profile.css` — late-2000s Edit Profile settings layout, crop tool, palette controls, live preview, and save bar
- `public/profile.js` — editor tabs, username availability, avatar drag/zoom crop, background resize, palette and color syncing, module swapping, live preview, and submit guards
- `public/channel.css` — channel header, tabs, sidebar modules, About tab, personal information, and saved-notice styles
- `public/admin.css` — Admin Panel styles (frame, tabs, tables, forms, flash messages, notices) plus the homepage Admin Panel nav icon
- `public/admin.js` — live activity monitor polling for the dashboard
- `public/app.js` — tabs, search notices, placeholder links, and Upload menu
- `public/assets/` — period UI artwork, BlockTube logo, thumbnail placeholder, and profile placeholder
- `uploads/logo.webp` — original uploaded BlockTube logo artwork
- `tests/profile-smoke.mjs` — end-to-end local test script for accounts, profile editing, uploads, and channel visibility
- `tests/admin-smoke.mjs` — end-to-end local test script for the Owner account, roles, moderation, reports, homepage management, settings, maintenance mode, and the activity API
- `ref/` — late-2000s visual reference captures (reference only, not served by the site)
- `.gitignore` — keeps `node_modules/`, `.wrangler/`, and local secret files out of git if you initialize a repository
