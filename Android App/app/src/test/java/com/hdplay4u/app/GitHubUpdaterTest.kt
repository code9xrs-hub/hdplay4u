package com.hdplay4u.app

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class GitHubUpdaterTest {
    @Test fun versionComparisonWorks() {
        assertTrue(com.hdplay4u.app.util.GitHubUpdater.isNewerVersion("v1.0.1", "1.0.0"))
        assertTrue(com.hdplay4u.app.util.GitHubUpdater.isNewerVersion("1.1.0", "1.0.9"))
        assertTrue(com.hdplay4u.app.util.GitHubUpdater.isNewerVersion("2.0.0", "1.9.9"))
        assertFalse(com.hdplay4u.app.util.GitHubUpdater.isNewerVersion("v1.0.0", "1.0.0"))
        assertFalse(com.hdplay4u.app.util.GitHubUpdater.isNewerVersion("0.9.9", "1.0.0"))
    }

    @Test fun parsesReleaseWithApkAsset() {
        val json = """
            {
              "tag_name": "v1.2.0",
              "draft": false,
              "body": "Bug fixes and TV improvements",
              "assets": [
                {
                  "name": "HDPlay4u-v1.2.0.apk",
                  "browser_download_url": "https://github.com/code9xrs-hub/hdplay4u-android/releases/download/v1.2.0/HDPlay4u-v1.2.0.apk"
                }
              ]
            }
        """.trimIndent()
        val update = com.hdplay4u.app.util.GitHubUpdater.parseLatestReleaseJson(json, "1.0.0")
        assertNotNull(update)
        assertEquals("1.2.0", update?.version)
        assertEquals("HDPlay4u-v1.2.0.apk", update?.apkName)
    }

    @Test fun ignoresSameOrOlderRelease() {
        val json = """
            {
              "tag_name": "v1.0.0",
              "draft": false,
              "assets": [
                { "name": "app.apk", "browser_download_url": "https://example.com/app.apk" }
              ]
            }
        """.trimIndent()
        assertNull(com.hdplay4u.app.util.GitHubUpdater.parseLatestReleaseJson(json, "1.0.0"))
    }
}
