# BlockTube

A recreation of YouTube as it looked on **December 21, 2008**, built from the Wayback Machine homepage capture:

<https://web.archive.org/web/20081221053451/http://www.youtube.com/>

The project contains the original homepage, a reusable **user channel page** with the late-2008 channel tabs, and a working account system: registration, login, logout, persistent sessions, and a real channel for every registered user at `/user/<username>`.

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
- `src/worker.js` handles `/`, `/register`, `/login`, `/logout`, and `/user/*`.
- A local D1 database is created for the `DB` binding, normally under `.wrangler/state/`.
- On the first database request, `src/db.js` creates the `users`, `videos`, `sessions`, and `auth_rate_limits` tables. There is no separate migration command to run.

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
5. Click the BlockTube logo or **Home**. The homepage header now shows your username, **My Channel**, and **Log Out**, and the sidebar shows **"Welcome, my_channel!"**.
6. Refresh the page. You should still be logged in (the session is stored in the database and referenced by an HttpOnly cookie).
7. Click **Log Out**. You are returned to the homepage in the logged-out state, and `/user/my_channel` returns to the visitor view.
8. Go to `/login` and log in with either your username (`my_channel`) or email (`me@example.com`). You are redirected back to your channel.
9. Try these error cases:
   - Register again with the same username or email → clear duplicate-field error.
   - Register with mismatched passwords → "Passwords do not match."
   - Log in with a wrong password or an unknown username → the same generic message: "Invalid username, email, or password."
   - Visit `/user/not_a_real_user` → the styled "Channel Not Found" page.
   - Register a second account → it gets its own `/user/<username>` channel and only shows that account's public data.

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

3. Run `npm run dev` again. The tables are recreated empty on the next database request.

**Warning:** this permanently deletes all local accounts, sessions, and videos in your development database. It does not affect a published Cloudflare database.

### 6. Publish online (optional)

If the project is still inside a **Freecode** workspace, pressing **Publish** in the workspace Site panel deploys it with the declared `DB` binding; you do not need the manual steps below there.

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

4. Deploy:

   ```sh
   npm run deploy
   ```

   Wrangler prints the deployed URL (typically `https://blocktube.<your-subdomain>.workers.dev`).

5. Open the deployed URL and register an account. The tables are created automatically on first use. All accounts registered locally stay local; production starts with an empty database.

6. Optional check that the tables now exist in the remote database:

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
| Registered username cannot be found at `/user/<name>` | Usernames are case-insensitive but must match what was registered. Visit `/user/` + the exact username shown in the header after signup. |
| Changes do not appear in the browser | Stop and restart `npm run dev`, then hard-refresh (Ctrl+Shift+R or Cmd+Shift+R). Make sure you edited files in this project folder. |

---

## Routes

| URL | Page |
| --- | --- |
| `/` | December 2008 homepage with an auth-aware header and sidebar |
| `/register` | 2008-style Sign Up form |
| `/login` | 2008-style Log In form (username or email) |
| `POST /logout` | Destroys the session, clears the cookie, redirects to `/` |
| `/user/<username>` | The user's channel (Videos tab) |
| `/user/<username>/videos` | Uploaded Videos tab |
| `/user/<username>/playlists` | Playlists tab |
| `/user/<username>/channels` | Channels tab |
| `/user/<username>/groups` | Groups tab |
| `/user/<username>/about` | About tab with channel and personal information |

Channels are loaded from D1 by username. An unregistered or invalid username shows the styled "Channel Not Found" 404 page. Account emails and password hashes are never included in channel output.

## Account system

### Database

The Worker uses a Cloudflare D1 binding named `DB`. The schema is created lazily by `ensureDatabase(env)` in `src/db.js`, so no manual migration step is needed for preview or publish.

`users` contains:

- `id`, `username` (unique, case-insensitive), `email` (unique, case-insensitive)
- `password_hash`, `display_name`, `profile_picture`, `channel_description`, `created_at`
- channel counters, channel customization colours / background image / module order, and `last_sign_in_at`

