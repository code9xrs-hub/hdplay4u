package com.hdplay4u.app

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class AppConfigTest {
    @Test fun shippedConfigurationIsValid() {
        assertNull(AppConfig.configurationProblem())
        assertEquals("HDPlay4u", AppConfig.APP_NAME)
        assertEquals("https://hdplay4u-tv.pages.dev/", AppConfig.START_URL)
        assertTrue("hdplay4u-tv.pages.dev" in AppConfig.TRUSTED_HOSTS)
    }

    @Test fun placeholdersAreRejected() {
        assertNotNull(AppConfig.configurationProblem("https://YOUR_WEBSITE_URL_HERE", setOf("YOUR_WEBSITE_HOST_HERE")))
    }

    @Test fun nonHttpsStartUrlIsRejected() {
        assertNotNull(AppConfig.configurationProblem("http://animora.web.app/", setOf("animora.web.app")))
    }

    @Test fun startHostMustBeTrusted() {
        assertNotNull(AppConfig.configurationProblem("https://other.example/", setOf("animora.web.app")))
    }

    @Test fun emptyTrustedHostsRejected() {
        assertNotNull(AppConfig.configurationProblem("https://animora.web.app/", emptySet()))
    }

    @Test fun garbageUrlRejected() {
        assertNotNull(AppConfig.configurationProblem("ht!tp://%%", setOf("animora.web.app")))
    }
}
