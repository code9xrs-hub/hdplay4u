# PRD.md — Modern Streaming WebView Android App

## 1. Project Overview

**Project type:** Native Android application wrapping an existing streaming website  
**Primary language:** Kotlin  
**UI framework:** Jetpack Compose for native screens; Android WebView for the website  
**Build system:** Gradle Kotlin DSL  
**Minimum Android version:** Android 8.0 (API 26) recommended; target the latest stable SDK available at implementation time  
**App category:** Streaming / video content  
**Website URL:** `https://YOUR_WEBSITE_URL_HERE`  
**App name:** `YOUR_APP_NAME`  
**Package name:** `com.example.streamingapp` (replace before release)

### Product goal
Build a polished, secure, responsive native Android shell for an existing streaming website. The website remains responsible for its own pages and content. The Android application adds a native splash screen, robust WebView behavior, fullscreen embedded playback, orientation handling, downloads where appropriate, navigation, connectivity/error handling, and configurable network ad/tracker blocking.

### Key requirements
- Native Android launch/splash experience.
- Modern loading screen and branded launch transition.
- Full-screen HTML5 video and supported embedded-player fullscreen.
- Correct portrait/landscape behavior and system UI visibility.
- Native back-button handling without accidentally exiting playback or the app.
- Optional ad/tracker blocking through a configurable blocklist.
- File download support with safe user confirmation and Android download APIs.
- External links handled intentionally and securely.
- Good performance, accessibility, and lifecycle handling.
- No fake functionality, placeholder buttons, or swallowed errors.

## 2. Scope and Boundaries

### In scope
- Native Kotlin Android app.
- WebView-based website rendering.
- Native splash/loading/error/offline states.
- HTML5 video fullscreen support via `WebChromeClient`.
- Screen orientation and immersive fullscreen management.
- WebView navigation and Android Back behavior.
- Network-based ad/tracker request blocking using `shouldInterceptRequest` and a maintained ruleset.
- Optional user-facing setting to enable/disable blocking.
- Download handling for supported file types.
- Safe handling of external URLs, `tel:`, `mailto:`, and `intent:` links.
- App icon, adaptive icon, theme, status/navigation bars, and release build configuration.

### Out of scope unless separately requested
- Rebuilding the website UI natively.
- Creating a new streaming backend or content API.
- Circumventing DRM, paywalls, authentication, or a provider's player restrictions.
- Blocking every ad in every third-party iframe. WebView does not offer a universal ad-blocking API.
- Circumventing Android security protections or other apps' ad policies.
- Capturing, storing, or sharing user credentials.
- Downloading protected streams or extracting media from third-party players.

## 3. Product Principles
1. **Website-first:** Render the configured website faithfully; do not rewrite its routes or business logic.
2. **Playback-first:** Fullscreen and orientation behavior must be tested on real embedded players.
3. **Secure by default:** Load only HTTPS content unless an explicit development-only exception is configured.
4. **Graceful degradation:** If blocking breaks a site feature, provide a setting to disable it and document the limitation.
5. **No deceptive controls:** Every visible native control must work.
6. **Respect platform rules:** Follow Android permissions, Play policies, copyright requirements, and ad-network terms.

## 4. User Stories and Acceptance Criteria

### 4.1 App launch
**Story:** As a user, I want a fast branded splash screen while the app starts.

Acceptance criteria:
- Android 12+ system splash screen API is used through the AndroidX SplashScreen compatibility library where applicable.
- Splash shows app icon and app background color; a short native loading view may follow while the first page loads.
- Splash is not held open with an arbitrary long timer.
- WebView is created once and not recreated on every Compose recomposition.
- Loading state disappears when the first usable page is committed or a clear error state is shown.
- Cold start and process recreation do not crash.

### 4.2 Website loading
Acceptance criteria:
- Load `START_URL` from a single configuration location.
- Show an accessible progress indicator while navigation is loading.
- Keep the page visible during ordinary in-page navigation when appropriate.
- Provide retry and reload controls for network or server errors.
- Show a useful offline/error screen with Retry; never leave a blank screen indefinitely.
- Handle redirects and page titles safely.