Supporting tables: `videos` (linked to `users.id`, powers the channel video list) and `sessions` (session id, user id, CSRF token, issue / expiry times). `auth_rate_limits` stores login throttling counters.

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

The Worker renders the homepage by taking `public/index.html` from the static assets and replacing three marked blocks (`AUTH_UTILITY_START`, `AUTH_SIDEBAR_START`, `AUTH_FOOTER_START`):

- Logged out: **Sign Up**, QuickList, Help, **Log In** and the account sign-up box in the sidebar.
- Logged in: **username** (links to the channel), **My Channel**, QuickList, Help, **Log Out** (POST form), and a "Welcome, username!" sidebar box.

The rest of the homepage markup and styling is unchanged.

### Channel ownership

A signed-in user viewing their own channel sees "This is your channel." and a link to channel information instead of the Subscribe / Send Message / Add as Friend controls. Viewing someone else's channel shows the normal visitor view. Each channel page only contains that user's public channel fields and videos.

## Validation and security notes

- All SQL uses prepared statements with bound parameters.
- All user-provided text is HTML-escaped before rendering; channel theme values are validated before being placed in CSS variables.
- Request bodies for forms are size-limited and only `application/x-www-form-urlencoded` or `multipart/form-data` submissions are read; JSON is not accepted for account actions.
- Responses that depend on cookies are sent with `Cache-Control: no-store` and `Vary: Cookie`.
- Validation errors re-render the form with a 200 status (matching period behaviour); true CSRF failures return 403 and rate limits return 429.

## Historical notes

- The 960px centered frame, masthead, navigation bar, search field, Upload button, list-view video rows, thumbnail crop and footer are reused from the homepage assets and CSS.
- Channel tabs follow the December 2008 set: Videos, Playlists, Channels, Groups, About.
- The channel profile image uses the original 88×88 large-user-thumbnail treatment; video thumbnails keep the archived 120×90 crop.
- Registration and login pages reuse the masthead, search, navigation, footer and typography, with table-based form labels, a 640px main column and 300px sidebar rather than modern cards.
- Channel colours are exposed as CSS variables, with a neutral 2008 grey default.
- The page is intentionally fixed-width; it does not reflow for phones.
- Placeholder links (video pages, upload, search results, subscribe, friend/message actions, playlist management, etc.) show a temporary "not available yet - coming soon." notice. Registration, login, logout, sessions, and channel pages are real.

## Files

- `package.json` — npm scripts (`npm run dev`, `npm run deploy`), `bcryptjs`, and the Wrangler dev dependency
- `wrangler.jsonc` — Worker entry, static assets binding, `run_worker_first: true`, and D1 binding `DB`
- `src/worker.js` — routing, homepage auth injection, register/login/logout handlers, channel rendering, form parsing and CSRF checks
- `src/db.js` — lazy D1 schema for `users`, `videos`, `sessions`, `auth_rate_limits`
- `src/auth.js` — validation, bcrypt hashing/verification, cookies, sessions, CSRF, login rate limiting
- `src/layout.js` — shared escaping, auth-aware masthead/utility links/sidebar account box/footer
- `src/account-template.js` — register, login and account message pages
- `src/channel-data.js` — D1 user/channel and video lookup, username/tab resolution
- `src/channel-template.js` — channel page (header, tabs, video rows, sidebar modules, about tab) and 404 page
- `public/index.html` — homepage markup with auth injection markers and static logged-out fallback
- `public/styles.css` — shared 960px historical layout, masthead, footer and logout button styles
- `public/account.css` — 2008-style registration/login page layout
- `public/channel.css` — channel header, tabs, sidebar modules and about-tab styles
- `public/app.js` — tabs, search notices, placeholder links and Upload menu
- `public/assets/` — archived UI artwork, BlockTube logo, thumbnail placeholder and profile placeholder
- `uploads/logo.webp` — original uploaded BlockTube logo artwork
- `ref/` — archived source captures used for reference
- `.gitignore` — keeps `node_modules/`, `.wrangler/`, and local secret files out of git if you initialize a repository
