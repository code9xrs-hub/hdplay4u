package com.hdplay4u.app.web

import android.webkit.WebView
import androidx.webkit.ScriptHandler
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import com.hdplay4u.app.AppConfig
import java.io.IOException

/**
 * In-page ad / pop-up shield (assets/adblock.js).
 *
 * Where the WebView supports DOCUMENT_START_SCRIPT the script runs before any page script, in
 * every frame (so ads inside player iframes are covered). On older WebViews it is injected into
 * the top page only, as early as possible, from [AnimoraWebViewClient.onPageStarted].
 */
object AdBlockScript {
    private const val ASSET = "adblock.js"

    @Volatile
    private var appContext: android.content.Context? = null

    fun init(context: android.content.Context) {
        appContext = context.applicationContext
    }

    /** The ready-to-run script, or null when the asset is missing (filtering then stays network-only). */
    val source: String? by lazy {
        val raw: String? = try {
            appContext?.assets?.open(ASSET)?.bufferedReader()?.use { it.readText() }
        } catch (_: IOException) {
            null
        }
        raw?.replace("__TRUSTED_HOSTS__", jsonArray(AppConfig.TRUSTED_HOSTS))
            ?.replace("__AD_HOSTS__", jsonArray(FilterRules.filter.denyHosts()))
    }

    val supportsDocumentStart: Boolean
        get() = WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)

    /** Registers the script for all future documents. Returns null when unsupported / unavailable. */
    fun install(webView: WebView): ScriptHandler? {
        val script = source ?: return null
        if (!supportsDocumentStart) return null
        return try {
            WebViewCompat.addDocumentStartJavaScript(webView, script, setOf("*"))
        } catch (_: RuntimeException) {
            null
        }
    }

    /** Fallback for WebViews without document-start scripts: top frame only. */
    fun injectFallback(webView: WebView) {
        val script = source ?: return
        webView.evaluateJavascript(script, null)
    }

    private fun jsonArray(items: Collection<String>): String =
        items.sorted().joinToString(prefix = "[", postfix = "]", separator = ",") { "\"" + it.replace("\"", "") + "\"" }
}
