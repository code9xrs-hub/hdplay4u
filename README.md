# HDPlay4u — Streaming Site & Render API

This project is split into two independent parts:

- **`api/`** — Pure Node.js scraper & TMDB JSON API for **Render.com** (`server.js`, `docs.json`, `package.json`)
- **`web/`** — Static frontend & PWA for **Cloudflare Pages (`*.pages.dev`)** (`index.html`, `api.html`, `manifest.json`, `sw.js`, `css/`, `js/`, `assets/`)

## 1. Deploy API to Render (`api/`)

- Using **`render.yaml`** (Blueprint) at repo root, or create a **Web Service** on Render:
  - **Root Directory:** `api`
  - **Runtime:** `Node`
  - **Build Command:** `npm install`
  - **Start Command:** `npm start`
  - **Health Check Path:** `/health`

Copy your Render service URL (e.g. `https://hdplay4u-api.onrender.com`).

## 2. Connect Frontend (`web/`) to Render API

1. Open `web/js/config.js` and set:
   ```js
   window.HDPLAY4U_API_ORIGIN = 'https://hdplay4u-api.onrender.com';
   ```
2. Deploy `web/` to Cloudflare Pages (`wrangler pages deploy . --project-name=hdplay4u-tv --branch=main`).

## 3. Local Development

```bash
cd api
npm start
```
Open `http://localhost:3000/`.
