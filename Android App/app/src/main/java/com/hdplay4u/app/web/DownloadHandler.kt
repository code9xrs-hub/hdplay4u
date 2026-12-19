package com.hdplay4u.app.web

import android.content.Context
import android.util.Log
import android.webkit.CookieManager
import com.hdplay4u.app.BuildConfig
import com.hdplay4u.app.state.DownloadRequest

/** Hands confirmed/auto downloads to the InAppDownloadService (live % + Mbps progress & Gallery scan). */
object DownloadHandler {

    enum class Result { STARTED, FAILED }

    fun enqueue(context: Context, request: DownloadRequest): Result {
        if (!AppUrlPolicy.isDownloadAllowed(request.url, request.mimeType)) return Result.FAILED
        return try {
            val cookie = CookieManager.getInstance().getCookie(request.url)
            InAppDownloadService.start(
                context = context,
                url = request.url,
                fileName = request.fileName,
                displayTitle = request.displayTitle ?: request.fileName,
                thumbnailUrl = request.thumbnailUrl,
                mimeType = request.mimeType,
                userAgent = request.userAgent,
                cookie = cookie,
            )
            Result.STARTED
        } catch (e: RuntimeException) {
            if (BuildConfig.DEBUG) Log.w("AnimoraDownload", "enqueue failed: ${e.javaClass.simpleName}")
            Result.FAILED
        }
    }
}
