package com.hdplay4u.app.util

import android.content.Context
import android.content.Intent
import androidx.core.content.FileProvider
import com.hdplay4u.app.AppConfig
import com.hdplay4u.app.BuildConfig
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject

data class ReleaseUpdate(
    val version: String,
    val tagName: String,
    val releaseNotes: String,
    val apkUrl: String,
    val apkName: String,
)

object GitHubUpdater {

    fun normalizeVersion(raw: String): String =
        raw.trim().removePrefix("v").removePrefix("V").substringBefore("-").trim()

    fun isNewerVersion(remoteVersion: String, currentVersion: String): Boolean {
        val remoteParts = normalizeVersion(remoteVersion).split(".").map { it.toIntOrNull() ?: 0 }
        val currentParts = normalizeVersion(currentVersion).split(".").map { it.toIntOrNull() ?: 0 }
        val maxLen = maxOf(remoteParts.size, currentParts.size)
        for (i in 0 until maxLen) {
            val r = remoteParts.getOrElse(i) { 0 }
            val c = currentParts.getOrElse(i) { 0 }
            if (r > c) return true
            if (r < c) return false
        }
        return false
    }

    fun parseLatestReleaseJson(jsonText: String, currentVersion: String): ReleaseUpdate? {
        return try {
            val root = JSONObject(jsonText)
            if (root.optBoolean("draft", false)) return null
            val tagName = root.optString("tag_name", "").trim()
            if (tagName.isEmpty()) return null
            val cleanVersion = normalizeVersion(tagName)
            if (!isNewerVersion(cleanVersion, currentVersion)) return null

            val assets = root.optJSONArray("assets") ?: return null
            var apkUrl = ""
            var apkName = ""
            for (i in 0 until assets.length()) {
                val asset = assets.optJSONObject(i) ?: continue
                val name = asset.optString("name", "")
                val url = asset.optString("browser_download_url", "")
                if (name.endsWith(".apk", ignoreCase = true) && url.startsWith("https://")) {
                    apkUrl = url
                    apkName = name
                    break
                }
            }
            if (apkUrl.isEmpty()) return null

            val notes = root.optString("body", "").trim()
                .ifEmpty { "A new version ($tagName) of ${AppConfig.APP_NAME} is available." }
            ReleaseUpdate(
                version = cleanVersion,
                tagName = tagName,
                releaseNotes = notes,
                apkUrl = apkUrl,
                apkName = apkName,
            )
        } catch (_: Exception) {
            null
        }
    }

    suspend fun checkForUpdate(currentVersion: String = BuildConfig.VERSION_NAME): ReleaseUpdate? =
        withContext(Dispatchers.IO) {
            var conn: HttpURLConnection? = null
            try {
                conn = (URL(AppConfig.GITHUB_RELEASES_API).openConnection() as HttpURLConnection).apply {
                    requestMethod = "GET"
                    connectTimeout = 8000
                    readTimeout = 8000
                    setRequestProperty("Accept", "application/vnd.github+json")
                    setRequestProperty("User-Agent", "${AppConfig.APP_NAME}-Android/$currentVersion")
                }
                if (conn.responseCode !in 200..299) return@withContext null
                val body = conn.inputStream.bufferedReader().use { it.readText() }
                parseLatestReleaseJson(body, currentVersion)
            } catch (_: Exception) {
                null
            } finally {
                conn?.disconnect()
            }
        }

    suspend fun downloadAndInstallApk(
        context: Context,
        update: ReleaseUpdate,
        onProgress: (Float) -> Unit,
    ): Result<Unit> = withContext(Dispatchers.IO) {
        var conn: HttpURLConnection? = null
        try {
            val updatesDir = File(context.cacheDir, "updates").apply { mkdirs() }
            val apkFile = File(updatesDir, "hdplay4u-update.apk")
            if (apkFile.exists()) apkFile.delete()

            conn = (URL(update.apkUrl).openConnection() as HttpURLConnection).apply {
                instanceFollowRedirects = true
                connectTimeout = 15000
                readTimeout = 30000
                setRequestProperty("User-Agent", "${AppConfig.APP_NAME}-Android")
            }
            if (conn.responseCode !in 200..299) {
                return@withContext Result.failure(IllegalStateException("HTTP ${conn.responseCode}"))
            }

            val totalBytes = conn.contentLengthLong.coerceAtLeast(1L)
            var downloaded = 0L
            conn.inputStream.use { input ->
                apkFile.outputStream().use { output ->
                    val buf = ByteArray(16 * 1024)
                    while (true) {
                        val read = input.read(buf)
                        if (read < 0) break
                        output.write(buf, 0, read)
                        downloaded += read
                        withContext(Dispatchers.Main) {
                            onProgress((downloaded.toFloat() / totalBytes.toFloat()).coerceIn(0f, 1f))
                        }
                    }
                }
            }

            withContext(Dispatchers.Main) {
                val uri = FileProvider.getUriForFile(
                    context,
                    "${BuildConfig.APPLICATION_ID}.fileprovider",
                    apkFile,
                )
                val installIntent = Intent(Intent.ACTION_VIEW).apply {
                    setDataAndType(uri, "application/vnd.android.package-archive")
                    addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                context.startActivity(installIntent)
            }
            Result.success(Unit)
        } catch (e: Exception) {
            Result.failure(e)
        } finally {
            conn?.disconnect()
        }
    }
}
