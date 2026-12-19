package com.hdplay4u.app.state

import android.webkit.URLUtil
import androidx.annotation.StringRes
import com.hdplay4u.app.R
import com.hdplay4u.app.web.UrlPolicy

/** Kinds of full-page failure the user can see. Never carries URLs, tokens or stack traces. */
enum class PageErrorKind(
    @StringRes val title: Int,
    @StringRes val message: Int,
    /** True when reconnecting could fix it, so the app retries automatically when online again. */
    val isNetwork: Boolean,
) {
    OFFLINE(R.string.error_offline_title, R.string.error_offline_message, true),
    DNS(R.string.error_dns_title, R.string.error_dns_message, true),
    CONNECTION(R.string.error_connection_title, R.string.error_connection_message, true),
    TIMEOUT(R.string.error_timeout_title, R.string.error_timeout_message, true),
    SSL(R.string.error_ssl_title, R.string.error_ssl_message, false),
    SERVER(R.string.error_server_title, R.string.error_server_message, false),
    RENDERER(R.string.error_renderer_title, R.string.error_renderer_message, false),
    UNKNOWN(R.string.error_unknown_title, R.string.error_unknown_message, false),
}

/** A download the page asked for. */
data class DownloadRequest(
    val url: String,
    val userAgent: String?,
    val contentDisposition: String?,
    val mimeType: String?,
    val explicitFileName: String? = null,
    val displayTitle: String? = null,
    val thumbnailUrl: String? = null,
) {
    val fileName: String = run {
        val fromExplicit = explicitFileName?.trim()?.takeIf { it.isNotEmpty() }
        val fromQuery = try {
            android.net.Uri.parse(url).getQueryParameter("filename")?.trim()?.takeIf { it.isNotEmpty() }
        } catch (_: Exception) { null }
        val raw = fromExplicit ?: fromQuery ?: URLUtil.guessFileName(url, contentDisposition, mimeType)
        raw.replace('/', '_').replace('\\', '_').take(140)
    }

    val host: String = UrlPolicy.hostOf(url).orEmpty()
}
