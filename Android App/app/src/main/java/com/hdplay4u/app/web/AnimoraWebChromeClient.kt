package com.hdplay4u.app.web

import android.graphics.Bitmap
import android.view.View
import android.os.Message
import android.webkit.GeolocationPermissions
import android.webkit.PermissionRequest
import android.webkit.WebChromeClient
import android.webkit.WebView

/**
 * Fullscreen custom views, progress, and a deny-by-default permission policy.
 */
class AnimoraWebChromeClient(private val controller: BrowserController) : WebChromeClient() {

    override fun onShowCustomView(view: View, callback: CustomViewCallback) {
        controller.fullscreen.enter(view, callback)
    }

    @Suppress("OVERRIDE_DEPRECATION") // legacy overload some engines still call
    override fun onShowCustomView(view: View, requestedOrientation: Int, callback: CustomViewCallback) {
        controller.fullscreen.enter(view, callback)
    }

    override fun onHideCustomView() {
        controller.fullscreen.exit()
    }

    /** Pop-up windows are never created (ads); same-tab navigation is unaffected. */
    override fun onCreateWindow(
        view: WebView,
        isDialog: Boolean,
        isUserGesture: Boolean,
        resultMsg: Message,
    ): Boolean = false

    override fun onProgressChanged(view: WebView, newProgress: Int) {
        controller.onProgress(newProgress)
    }

    /** A transparent poster avoids the default grey placeholder some WebView versions draw. */
    override fun getDefaultVideoPoster(): Bitmap =
        Bitmap.createBitmap(1, 1, Bitmap.Config.ARGB_8888)

    /**
     * Camera, microphone and everything else are denied. The one exception is protected-media
     * (DRM/EME) licensing, which carries no user data, and only for trusted first-party origins.
     */
    override fun onPermissionRequest(request: PermissionRequest) {
        val trustedOrigin = AppUrlPolicy.isTrustedHost(request.origin?.host)
        if (!trustedOrigin) {
            request.deny()
            return
        }
        val wantsAudio = request.resources.contains(PermissionRequest.RESOURCE_AUDIO_CAPTURE)
        if (wantsAudio) {
            controller.requestAudioCapturePermission(request)
            return
        }
        val allowed = request.resources.filter { it == PermissionRequest.RESOURCE_PROTECTED_MEDIA_ID }
        if (allowed.isNotEmpty()) {
            request.grant(allowed.toTypedArray())
        } else {
            request.deny()
        }
    }

    /** Geolocation is never granted automatically (and the feature is not used by this app). */
    override fun onGeolocationPermissionsShowPrompt(
        origin: String,
        callback: GeolocationPermissions.Callback,
    ) {
        callback.invoke(origin, false, false)
    }
}
