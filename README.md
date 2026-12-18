<div align="center">

<img src="web/assets/icon.svg" alt="HDPlay4u Logo" width="88" height="88" />

# HDPlay4u

**Open-source streaming web app (PWA) and native Android Mobile + Android TV / Google TV client.**

[![Web App](https://img.shields.io/badge/Web%20App-Cloudflare%20Pages-F38020?style=for-the-badge&logo=cloudflare&logoColor=white)](https://hdplay4u-tv.pages.dev)
[![Android](https://img.shields.io/badge/Android-Mobile%20%26%20TV-3DDC84?style=for-the-badge&logo=android&logoColor=white)](https://github.com/code9xrs-hub/hdplay4u/releases/latest)
[![Kotlin](https://img.shields.io/badge/Kotlin-Jetpack%20Compose-7F52FF?style=for-the-badge&logo=kotlin&logoColor=white)](Android%20App)
[![PWA](https://img.shields.io/badge/PWA-Installable-5A0FC8?style=for-the-badge&logo=pwa&logoColor=white)](https://hdplay4u-tv.pages.dev)
[![GitHub Actions](https://img.shields.io/badge/CI%2FCD-GitHub%20Actions-2088FF?style=for-the-badge&logo=github-actions&logoColor=white)](.github/workflows/release-android.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg?style=for-the-badge)](LICENSE)

</div>

---

## Overview

**HDPlay4u** combines a fast, YouTube-inspired Progressive Web App (`web/`) with a dedicated native Android & Android TV / Google TV shell (`Android App/`).

> **Note:** The backend scraper/API service is kept private and is not included in this repository.

---

## Features

### Web App & PWA (`web/`)
- **YouTube-Inspired UI:** Light & Dark theme toggle, responsive sidebar drawer, mobile bottom navigation with scroll auto-hide, and swipe-to-navigate views.
- **In-App Mini Player (PiP):** Smooth swipe-down and button-triggered mini player with draggable positioning across pages.
- **Search & History:** Live search with persistent local search history and one-click history removal.
- **Continue Watching:** Automatically remembers played movies and series episodes locally.
- **TV Remote Support:** Spatial D-pad / arrow-key navigation across cards, chips, and player controls.
- **PWA Ready:** Installable on desktop and iOS via `manifest.json` and `sw.js`, plus an install prompt for Android Mobile & TV APK.
- **SEO & Metadata:** Open Graph, Twitter Card, canonical URL, and structured JSON-LD metadata.

### Android Mobile & TV App (`Android App/`)
- **Unified Mobile + TV Build:** Supports Android phones, tablets, Android TV, Google TV, and Fire TV (Leanback launcher + D-pad navigation).
- **Animated Splash Screen:** Smooth YouTube-style launch animation with HD vector branding.
- **Built-in Ad & Popup Blocker:** Filters ad domains, pop-unders, and overlay/sticky ad scripts inside the WebView player.
- **True Fullscreen & Notch Support:** Edge-to-edge immersive fullscreen playback for embedded video players.
- **In-App GitHub Updater:** Automatically checks `code9xrs-hub/hdplay4u` GitHub Releases for new APK versions.

---

## Project Structure

```text
hdplay4u/
├── .github/
│   └── workflows/
│       └── release-android.yml   # CI/CD workflow for Debug & Release APK + GitHub Releases
├── Android App/                  # Native Kotlin + Jetpack Compose Android & TV wrapper
│   ├── app/                      # Application source, resources, ad-blocker & updater
│   ├── gradle/                   # Gradle wrapper
│   ├── build.gradle.kts
│   └── settings.gradle.kts
├── web/                          # Static frontend & PWA (deployed to Cloudflare Pages)
│   ├── assets/                   # Icons & branding
│   ├── css/                      # Responsive YouTube-style themes & layout
│   ├── js/                       # App logic, PiP, search history, PWA & TV navigation
│   ├── index.html                # Main streaming web app
│   ├── api.html                  # API documentation UI
│   ├── manifest.json             # PWA manifest
│   └── sw.js                     # Service worker
├── LICENSE
└── README.md
```

---

## Getting Started

### 1. Web Frontend (`web/`)

Configure your API origin in `web/js/config.js`:

```js
window.HDPLAY4U_API_ORIGIN = 'https://your-api-origin.example.com';
```

Deploy to Cloudflare Pages:

```bash
npx wrangler pages deploy web --project-name=hdplay4u-tv --branch=main
```

### 2. Android & TV App (`Android App/`)

**Requirements:** JDK 17 or JDK 21 and Android SDK (API 35).

Build Debug or Release APK locally:

```bash
cd "Android App"
./gradlew assembleDebug
./gradlew assembleRelease
```

For signed release builds, copy `keystore.properties.example` to `keystore.properties` and provide your keystore details (kept out of version control via `.gitignore`).

### 3. Automated Releases via GitHub Actions

Pushing a version tag (e.g. `v1.0.0`) or running **Build & Release HDPlay4u Android + TV** via `workflow_dispatch` builds the APK and publishes it to [GitHub Releases](https://github.com/code9xrs-hub/hdplay4u/releases).

Optional repository secrets for signed CI releases:
- `KEYSTORE_BASE64`
- `KEYSTORE_PASSWORD`
- `KEY_ALIAS`
- `KEY_PASSWORD`

---

## License

Licensed under the [MIT License](LICENSE).
