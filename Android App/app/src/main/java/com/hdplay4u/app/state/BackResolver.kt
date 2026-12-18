package com.hdplay4u.app.state

/** Pure decision table for the Android Back button (PRD 4.5), kept separate so it is testable. */
object BackResolver {
    enum class Action { EXIT_FULLSCREEN, CLOSE_OVERLAY, NAVIGATE_BACK, EXIT_PROMPT }

    fun resolve(
        fullscreenActive: Boolean,
        overlayOpen: Boolean,
        canGoBackWithinSite: Boolean,
    ): Action = when {
        fullscreenActive -> Action.EXIT_FULLSCREEN
        overlayOpen -> Action.CLOSE_OVERLAY
        canGoBackWithinSite -> Action.NAVIGATE_BACK
        else -> Action.EXIT_PROMPT
    }
}
