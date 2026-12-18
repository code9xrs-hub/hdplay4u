package com.hdplay4u.app.state

import android.content.Context
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.core.content.edit
import com.hdplay4u.app.AppConfig

/** The two user-facing settings, persisted and observable from Compose. */
class AppPrefs(context: Context) {
    private val sp = context.applicationContext.getSharedPreferences("animora_prefs", Context.MODE_PRIVATE)

    var filterEnabled by mutableStateOf(
        sp.getBoolean(KEY_FILTER, AppConfig.ENABLE_AD_TRACKER_FILTER_BY_DEFAULT),
    )
        private set

    var externalInCustomTabs by mutableStateOf(
        sp.getBoolean(KEY_CUSTOM_TABS, AppConfig.OPEN_EXTERNAL_LINKS_IN_CUSTOM_TABS),
    )
        private set

    fun updateFilterEnabled(value: Boolean) {
        filterEnabled = value
        sp.edit { putBoolean(KEY_FILTER, value) }
    }

    fun updateExternalInCustomTabs(value: Boolean) {
        externalInCustomTabs = value
        sp.edit { putBoolean(KEY_CUSTOM_TABS, value) }
    }

    private companion object {
        const val KEY_FILTER = "ad_tracker_filter"
        const val KEY_CUSTOM_TABS = "external_custom_tabs"
    }
}
