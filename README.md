<div align="center">

<img src="web/assets/icon.svg" alt="HDPlay4u Logo" width="88" height="88" />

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

**HDPlay4u** combines a fast, YouTube-inspired Progressive Web App (`web/`) with a dedicated native Android Mobile & Android TV / Google TV client (`Android App/`).

> **Note:** The backend scraper/API service is kept private and is not included in this repository. You can point `web/js/config.js` to any compatible backend API origin of your own.

---

## Tech Stack

- **Web Frontend & PWA (`web/`):** HTML5, CSS3 (YouTube-inspired Light/Dark theme + View Transitions API circular reveal), Vanilla JavaScript, Service Worker (`sw.js`), Web App Manifest (`manifest.json`), hosted on **Cloudflare Pages**.
- **Android & TV App (`Android App/`):** **Kotlin**, **Jetpack Compose**, **Material 3**, **AndroidX WebView**, **Leanback TV Support**, **Gradle 8.10.2**, targeting **Android SDK 35** (`minSdk 26`), compiled with **JDK 17 / JDK 21**.
- **CI/CD:** **GitHub Actions** (`.github/workflows/release-android.yml`) for automated unit testing, Debug/Release APK builds, and GitHub Releases publishing.

---

## Features

### Web App & PWA (`web/`)
- **YouTube-Inspired UI:** Light & Dark theme toggle with full-page circular reveal animation, responsive sidebar drawer, mobile bottom navigation with scroll auto-hide, and swipe-to-navigate views.
- **In-App Mini Player (PiP):** Smooth swipe-down and button-triggered mini player with draggable positioning across pages.
- **Search & History:** Live search with persistent local search history and one-click history removal.
- **Continue Watching:** Automatically remembers played movies and series episodes locally.
- **TV Remote Support:** Spatial D-pad / arrow-key navigation across cards, chips, and player controls.
- **PWA Ready:** Installable on desktop and iOS via `manifest.json` and `sw.js`, plus an install prompt for Android Mobile & TV APK.
- **SEO & Metadata:** Open Graph, Twitter Card, canonical URL, `robots.txt`, `sitemap.xml`, and structured JSON-LD metadata.

### Android Mobile & TV App (`Android App/`)
- **Unified Mobile + TV Build:** Supports Android phones, tablets, Android TV, Google TV, and Fire TV (Leanback launcher + D-pad navigation).
- **Animated Splash Screen:** Smooth YouTube-style launch animation with HD vector branding.
- **Built-in Ad & Popup Blocker:** Filters ad domains, pop-unders, and overlay/sticky ad scripts inside the WebView player.
- **True Fullscreen & Notch Support:** Edge-to-edge immersive fullscreen playback for embedded video players.
- **In-App GitHub Updater:** Automatically checks GitHub Releases for new APK versions.

---

## Project Structure

```text
hdplay4u/
├── .github/
│   └── workflows/
│       └── release-android.yml          # Automated APK build & GitHub Release workflow
├── Android App/                         # Native Kotlin + Jetpack Compose Android & TV app
│   ├── app/
│   │   ├── build.gradle.kts             # Package name (applicationId), SDK & signing config
│   │   └── src/main/
│   │       ├── AndroidManifest.xml      # Permissions, TV Leanback & launcher config
│   │       ├── assets/                  # adblock.js & blocklist.txt
│   │       ├── java/com/hdplay4u/app/
│   │       │   └── AppConfig.kt         # App Name, Start URL, GitHub Repo & Trusted Hosts
│   │       └── res/
│   │           ├── drawable/            # ic_logo.xml, ic_launcher_foreground.xml
│   │           └── values/              # strings.xml (app_name), colors.xml, themes.xml
│   ├── gradle/                          # Gradle wrapper (8.10.2)
│   ├── build.gradle.kts
│   ├── keystore.properties.example      # Template for release APK signing
│   └── settings.gradle.kts
├── web/                                 # Static frontend & PWA (Cloudflare Pages)
│   ├── assets/                          # icon.svg, logo.jpg
│   ├── css/                             # preview.css, docs.css
│   ├── js/
│   │   ├── config.js                    # Backend API Base URL (HDPLAY4U_API_ORIGIN)
│   │   ├── preview.js                   # Main UI, PiP, search history, theme animation, PWA
│   │   └── docs.js                      # API docs page script
│   ├── index.html                       # Main streaming web app + SEO meta tags
│   ├── api.html                         # API documentation UI
│   ├── manifest.json                    # PWA name, icons & theme colors
│   ├── robots.txt                       # Search engine crawler rules
│   ├── sitemap.xml                      # Sitemap URLs
│   └── sw.js                            # Service worker for PWA caching
├── LICENSE
└── README.md
```

