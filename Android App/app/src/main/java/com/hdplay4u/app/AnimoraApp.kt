package com.hdplay4u.app

import android.content.Intent
import android.provider.Settings
import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleOut
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.systemBarsPadding
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import com.hdplay4u.app.state.AppPrefs
import com.hdplay4u.app.state.BackResolver
import com.hdplay4u.app.state.DownloadRequest
import com.hdplay4u.app.state.PageErrorKind
import com.hdplay4u.app.ui.ErrorScreen
import com.hdplay4u.app.ui.NoInternetDialogHost
import com.hdplay4u.app.ui.SettingsScreen
import com.hdplay4u.app.ui.SplashLoadingScreen
import com.hdplay4u.app.ui.theme.Accent
import com.hdplay4u.app.ui.theme.Background
import com.hdplay4u.app.util.GitHubUpdater
import com.hdplay4u.app.util.ReleaseUpdate
import com.hdplay4u.app.web.AnimoraFullscreenHost
import com.hdplay4u.app.web.AnimoraWebView
import com.hdplay4u.app.web.BrowserController
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/** Root composable: website on the bottom, native states layered above, fullscreen on top. */
@Composable
fun AnimoraApp(
    controller: BrowserController,
    prefs: AppPrefs,
    settingsOpen: Boolean,
    onSettingsOpenChange: (Boolean) -> Unit,
    onConfirmDownload: (DownloadRequest) -> Unit,
    onExit: () -> Unit,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var showExitDialog by rememberSaveable { mutableStateOf(false) }
    var availableUpdate by remember { mutableStateOf<ReleaseUpdate?>(null) }
    var isDownloadingUpdate by remember { mutableStateOf(false) }
    var updateProgress by remember { mutableFloatStateOf(0f) }
    var updateError by remember { mutableStateOf<String?>(null) }
    var upToDateNotice by remember { mutableStateOf(false) }
    val fullscreen = controller.fullscreen.isActive
    val error = controller.errorKind

    // The animated intro always gets time to play, even when the site loads instantly.
    var splashMinElapsed by rememberSaveable { mutableStateOf(false) }
    LaunchedEffect(Unit) {
        if (!splashMinElapsed) {
            delay(AppConfig.SPLASH_MIN_MILLIS)
            splashMinElapsed = true
        }
    }

    // Check GitHub Releases in the background for a newer APK.
    LaunchedEffect(Unit) {
        val found = GitHubUpdater.checkForUpdate(BuildConfig.VERSION_NAME)
        if (found != null) {
            availableUpdate = found
        }
    }

    // Back priority (PRD 4.5): fullscreen -> overlay -> in-site history -> exit prompt.
    BackHandler {
        when (BackResolver.resolve(fullscreen, settingsOpen, controller.canGoBack)) {
            BackResolver.Action.EXIT_FULLSCREEN -> controller.fullscreen.exit()
            BackResolver.Action.CLOSE_OVERLAY -> onSettingsOpenChange(false)
            BackResolver.Action.NAVIGATE_BACK -> controller.goBack()
            BackResolver.Action.EXIT_PROMPT ->
                if (AppConfig.CONFIRM_BEFORE_EXIT) showExitDialog = true else onExit()
        }
    }

    Box(Modifier.fillMaxSize().background(Background)) {
        // Website area. System-bar insets are applied only outside fullscreen.
        val insets = if (fullscreen) Modifier else Modifier.systemBarsPadding().imePadding()
        Box(Modifier.fillMaxSize().then(insets)) {
            AnimoraWebView(controller, Modifier.fillMaxSize())

            // Thin progress line at the top edge; hidden at 100% so it never covers player UI.
            val loadingDescription = stringResource(R.string.page_progress_description)
            if (controller.contentReady && error == null && controller.progress in 1..99) {
                LinearProgressIndicator(
                    progress = { controller.progress / 100f },
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(2.dp)
                        .align(Alignment.TopStart)
                        .semantics { contentDescription = loadingDescription },
                    color = Accent,
                    trackColor = androidx.compose.ui.graphics.Color.Transparent,
                )
            }

            if (error != null) {
                ErrorScreen(
                    kind = error,
                    onRetry = controller::retry,
                    onOpenInBrowser = controller::openCurrentInBrowser,
                    onOpenSettings = { onSettingsOpenChange(true) },
                    onOpenNetworkSettings = if (error == PageErrorKind.OFFLINE) {
                        { context.startActivity(Intent(Settings.ACTION_WIRELESS_SETTINGS)) }
                    } else {
                        null
                    },
                )
            }

            AnimatedVisibility(
                visible = error == null && !(controller.contentReady && splashMinElapsed),
                enter = androidx.compose.animation.EnterTransition.None,
                exit = fadeOut(tween(500)) + scaleOut(tween(500), targetScale = 1.06f),
            ) {
                SplashLoadingScreen()
            }
        }

        // Fullscreen player surface: never inset, always above the website.
        AnimoraFullscreenHost(controller, Modifier.fillMaxSize())

        NoInternetDialogHost(
            offline = !controller.isOnline,
            retryNudge = controller.retryNudge,
            onTryAgain = controller::recheckConnectivity,
            onOpenNetworkSettings = { context.startActivity(Intent(Settings.ACTION_WIRELESS_SETTINGS)) },
        )

        if (settingsOpen && !fullscreen) {
            SettingsScreen(
                externalInCustomTabs = prefs.externalInCustomTabs,
                onExternalInCustomTabsChange = prefs::updateExternalInCustomTabs,
                onClearWebsiteData = controller::clearWebsiteData,
                onCheckForUpdates = {
                    scope.launch {
                        val found = GitHubUpdater.checkForUpdate(BuildConfig.VERSION_NAME)
                        if (found != null) {
                            availableUpdate = found
                        } else {
                            upToDateNotice = true
                        }
                    }
                },
                versionName = BuildConfig.VERSION_NAME,
                onClose = { onSettingsOpenChange(false) },
                modifier = Modifier.systemBarsPadding(),
            )
        }
    }

    controller.pendingDownload?.let { request ->
        AlertDialog(
            onDismissRequest = { controller.pendingDownload = null },
            title = { Text(stringResource(R.string.download_title)) },
            text = { Text(stringResource(R.string.download_message, request.fileName, request.host)) },
            confirmButton = {
                TextButton(onClick = {
                    controller.pendingDownload = null
                    onConfirmDownload(request)
                }) { Text(stringResource(R.string.download), color = Accent) }
            },
            dismissButton = {
                TextButton(onClick = { controller.pendingDownload = null }) {
                    Text(stringResource(R.string.cancel), color = Accent)
                }
            },
        )
    }

    availableUpdate?.let { update ->
        AlertDialog(
            onDismissRequest = { if (!isDownloadingUpdate) availableUpdate = null },
            title = { Text("Update Available (${update.tagName})") },
            text = {
                Column {
                    Text(update.releaseNotes)
                    if (isDownloadingUpdate) {
                        Spacer(Modifier.height(12.dp))
                        LinearProgressIndicator(
                            progress = { updateProgress },
                            modifier = Modifier.fillMaxWidth(),
                            color = Accent,
                        )
                    }
                    updateError?.let { errMsg ->
                        Spacer(Modifier.height(8.dp))
                        Text("Download failed: $errMsg", color = Accent)
                    }
                }
            },
            confirmButton = {
                TextButton(
                    enabled = !isDownloadingUpdate,
                    onClick = {
                        isDownloadingUpdate = true
                        updateError = null
                        updateProgress = 0f
                        scope.launch {
                            val res = GitHubUpdater.downloadAndInstallApk(context, update) { p ->
                                updateProgress = p
                            }
                            isDownloadingUpdate = false
                            res.onSuccess { availableUpdate = null }
                                .onFailure { e -> updateError = e.message ?: "Unknown error" }
                        }
                    },
                ) { Text(if (isDownloadingUpdate) "Downloading…" else "Update Now", color = Accent) }
            },
            dismissButton = {
                if (!isDownloadingUpdate) {
                    TextButton(onClick = { availableUpdate = null }) {
                        Text("Later", color = Accent)
                    }
                }
            },
        )
    }

    if (upToDateNotice) {
        AlertDialog(
            onDismissRequest = { upToDateNotice = false },
            title = { Text("Up to date") },
            text = { Text("${AppConfig.APP_NAME} v${BuildConfig.VERSION_NAME} is the latest version.") },
            confirmButton = {
                TextButton(onClick = { upToDateNotice = false }) {
                    Text("OK", color = Accent)
                }
            },
        )
    }

    if (showExitDialog) {
        AlertDialog(
            onDismissRequest = { showExitDialog = false },
            title = { Text(stringResource(R.string.exit_title)) },
            text = { Text(stringResource(R.string.exit_message)) },
            confirmButton = {
                TextButton(onClick = {
                    showExitDialog = false
                    onExit()
                }) { Text(stringResource(R.string.exit), color = Accent) }
            },
            dismissButton = {
                TextButton(onClick = { showExitDialog = false }) {
                    Text(stringResource(R.string.stay), color = Accent)
                }
            },
        )
    }
}