### 4.3 Fullscreen video
Acceptance criteria:
- `WebChromeClient.onShowCustomView()` displays the player's custom fullscreen view over the WebView.
- While fullscreen, hide system bars using `WindowInsetsController`/AndroidX compatible APIs and restore the previous state on exit.
- `onHideCustomView()` removes the fullscreen view and restores WebView layout, system UI, and orientation policy.
- Back exits fullscreen first, before navigating back or exiting the app.
- Repeated enter/exit, rotate, pause/resume, and player errors do not leave a black overlay or permanently hidden system bars.
- Do not assume all third-party players use the same fullscreen mechanism; test HTML5 video and each supported embed provider.
- Keep the screen awake during active playback where feasible, and release the keep-screen-on state after playback/fullscreen ends.

### 4.4 Rotation and orientation
Acceptance criteria:
- Portrait browsing is the default.
- The player can request landscape fullscreen; if the player or website does not request it, offer a sensible tested behavior rather than forcing rotation for all pages.
- Support device auto-rotate settings and sensor/orientation behavior correctly.
- Do not lock the entire app to landscape.
- Restore the prior orientation policy after fullscreen.
- Handle tablets and devices where orientation requests may be restricted by Android.
- Test Android 8–latest target SDK and devices with gesture navigation.

### 4.5 Back navigation
Back priority:
1. If a fullscreen custom view is active, exit fullscreen.
2. If an overlay/dialog is active, dismiss it.
3. If WebView can go back within the allowed website origin, navigate back.
4. If on the start page, show a confirmation prompt or exit according to product decision.
5. Never allow a malicious page to navigate the user to an untrusted site and then silently use WebView history as an unrestricted browser.

Acceptance criteria:
- Use AndroidX `OnBackPressedDispatcher` or current supported back APIs.
- No double-back exit unless explicitly selected in settings.
- Back handling works in Compose and fullscreen mode.

### 4.6 Ad and tracker blocking
Acceptance criteria:
- Implement optional request filtering in `WebViewClient.shouldInterceptRequest`.
- Use a configurable, reviewed domain/rule list; include only well-understood ad/tracker domains and allow users to turn blocking off.
- Block matching network requests only; do not claim to block every ad.
- Preserve first-party site resources and streaming manifests/media unless a user-configured rule explicitly identifies a known unwanted third-party request.
- Never block requests based solely on file extension or generic words such as `video`, `stream`, `media`, `cdn`, or `player`.
- Keep rules separate from Kotlin source where practical and include a documented update process.
- Log only aggregate debug diagnostics in debug builds; do not collect browsing history or full URLs in production analytics.
- If the site breaks, the user can disable blocking and reload.
- Do not inject scripts intended to defeat ad-network protections, DRM, access controls, or the publisher's monetization restrictions.

Important limitation: Android WebView has no universal built-in ad blocker. Request interception has limitations for redirects, service workers, some network paths, and content inside certain embedded contexts. Blocking can also break legitimate video players. This feature must be described as **best-effort network ad/tracker filtering**, not guaranteed ad removal.

### 4.7 Downloads
Acceptance criteria:
- Use `DownloadListener` for supported direct downloads.
- Validate scheme and host; allow only safe `https`/`http` download URLs according to app policy.
- Use Android `DownloadManager` where compatible, or a controlled in-app download flow.
- Request runtime permission only if actually required for the selected Android version and storage method; prefer system-managed downloads and the Storage Access Framework.
- Show progress/completion/error through system notifications or an in-app status message.
- Never treat a protected streaming manifest or media segment as an ordinary file download.
- Do not download protected or unauthorized content or bypass player/provider restrictions.

### 4.8 External links
Acceptance criteria:
- Keep same-origin website navigation in WebView.
- Open approved external HTTPS links in Custom Tabs or the system browser, according to configuration.
- Handle `mailto:` and `tel:` only via Android intents after validating the URI.
- Reject unknown schemes by default.
- Do not blindly forward arbitrary `intent:` URLs.
- Avoid exposing JavaScript bridges to untrusted pages. If a bridge is absolutely necessary, restrict it to trusted origin(s), document every method, and validate all input.

## 5. UX and Visual Design

### Visual direction
- Modern, minimal, premium streaming identity.
- Dark theme by default, configurable brand accent.
- Background: near-black/charcoal; accent: one configurable color.
- Use the actual app logo and adaptive launcher icon.
- Avoid unnecessary animations that delay access to content.
- Follow Android accessibility contrast and touch-target guidelines.

### Screens and states
1. **System splash:** App icon and brand background.
2. **Native loading:** Logo, progress indicator, optional short status text.
3. **Main WebView:** Website occupies available space; native chrome should not obstruct website controls.
4. **Fullscreen player:** Fullscreen custom view, immersive system bars, correct orientation.
5. **Offline/error:** Short explanation, Retry, optional Open settings.
6. **Exit confirmation:** Only if required by product decision.
7. **Optional settings:** Ad/tracker filtering toggle, open external links preference, clear website data, app version, privacy policy.

