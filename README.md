<div align="center">

<img src="web2/assets/icon.svg" alt="HDPlay4u Logo" width="88" height="88" />

# HDPlay4u

**Open-source streaming Web App (PWA) and native Android Mobile + Android TV / Google TV client.**

[![Web App](https://img.shields.io/badge/Web%20App-Cloudflare%20Pages-F38020?style=for-the-badge&logo=cloudflare&logoColor=white)](https://hdplay4u-tv.pages.dev)
[![Android](https://img.shields.io/badge/Android-Mobile%20%26%20TV-3DDC84?style=for-the-badge&logo=android&logoColor=white)](https://github.com/code9xrs-hub/hdplay4u/releases/latest)
[![Kotlin](https://img.shields.io/badge/Kotlin-Jetpack%20Compose-7F52FF?style=for-the-badge&logo=kotlin&logoColor=white)](Android%20App)
[![PWA](https://img.shields.io/badge/PWA-Installable-5A0FC8?style=for-the-badge&logo=pwa&logoColor=white)](https://hdplay4u-tv.pages.dev)
[![GitHub Actions](https://img.shields.io/badge/CI%2FCD-GitHub%20Actions-2088FF?style=for-the-badge&logo=github-actions&logoColor=white)](.github/workflows/release-android.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg?style=for-the-badge)](LICENSE)

</div>

---

## Overview

**HDPlay4u** combines a fast, YouTube-inspired Progressive Web App (`web2/` — active production frontend, with `web/` preserved as legacy) with a dedicated native Android Mobile & Android TV / Google TV client (`Android App/`).

> **Note:** The backend scraper/API service is kept private and is not included in this repository. You can point `web2/js/config.js` to any compatible backend API origin of your own.

---

## What's New in v1.1.0

- **New `web2/` Frontend & Artplayer Integration:** Built on Artplayer with HLS/MP4/MKV support, multi-audio track switching, multi-subtitle selection with active-track highlighting, auto-quality switching based on live network speed, 10s skip controls, trailer toggle, and smart auto-next episode playback.
- **TMDB Enrichment & Caching:** Fast thumbnail/poster hydration (preferring English posters with clean fallbacks), studio/network channel branding, and YouTube-style client caching for low-latency browsing.
- **Voice Search (Web + Native Android):** Web Speech API on desktop/mobile browsers plus a native Android `RecognizerIntent.ACTION_RECOGNIZE_SPEECH` bridge (`HDPlay4uNative.startVoiceSearch()`) inside the Android WebView app.
- **In-App Foreground Downloader (`Android App/`):** Downloads media directly into `Downloads/HD Play For You TV/` with clean formatted filenames (`Title (Year).mp4` / `Title S01E01.mp4`), 1%–100% live progress notification, download speed, media thumbnail, Cancel action, monochrome notification icon (`ic_notif_play`), and automatic gallery indexing.
- **Share & Short Links:** Watch-page Share modal with social platform logos (WhatsApp, Telegram, Facebook, X, Copy Link) and compact shareable URLs.
- **TV Remote & Mobile Polish:** Full D-pad navigation across cards, chips, drawer, and player controls; instant first-tap drawer toggle on watch & browse pages; unlimited YouTube-style feed without item count badges.

---

## Tech Stack

- **Web Frontend & PWA (`web2/`):** HTML5, CSS3 (YouTube-inspired Light/Dark theme + View Transitions API circular reveal), Vanilla JavaScript, **Artplayer**, **HLS.js**, **TMDB API**, Service Worker (`sw.js`), Web App Manifest (`manifest.json`), hosted on **Cloudflare Pages**.
- **Android & TV App (`Android App/`):** **Kotlin**, **Jetpack Compose**, **Material 3**, **AndroidX WebView**, **Foreground Download Service**, **Leanback TV Support**, **Gradle 8.10.2**, targeting **Android SDK 35** (`minSdk 26`), compiled with **JDK 17 / JDK 21**.
- **CI/CD:** **GitHub Actions** (`.github/workflows/release-android.yml`) for automated unit testing, Debug/Release APK builds, and GitHub Releases publishing.

---

## Features

### Web App & PWA (`web2/`)
- **YouTube-Inspired UI:** Light & Dark theme toggle with full-page circular reveal animation, responsive sidebar drawer, mobile bottom navigation with scroll auto-hide, and swipe-to-navigate views.
- **Built-in Artplayer & Mini Player (PiP):** Smooth swipe-down and button-triggered mini player with draggable positioning, 10s skip buttons, audio/subtitle quick selectors, and auto-quality mode.
- **Search, Voice Search & History:** Live search with voice input and persistent local search history with one-click removal.
- **Smart Continue Watching:** Automatically remembers played movies and latest series season/episode + timestamp locally.
- **TV Remote Support:** Spatial D-pad / arrow-key navigation across cards, chips, and player controls.
- **PWA Ready:** Installable on desktop and iOS via `manifest.json` and `sw.js`, plus an install prompt for Android Mobile & TV APK.
- **SEO & Metadata:** Open Graph, Twitter Card, canonical URL, `robots.txt`, `sitemap.xml`, and structured JSON-LD metadata.

### Android Mobile & TV App (`Android App/`)
- **Unified Mobile + TV Build:** Supports Android phones, tablets, Android TV, Google TV, and Fire TV (Leanback launcher + D-pad navigation).
- **Animated Splash Screen:** Smooth YouTube-style launch animation with HD vector branding.
- **Native In-App Downloader:** Foreground service with live 1%–100% progress, speed, thumbnail, Cancel button, and automatic save to `Downloads/HD Play For You TV/`.
- **Native Voice Search Bridge:** Launches Android's system speech recognizer when tapping the microphone icon inside WebView.
- **Built-in Ad & Popup Blocker:** Filters ad domains, pop-unders, and overlay/sticky ad scripts inside the WebView.
- **True Fullscreen & Notch Support:** Edge-to-edge immersive fullscreen playback for embedded video players.
- **In-App GitHub Updater:** Automatically checks GitHub Releases (`releases/latest`) for new APK versions and prompts users to update.

---

## Project Structure

```text
hdplay4u/
├── .github/
│   └── workflows/
│       └── release-android.yml          # Automated APK build & GitHub Release workflow
├── Android App/                         # Native Kotlin + Jetpack Compose Android & TV app
│   ├── app/
│   │   ├── build.gradle.kts             # Package name (applicationId), SDK, version & signing config
│   │   └── src/main/
│   │       ├── AndroidManifest.xml      # Permissions, Foreground Service, TV Leanback & launcher config
│   │       ├── assets/                  # adblock.js & blocklist.txt
│   │       ├── java/com/hdplay4u/app/
│   │       │   ├── AppConfig.kt         # App Name, Start URL, GitHub Repo & Trusted Hosts
│   │       │   ├── MainActivity.kt      # Runtime permissions, Voice Search & D-pad handling
│   │       │   ├── util/GitHubUpdater.kt# In-app GitHub Release auto-updater
│   │       │   └── web/
│   │       │       ├── BrowserController.kt    # WebView + JS bridge (share, download, voice)
│   │       │       └── InAppDownloadService.kt # Foreground download notification & saver
│   │       └── res/
│   │           ├── drawable/            # ic_logo.xml, ic_notif_play.xml, ic_launcher_foreground.xml
│   │           └── values/              # strings.xml (app_name), colors.xml, themes.xml
│   ├── gradle/                          # Gradle wrapper (8.10.2)
│   ├── build.gradle.kts
│   ├── keystore.properties.example      # Template for release APK signing
│   └── settings.gradle.kts
├── web2/                                # Active production frontend & PWA (Cloudflare Pages)
│   ├── assets/                          # icon.svg, logo.jpg
│   ├── css/                             # preview.css, docs.css
│   ├── js/
│   │   ├── config.js                    # Backend API Base URL (HDPLAY4U_API_ORIGIN)
│   │   ├── preview.js                   # Main UI, Artplayer, TMDB, PiP, voice search, PWA
│   │   └── docs.js                      # API docs page script
│   ├── index.html                       # Main streaming web app + SEO meta tags
│   ├── api.html                         # API documentation UI
│   ├── manifest.json                    # PWA name, icons & theme colors
│   ├── robots.txt                       # Search engine crawler rules
│   ├── sitemap.xml                      # Sitemap URLs
│   └── sw.js                            # Service worker for PWA caching
├── web/                                 # Legacy v1 frontend (kept for reference)
├── LICENSE
└── README.md
```

---

## Rebranding & Configuration Guide (Where to Change Everything)

If you fork or rebuild this project under your own brand, domain, and package name, update the following files:

### 1. Web Frontend Configuration (`web2/`)

| Setting | File | What to Change |
| :--- | :--- | :--- |
| **API Base URL** | [`web2/js/config.js`](web2/js/config.js) | Set `window.HDPLAY4U_API_ORIGIN = 'https://your-api-domain.com';` |
| **TMDB API Key** | [`web2/js/preview.js`](web2/js/preview.js) | Update `DEFAULT_TMDB_API_KEY` if you want to use your own TMDB key |
| **Web Base URL & SEO** | [`web2/index.html`](web2/index.html) | Update `<link rel="canonical">`, `og:url`, `og:image`, `twitter:image`, and JSON-LD `url` / `logo` to your domain |
| **APK Download Links** | [`web2/index.html`](web2/index.html) | Update `https://github.com/code9xrs-hub/hdplay4u/releases/latest` (in `#androidTvAppLink` and `#appPromoModal`) to your GitHub repo |
| **PWA Identity** | [`web2/manifest.json`](web2/manifest.json) | Update `name`, `short_name`, `description`, `theme_color`, `background_color` |
| **Sitemap & Robots** | [`web2/sitemap.xml`](web2/sitemap.xml), [`web2/robots.txt`](web2/robots.txt) | Replace `https://hdplay4u-tv.pages.dev` with your live web domain |
| **Web Logo & Icons** | [`web2/assets/icon.svg`](web2/assets/icon.svg), [`web2/assets/logo.jpg`](web2/assets/logo.jpg) | Replace with your own brand icon/logo |

### 2. Android & TV App Configuration (`Android App/`)

| Setting | File | What to Change |
| :--- | :--- | :--- |
| **App Name, Web Base URL, GitHub Repo & Trusted Hosts** | [`Android App/app/src/main/java/com/hdplay4u/app/AppConfig.kt`](Android%20App/app/src/main/java/com/hdplay4u/app/AppConfig.kt) | • `APP_NAME` — Display name<br>• `START_URL` — Your deployed web URL (e.g. `https://your-site.pages.dev/`)<br>• `GITHUB_REPO` — `"your-username/your-repo"` for in-app updates<br>• `TRUSTED_HOSTS` — Your web & API hostnames that stay inside WebView<br>• `DOWNLOAD_EXTRA_HOSTS` — Extra allowed download hosts |
| **Package Name & Version** | [`Android App/app/build.gradle.kts`](Android%20App/app/build.gradle.kts) | Update `namespace`, `defaultConfig.applicationId` (e.g. `"com.yourbrand.app"`), `versionCode`, and `versionName` |
| **App Display Name & Strings** | [`Android App/app/src/main/res/values/strings.xml`](Android%20App/app/src/main/res/values/strings.xml) | Update `app_name`, `loading_description`, `splash_tagline`, and error messages |
| **App Logo, Notification Icon & Colors** | `Android App/app/src/main/res/drawable/` & `values/colors.xml` | Replace `ic_logo.xml`, `ic_notif_play.xml`, `ic_launcher_foreground.xml`, and brand colors |

---

## Build & Deployment

### 1. Deploy Web App (`web2/`) to Cloudflare Pages

You can deploy `web2/` to **Cloudflare Pages**, **Vercel**, **Netlify**, or any static web server:

```bash
# Using Wrangler CLI (Cloudflare Pages)
npx wrangler pages deploy web2 --project-name=your-project-name --branch=main
```

### 2. Build Android & TV App (`Android App/`) Locally

**Prerequisites:**
- **JDK 17** or **JDK 21** (set `JAVA_HOME`)
- **Android SDK (API 35)** (set `ANDROID_HOME` or `Android App/local.properties`)
- **Android Studio** (optional, or use Gradle CLI directly)

**Commands:**

```bash
cd "Android App"

# Run unit tests
./gradlew testDebugUnitTest

# Build Debug APK
./gradlew assembleDebug

# Build Release APK
./gradlew assembleRelease
```

The generated Release APK will be at:
`Android App/app/build/outputs/apk/release/app-release.apk`

#### Signing Your Release APK

1. Generate a keystore (if you don't have one):
   ```bash
   keytool -genkeypair -v -keystore my-release.jks -keyalg RSA -keysize 2048 -validity 10000 -alias my-key
   ```
2. Copy `Android App/keystore.properties.example` to `Android App/keystore.properties` and fill in your credentials (`storeFile`, `storePassword`, `keyAlias`, `keyPassword`).
3. Never commit `keystore.properties` or `*.jks` files (already excluded by `.gitignore`).

### 3. Automated Builds & Releases via GitHub Actions

Pushing a version tag (e.g., `v1.1.0`) or manually triggering **Build & Release HDPlay4u Android + TV** (`workflow_dispatch`) will run unit tests, build Debug & Release APKs, and publish them to **GitHub Releases**.

To sign Release APKs automatically in CI, add these **Repository Secrets** under **Settings → Secrets and variables → Actions**:
- `KEYSTORE_BASE64` — Base64-encoded `.jks` keystore file
- `KEYSTORE_PASSWORD` — Keystore password
- `KEY_ALIAS` — Key alias
- `KEY_PASSWORD` — Key password

---

## License

This project is open source under the [MIT License](LICENSE). You are free to fork, modify, rebrand, rebuild, and distribute it under the terms of the MIT License (or apply your own license to your derivative builds as permitted by MIT).

---

## Developer Credits

- **Developer:** Rasel Khan ([@code9xrs-hub](https://github.com/code9xrs-hub))
- **Contact:** `code9x.rs@gmail.com`
- **Repository:** [github.com/code9xrs-hub/hdplay4u](https://github.com/code9xrs-hub/hdplay4u)
