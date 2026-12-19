package com.hdplay4u.app.web

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.media.MediaScannerConnection
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.os.IBinder
import android.provider.MediaStore
import android.util.Log
import androidx.core.app.NotificationCompat
import com.hdplay4u.app.BuildConfig
import com.hdplay4u.app.R
import java.io.File
import java.io.FileOutputStream
import java.io.OutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.util.Locale
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicInteger

/**
 * In-app foreground downloader that saves directly into Download/HD Play For You TV,
 * shows 1%-100% live percentage + Mbps/MB/s speed + app icon + thumbnail + Cancel button,
 * auto-detects media format (.mp4/.mkv/.webm/.m3u8), and indexes files for Gallery visibility.
 */
class InAppDownloadService : Service() {

    private val executor = Executors.newFixedThreadPool(2)
    private val activeCount = AtomicInteger(0)
    private val cancelFlags = ConcurrentHashMap<Int, AtomicBoolean>()
    private lateinit var notificationManager: NotificationManager

    override fun onCreate() {
        super.onCreate()
        notificationManager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        ensureChannel()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == ACTION_CANCEL_DOWNLOAD) {
            val targetId = intent.getIntExtra(EXTRA_NOTIF_ID, -1)
            if (targetId > 0) {
                cancelFlags[targetId]?.set(true)
                notificationManager.cancel(targetId)
            }
            return START_NOT_STICKY
        }

        val url = intent?.getStringExtra(EXTRA_URL) ?: return START_NOT_STICKY
        val fileName = sanitizeFileName(intent.getStringExtra(EXTRA_FILE_NAME) ?: "HDPlay4u_video.mp4")
        val displayTitle = intent.getStringExtra(EXTRA_DISPLAY_TITLE)?.takeIf { it.isNotBlank() } ?: fileName
        val thumbnailUrl = intent.getStringExtra(EXTRA_THUMBNAIL_URL)?.takeIf { it.startsWith("http") }
        val mimeType = intent.getStringExtra(EXTRA_MIME_TYPE) ?: "video/mp4"
        val userAgent = intent.getStringExtra(EXTRA_USER_AGENT)
        val cookie = intent.getStringExtra(EXTRA_COOKIE)

        val notifId = nextNotifId.getAndIncrement()
        val cancelFlag = AtomicBoolean(false)
        cancelFlags[notifId] = cancelFlag

        val initial = buildProgressNotification(notifId, displayTitle, 0, "0% • Connecting...", true, null)
        if (activeCount.getAndIncrement() == 0) {
            startForeground(notifId, initial)
        } else {
            notificationManager.notify(notifId, initial)
        }

        executor.execute {
            runDownload(notifId, cancelFlag, url, fileName, displayTitle, thumbnailUrl, mimeType, userAgent, cookie)
        }

