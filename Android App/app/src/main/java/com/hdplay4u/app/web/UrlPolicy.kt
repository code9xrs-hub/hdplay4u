package com.hdplay4u.app.web

import com.hdplay4u.app.AppConfig
import java.net.URI
import java.net.URISyntaxException
import java.util.Locale

/**
 * Decides what to do with every URL the page tries to open. Pure Kotlin (java.net.URI) so it is
 * fully unit-testable on the JVM.
 *
 * Rules, in short:
 *  - Same-origin / trusted HTTPS pages stay in the WebView.
 *  - Other HTTPS main-frame navigations are handed to the browser (never loaded in the WebView).
 *  - mailto: and tel: are validated and routed to intents; every other scheme (intent:, file:,
 *    content:, javascript:, market:, custom schemes ...) is dropped.
 */
class UrlPolicy(
    private val trustedHosts: Set<String>,
    private val downloadExtraHosts: Set<String> = emptySet(),
) {
    sealed interface Decision {
        data object AllowInWebView : Decision
        data class UpgradeToHttps(val url: String) : Decision
        data class OpenExternal(val url: String) : Decision
        data class OpenMail(val url: String) : Decision
        data class OpenDial(val url: String) : Decision
        data object Block : Decision
    }

    fun isTrustedHost(host: String?): Boolean {
        val h = host?.lowercase(Locale.ROOT)?.trimEnd('.') ?: return false
        return trustedHosts.any { hostMatches(h, it) }
    }

    /** True for an http(s) URL whose host is trusted. */
    fun isTrustedUrl(url: String?): Boolean {
        val uri = parse(url) ?: return false
        val scheme = uri.scheme?.lowercase(Locale.ROOT)
        return (scheme == "https" || scheme == "http") && isTrustedHost(uri.host)
    }

    fun classify(url: String, isMainFrame: Boolean): Decision {
        val uri = parse(url) ?: return Decision.Block
        return when (uri.scheme?.lowercase(Locale.ROOT)) {
            "https" -> when {
                !isMainFrame -> Decision.AllowInWebView // embedded players / iframes
                isTrustedHost(uri.host) -> Decision.AllowInWebView
                uri.host.isNullOrEmpty() -> Decision.Block
                else -> Decision.OpenExternal(url)
            }
            "http" -> when {
                !isMainFrame -> Decision.Block // cleartext sub-frames are never loaded
                isTrustedHost(uri.host) -> Decision.UpgradeToHttps("https" + url.substring(4))
                else -> Decision.Block // no cleartext hand-off either
            }
            "about" -> if (url.equals("about:blank", ignoreCase = true)) Decision.AllowInWebView else Decision.Block
            "blob" -> Decision.AllowInWebView // origin-bound by the browser engine
            "data" -> if (isMainFrame) Decision.Block else Decision.AllowInWebView
            "mailto" -> if (isMainFrame && isValidMailto(uri)) Decision.OpenMail(url) else Decision.Block
            "tel" -> if (isMainFrame && isValidTel(uri)) Decision.OpenDial(url) else Decision.Block
            else -> Decision.Block
        }
    }

    /**
     * Download policy: HTTPS only, from a trusted or explicitly allowed host, and never a
     * streaming manifest / segment (those are playback resources, not files).
     */
    fun isDownloadAllowed(url: String, mimeType: String?): Boolean {
        val uri = parse(url) ?: return false
        if (uri.scheme?.lowercase(Locale.ROOT) != "https") return false
        val host = uri.host?.lowercase(Locale.ROOT)?.trimEnd('.') ?: return false
        val hostOk = isTrustedHost(host) || downloadExtraHosts.any { hostMatches(host, it) }
        return hostOk && !isStreamingResource(url, mimeType)
    }

    companion object {
        private val STREAMING_MIME = setOf(
            "application/vnd.apple.mpegurl",
            "application/x-mpegurl",
            "audio/mpegurl",
            "audio/x-mpegurl",
            "application/dash+xml",
            "application/vnd.ms-sstr+xml",
            "video/mp2t",
        )
        private val STREAMING_EXTENSIONS = listOf(".m3u8", ".mpd", ".ism/manifest", ".ts", ".m4s")
        private val TEL = Regex("^\\+?[0-9()*#,;.\\- ]{1,32}$")
        private val MAIL_ADDRESS = Regex("^[^\\s@<>,;]+@[^\\s@<>,;]+$")

        /** Lower-cased host of [url], or null when it is not a well-formed URL. */
        fun hostOf(url: String?): String? =
            parse(url)?.host?.lowercase(Locale.ROOT)?.trimEnd('.')

        /** Label-boundary match: "a.b.com" matches "b.com"; "notb.com" does not. */
        fun hostMatches(host: String, domain: String): Boolean =
            host == domain || host.endsWith(".$domain")

        fun isStreamingResource(url: String, mimeType: String?): Boolean {
            val mime = mimeType?.substringBefore(';')?.trim()?.lowercase(Locale.ROOT)
            if (mime != null && mime in STREAMING_MIME) return true
            val path = parse(url)?.path?.lowercase(Locale.ROOT) ?: return false
            return STREAMING_EXTENSIONS.any { path.endsWith(it) }
        }

        internal fun parse(url: String?): URI? {
            if (url.isNullOrBlank() || url.length > 8192) return null
            // Chromium treats backslashes as slashes; java.net.URI rejects them. Refuse such URLs
            // so the two parsers can never disagree about the host.
            if (url.any { it == '\\' || it.isWhitespace() || it.isISOControl() }) return null
            return try {
                URI(url)
            } catch (_: URISyntaxException) {
                null
            }
        }

        private fun isValidMailto(uri: URI): Boolean {
            val ssp = uri.schemeSpecificPart ?: return false
            if (ssp.length > 2000) return false
            val recipients = ssp.substringBefore('?').split(',').map { it.trim() }.filter { it.isNotEmpty() }
            return recipients.isNotEmpty() && recipients.all { MAIL_ADDRESS.matches(it) }
        }

        private fun isValidTel(uri: URI): Boolean {
            val ssp = uri.schemeSpecificPart ?: return false
            return TEL.matches(ssp)
        }
    }
}

/** Policy built from [AppConfig]; the one instance the app uses. */
val AppUrlPolicy = UrlPolicy(AppConfig.TRUSTED_HOSTS, AppConfig.DOWNLOAD_EXTRA_HOSTS)
