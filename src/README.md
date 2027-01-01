# keyediii — 100% local/free edition (replica of cutsy.cc)

Branded as **keyediii** throughout (`$meta`, header, footer, page copy, UI strings, page titles, PWA manifest). A full client-side replica of cutsy.cc running inside Perchance. All assets (media, samples, stickers, audio, icons, splash, blueprints, legacy), page fragments, and original JS/CSS modules are vendored under `src/cutsy/` (~480 MB, 3800+ files). No paid API, account, ad, or analytics service is required.

## Architecture
- `main.pjs` — minimal `$meta` only; the app is HTML/JS driven.
- `index.html` — `src/cutsy/boot.js`, original site header, `#cutsy-root`, `src/cutsy/menu.js`, `src/cutsy/app-loader.js`.
- `src/cutsy/boot.js` — sets `__CUTSY_BASE__` (`https://perchance.org/src/cutsy/` via `<base href>`), `__CUTSY_MODS__`, installs a local `window.fetch` shim and route rewriter. `/api/health` intentionally returns 503 to activate the original app's built-in local/offline community database, profiles, bookmarks and publishing; `/api/cutout` returns 404 to force local Xenova/modnet-q8 WASM background removal; sticker manifests and featured data are served from local JSON; other API calls return 503 so the original local blob/export fallbacks engage.
- `src/cutsy/app-loader.js` — resolves `?page=...` (from `__cutsyMapRoute`), injects page CSS and `src/cutsy/pages/<key>.html`, executes inline scripts and dynamically imports the page's modules.
- `src/cutsy/menu.js` — local navigation drawer using the original CSS classes and local profile pill.
- `src/cutsy/pages/` — extracted page fragments with paths rewritten to local `src/cutsy/` URLs.
- `src/cutsy/stickers-catalog.json`, `template-catalog.json`, `featured.json` — local catalogs.
- All JS/CSS/JSON files under `src/cutsy/` have `/media/`, `/samples/`, `/stickers/`, `/audio/`, `/icons/`, `/splash/`, `/blueprints/`, `/legacy/` and CDN URLs rewritten to local `src/cutsy/` paths; `/modules/...` to `__CUTSY_MODS__ + ...`.

## Key patches vs. upstream cutsy.cc
- `boot.js`: `rewriteHref` returns `location.origin + location.pathname + '?' + ...` because Perchance's `<base href="https://perchance.org/<name>">` would otherwise resolve root-relative links to the wrong host. `/t/<slug>` and `/@<user>` map to `?page=studio&share=<slug>` and `?page=studio&profile=<user>` (the original `app.js` already handles those query params). Favicons, `manifest.webmanifest` and iOS splash links are injected into `<head>` from local files.
- SPA navigation: clicking mapped links calls `__cutsyNavigate` (pushState + `__cutsyReloadPage`) instead of a full iframe navigation, which freezes the Perchance preview on "Use this template". `popstate` and `menu.js` profile pill use the same path; `__cutsyLoadToken` discards stale loads.
- `app-loader.js`: resets `document.title` per page; tags injected CSS with `data-cutsy-page-css`; optional `__cutsyLoaderNonce` appends a query to top-level ES module imports so in-page reloads (e.g. video template switching) re-run initialization.
- `modules/collage/chunks/CollageEditorWorkspace-HJFT5VKO.js`: `hn()` falls back to `__CUTSY_BASE__`, `Ke()` loads sticker manifests only from local `__CUTSY_BASE__ + 'stickers'` (with empty fallback) instead of CORS-blocked CDN; `$o()` skips the paid/gate check.
- `modules/components/studio.js`: video template `select` `onchange` updates the query and re-runs `app-loader.js` instead of navigating to `?template=` (which dropped `?page=video`).
- `modules/collage/app.js`: "Copy link" on share pages produces `https://perchance.org/<generatorName>?page=studio&share=<slug>` instead of a subdomain `/t/` path.
- Local-edition notice added to about/privacy/cookies/terms/tools/photo-cutout pages; privacy/about copy corrected to match 100% local operation.
- Sticker catalog contains 116 mirrored static stickers across 22 categories (the upstream ~12k dynamic sticker CDN requires an auth token and CORS). Browse/search/category/add all work.

## Free clip/image count
- In the Video/Photo Studio's **Clips** panel, an **Images (N) − / + / Apply** bar sets any slot count from 1 to 150. Increasing clones a slot with a unique ID and demo media; decreasing hides surplus cards while keeping fixed-layout renderers intact. `Add all` and per-slot uploads honor the chosen count. In Collage Studio, `+ Photo` and layer delete buttons add/remove images freely.

## Static ZIP / Render deployment
- `keyediii-site-fixed.zip` (497.8 MB, 4166 files, attached in chat) is the full standalone static build: `index.html` (with `<base href="/">`), `404.html` (SPA route fallback), `DEPLOY.md`, and all `src/` assets. No Perchance dependency, backend, or build step. Serve over HTTP (`python3 -m http.server 8000` or `npx serve .`), or deploy to Render Static Site with publish directory `.` and optional rewrite `/* /index.html 200`.
- `keyediii-site-core.zip` (62.1 MB, 1122 files) is the same site minus `src/cutsy/blueprints/` (415 MB of optional demo preview videos) for faster downloads/Render uploads. The earlier `keyediii-site.zip` had a malformed 48-byte central directory header and does not open in Windows — discard it.

## Rebuild notes
- Assets were mirrored from `https://cdn.promptkaro.com/cutsy/<dir>/...`; concurrency >8 triggers transient 403/empty responses, use ~4.
- Perchance serves `src/` with CORS, so canvas exports (MP4, slides ZIP, cutout) work without tainting.
