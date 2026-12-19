package com.hdplay4u.app.web

import android.graphics.Bitmap
import android.net.http.SslError
import android.util.Log
import android.webkit.RenderProcessGoneDetail
import android.webkit.SslErrorHandler
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import com.hdplay4u.app.BuildConfig
import com.hdplay4u.app.state.PageErrorKind
import java.io.ByteArrayInputStream
import java.util.concurrent.atomic.AtomicInteger

/** Navigation policy, ad/tracker filtering, error mapping and renderer-crash recovery. */
class AnimoraWebViewClient(private val controller: BrowserController) : WebViewClient() {

    private val blockedCount = AtomicInteger(0)

    // ---- Navigation routing -------------------------------------------------------------

    override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
        val url = request.url.toString()

        if (request.isForMainFrame && url.contains("download=1", ignoreCase = true) && AppUrlPolicy.isDownloadAllowed(url, "video/mp4")) {
            controller.triggerDirectDownload(url)
            return true
        }

        if (request.isForMainFrame && controller.filterEnabled) {
            // Known ad hosts never get to navigate the main frame (redirect / pop-under chains).
            if (FilterRules.filter.shouldBlockUrl(url)) {
                countBlocked()
                return true
            }
            // Script / server redirect hops out of the site are how pop-unders hijack the page.
            if (request.isRedirect && !AppUrlPolicy.isTrustedUrl(url)) {
                countBlocked()
                return true
            }
        }

        return when (val decision = AppUrlPolicy.classify(url, request.isForMainFrame)) {
            UrlPolicy.Decision.AllowInWebView -> false
            is UrlPolicy.Decision.UpgradeToHttps -> {
                view.loadUrl(decision.url)
                true
            }
            is UrlPolicy.Decision.OpenExternal -> {
                // Only a real user tap may leave the app. Scripted / redirect hops are dropped,
                // which stops drive-by redirects to unknown sites.
                if (request.hasGesture()) controller.openExternalWeb(decision.url)
                true
            }
            is UrlPolicy.Decision.OpenMail -> {
                if (request.hasGesture()) controller.openMail(decision.url)
                true
            }
            is UrlPolicy.Decision.OpenDial -> {
                if (request.hasGesture()) controller.openDial(decision.url)
                true
            }
            UrlPolicy.Decision.Block -> true
        }
    }

    private val adPathPattern = Regex(
        "/(?:adserver|vast|vpaid|popunder|sticky[_-]?ad|banner[_-]?ad|300x250|728x90|160x600|468x60|320x50)",
        RegexOption.IGNORE_CASE,
    )

    override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? {
        if (!controller.filterEnabled || request.isForMainFrame) return null
        val url = request.url.toString()
        val blockedByHost = FilterRules.filter.shouldBlockUrl(url)
        val blockedByAdPath = !AppUrlPolicy.isTrustedUrl(url) && adPathPattern.containsMatchIn(url)
        if (!blockedByHost && !blockedByAdPath) return null
        countBlocked()
        return WebResourceResponse(
            "text/plain", "UTF-8", 204, "No Content", emptyMap(), ByteArrayInputStream(ByteArray(0)),
        )
    }

    private fun countBlocked() {
        val n = blockedCount.incrementAndGet()
        // Aggregate count only, debug builds only. No URLs or hosts are ever logged.
        if (BuildConfig.DEBUG && n % 25 == 0) Log.d("AnimoraFilter", "blocked $n requests so far")
    }

    // ---- Page lifecycle -----------------------------------------------------------------

    override fun onPageStarted(view: WebView, url: String?, favicon: Bitmap?) {
        // WebViews without document-start scripts: inject the shield into the top page instead.
        if (controller.filterEnabled && !controller.shieldIsDocumentStart && AppUrlPolicy.isTrustedUrl(url)) {
            AdBlockScript.injectFallback(view)
        }
        controller.onPageStarted()
    }

    override fun onPageCommitVisible(view: WebView, url: String?) {
        controller.onPageVisible()
    }

    override fun onPageFinished(view: WebView, url: String?) {
        if (AppUrlPolicy.isTrustedUrl(url)) {
            view.evaluateJavascript(
                """
                (function(){
                  if (typeof navigator.share !== 'function' && window.HDPlay4uNative) {
                    navigator.share = function(data) {
                      return new Promise(function(resolve) {
                        var d = data || {};
                        window.HDPlay4uNative.share(d.title || '', d.text || '', d.url || '');
                        resolve();
                      });
                    };
                  }
                })();
                """.trimIndent(),
                null,
            )
        }
        controller.onPageFinished()
    }

    override fun doUpdateVisitedHistory(view: WebView, url: String?, isReload: Boolean) {
        controller.refreshCanGoBack()
    }

    // ---- Errors -------------------------------------------------------------------------

    override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
        if (!request.isForMainFrame) return // failed images / ads / media must not blank the page
        val description = error.description?.toString().orEmpty()
        if (error.errorCode == WebViewClient.ERROR_UNKNOWN && description.contains("ERR_ABORTED")) return // superseded navigation
        val kind = when (error.errorCode) {
            WebViewClient.ERROR_HOST_LOOKUP -> PageErrorKind.DNS
            WebViewClient.ERROR_CONNECT, WebViewClient.ERROR_IO -> PageErrorKind.CONNECTION
            WebViewClient.ERROR_TIMEOUT -> PageErrorKind.TIMEOUT
            WebViewClient.ERROR_FAILED_SSL_HANDSHAKE -> PageErrorKind.SSL
            else -> PageErrorKind.UNKNOWN
        }
        controller.onMainFrameError(kind)
    }

    override fun onReceivedHttpError(view: WebView, request: WebResourceRequest, errorResponse: WebResourceResponse) {
        if (request.isForMainFrame && errorResponse.statusCode >= 500) {
            controller.onMainFrameError(PageErrorKind.SERVER)
        }
    }

    /** Certificate problems are never bypassed: cancel, and show an error for the site itself. */
    override fun onReceivedSslError(view: WebView, handler: SslErrorHandler, error: SslError) {
        handler.cancel()
        if (AppUrlPolicy.isTrustedHost(UrlPolicy.hostOf(error.url))) {
            controller.onMainFrameError(PageErrorKind.SSL)
        }
    }

    override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
        controller.onRendererGone()
        return true // handled: the app process survives
    }
}
