package com.hdplay4u.app

import com.hdplay4u.app.web.AdTrackerFilter
import com.hdplay4u.app.web.UrlPolicy
import java.io.File
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

class AdTrackerFilterTest {
    private val policy = UrlPolicy(setOf("animora.web.app", "animora.firebaseapp.com"))
    private lateinit var filter: AdTrackerFilter

    @Before fun load() {
        // Unit tests run with the module directory as working directory.
        val lines = File("src/main/assets/blocklist.txt").readLines()
        filter = AdTrackerFilter.parse(lines, isFirstParty = policy::isTrustedHost)
    }

    @Test fun shippedRuleFileParsesWithoutInvalidLines() {
        val invalid = mutableListOf<Int>()
        AdTrackerFilter.parse(File("src/main/assets/blocklist.txt").readLines(), onInvalid = { invalid += it })
        assertTrue("invalid rule lines: $invalid", invalid.isEmpty())
        assertTrue(filter.denyCount > 20)
        assertTrue(filter.allowCount > 0)
    }

    // ---- Known ad / tracker hosts are blocked -------------------------------------------

    @Test fun knownAdHostsAreBlocked() {
        listOf(
            "https://doubleclick.net/pixel",
            "https://securepubads.g.doubleclick.net/tag/js/gpt.js",
            "https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js",
            "https://ads.adsrvr.org/x",
            "https://cdn.taboola.com/libtrc/x.js",
            "https://www.google-analytics.com/collect",
            "https://a.popads.net/pop.js",
        ).forEach { assertTrue(it, filter.shouldBlockUrl(it)) }
    }

    @Test fun popUnderAndPushNetworksAreBlocked() {
        listOf(
            "https://a.monetag.com/x.js",
            "https://ad-maven.com/pop.js",
            "https://js.adsco.re/",
            "https://syndication.realsrv.com/splash.php",
            "https://www.highperformanceformat.com/key/invoke.js",
            "https://mc.yandex.ru/metrika/tag.js",
        ).forEach { assertTrue(it, filter.shouldBlockUrl(it)) }
    }

    // ---- False-positive protection ----------------------------------------------------------

    @Test fun firstPartyResourcesAreNeverBlocked() {
        listOf(
            "https://animora.web.app/",
            "https://animora.web.app/assets/app.js",
            "https://animora.web.app/api/episodes?id=1",
            "https://animora.firebaseapp.com/__/auth/handler",
        ).forEach { assertFalse(it, filter.shouldBlockUrl(it)) }
    }

    @Test fun playerIframesCdnAndMediaAreNotBlockedByWordsOrExtensions() {
        listOf(
            "https://player.example-provider.com/embed/abc",
            "https://cdn.example-provider.com/stream/master.m3u8",
            "https://cdn.example-provider.com/video/seg-001.ts",
            "https://media.example-provider.com/dash/manifest.mpd",
            "https://subs.example-provider.com/en.vtt",
            "https://img.example-provider.com/poster.jpg",
            "https://api.example-provider.com/v1/ads-free/status",
            "https://example-provider.com/advertising-policy",
        ).forEach { assertFalse(it, filter.shouldBlockUrl(it)) }
    }

    @Test fun matchingUsesLabelBoundariesNotSubstrings() {
        assertFalse(filter.shouldBlockHost("notdoubleclick.net"))
        assertFalse(filter.shouldBlockHost("doubleclick.net.example.org"))
        assertFalse(filter.shouldBlockHost("example.org"))
        assertTrue(filter.shouldBlockHost("DoubleClick.NET"))
        assertTrue(filter.shouldBlockHost("deep.sub.doubleclick.net."))
    }

    @Test fun pathAndQueryNeverAffectTheDecision() {
        assertFalse(filter.shouldBlockUrl("https://example.org/doubleclick.net/ad.js"))
        assertFalse(filter.shouldBlockUrl("https://example.org/?u=https://doubleclick.net/"))
    }

    // ---- Allow precedence ---------------------------------------------------------------------

    @Test fun allowRuleBeatsDenyRule() {
        val f = AdTrackerFilter.parse(
            listOf("example.com", "@@safe.example.com"),
        )
        assertTrue(f.shouldBlockHost("ads.example.com"))
        assertFalse(f.shouldBlockHost("safe.example.com"))
        assertFalse(f.shouldBlockHost("cdn.safe.example.com"))
    }

    @Test fun firstPartyBeatsDeny() {
        val f = AdTrackerFilter.parse(listOf("web.app"), isFirstParty = policy::isTrustedHost)
        assertFalse(f.shouldBlockHost("animora.web.app"))
        assertTrue(f.shouldBlockHost("other.web.app"))
    }

    @Test fun essentialFirebaseServicesAreAllowListedInShippedRules() {
        assertFalse(filter.shouldBlockHost("firestore.googleapis.com"))
        assertFalse(filter.shouldBlockHost("firebasestorage.googleapis.com"))
        assertFalse(filter.shouldBlockHost("my-app.firebaseio.com"))
        assertFalse(filter.shouldBlockHost("www.gstatic.com"))
    }

    // ---- Parser ------------------------------------------------------------------------------

    @Test fun parserIgnoresCommentsBlankAndInvalidLines() {
        val bad = mutableListOf<Int>()
        val f = AdTrackerFilter.parse(
            listOf("# comment", "", "  Ads.Example.com  ", "not a domain", "@@ok.example.com", "-bad-.com", "localhost"),
            onInvalid = { bad += it },
        )
        assertEquals(1, f.denyCount)
        assertEquals(1, f.allowCount)
        assertEquals(listOf(4, 6, 7), bad)
        assertTrue(f.shouldBlockHost("ads.example.com"))
    }

    @Test fun malformedUrlsAreNotBlocked() {
        assertFalse(filter.shouldBlockUrl(""))
        assertFalse(filter.shouldBlockUrl("not a url"))
        assertFalse(filter.shouldBlockUrl("data:text/plain,hello"))
    }
}