---

## Rebranding & Configuration Guide (Where to Change Everything)

If you fork or rebuild this project under your own brand, domain, and package name, update the following files:

### 1. Web Frontend Configuration (`web/`)

| Setting | File | What to Change |
| :--- | :--- | :--- |
| **API Base URL** | [`web/js/config.js`](web/js/config.js) | Set `window.HDPLAY4U_API_ORIGIN = 'https://your-api-domain.com';` |
| **Web Base URL & SEO** | [`web/index.html`](web/index.html) | Update `<link rel="canonical">`, `og:url`, `og:image`, `twitter:image`, and JSON-LD `url` / `logo` to your domain |
| **APK Download Links** | [`web/index.html`](web/index.html) | Update `https://github.com/code9xrs-hub/hdplay4u/releases/latest` (in `#androidTvAppLink` and `#appPromoModal`) to your GitHub repo |
| **PWA Identity** | [`web/manifest.json`](web/manifest.json) | Update `name`, `short_name`, `description`, `theme_color`, `background_color` |
| **Sitemap & Robots** | [`web/sitemap.xml`](web/sitemap.xml), [`web/robots.txt`](web/robots.txt) | Replace `https://hdplay4u-tv.pages.dev` with your live web domain |
| **Web Logo & Icons** | [`web/assets/icon.svg`](web/assets/icon.svg), [`web/assets/logo.jpg`](web/assets/logo.jpg) | Replace with your own brand icon/logo |

### 2. Android & TV App Configuration (`Android App/`)

| Setting | File | What to Change |
| :--- | :--- | :--- |
| **App Name, Web Base URL, GitHub Repo & Trusted Hosts** | [`Android App/app/src/main/java/com/hdplay4u/app/AppConfig.kt`](Android%20App/app/src/main/java/com/hdplay4u/app/AppConfig.kt) | • `APP_NAME` — Display name<br>• `START_URL` — Your deployed web URL (e.g. `https://your-site.pages.dev/`)<br>• `GITHUB_REPO` — `"your-username/your-repo"` for in-app updates<br>• `TRUSTED_HOSTS` — Your web & API hostnames that stay inside WebView<br>• `DOWNLOAD_EXTRA_HOSTS` — Extra allowed download hosts |
| **Package Name & Version** | [`Android App/app/build.gradle.kts`](Android%20App/app/build.gradle.kts) | Update `namespace`, `defaultConfig.applicationId` (e.g. `"com.yourbrand.app"`), `versionCode`, and `versionName` |
| **App Display Name & Strings** | [`Android App/app/src/main/res/values/strings.xml`](Android%20App/app/src/main/res/values/strings.xml) | Update `app_name`, `loading_description`, `splash_tagline`, and error messages |
| **App Logo & Colors** | `Android App/app/src/main/res/drawable/` & `values/colors.xml` | Replace `ic_logo.xml`, `ic_launcher_foreground.xml`, and brand colors |

---

## Build & Deployment

### 1. Deploy Web App (`web/`) to Cloudflare Pages

You can deploy `web/` to **Cloudflare Pages**, **Vercel**, **Netlify**, or any static web server:

```bash
# Using Wrangler CLI (Cloudflare Pages)
npx wrangler pages deploy web --project-name=your-project-name --branch=main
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

Pushing a version tag (e.g., `v1.0.0`) or manually triggering **Build & Release HDPlay4u Android + TV** (`workflow_dispatch`) will run unit tests, build Debug & Release APKs, and publish them to **GitHub Releases**.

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
