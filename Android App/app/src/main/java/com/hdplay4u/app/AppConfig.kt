package com.hdplay4u.app

import java.net.URI
import java.net.URISyntaxException
import java.util.Locale

/**
 * Single place for every value you may need to change when re-targeting the shell at another site.
 * Pure Kotlin (no Android types) so it can be unit tested on the JVM.
 */
object AppConfig {
    const val APP_NAME = "HDPlay4u"
    const val START_URL = "https://hdplay4u-tv.pages.dev/"
    const val GITHUB_REPO = "code9xrs-hub/hdplay4u"
    const val GITHUB_RELEASES_API = "https://api.github.com/repos/$GITHUB_REPO/releases/latest"

    /** Hosts (and their subdomains) that stay inside the WebView. */
    val TRUSTED_HOSTS: Set<String> = setOf(
        "hdplay4u-tv.pages.dev",
        "hdplay4u-api.onrender.com",
        "3000-agri46wurnnm6fr2j7n63hl2li.instabox.tech",
        "hdplay4u.tv",
        "www.youtube-nocookie.com",
    )

    /**
     * Extra HTTPS hosts a user may download website-provided files from (after confirming).
     * Trusted hosts are always allowed.
     */
    val DOWNLOAD_EXTRA_HOSTS: Set<String> = setOf(
        "hdplay4u-api.onrender.com",
        "3000-agri46wurnnm6fr2j7n63hl2li.instabox.tech",
        "bcdnw.hakunaymatata.com",
        "bcdnxw.hakunaymatata.com",
        "macdn.aoneroom.com",
    )

    const val ENABLE_AD_TRACKER_FILTER_BY_DEFAULT = true
    const val OPEN_EXTERNAL_LINKS_IN_CUSTOM_TABS = true

    /** Minimum time the animated splash stays up so the intro can play (ms). */
    const val SPLASH_MIN_MILLIS = 2200L

    /** Ask before leaving the app with Back from the start page. */
    const val CONFIRM_BEFORE_EXIT = true

    /**
     * Third-party cookies are enabled because embedded players / sign-in flows commonly depend on
     * them. Set to false if your players work without them; it is a privacy improvement.
     */
    const val ALLOW_THIRD_PARTY_COOKIES = true

    /** Marker used by the template for unconfigured values (split so this file never contains it). */
    private const val PLACEHOLDER = "YOUR" + "_"

    /** Returns a human-readable problem if the configuration is unusable, otherwise null. */
    fun configurationProblem(
        startUrl: String = START_URL,
        trustedHosts: Set<String> = TRUSTED_HOSTS,
    ): String? {
        if (startUrl.contains(PLACEHOLDER) || trustedHosts.any { it.contains(PLACEHOLDER) }) {
            return "AppConfig still contains placeholder values."
        }
        val uri = try {
            URI(startUrl)
        } catch (_: URISyntaxException) {
            return "START_URL is not a valid URL."
        }
        if (uri.scheme?.lowercase(Locale.ROOT) != "https") return "START_URL must use https://."
        val host = uri.host?.lowercase(Locale.ROOT) ?: return "START_URL has no host."
        if (trustedHosts.isEmpty()) return "TRUSTED_HOSTS must not be empty."
        if (trustedHosts.none { host == it || host.endsWith(".$it") }) {
            return "START_URL host ($host) is not covered by TRUSTED_HOSTS."
        }
        return null
    }
}
