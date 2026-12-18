package com.hdplay4u.app.web

import android.content.Context
import android.util.Log
import com.hdplay4u.app.BuildConfig
import java.io.IOException
import java.util.Locale

/**
 * Best-effort ad / tracker request filter.
 *
 *  - Matches the parsed HOSTNAME on label boundaries; never substrings of the URL, never file
 *    extensions or words such as "video", "stream", "player" or "cdn".
 *  - First-party hosts are never blocked; allow rules always beat deny rules.
 *  - Deterministic and free of Android types, so it is unit-testable.
 */
class AdTrackerFilter(
    private val deny: Set<String>,
    private val allow: Set<String>,
    private val isFirstParty: (String) -> Boolean = { false },
) {
    val denyCount: Int get() = deny.size
    val allowCount: Int get() = allow.size

    /** Read-only view of the deny rules (used to build the in-page shield script). */
    fun denyHosts(): Set<String> = deny

    fun shouldBlockUrl(url: String): Boolean {
        val host = UrlPolicy.hostOf(url) ?: return false
        return shouldBlockHost(host)
    }

    fun shouldBlockHost(rawHost: String): Boolean {
        val host = rawHost.lowercase(Locale.ROOT).trimEnd('.')
        if (host.isEmpty()) return false
        if (isFirstParty(host)) return false
        if (matchesAny(allow, host)) return false
        return matchesAny(deny, host)
    }

    /** Walks "a.b.c.com" -> "b.c.com" -> "c.com" -> "com" doing set lookups. */
    private fun matchesAny(rules: Set<String>, host: String): Boolean {
        var candidate = host
        while (true) {
            if (candidate in rules) return true
            val dot = candidate.indexOf('.')
            if (dot < 0) return false
            candidate = candidate.substring(dot + 1)
        }
    }

    companion object {
        private val DOMAIN = Regex("^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$")

        /** Parses rule-file lines. Invalid lines are ignored (reported through [onInvalid]). */
        fun parse(
            lines: List<String>,
            isFirstParty: (String) -> Boolean = { false },
            onInvalid: (lineNumber: Int) -> Unit = {},
        ): AdTrackerFilter {
            val deny = HashSet<String>()
            val allow = HashSet<String>()
            lines.forEachIndexed { index, raw ->
                val line = raw.trim().lowercase(Locale.ROOT)
                if (line.isEmpty() || line.startsWith("#")) return@forEachIndexed
                val isAllow = line.startsWith("@@")
                val domain = if (isAllow) line.removePrefix("@@") else line
                if (!DOMAIN.matches(domain)) {
                    onInvalid(index + 1)
                    return@forEachIndexed
                }
                if (isAllow) allow += domain else deny += domain
            }
            return AdTrackerFilter(deny, allow, isFirstParty)
        }
    }
}

/**
 * Lazily loads assets/blocklist.txt. Parsing happens on a background thread: the Application
 * pre-warms it, and WebView calls shouldInterceptRequest off the main thread anyway.
 */
object FilterRules {
    private const val ASSET = "blocklist.txt"
    private const val TAG = "AnimoraFilter"

    @Volatile
    private var appContext: Context? = null

    fun init(context: Context) {
        appContext = context.applicationContext
    }

    val filter: AdTrackerFilter by lazy {
        val lines = try {
            appContext?.assets?.open(ASSET)?.bufferedReader()?.use { it.readLines() }.orEmpty()
        } catch (e: IOException) {
            // Fail open (no blocking) but make the problem visible.
            Log.w(TAG, "Could not read $ASSET: ${e.javaClass.simpleName}")
            emptyList()
        }
        AdTrackerFilter.parse(
            lines,
            isFirstParty = AppUrlPolicy::isTrustedHost,
            onInvalid = { n -> if (BuildConfig.DEBUG) Log.w(TAG, "Ignored invalid rule on line $n") },
        ).also {
            if (BuildConfig.DEBUG) Log.d(TAG, "Loaded ${it.denyCount} deny / ${it.allowCount} allow rules")
        }
    }
}