### UX details
- Respect dark/light system UI where appropriate, but do not override website colors.
- Native progress indicator should not cover video controls once page content is usable.
- Use a restrained loading animation and reduced-motion-friendly behavior.
- Ensure buttons have labels/content descriptions.
- Do not add a fake native bottom bar over a website that already has its own navigation.

## 6. Technical Architecture

### Recommended stack
- Kotlin
- AndroidX Activity and AppCompat APIs as needed
- Jetpack Compose for native wrapper UI
- AndroidX SplashScreen
- Android WebKit (`WebView`, `WebViewClient`, `WebChromeClient`)
- AndroidX Browser Custom Tabs (optional)
- AndroidX Core / WindowInsetsControllerCompat
- Gradle Kotlin DSL
- ViewModel only where state complexity justifies it
- Kotlin coroutines for non-UI work; do not run expensive rule parsing on the main thread

### Suggested project structure
```text
app/
  src/main/
    AndroidManifest.xml
    java/com/example/streamingapp/
      MainActivity.kt
      StreamingApp.kt
      web/
        StreamingWebView.kt
        StreamingWebViewClient.kt
        StreamingWebChromeClient.kt
        WebViewConfigurator.kt
        AdTrackerFilter.kt
        DownloadHandler.kt
        UrlPolicy.kt
      ui/
        SplashLoadingScreen.kt
        ErrorScreen.kt
        SettingsScreen.kt
        theme/
          Color.kt
          Theme.kt
          Type.kt
      state/
        WebViewUiState.kt
      util/
        NetworkMonitor.kt
    res/
      drawable/
      mipmap-anydpi-v26/
      values/
        strings.xml
        colors.xml
        themes.xml
```

## 7. WebView Configuration and Security

### Required configuration
- Enable JavaScript only because the streaming site requires it.
- Enable DOM storage only if the site requires it.
- Keep file access disabled unless a verified feature requires it.
- Keep universal file URL access disabled.
- Use safe browsing where supported.
- Use HTTPS and cleartext traffic disabled in production.
- Enable third-party cookies only if the supported player/auth flow requires them; document the reason.
- Do not enable debugging in release builds.
- Configure a sensible WebView user agent only if the site requires it; do not impersonate unrelated devices or services.
- Handle SSL errors securely: **never call `handler.proceed()` on certificate errors**. Cancel the load and show an error.
- Validate URL scheme and host before navigating or opening external intents.
- Do not use `addJavascriptInterface` unless essential; never expose it to arbitrary origins.
- Treat all content loaded by WebView as potentially untrusted.

### Origin policy
- `START_URL` and `TRUSTED_HOSTS` are configurable.
- Same-origin/internal routes stay in WebView.
- External hosts are opened according to allowlist and policy.
- Redirects to unknown hosts are handled explicitly.
- Do not store credentials, cookies, or session tokens outside WebView without a clear requirement and security review.

### Privacy
- Publish a privacy policy if required by distribution or analytics choices.
- No analytics by default.
- Do not record watched titles, page URLs, search terms, or login form values.
- Provide a clear website-data option if appropriate, explaining that it may sign the user out.

## 8. Fullscreen Playback Implementation Requirements

### WebChromeClient
Implement:
- `onShowCustomView(view, callback)`
- `onHideCustomView()`
- `onProgressChanged()`
- `onReceivedTitle()` if the title is used
- Permission callbacks only if the site genuinely needs supported browser permissions; deny by default otherwise.

Maintain:
- Current custom fullscreen view.
- Its parent container and layout parameters.
- `CustomViewCallback`.
- Prior system bar visibility/flags and requested orientation.
- A single active fullscreen session; prevent duplicate views.

### Fullscreen lifecycle
On entry:
1. Verify no other fullscreen view is active.
2. Save previous UI/orientation state.
3. Attach the custom view to a fullscreen container.
4. Hide the regular WebView/native controls as appropriate.
5. Enter immersive mode.
6. Apply player-requested orientation policy without permanently locking the Activity.
7. Keep screen awake while actively playing/fullscreen.

On exit:
1. Remove the custom view safely.
2. Call `CustomViewCallback.onCustomViewHidden()` once.
3. Restore WebView and native UI.
4. Restore system bars and previous orientation policy.
5. Clear keep-screen-on state when no longer needed.
6. Ensure Back handling returns to the page rather than exiting unexpectedly.

