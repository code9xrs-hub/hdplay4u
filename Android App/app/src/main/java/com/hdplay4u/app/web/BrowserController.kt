package com.hdplay4u.app.web

import android.content.Intent
import android.os.Bundle
import android.webkit.CookieManager
import android.webkit.JavascriptInterface
import android.webkit.PermissionRequest
import android.webkit.WebStorage
import android.webkit.WebView
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.webkit.ScriptHandler
import com.hdplay4u.app.AppConfig
import com.hdplay4u.app.R
import com.hdplay4u.app.state.AppPrefs
import com.hdplay4u.app.state.DownloadRequest
import com.hdplay4u.app.state.PageErrorKind
import com.hdplay4u.app.util.ExternalLinks

/**
 * Owns the one WebView for the lifetime of the Activity and exposes observable UI state.
 * The WebView is created exactly once here (never inside a composable), so recomposition,
 * rotation and settings changes never recreate it.
 */
class BrowserController(
    private val activity: ComponentActivity,
    private val prefs: AppPrefs,
    savedWebState: Bundle?,
) {
    val webView: WebView = WebView(activity)
    val fullscreen = FullscreenManager(activity)

    // ---- Observable UI state ----
    var progress by mutableIntStateOf(0)
        private set
    var contentReady by mutableStateOf(false)
        private set
    var errorKind by mutableStateOf<PageErrorKind?>(null)
        private set
    var canGoBack by mutableStateOf(false)
        private set
    var pendingDownload by mutableStateOf<DownloadRequest?>(null)

    /** Ad / pop-up blocking is permanent: it cannot be switched off. */
    val filterEnabled: Boolean = true

    /** Observable so the "No internet" popup can follow connectivity. */
    var isOnline by mutableStateOf(true)
        private set

    /** Bumped when the user taps "Try again" while still offline (drives the icon shake). */
    var retryNudge by mutableIntStateOf(0)
        private set

    /** Set by the Activity: synchronous "is there a connection right now" check. */
    var connectivityProbe: (() -> Boolean)? = null

    /** Set by the Activity: auto-start in-app download when web triggers a download. */
    var onAutoDownload: ((DownloadRequest) -> Unit)? = null

    /** Set by the Activity: runtime RECORD_AUDIO prompt for WebView Voice Search. */
    var onAudioPermissionRequested: ((PermissionRequest) -> Unit)? = null

    /** Set by the Activity: native Android Voice Search intent launcher. */
    var onVoiceSearchRequested: (() -> Unit)? = null

    private var rendererGone = false
    private var shieldHandle: ScriptHandler? = null

    init {
        WebViewConfigurator.configure(webView)
        webView.addJavascriptInterface(NativeShareBridge(), "HDPlay4uNative")
        webView.webViewClient = AnimoraWebViewClient(this)
        webView.webChromeClient = AnimoraWebChromeClient(this)
        webView.setDownloadListener { url, userAgent, contentDisposition, mimeType, _ ->
            onDownloadRequested(DownloadRequest(url, userAgent, contentDisposition, mimeType))
        }

        installShield()

        val restored = savedWebState?.let { webView.restoreState(it) }
        // Never resurrect an untrusted page after process death: fall back to the start page.
        if (restored == null || !AppUrlPolicy.isTrustedUrl(webView.url)) loadStart()
    }

    // ---- Navigation ----

    fun loadStart() {
        webView.loadUrl(AppConfig.START_URL)
    }

    /** Back inside the site only; never walks back onto a page outside the trusted origins. */
    private fun canGoBackSafely(): Boolean {
        val list = webView.copyBackForwardList()
        val index = list.currentIndex
        if (index <= 0) return false
        return AppUrlPolicy.isTrustedUrl(list.getItemAtIndex(index - 1)?.url)
    }

    fun goBack() {
        if (canGoBackSafely()) webView.goBack()
        refreshCanGoBack()
    }

    fun retry() {
        if (rendererGone) { // the web engine died: a fresh Activity gets a fresh WebView
            activity.recreate()
            return
        }
        errorKind = null
        val current = webView.url
        if (current.isNullOrBlank() || current == "about:blank") loadStart() else webView.reload()
    }

    fun openCurrentInBrowser() {
        val url = webView.url?.takeIf { AppUrlPolicy.isTrustedUrl(it) } ?: AppConfig.START_URL
        openExternalWeb(url)
    }

    // ---- Settings actions ----

    /** (Re)installs the in-page ad / pop-up shield for all future documents. */
    private fun installShield() {
        shieldHandle?.remove()
        shieldHandle = AdBlockScript.install(webView)
    }

    /** True when the shield runs before page scripts in every frame (no per-page fallback needed). */
    internal val shieldIsDocumentStart: Boolean get() = shieldHandle != null

    fun clearWebsiteData() {
        CookieManager.getInstance().apply {
            removeAllCookies(null)
            flush()
        }
        WebStorage.getInstance().deleteAllData()
        webView.clearCache(true)
        errorKind = null
        loadStart()
        Toast.makeText(activity, R.string.data_cleared, Toast.LENGTH_SHORT).show()
    }

    // ---- Callbacks from the clients ----

    internal fun onPageStarted() {
        if (!rendererGone) errorKind = null
        refreshCanGoBack()
    }

    internal fun onPageVisible() {
        if (errorKind == null) contentReady = true
    }

    internal fun onPageFinished() {
        progress = 100
        if (errorKind == null) contentReady = true
        refreshCanGoBack()
    }

    internal fun onProgress(value: Int) {
        progress = value
    }

    internal fun refreshCanGoBack() {
        canGoBack = canGoBackSafely()
    }

    internal fun onMainFrameError(kind: PageErrorKind) {
        errorKind = if (!isOnline) PageErrorKind.OFFLINE else kind
    }

    internal fun onRendererGone() {
        rendererGone = true
        errorKind = PageErrorKind.RENDERER
    }

    internal fun onNetworkChanged(online: Boolean) {
        val wasOnline = isOnline
        isOnline = online
        // Connection is back: reload automatically (error screen, blank page or stale page alike).
        if (online && !wasOnline) retry()
    }

    /** "Try again" from the offline popup: re-check the connection, reload when it is back. */
    fun recheckConnectivity() {
        val online = connectivityProbe?.invoke() ?: isOnline
        isOnline = online
        if (online) retry() else retryNudge++
    }

    fun setInitialConnectivity(online: Boolean) {
        isOnline = online
    }

    // ---- Downloads ----

    internal fun requestAudioCapturePermission(request: PermissionRequest) {
        val handler = onAudioPermissionRequested
        if (handler != null) {
            activity.runOnUiThread { handler(request) }
        } else {
            request.deny()
        }
    }

    internal fun triggerDirectDownload(url: String) {
        onDownloadRequested(DownloadRequest(url, webView.settings.userAgentString, null, "video/mp4"))
    }

    internal fun deliverVoiceResult(text: String) {
        val clean = text.trim()
        if (clean.isEmpty()) return
        val quoted = org.json.JSONObject.quote(clean)
        webView.evaluateJavascript("window.onNativeVoiceResult && window.onNativeVoiceResult($quoted);", null)
    }

    private inner class NativeShareBridge {
        @JavascriptInterface
        fun share(title: String?, text: String?, url: String?) {
            activity.runOnUiThread {
                val cleanTitle = title?.trim().orEmpty().ifEmpty { AppConfig.APP_NAME }
                val body = listOfNotNull(
                    text?.trim()?.takeIf { it.isNotEmpty() },
                    url?.trim()?.takeIf { it.isNotEmpty() },
                ).joinToString("\n")
                if (body.isEmpty()) return@runOnUiThread
                val sendIntent = Intent(Intent.ACTION_SEND).apply {
                    type = "text/plain"
                    putExtra(Intent.EXTRA_SUBJECT, cleanTitle)
                    putExtra(Intent.EXTRA_TEXT, body)
                }
                val chooser = Intent.createChooser(sendIntent, "Share $cleanTitle")
                try {
                    activity.startActivity(chooser)
                } catch (_: Exception) { }
            }
        }

        @JavascriptInterface
        fun startVoiceSearch() {
            activity.runOnUiThread {
                onVoiceSearchRequested?.invoke()
            }
        }

        @JavascriptInterface
        fun download(url: String?, fileName: String?, title: String?, thumbnailUrl: String?) {
            val cleanUrl = url?.trim().orEmpty()
            if (cleanUrl.isEmpty()) return
            activity.runOnUiThread {
                onDownloadRequested(
                    DownloadRequest(
                        url = cleanUrl,
                        userAgent = webView.settings.userAgentString,
                        contentDisposition = null,
                        mimeType = "video/mp4",
                        explicitFileName = fileName,
                        displayTitle = title,
                        thumbnailUrl = thumbnailUrl,
                    ),
                )
            }
        }
    }

    private fun onDownloadRequested(request: DownloadRequest) {
        val message = when {
            request.url.startsWith("blob:", true) || request.url.startsWith("data:", true) ->
                R.string.download_unsupported
            !AppUrlPolicy.isDownloadAllowed(request.url, request.mimeType) -> R.string.download_blocked
            else -> null
        }
        if (message != null) {
            Toast.makeText(activity, message, Toast.LENGTH_LONG).show()
        } else {
            val auto = onAutoDownload
            if (auto != null) {
                auto(request)
            } else {
                pendingDownload = request
            }
        }
    }

    // ---- External hand-offs (already validated by UrlPolicy) ----

    internal fun openExternalWeb(url: String) =
        report(ExternalLinks.openWeb(activity, url, prefs.externalInCustomTabs))

    internal fun openMail(url: String) = report(ExternalLinks.openMail(activity, url))

    internal fun openDial(url: String) = report(ExternalLinks.openDial(activity, url))

    private fun report(opened: Boolean) {
        if (!opened) Toast.makeText(activity, R.string.no_app_for_link, Toast.LENGTH_SHORT).show()
    }

    // ---- Lifecycle ----

    fun saveState(out: Bundle) {
        if (rendererGone) return
        try {
            val web = Bundle()
            webView.saveState(web)
            out.putBundle(KEY_WEB_STATE, web)
        } catch (_: RuntimeException) {
            // State too large or engine unavailable: the app simply reloads the start page.
        }
    }

    fun onPause() = webView.onPause()

    fun onResume() {
        webView.onResume()
        fullscreen.reapplyImmersiveIfActive()
    }

    fun destroy() {
        fullscreen.exit() // releases the player's callback so it can clean up
        shieldHandle?.remove()
        shieldHandle = null
        webView.stopLoading()
        webView.webChromeClient = null
        webView.setDownloadListener(null)
        (webView.parent as? android.view.ViewGroup)?.removeView(webView)
        webView.destroy()
    }

    companion object {
        const val KEY_WEB_STATE = "animora.web_state"
    }
}
