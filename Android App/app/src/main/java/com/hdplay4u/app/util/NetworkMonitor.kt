package com.hdplay4u.app.util

import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.os.Handler
import android.os.Looper

/** Reports connectivity changes on the main thread. Register in onStart, unregister in onStop. */
class NetworkMonitor(context: Context, private val onChanged: (online: Boolean) -> Unit) {

    private val cm = context.applicationContext.getSystemService(ConnectivityManager::class.java)
    private val main = Handler(Looper.getMainLooper())
    private var registered = false

    private val callback = object : ConnectivityManager.NetworkCallback() {
        override fun onAvailable(network: Network) = post(true)
        override fun onLost(network: Network) = post(false)
        override fun onCapabilitiesChanged(network: Network, caps: NetworkCapabilities) =
            post(caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET))
    }

    fun isOnline(): Boolean {
        val caps = cm.getNetworkCapabilities(cm.activeNetwork ?: return false) ?: return false
        return caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
    }

    fun register() {
        if (registered) return
        cm.registerDefaultNetworkCallback(callback)
        registered = true
    }

    fun unregister() {
        if (!registered) return
        try {
            cm.unregisterNetworkCallback(callback)
        } catch (_: IllegalArgumentException) {
            // already unregistered by the system
        }
        registered = false
    }

    private fun post(online: Boolean) {
        main.post { onChanged(online) }
    }
}
