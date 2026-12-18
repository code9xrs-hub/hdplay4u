# Animora — Android WebView app

Native Android shell (Kotlin, Jetpack Compose, Gradle Kotlin DSL) for **https://animora.web.app/**,
built from `PRD.md`. The website keeps owning its pages and content; the app adds a native splash and
loading experience, robust WebView behavior, fullscreen playback, back handling, safe link routing,
downloads, offline/error recovery and best-effort ad/tracker filtering.

| | |
|---|---|
| App name | Animora |
| Package / applicationId | `com.animora.app` (change before publishing under your own ID) |
| Start URL | `https://animora.web.app/` |
| minSdk / target / compile | 26 (Android 8.0) / 35 / 35 |
| Toolchain | AGP 8.7.3, Kotlin 2.0.21, Gradle 8.10.2 (wrapper), JDK 17+ |

## Open in Android Studio

1. Install **Android Studio Ladybug (2024.2) or newer** (it bundles JDK 17/21 and the Android SDK manager).
2. *File → Open…* and select this `Animora` folder. Accept the Gradle sync; Studio downloads
   Gradle 8.10.2, Android SDK Platform 35 and the dependencies automatically.
3. Pick a device/emulator (API 26+) and press **Run ▶**.

Command line (needs `ANDROID_HOME` / `local.properties` with `sdk.dir=`):

```bash
# macOS / Linux                 # Windows
./gradlew assembleDebug         gradlew.bat assembleDebug     # app/build/outputs/apk/debug/app-debug.apk
./gradlew test                  gradlew.bat test              # JVM unit tests
./gradlew bundleRelease         gradlew.bat bundleRelease     # signed AAB (see "Release")
```

## Configuration (one place)

`app/src/main/java/com/animora/app/AppConfig.kt`

| Setting | Purpose |
|---|---|
| `START_URL` | Page loaded at launch (must be `https://`) |
| `TRUSTED_HOSTS` | Hosts (+ subdomains) that stay inside the WebView |
| `DOWNLOAD_EXTRA_HOSTS` | Extra HTTPS hosts files may be downloaded from (after user confirmation) |
| `ENABLE_AD_TRACKER_FILTER_BY_DEFAULT` | Default for the in-app filtering toggle |
| `OPEN_EXTERNAL_LINKS_IN_CUSTOM_TABS` | Default: Custom Tabs vs. system browser |
| `CONFIRM_BEFORE_EXIT` | Ask before Back leaves the app from the start page |
| `ALLOW_THIRD_PARTY_COOKIES` | On because embedded players/auth often need it; turn off if yours don't |

The build **fails** (`verifyAppConfig` task) if a `YOUR_…` placeholder remains or `START_URL` is not
HTTPS, and the app shows a configuration warning instead of loading a site if the config is invalid.
To retarget another site: edit `AppConfig.kt`, `app_name` in `strings.xml`, the `ic_launcher_*`/`ic_logo`
vectors and `@@` allow-rules in `assets/blocklist.txt`.

## What is implemented (PRD → code)

| PRD | Where |
|---|---|
| 4.1 Launch | AndroidX SplashScreen (`Theme.Animora.Starting`, fades out) then the premium animated Compose `SplashLoadingScreen` (spring-in logo, ripple halos, rotating light arc, shimmering wordmark, drifting embers, glowing loader) shown until the first page is visible and at least `AppConfig.SPLASH_MIN_MILLIS`; reduced-motion aware |
| 4.2 No internet | `NoInternetDialogHost` + `AnimatedNoInternetIcon` (searching Wi-Fi arcs, self-drawing slash, shake, ripples); appears after a 0.7 s grace period when the device is offline, "Try again" re-checks connectivity, auto-closes with an animated tick when back online; the animated icon also heads network error screens |
| 4.2 Loading / errors | `BrowserController`, `ErrorScreen`: offline, DNS, timeout, connection, SSL, 5xx, renderer crash; Retry, Open in browser, Network settings, auto-retry when connectivity returns; sub-resource failures never blank the page |
| 4.3 Fullscreen | `FullscreenManager` + `AnimoraWebChromeClient.onShowCustomView/onHideCustomView`; single session, immersive bars, cutout support, keep-screen-on only while fullscreen, `onCustomViewHidden()` called once |
| 4.4 Orientation | No manifest lock. Phones switch to sensor-landscape only while a player is fullscreen, prior value restored on exit; tablets are left alone. Rotation never recreates the WebView (`configChanges`) |
| 4.5 Back | `BackResolver`: fullscreen → overlay → in-site history (only if the previous entry is trusted) → exit prompt |
| 4.6 / 14 Filtering | `AdTrackerFilter` (hostname, label-boundary match, allow beats deny, first-party never blocked), rules in `assets/blocklist.txt`, toggle in Settings (reloads page) |
| 4.7 Downloads | `DownloadListener` → policy check (HTTPS, trusted/allowed host, never manifests/segments) → confirmation dialog → `DownloadManager`. Storage permission requested **only** on Android 8–9 |
| 4.8 Links | `UrlPolicy`: same-origin stays; other HTTPS opens in Custom Tab/browser **only on a real user tap**; `mailto:`/`tel:` validated; `intent:`, `file:`, `javascript:` etc. dropped; no JavaScript bridge exists |
| 7 Security | JS/DOM storage only; file access off; mixed content blocked; Safe Browsing on; SSL errors always cancelled; debugging only in debug builds; cleartext disabled by network-security-config; DRM (protected-media) permission granted only to trusted origins, camera/mic/geolocation always denied |
| 10 Lifecycle | WebView created once in `BrowserController`, hosted via `AndroidView` factory that only re-parents; `onPause/onResume`, state save/restore (untrusted URLs never restored), `onRenderProcessGone` recovery |
| 5 Settings | Reached from the launcher-icon long-press shortcut **Settings** (and from the error screen) so no native chrome sits over the site: filter toggle, link target, clear website data, version, privacy note |