### HTML5 video fallback
- Use WebChromeClient custom-view handling for the standard WebView fullscreen flow.
- Test inline HTML5 video with `playsinline` and provider-specific embed behavior.
- Do not assume CSS full-viewport video is equivalent to native fullscreen.
- Document providers that require their own fullscreen button or have restrictions.

## 9. Rotation Implementation Requirements

- Use `Activity.requestedOrientation` only as needed and restore the previous value.
- Prefer player fullscreen requests and sensor-compatible landscape modes over forcing landscape during browsing.
- Avoid recreating the WebView unnecessarily on configuration changes.
- If Activity recreation is used, preserve the page state carefully and avoid duplicate history entries.
- Ensure the fullscreen custom view is removed correctly before teardown.
- Test both auto-rotate enabled and disabled.
- Test portrait phones, landscape phones, tablets, and foldables where available.
- Do not use a manifest-wide fixed orientation.

## 10. Lifecycle, State, and Performance

- Create WebView in a stable Android view holder/Compose `AndroidView` and avoid creating a new WebView on every recomposition.
- Attach/detach without destroying the view during ordinary recomposition.
- Handle `onPause`, `onResume`, `onDestroy`, and renderer process termination.
- Avoid calling `clearHistory()` during normal navigation.
- Save/restore URL and state carefully; do not restore an unsafe external URL automatically.
- Handle `WebViewRenderProcessClient` where supported to recover from renderer crashes.
- Release WebView resources and remove callbacks on Activity teardown.
- Do not clear cookies/cache on every app launch.
- Use hardware acceleration unless a verified player compatibility issue requires a scoped exception.
- Avoid unnecessary native polling or repeated JavaScript evaluation.
- First page should become interactive as soon as the website permits; do not impose arbitrary loading delays.

## 11. Network and Error Handling

Handle:
- No network.
- DNS failure.
- Timeout.
- HTTP errors where available.
- SSL/certificate errors.
- Website maintenance or server failure.
- WebView renderer crash.
- Unsupported URL scheme.
- Blocker-related page/player failure.

Error UI:
- Clear message in plain language.
- Retry button.
- Optional Open in browser action.
- Do not expose stack traces, cookies, full URLs containing tokens, or internal server data.
- Do not display an error page for every subresource failure; distinguish main-frame navigation from image/ad/media requests.

## 12. Permissions

Request only permissions required by implemented features:
- `INTERNET` (required).
- `ACCESS_NETWORK_STATE` (recommended for connectivity-aware UI).
- Notifications only if the app genuinely sends notifications and runtime permission is handled on supported Android versions.
- No broad storage permission by default.
- Camera/microphone/geolocation must be denied unless the website has a documented, legitimate requirement and the user grants permission through a clear native prompt.

Never automatically grant WebView geolocation, camera, or microphone permissions. Validate the requesting origin and feature, then ask the user.

## 13. Configuration

Keep these values centralized:
```kotlin
object AppConfig {
    const val APP_NAME = "YOUR_APP_NAME"
    const val START_URL = "https://YOUR_WEBSITE_URL_HERE"
    val TRUSTED_HOSTS = setOf(
        "YOUR_WEBSITE_HOST_HERE"
    )
    const val ENABLE_AD_TRACKER_FILTER_BY_DEFAULT = true
    const val OPEN_EXTERNAL_LINKS_IN_CUSTOM_TABS = true
}
```
Do not ship placeholder URLs. Build should fail clearly or show a development warning if the URL has not been configured.

## 14. Ad/Tracker Filtering Design

### Approach
- Create `AdTrackerFilter` with a small, transparent domain matcher and optionally a maintained text rules file.
- Match parsed hostnames, not raw substring matches against the full URL.
- Normalize hostnames to lowercase and handle subdomains carefully.
- Use a first-party allowlist and an explicit denylist; allowlist must win where a known essential first-party service is accidentally matched.
- Keep filter logic deterministic and unit-testable.
- Provide `isEnabled` preference and reload WebView after changing it.
- Keep rules modest and review them for false positives.
- Add tests for known ad hosts, first-party CDN, player iframe, HLS/DASH manifest, subtitle, image, and API endpoints.
- Avoid collecting a list of every request in production.

