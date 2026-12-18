package com.hdplay4u.app.web

import android.app.Activity
import android.content.pm.ActivityInfo
import android.graphics.Color
import android.os.Build
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.webkit.WebChromeClient
import android.widget.FrameLayout
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat

/**
 * Owns the single fullscreen "custom view" session (HTML5 video / embedded player fullscreen).
 *
 * Entering saves orientation + cutout state, attaches the player view to [container], hides the
 * system bars and keeps the screen on. Exiting undoes every one of those and calls
 * `onCustomViewHidden()` exactly once. Only one session can be active at a time.
 */
class FullscreenManager(private val activity: Activity) {

    /** Always composed on top of the WebView; GONE unless a player is fullscreen. */
    val container: FrameLayout = FrameLayout(activity).apply {
        setBackgroundColor(Color.BLACK)
        visibility = View.GONE
        layoutParams = ViewGroup.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.MATCH_PARENT,
        )
    }

    var isActive by mutableStateOf(false)
        private set

    private var customView: View? = null
    private var callback: WebChromeClient.CustomViewCallback? = null
    private var savedOrientation = ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED
    private var savedCutoutMode = 0

    private val window get() = activity.window
    private val insetsController: WindowInsetsControllerCompat
        get() = WindowCompat.getInsetsController(window, window.decorView)

    fun enter(view: View, cb: WebChromeClient.CustomViewCallback) {
        if (customView != null) { // a session is already running: reject the duplicate
            cb.onCustomViewHidden()
            return
        }
        customView = view
        callback = cb

        container.setPadding(0, 0, 0, 0)
        view.fitsSystemWindows = false
        (view.parent as? ViewGroup)?.removeView(view)
        container.addView(
            view,
            FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT,
            ),
        )
        container.visibility = View.VISIBLE
        isActive = true

        // Orientation: phones go landscape (sensor-based, so both landscape sides work and the
        // activity is never permanently locked). Tablets/TVs keep whatever the user has.
        savedOrientation = activity.requestedOrientation
        if (activity.resources.configuration.smallestScreenWidthDp < 600) {
            activity.requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
        }

        WindowCompat.setDecorFitsSystemWindows(window, false)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            savedCutoutMode = window.attributes.layoutInDisplayCutoutMode
            window.attributes = window.attributes.apply {
                layoutInDisplayCutoutMode = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                    WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS
                } else {
                    WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
                }
            }
        }

        hideSystemBars()
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
    }

    fun exit() {
        val view = customView ?: return // idempotent: also guards re-entry from onHideCustomView
        val cb = callback
        customView = null
        callback = null

        container.removeView(view)
        container.visibility = View.GONE
        isActive = false

        window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        insetsController.show(WindowInsetsCompat.Type.systemBars())
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            window.attributes = window.attributes.apply { layoutInDisplayCutoutMode = savedCutoutMode }
        }
        activity.requestedOrientation = savedOrientation

        cb?.onCustomViewHidden()
    }

    /** Call from onWindowFocusChanged / onResume: swipes and dialogs can bring the bars back. */
    fun reapplyImmersiveIfActive() {
        if (isActive) hideSystemBars()
    }

    private fun hideSystemBars() {
        insetsController.apply {
            systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            hide(WindowInsetsCompat.Type.systemBars())
        }
    }
}
