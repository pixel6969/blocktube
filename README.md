# BlockTube

A static, homepage-only recreation of the YouTube homepage captured on **December 21, 2008**:

<https://web.archive.org/web/20081221053451/http://www.youtube.com/>

The layout, typography, colors, section order and sprite artwork follow that capture. Video and channel names are replaced with the neutral placeholders `title`, `user`, and `thumbnail`; there is no backend and no external runtime requests.

## Run locally

The site is a static Worker serving `public/`.

```sh
npx wrangler dev
```

Or open `public/index.html` through any local static file server.

## Files

- `public/index.html` — homepage markup
- `public/styles.css` — fixed-width 960px historical layout
- `public/app.js` — tabs, search notices, placeholder-link handling, Upload menu
- `public/assets/` — local archived UI images and the neutral thumbnail placeholder
- `wrangler.jsonc` — asset-only Worker configuration
- `ref/` — archived source captures used for reference
