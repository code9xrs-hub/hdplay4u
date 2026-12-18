package com.hdplay4u.app

import android.app.Application
import com.hdplay4u.app.web.AdBlockScript
import com.hdplay4u.app.web.FilterRules
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch

class AnimoraApplication : Application() {
    override fun onCreate() {
        super.onCreate()
        FilterRules.init(this)
        AdBlockScript.init(this)
        // Parse the blocklist off the main thread so it is ready before the first request.
        CoroutineScope(Dispatchers.Default).launch {
            FilterRules.filter
            AdBlockScript.source
        }
    }
}
