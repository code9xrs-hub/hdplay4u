package com.hdplay4u.app.util

import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.Intent
import android.net.Uri
import androidx.browser.customtabs.CustomTabsIntent

/**
 * Hands already-validated URLs (see UrlPolicy) to other apps. Only https links, mailto and tel
 * ever reach this class; no arbitrary intent: URIs are forwarded.
 */
object ExternalLinks {

    fun openWeb(activity: Activity, url: String, useCustomTabs: Boolean): Boolean {
        val uri = Uri.parse(url)
        if (useCustomTabs) {
            try {
                CustomTabsIntent.Builder().setShowTitle(true).build().launchUrl(activity, uri)
                return true
            } catch (_: ActivityNotFoundException) {
                // No Custom-Tabs capable browser: fall through to the plain browser intent.
            }
        }
        return start(activity, Intent(Intent.ACTION_VIEW, uri).addCategory(Intent.CATEGORY_BROWSABLE))
    }

    fun openMail(activity: Activity, url: String): Boolean {
        val body = url.substringAfter(':')
        val recipients = Uri.decode(body.substringBefore('?'))
            .split(',').map { it.trim() }.filter { it.isNotEmpty() }.toTypedArray()
        val intent = Intent(Intent.ACTION_SENDTO, Uri.parse("mailto:")).putExtra(Intent.EXTRA_EMAIL, recipients)

        // Only these fields are honoured; anything else in the query string is ignored.
        body.substringAfter('?', "").split('&').forEach { pair ->
            val key = pair.substringBefore('=').lowercase()
            val value = Uri.decode(pair.substringAfter('=', ""))
            when (key) {
                "subject" -> intent.putExtra(Intent.EXTRA_SUBJECT, value)
                "body" -> intent.putExtra(Intent.EXTRA_TEXT, value)
                "cc" -> intent.putExtra(Intent.EXTRA_CC, value.split(',').map { it.trim() }.toTypedArray())
                "bcc" -> intent.putExtra(Intent.EXTRA_BCC, value.split(',').map { it.trim() }.toTypedArray())
            }
        }
        return start(activity, intent)
    }

    /** ACTION_DIAL only opens the dialer; it never places a call and needs no permission. */
    fun openDial(activity: Activity, url: String): Boolean {
        val number = Uri.decode(url.substringAfter(':'))
        return start(activity, Intent(Intent.ACTION_DIAL, Uri.parse("tel:" + Uri.encode(number))))
    }

    private fun start(activity: Activity, intent: Intent): Boolean = try {
        activity.startActivity(intent)
        true
    } catch (_: ActivityNotFoundException) {
        false
    }
}