### Important constraints
- `shouldInterceptRequest` cannot guarantee comprehensive blocking and is not a full browser extension engine.
- Some requests may originate in service workers or embedded providers in ways that are not fully covered by the implementation.
- Blocking third-party ad requests may cause blank slots or player failures.
- Do not use an external VPN, local VPN service, DNS manipulation, or certificate interception as a hidden feature. Such functionality would require a separate transparent user-consent and security design.
- The app must not promise “100% ad-free.”

## 15. Testing Plan

### Unit tests
- URL origin and scheme validation.
- Hostname matcher and allowlist precedence.
- Ad/tracker filter false-positive tests.
- Configuration validation.
- Back-navigation state priority.

### Instrumented/manual tests
- Clean install and first launch.
- Website homepage and all key routes.
- Login/session persistence if the site supports accounts.
- HTML5 video playback.
- Every supported embed provider.
- Fullscreen enter/exit repeatedly.
- Back while fullscreen.
- Rotation during playback.
- Auto-rotate enabled and disabled.
- Exit fullscreen, navigate, then re-enter.
- App background/foreground while video is active.
- Screen lock/unlock during playback.
- Network disconnect/reconnect.
- Download success/failure and notification behavior.
- External links, mailto, tel, unknown schemes.
- Blocker enabled/disabled with player and subtitle testing.
- WebView renderer crash recovery.
- Android 8, Android 12+, current Android release, at least one low-memory device, tablet if supported.
- Gesture navigation and three-button navigation.

### Release checklist
- Correct package name and app icon.
- Production HTTPS URL and trusted host allowlist.
- No WebView debugging.
- No permissive SSL error handling.
- No unnecessary permissions.
- No hardcoded secrets.
- Privacy policy and store listing ready if publishing.
- Release APK/AAB builds successfully.
- Test on a physical device, not emulator only.
- Review streaming content rights and third-party provider terms.

## 16. Definition of Done
The product is complete only when:
- The app builds and launches cleanly.
- Native splash/loading/error states work.
- The configured website loads and navigates.
- Fullscreen HTML5 and supported embedded players work.
- Fullscreen exit restores UI and orientation.
- Back behavior follows the defined priority.
- Ad/tracker filter is configurable and tested for false positives.
- Downloads follow platform rules and do not extract protected streams.
- External links are safely routed.
- Offline/network errors are recoverable.
- No crashes occur during rotation, fullscreen, or lifecycle changes.
- Security and release checklist passes.
- README documents setup, configuration, limitations, testing, and release steps.

## 17. Instructions for the AI Coding Agent

Implement the actual Android project, not just mockups or pseudocode.

1. Inspect the repository before editing. Preserve existing useful code and explain any structural changes.
2. Ask for the actual website URL, app name, package name, logo, and supported player providers if missing. Do not invent these values.
3. Use Kotlin and current stable Android/AndroidX APIs compatible with the chosen `minSdk`.
4. Implement fullscreen support through `WebChromeClient` and test lifecycle cleanup carefully.
5. Keep WebView state stable across Compose recompositions.
6. Implement safe URL routing and strict SSL handling.
7. Implement best-effort ad/tracker filtering with a user toggle and unit tests; clearly document limitations.
8. Do not bypass DRM, paywalls, provider restrictions, or ad-network protections.
9. Do not add fake settings, dummy downloads, nonfunctional buttons, or placeholder implementation comments for core requirements.
10. Add meaningful logging in debug builds without exposing personal browsing data in production.
11. Include Gradle wrapper/build configuration, manifest, resources, tests, and a README.
12. Run available Gradle build and tests; fix compilation errors before reporting completion.
13. At completion, report project structure, implemented features, build command, test results, known limitations, and any manual setup required.

## 18. Build and Delivery
Deliver:
- Complete Android Studio project.
- Kotlin source and XML resources where appropriate.
- Gradle Kotlin DSL configuration.
- `AndroidManifest.xml`.
- Tests for URL policy and filter rules.
- README with setup instructions.
- Debug APK build instructions.
- Release AAB signing instructions without committing signing keys.
- A concise list of known player/provider limitations.

### Build commands
```bash
# Windows
gradlew.bat assembleDebug
gradlew.bat test

# macOS/Linux
./gradlew assembleDebug
./gradlew test
```

## 19. Required Inputs Before Production
- Website start URL.
- App display name.
- Android package ID.
- Logo/icon and brand color.
- Whether login/cookies must persist.
- Embedded player provider names and sample test pages.
- Download policy: website-provided files only, or no downloads.
- Whether external links should open in WebView or browser.
- Distribution target: private APK, Play Store, or both.