        return START_NOT_STICKY
    }

    private fun runDownload(
        notifId: Int,
        cancelFlag: AtomicBoolean,
        rawUrl: String,
        initialFileName: String,
        displayTitle: String,
        thumbnailUrl: String?,
        mimeType: String,
        userAgent: String?,
        cookie: String?,
    ) {
        var savedUri: Uri? = null
        var savedFilePath: String? = null
        var thumbBitmap: Bitmap? = null
        var finalFileName = initialFileName
        try {
            ensureDownloadFolderExists()
            thumbBitmap = fetchThumbnailBitmap(thumbnailUrl)
            if (cancelFlag.get()) throw InterruptedException("Cancelled")

            var currentUrl = rawUrl
            var conn: HttpURLConnection? = null
            for (hop in 0 until 5) {
                val c = (URL(currentUrl).openConnection() as HttpURLConnection).apply {
                    instanceFollowRedirects = true
                    connectTimeout = 20_000
                    readTimeout = 30_000
                    if (!userAgent.isNullOrBlank()) setRequestProperty("User-Agent", userAgent)
                    if (!cookie.isNullOrBlank()) setRequestProperty("Cookie", cookie)
                }
                val code = c.responseCode
                if (code in 300..399) {
                    val loc = c.getHeaderField("Location")
                    c.disconnect()
                    if (loc.isNullOrBlank()) break
                    currentUrl = URL(URL(currentUrl), loc).toString()
                    continue
                }
                conn = c
                break
            }

            val connection = conn ?: throw IllegalStateException("No connection")
            val status = connection.responseCode
            if (status !in 200..299) {
                connection.disconnect()
                throw IllegalStateException("HTTP $status")
            }

            val totalBytes = connection.contentLengthLong.takeIf { it > 0 } ?: -1L
            val resolvedMime = connection.contentType?.substringBefore(';')?.trim()
                ?.takeIf { it.contains('/') } ?: mimeType
            val contentDisp = connection.getHeaderField("Content-Disposition")
            finalFileName = resolveExtension(initialFileName, resolvedMime, contentDisp, currentUrl)

            val target = openTargetOutputStream(finalFileName, resolvedMime)
            savedUri = target.uri
            savedFilePath = target.filePath

            notificationManager.notify(
                notifId,
                buildProgressNotification(notifId, displayTitle, 1, "1% • Starting...", totalBytes <= 0, thumbBitmap),
            )

            connection.inputStream.use { input ->
                target.outputStream.use { output ->
                    val buffer = ByteArray(32 * 1024)
                    var downloaded = 0L
                    var lastUpdateAt = System.currentTimeMillis()
                    var lastBytes = 0L
                    var lastPct = -1

                    while (true) {
                        if (cancelFlag.get()) {
                            throw InterruptedException("Cancelled")
                        }
                        val read = input.read(buffer)
                        if (read == -1) break
                        output.write(buffer, 0, read)
                        downloaded += read

                        val now = System.currentTimeMillis()
                        val elapsedMs = now - lastUpdateAt
                        val pct = if (totalBytes > 0) ((downloaded * 100) / totalBytes).toInt().coerceIn(1, 100) else 0
                        val shouldNotify = (totalBytes > 0 && pct != lastPct && elapsedMs >= 250) || elapsedMs >= 650
                        if (shouldNotify) {
                            val safeElapsed = elapsedMs.coerceAtLeast(1L)
                            val deltaBytes = downloaded - lastBytes
                            val bytesPerSec = (deltaBytes * 1000.0) / safeElapsed
                            val mbPerSec = bytesPerSec / (1024.0 * 1024.0)
                            val mbps = (bytesPerSec * 8.0) / 1_000_000.0
                            val sizeText = if (totalBytes > 0) {
                                String.format(
                                    Locale.US,
                                    "%d%% • %.2f MB/s (%.1f Mbps) • %.1f/%.1f MB",
                                    pct,
                                    mbPerSec,
                                    mbps,
                                    downloaded / (1024.0 * 1024.0),
                                    totalBytes / (1024.0 * 1024.0),
                                )
                            } else {
                                String.format(
                                    Locale.US,
                                    "%.2f MB/s (%.1f Mbps) • %.1f MB",
                                    mbPerSec,
                                    mbps,
                                    downloaded / (1024.0 * 1024.0),
                                )
                            }
                            notificationManager.notify(
                                notifId,
                                buildProgressNotification(notifId, displayTitle, pct, sizeText, totalBytes <= 0, thumbBitmap),
                            )
                            lastUpdateAt = now
                            lastBytes = downloaded
                            lastPct = pct
                        }
                    }
                    output.flush()
                }
            }
            connection.disconnect()

            if (cancelFlag.get()) {
                throw InterruptedException("Cancelled")
            }

            finalizeTarget(savedUri, savedFilePath, resolvedMime)
            notificationManager.cancel(notifId)
            showCompletedNotification(notifId, displayTitle, finalFileName, savedUri, resolvedMime, thumbBitmap)
        } catch (e: InterruptedException) {
            cleanupFailed(savedUri, savedFilePath)
            notificationManager.cancel(notifId)
        } catch (e: Exception) {
            if (BuildConfig.DEBUG) Log.w("InAppDownload", "Failed: ${e.javaClass.simpleName}: ${e.message}")
            cleanupFailed(savedUri, savedFilePath)
            notificationManager.cancel(notifId)
            if (!cancelFlag.get()) {
                showFailedNotification(notifId, displayTitle, thumbBitmap)
            }
        } finally {
            cancelFlags.remove(notifId)
            if (activeCount.decrementAndGet() <= 0) {
                stopForeground(STOP_FOREGROUND_DETACH)
                stopSelf()
            }
        }
    }

    private fun fetchThumbnailBitmap(url: String?): Bitmap? {
        if (url.isNullOrBlank()) return null
        return try {
            val c = (URL(url).openConnection() as HttpURLConnection).apply {
                connectTimeout = 4_000
                readTimeout = 4_000
            }
            c.inputStream.use { stream ->
                BitmapFactory.decodeStream(stream)
            }
        } catch (_: Exception) {
            null
        }
    }

    private fun resolveExtension(
        fileName: String,
        mimeType: String,
        contentDisposition: String?,
        url: String,
    ): String {
        val detectedExt = when {
            mimeType.contains("matroska", true) || url.contains(".mkv", true) || contentDisposition?.contains(".mkv", true) == true -> "mkv"
            mimeType.contains("mpegurl", true) || url.contains(".m3u8", true) -> "m3u8"
            mimeType.contains("webm", true) || url.contains(".webm", true) -> "webm"
            mimeType.contains("mp4", true) || url.contains(".mp4", true) -> "mp4"
            else -> null
        }
        val base = fileName.substringBeforeLast('.', fileName)
        val curExt = fileName.substringAfterLast('.', "").lowercase(Locale.US)
        return when {
            detectedExt != null -> "$base.$detectedExt"
            curExt in setOf("mp4", "mkv", "webm", "m3u8", "avi", "mov") -> fileName
            else -> "$base.mp4"
        }
    }

    private data class OutputTarget(
        val outputStream: OutputStream,
        val uri: Uri?,
        val filePath: String?,
    )

    private fun openTargetOutputStream(fileName: String, mimeType: String): OutputTarget {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            val values = ContentValues().apply {
                put(MediaStore.Downloads.DISPLAY_NAME, fileName)
                put(MediaStore.Downloads.MIME_TYPE, mimeType)
                put(MediaStore.Downloads.RELATIVE_PATH, "${Environment.DIRECTORY_DOWNLOADS}/$FOLDER_NAME")
                put(MediaStore.Downloads.IS_PENDING, 1)
            }
            val uri = contentResolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
                ?: throw IllegalStateException("MediaStore insert failed")
            val os = contentResolver.openOutputStream(uri)
                ?: throw IllegalStateException("openOutputStream failed")
            val expectedPath = File(
                File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS), FOLDER_NAME),
                fileName,
            ).absolutePath
            return OutputTarget(os, uri, expectedPath)
        } else {
            val dir = ensureDownloadFolderExists()
            val outFile = File(dir, fileName)
            return OutputTarget(FileOutputStream(outFile), Uri.fromFile(outFile), outFile.absolutePath)
        }
    }

    private fun finalizeTarget(uri: Uri?, filePath: String?, mimeType: String) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && uri != null) {
            val values = ContentValues().apply {
                put(MediaStore.Downloads.IS_PENDING, 0)
            }
            contentResolver.update(uri, values, null, null)
        }
        if (!filePath.isNullOrBlank()) {
            try {
                MediaScannerConnection.scanFile(
                    applicationContext,
                    arrayOf(filePath),
                    arrayOf(mimeType),
                    null,
                )
            } catch (_: Exception) { }
        }
    }

    private fun cleanupFailed(uri: Uri?, filePath: String?) {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && uri != null) {
                contentResolver.delete(uri, null, null)
            } else if (!filePath.isNullOrBlank()) {
                File(filePath).delete()
            }
        } catch (_: Exception) { }
    }

    private fun showCompletedNotification(
        notifId: Int,
        displayTitle: String,
        fileName: String,
        uri: Uri?,
        mimeType: String,
        thumb: Bitmap?,
    ) {
        val viewIntent = Intent(Intent.ACTION_VIEW).apply {
            if (uri != null) setDataAndType(uri, mimeType)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        val pi = PendingIntent.getActivity(
            this,
            notifId,
            viewIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        val notif = NotificationCompat.Builder(this, CHANNEL_COMPLETE_ID)
            .setSmallIcon(R.drawable.ic_notif_play)
            .setColor(0xFFFF0000.toInt())
            .setLargeIcon(thumb)
            .setContentTitle(displayTitle)
            .setContentText("100% • Saved to Download/$FOLDER_NAME/$fileName")
            .setAutoCancel(true)
            .setContentIntent(pi)
            .build()
        notificationManager.notify(notifId + 10_000, notif)
    }

    private fun showFailedNotification(notifId: Int, displayTitle: String, thumb: Bitmap?) {
        val notif = NotificationCompat.Builder(this, CHANNEL_COMPLETE_ID)
            .setSmallIcon(R.drawable.ic_notif_play)
            .setColor(0xFFFF0000.toInt())
            .setLargeIcon(thumb)
            .setContentTitle(displayTitle)
            .setContentText(getString(R.string.download_failed))
            .setAutoCancel(true)
            .build()
        notificationManager.notify(notifId + 10_000, notif)
    }

    private fun buildProgressNotification(
        notifId: Int,
        title: String,
        percent: Int,
        detail: String,
        indeterminate: Boolean,
        thumb: Bitmap?,
    ): android.app.Notification {
        val cancelIntent = Intent(this, InAppDownloadService::class.java).apply {
            action = ACTION_CANCEL_DOWNLOAD
            putExtra(EXTRA_NOTIF_ID, notifId)
        }
        val cancelPi = PendingIntent.getService(
            this,
            notifId,
            cancelIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        return NotificationCompat.Builder(this, CHANNEL_PROGRESS_ID)
            .setSmallIcon(R.drawable.ic_notif_play)
            .setColor(0xFFFF0000.toInt())
            .setLargeIcon(thumb)
            .setContentTitle(title)
            .setContentText(detail)
            .setOnlyAlertOnce(true)
            .setOngoing(true)
            .setProgress(100, percent, indeterminate)
            .addAction(android.R.drawable.ic_menu_close_clear_cancel, "Cancel", cancelPi)
            .build()
    }

    private fun ensureChannel() {
        val progressChannel = NotificationChannel(
            CHANNEL_PROGRESS_ID,
            "Downloads in Progress",
            NotificationManager.IMPORTANCE_LOW,
        )
        val completeChannel = NotificationChannel(
            CHANNEL_COMPLETE_ID,
            "Completed Downloads",
            NotificationManager.IMPORTANCE_DEFAULT,
        )
        notificationManager.createNotificationChannel(progressChannel)
        notificationManager.createNotificationChannel(completeChannel)
    }

    private fun sanitizeFileName(raw: String): String {
        val cleaned = raw.replace(Regex("[\\\\/:*?\"<>|]"), "_").trim()
        return if (cleaned.isBlank()) "HDPlay4u_video.mp4" else cleaned
    }

    override fun onDestroy() {
        executor.shutdownNow()
        super.onDestroy()
    }

    companion object {
        const val FOLDER_NAME = "HD Play For You TV"
        private const val ACTION_CANCEL_DOWNLOAD = "com.hdplay4u.app.CANCEL_DOWNLOAD"
        private const val CHANNEL_PROGRESS_ID = "hdplay4u_dl_progress"
        private const val CHANNEL_COMPLETE_ID = "hdplay4u_dl_complete"
        private const val EXTRA_URL = "extra_url"
        private const val EXTRA_FILE_NAME = "extra_file_name"
        private const val EXTRA_DISPLAY_TITLE = "extra_display_title"
        private const val EXTRA_THUMBNAIL_URL = "extra_thumbnail_url"
        private const val EXTRA_MIME_TYPE = "extra_mime_type"
        private const val EXTRA_USER_AGENT = "extra_user_agent"
        private const val EXTRA_COOKIE = "extra_cookie"
        private const val EXTRA_NOTIF_ID = "extra_notif_id"
        private val nextNotifId = AtomicInteger(4001)

        fun ensureDownloadFolderExists(): File {
            val base = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS)
            val target = File(base, FOLDER_NAME)
            if (!target.exists()) target.mkdirs()
            return target
        }

        fun start(
            context: Context,
            url: String,
            fileName: String,
            displayTitle: String,
            thumbnailUrl: String?,
            mimeType: String?,
            userAgent: String?,
            cookie: String?,
        ) {
            val intent = Intent(context, InAppDownloadService::class.java).apply {
                putExtra(EXTRA_URL, url)
                putExtra(EXTRA_FILE_NAME, fileName)
                putExtra(EXTRA_DISPLAY_TITLE, displayTitle)
                if (!thumbnailUrl.isNullOrBlank()) putExtra(EXTRA_THUMBNAIL_URL, thumbnailUrl)
                putExtra(EXTRA_MIME_TYPE, mimeType ?: "video/mp4")
                putExtra(EXTRA_USER_AGENT, userAgent)
                putExtra(EXTRA_COOKIE, cookie)
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                context.startForegroundService(intent)
            } else {
                context.startService(intent)
            }
        }
    }
}
