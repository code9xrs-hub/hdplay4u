package com.hdplay4u.app.web

import android.view.ViewGroup
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.viewinterop.AndroidView

/**
 * Hosts the controller's single WebView. The factory only re-parents the existing instance; it
 * never constructs a new WebView, so recomposition cannot reload or reset the page.
 */
@Composable
fun AnimoraWebView(controller: BrowserController, modifier: Modifier = Modifier) {
    AndroidView(
        modifier = modifier,
        factory = {
            (controller.webView.parent as? ViewGroup)?.removeView(controller.webView)
            controller.webView
        },
    )
}

/** Hosts the fullscreen container above everything else (never removed from composition). */
@Composable
fun AnimoraFullscreenHost(controller: BrowserController, modifier: Modifier = Modifier) {
    AndroidView(
        modifier = modifier,
        factory = {
            (controller.fullscreen.container.parent as? ViewGroup)?.removeView(controller.fullscreen.container)
            controller.fullscreen.container
        },
    )
}
