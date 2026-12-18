package com.hdplay4u.app

import com.hdplay4u.app.state.BackResolver
import com.hdplay4u.app.state.BackResolver.Action
import org.junit.Assert.assertEquals
import org.junit.Test

class BackResolverTest {
    @Test fun fullscreenWinsOverEverything() {
        assertEquals(Action.EXIT_FULLSCREEN, BackResolver.resolve(true, true, true))
        assertEquals(Action.EXIT_FULLSCREEN, BackResolver.resolve(true, false, false))
    }

    @Test fun overlayBeforeWebHistory() {
        assertEquals(Action.CLOSE_OVERLAY, BackResolver.resolve(false, true, true))
        assertEquals(Action.CLOSE_OVERLAY, BackResolver.resolve(false, true, false))
    }

    @Test fun webHistoryBeforeExit() {
        assertEquals(Action.NAVIGATE_BACK, BackResolver.resolve(false, false, true))
    }

    @Test fun startPageAsksBeforeExit() {
        assertEquals(Action.EXIT_PROMPT, BackResolver.resolve(false, false, false))
    }
}
