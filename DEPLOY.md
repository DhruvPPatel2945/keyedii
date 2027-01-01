# keyediii — Run locally & deploy on Render

keyediii is a 100% static website: plain HTML, CSS, JavaScript, JSON and media assets.
No backend, database, API key, or build step is required. Everything (AI cutouts, video
rendering, publishing, profiles, bookmarks) runs in the visitor's browser.

## 1. Run it on your laptop

Unzip `keyediii-site.zip` into a folder (e.g. `keyediii/`), then serve that folder over
HTTP. Do **not** double-click `index.html` (`file://` blocks ES modules and `fetch`).

**Option A — Python (already installed on macOS/Linux, or `py -m http.server` on Windows):**
```bash
cd keyediii          # the folder that contains index.html
python3 -m http.server 8000
```
Open http://localhost:8000 in your browser.

**Option B — Node.js:**
```bash
cd keyediii
npx serve . -l 8000
```
Open http://localhost:8000.

Stop the server with Ctrl+C. Any files you publish or upload are saved in your browser's
localStorage, so they persist across reloads on the same origin (`localhost:8000`).

## 2. Deploy on Render (Static Site, free)

1. Create a free account at https://render.com and click **New + → Static Site**.
2. Push the unzipped folder to a GitHub/GitLab repository (Render deploys from Git):
   ```bash
   cd keyediii
   git init
   git add .
   git commit -m "keyediii"
   git branch -M main
   # create an empty repo on GitHub, then:
   git remote add origin https://github.com/<you>/<repo>.git
   git push -u origin main
   ```
   (Large asset folders can take a few minutes to push; Git LFS is not required.)
3. In Render, connect that repository and use:
   - **Name:** `keyediii`
   - **Branch:** `main`
   - **Build Command:** leave blank (nothing to compile)
   - **Publish Directory:** `.` (the repository root, where `index.html` is)
4. Click **Create Static Site**. Render automatically provides a free HTTPS URL
   (`https://keyediii.onrender.com`) and a free managed SSL certificate.
5. Optional — SPA rewrite rule: in the site's Settings, add a rewrite
   `/*` → `/index.html` (`200`). `404.html` is already included as a fallback, so
   clean URLs like `/studio` and `/t/<slug>` work either way.
6. Optional — custom domain: Settings → Custom Domains → add your domain and point
   its DNS CNAME at the Render hostname shown.

If Render rejects the deploy because of total file size (~521 MB), delete the optional
`src/cutsy/blueprints/` folder (435 MB of built-in demo videos) and re-push: all editors,
stickers, photo samples, covers, audio, templates, exports and local publishing still work.

## 3. What can be customized
- Site title/description: `main.pjs` (for Perchance) and `src/cutsy/boot.js` (`document.title`).
- Branding/colors: `src/cutsy/site-header.css`, `index.html`, `src/cutsy/pages/*.html`.
- Local sticker catalog: `src/cutsy/stickers-catalog.json`.
- Video/photo template catalog: `src/cutsy/template-catalog.json`.
- Number of clips/images: in the Video/Photo Studio's Clips panel, use the
  **Images (N) − / + / Apply** control to set any slot count from 1 to 150, then use
  **Add all** or individual slot uploads. In Collage Studio, **+ Photo** and the layer
  delete buttons add/remove images freely.

## Notes
- All data is stored in the visitor's own browser localStorage; no content is sent to
  cutsy.cc or any external server. No ads, analytics, accounts or paid APIs.
- The AI cutout model (MODNet, ~6.6 MB) is fetched on first cutout use from `src/cutsy/`.