## Ad / tracker filtering — what it is and isn't

Best-effort network filtering in `shouldInterceptRequest` (and main-frame redirects to listed ad hosts).
It **cannot** guarantee an ad-free experience: service-worker traffic, some iframes, first-party-served
ads and ads baked into video streams are out of reach, and blocking can occasionally break a player.
Blocking is permanent (no off switch). A small shield script (`assets/adblock.js`) is injected at document start into every frame
(player iframes included) while the filter is on: it blocks `window.open` pop-ups to other sites,
synthetic `<a target=_blank>.click()` pop-unders, clicks on links to ad hosts, hides common ad
containers and removes full-screen invisible click-catcher links. No VPN/DNS
tricks are used, and only aggregate counts are logged in debug builds.

### Updating the blocklist
1. Edit `app/src/main/assets/blocklist.txt` — `domain.com` denies (incl. subdomains), `@@domain.com` allows.
2. Only add hosts you have verified as ad/tracker; never words, paths or file extensions.
3. Add a case to `AdTrackerFilterTest`, run `./gradlew test`.
4. Re-test playback (HLS/DASH, subtitles, every embed provider) with the filter on.

## Testing

`./gradlew test` runs JVM tests for URL policy (trusted hosts, look-alikes, userinfo tricks, schemes,
mailto/tel, downloads, streaming manifests), ad filter (known ad hosts, first-party, player iframe,
HLS/DASH manifest, subtitle, image and API URLs, allowlist precedence, shipped rule file integrity),
back priority and configuration validation.

Manual checklist (PRD §15): clean install; home + key routes; login persistence; HTML5 video; each embed
provider; repeated fullscreen enter/exit; Back in fullscreen; rotation during playback with auto-rotate on/off;
background/foreground and screen lock during playback; airplane-mode toggle and recovery; download success/failure;
external links, `mailto:`, `tel:`; filter on/off with players and subtitles; Android 8, 12+, current release,
a low-memory device, a tablet; gesture and 3-button navigation. Use a physical device.

## Release

1. Create a keystore (keep it **out of git**):
   `keytool -genkeypair -v -keystore animora-release.jks -alias animora -keyalg RSA -keysize 2048 -validity 10000`
2. Copy `keystore.properties.example` → `keystore.properties` (git-ignored) and fill it in.
3. Optionally change `applicationId`/`namespace` in `app/build.gradle.kts`, bump `versionCode`/`versionName`.
4. `./gradlew bundleRelease` → `app/build/outputs/bundle/release/app-release.aab` (or `assembleRelease` for an APK).
   Without `keystore.properties` the release build is unsigned.
5. Release checklist: HTTPS URL + trusted hosts correct, no debug flags, no extra permissions, privacy
   policy URL ready for the store listing, content rights / third-party player terms reviewed, tested on a real device.

## Known limitations & provider notes

- **Google sign-in inside a WebView is refused by Google.** If Animora offers it, the sign-in page opens in a Custom
  Tab, which cannot hand the session back to the WebView. Use email/password or a redirect-free flow.
- Embedded players are allowed as HTTPS sub-frames. Fullscreen works through the standard WebView custom view;
  a provider that implements its own CSS-only fullscreen or blocks embedding in WebViews cannot be fixed by the shell.
  Test each provider you use and record exceptions here.
- Popups (`window.open`) are blocked by design; same-tab navigation works.
- Scripted/redirect hops to other sites are dropped silently; only a user tap can leave for an external site.
- `http://` links to other sites are blocked (no cleartext hand-off).
- File-upload inputs (`<input type=file>`) are not wired up; add `onShowFileChooser` if the site needs uploads.
- Autoplay without a user gesture is off (`mediaPlaybackRequiresUserGesture = true`).
- Android's `DownloadManager` cannot save `blob:`/`data:` downloads — the app says so instead of pretending.

## Project layout

```
app/src/main/java/com/animora/app/
  MainActivity.kt  AnimoraApplication.kt  AnimoraApp.kt  AppConfig.kt
  web/    BrowserController  AnimoraWebViewClient  AnimoraWebChromeClient  FullscreenManager
          WebViewConfigurator  UrlPolicy  AdTrackerFilter  DownloadHandler  AnimoraWebView
  ui/     SplashLoadingScreen  ErrorScreen  SettingsScreen  theme/{Color,Type,Theme}
  state/  WebViewUiState  BackResolver  AppPrefs
  util/   NetworkMonitor  ExternalLinks
app/src/main/assets/blocklist.txt      app/src/test/…   (JVM unit tests)
docs/store-icon-512.png                 your supplied 512×512 icon, for the Play listing
```

The launcher icon is rebuilt as vector adaptive-icon layers from the supplied artwork
(orange disc `#F47521`, black play triangle, background `#141519`, plus a themed-icon layer).
