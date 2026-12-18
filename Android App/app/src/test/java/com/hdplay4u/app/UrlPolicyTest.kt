package com.hdplay4u.app

import com.hdplay4u.app.web.UrlPolicy
import com.hdplay4u.app.web.UrlPolicy.Decision
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class UrlPolicyTest {
    private val policy = UrlPolicy(
        trustedHosts = setOf("animora.web.app", "animora.firebaseapp.com"),
        downloadExtraHosts = setOf("firebasestorage.googleapis.com"),
    )

    // ---- Trusted hosts -------------------------------------------------------------

    @Test fun trustedHostAndSubdomainsAreTrusted() {
        assertTrue(policy.isTrustedHost("animora.web.app"))
        assertTrue(policy.isTrustedHost("ANIMORA.web.app"))
        assertTrue(policy.isTrustedHost("cdn.animora.web.app"))
        assertTrue(policy.isTrustedHost("animora.web.app."))
    }

    @Test fun lookalikeHostsAreNotTrusted() {
        assertFalse(policy.isTrustedHost("evilanimora.web.app"))
        assertFalse(policy.isTrustedHost("animora.web.app.evil.com"))
        assertFalse(policy.isTrustedHost("web.app"))
        assertFalse(policy.isTrustedHost(null))
        assertFalse(policy.isTrustedHost(""))
    }

    // ---- Main-frame routing --------------------------------------------------------

    @Test fun sameOriginHttpsStaysInWebView() {
        assertEquals(Decision.AllowInWebView, policy.classify("https://animora.web.app/", true))
        assertEquals(Decision.AllowInWebView, policy.classify("https://animora.web.app/watch/1?ep=2#t", true))
    }

    @Test fun otherHttpsIsHandedToBrowser() {
        val d = policy.classify("https://example.org/page", true)
        assertEquals(Decision.OpenExternal("https://example.org/page"), d)
    }

    @Test fun userinfoTrickDoesNotMakeUntrustedHostTrusted() {
        val d = policy.classify("https://animora.web.app@evil.com/", true)
        assertEquals(Decision.OpenExternal("https://animora.web.app@evil.com/"), d)
    }

    @Test fun backslashAndWhitespaceUrlsAreBlocked() {
        assertEquals(Decision.Block, policy.classify("https://animora.web.app\\@evil.com/", true))
        assertEquals(Decision.Block, policy.classify("https://animora.web.app/a b", true))
        assertEquals(Decision.Block, policy.classify("", true))
    }

    @Test fun cleartextTrustedIsUpgraded() {
        assertEquals(
            Decision.UpgradeToHttps("https://animora.web.app/x"),
            policy.classify("http://animora.web.app/x", true),
        )
    }

    @Test fun cleartextUntrustedIsBlocked() {
        assertEquals(Decision.Block, policy.classify("http://example.org/", true))
        assertEquals(Decision.Block, policy.classify("http://example.org/ad.js", false))
    }

    // ---- Sub-frames (embedded players) --------------------------------------------

    @Test fun httpsSubframesOfAnyHostAreAllowed() {
        assertEquals(Decision.AllowInWebView, policy.classify("https://player.provider.example/embed/1", false))
    }

    // ---- Schemes --------------------------------------------------------------------

    @Test fun intentAndOtherUnknownSchemesAreRejected() {
        listOf(
            "intent://scan/#Intent;scheme=zxing;end",
            "javascript:alert(1)",
            "file:///sdcard/x",
            "content://media/x",
            "market://details?id=a.b",
            "myapp://open",
            "ftp://example.org/x",
            "INTENT://x#Intent;end",
        ).forEach { assertEquals(it, Decision.Block, policy.classify(it, true)) }
    }

    @Test fun aboutBlankOnly() {
        assertEquals(Decision.AllowInWebView, policy.classify("about:blank", true))
        assertEquals(Decision.Block, policy.classify("about:config", true))
    }

    @Test fun dataUrlsOnlyInSubframes() {
        assertEquals(Decision.Block, policy.classify("data:text/html,<h1>x</h1>", true))
        assertEquals(Decision.AllowInWebView, policy.classify("data:image/png;base64,AAAA", false))
    }

    @Test fun mailtoValidated() {
        assertEquals(
            Decision.OpenMail("mailto:help@animora.web.app?subject=Hi"),
            policy.classify("mailto:help@animora.web.app?subject=Hi", true),
        )
        assertEquals(Decision.Block, policy.classify("mailto:", true))
        assertEquals(Decision.Block, policy.classify("mailto:not-an-address", true))
        assertEquals(Decision.Block, policy.classify("mailto:a@b.com", false))
    }

    @Test fun telValidated() {
        assertEquals(Decision.OpenDial("tel:+8801700000000"), policy.classify("tel:+8801700000000", true))
        assertEquals(Decision.OpenDial("tel:*123#"), policy.classify("tel:*123#", true))
        assertEquals(Decision.Block, policy.classify("tel:abc", true))
        assertEquals(Decision.Block, policy.classify("tel:", true))
    }

    // ---- Downloads ------------------------------------------------------------------

    @Test fun downloadsRequireHttpsAndAllowedHost() {
        assertTrue(policy.isDownloadAllowed("https://animora.web.app/files/sub.srt", "application/x-subrip"))
        assertTrue(policy.isDownloadAllowed("https://firebasestorage.googleapis.com/v0/b/x/o/a.zip", null))
        assertFalse(policy.isDownloadAllowed("http://animora.web.app/a.zip", null))
        assertFalse(policy.isDownloadAllowed("https://evil.example/a.apk", "application/vnd.android.package-archive"))
        assertFalse(policy.isDownloadAllowed("blob:https://animora.web.app/uuid", null))
        assertFalse(policy.isDownloadAllowed("data:text/plain,hi", null))
    }

    @Test fun streamingManifestsAndSegmentsAreNeverDownloads() {
        assertFalse(policy.isDownloadAllowed("https://animora.web.app/v/master.m3u8", null))
        assertFalse(policy.isDownloadAllowed("https://animora.web.app/v/manifest.mpd", null))
        assertFalse(policy.isDownloadAllowed("https://animora.web.app/v/seg1.ts", null))
        assertFalse(policy.isDownloadAllowed("https://animora.web.app/dl", "application/vnd.apple.mpegurl"))
        assertFalse(policy.isDownloadAllowed("https://animora.web.app/dl", "application/dash+xml; charset=utf-8"))
    }

    // ---- Helpers --------------------------------------------------------------------

    @Test fun hostOfAndTrustedUrl() {
        assertEquals("animora.web.app", UrlPolicy.hostOf("https://Animora.web.app:443/x"))
        assertNull(UrlPolicy.hostOf("not a url"))
        assertNull(UrlPolicy.hostOf(null))
        assertTrue(policy.isTrustedUrl("https://animora.web.app/a"))
        assertFalse(policy.isTrustedUrl("https://example.org/a"))
        assertFalse(policy.isTrustedUrl("about:blank"))
        assertFalse(policy.isTrustedUrl(null))
    }

    @Test fun hostMatchesUsesLabelBoundaries() {
        assertTrue(UrlPolicy.hostMatches("a.b.com", "b.com"))
        assertTrue(UrlPolicy.hostMatches("b.com", "b.com"))
        assertFalse(UrlPolicy.hostMatches("ab.com", "b.com"))
    }
}
