package com.hdplay4u.app.web

import android.app.DownloadManager
import android.content.Context
import android.net.Uri
import android.os.Environment
import android.webkit.CookieManager
import android.util.Log
import com.hdplay4u.app.BuildConfig
import com.hdplay4u.app.state.DownloadRequest

/** Hands confirmed downloads to the system DownloadManager (progress + completion notifications). */
object DownloadHandler {

    enum class Result { STARTED, FAILED }

    fun enqueue(context: Context, request: DownloadRequest): Result {
        // Policy is re-checked here so no caller can bypass it.
        if (!AppUrlPolicy.isDownloadAllowed(request.url, request.mimeType)) return Result.FAILED
        return try {
            val dm = context.getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager
            val dmRequest = DownloadManager.Request(Uri.parse(request.url)).apply {
                request.mimeType?.takeIf { it.contains('/') }?.let { setMimeType(it) }
                request.userAgent?.let { addRequestHeader("User-Agent", it) }
                // Session cookie of the (policy-approved) host so authenticated files work.
                CookieManager.getInstance().getCookie(request.url)?.let { addRequestHeader("Cookie", it) }
                setTitle(request.fileName)
                setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
                setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, request.fileName)
                setAllowedOverMetered(true)
            }
            dm.enqueue(dmRequest)
            Result.STARTED
        } catch (e: RuntimeException) {
            // Bad URI, missing storage permission or an unavailable download directory.
            logFailure(e)
            Result.FAILED
        }
    }

    private fun logFailure(e: Exception) {
        // Class name only: never log URLs or file names.
        if (BuildConfig.DEBUG) Log.w("AnimoraDownload", "enqueue failed: ${e.javaClass.simpleName}")
    }
}
