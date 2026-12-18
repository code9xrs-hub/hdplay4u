package com.hdplay4u.app.web

import android.annotation.SuppressLint
import android.graphics.Color
import android.view.ViewGroup
import android.webkit.CookieManager
import android.webkit.WebSettings
import android.webkit.WebView
import com.hdplay4u.app.AppConfig
import com.hdplay4u.app.BuildConfig

/** All WebView security / behavior settings in one reviewable place (PRD 7). */
object WebViewConfigurator {

    @SuppressLint("SetJavaScriptEnabled") // The streaming site cannot work without JavaScript.
    @Suppress("DEPRECATION")
    fun configure(webView: WebView) {
        webView.layoutParams = ViewGroup.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.MATCH_PARENT,
        )
        // Same colour as the app background so there is no white flash before first paint.
        webView.setBackgroundColor(Color.parseColor("#0F0F0F"))
        // Ensure TV D-Pad remote keys route directly into the WebView.
        webView.isFocusable = true
        webView.isFocusableInTouchMode = true

        with(webView.settings) {
            javaScriptEnabled = true          // required by the site's player
            domStorageEnabled = true          // required for login state / SPA storage
            databaseEnabled = false

            // No local file exposure of any kind.
            allowFileAccess = false
            allowContentAccess = false
            allowFileAccessFromFileURLs = false
            allowUniversalAccessFromFileURLs = false

            // https only; do not let secure pages pull in insecure sub-resources.
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            safeBrowsingEnabled = true

            // Pop-ups are the main vector for ad redirects. Navigation in the same tab still works.
            setSupportMultipleWindows(false)
            javaScriptCanOpenWindowsAutomatically = false

            setGeolocationEnabled(false)
            mediaPlaybackRequiresUserGesture = false

            cacheMode = WebSettings.LOAD_DEFAULT
            loadWithOverviewMode = true
            useWideViewPort = true
            setSupportZoom(false)
            builtInZoomControls = false
            displayZoomControls = false
            // Default user agent is kept: the app does not impersonate other devices or services.
        }

        CookieManager.getInstance().apply {
            setAcceptCookie(true)
            // Needed by many embedded players / auth flows; see AppConfig.ALLOW_THIRD_PARTY_COOKIES.
            setAcceptThirdPartyCookies(webView, AppConfig.ALLOW_THIRD_PARTY_COOKIES)
        }

        // Never in release builds.
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG)
    }
}
