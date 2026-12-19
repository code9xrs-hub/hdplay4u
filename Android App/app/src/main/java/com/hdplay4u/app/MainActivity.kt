package com.hdplay4u.app

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.os.Build
import android.os.Bundle
import android.speech.RecognizerIntent
import android.webkit.PermissionRequest
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.systemBarsPadding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import com.hdplay4u.app.state.AppPrefs
import com.hdplay4u.app.state.DownloadRequest
import com.hdplay4u.app.ui.theme.AnimoraTheme
import com.hdplay4u.app.ui.theme.Background
import com.hdplay4u.app.util.NetworkMonitor
import com.hdplay4u.app.web.BrowserController
import com.hdplay4u.app.web.DownloadHandler
import com.hdplay4u.app.web.InAppDownloadService

class MainActivity : ComponentActivity() {

    private var controller: BrowserController? = null
    private var networkMonitor: NetworkMonitor? = null
    private var settingsOpen by mutableStateOf(false)

    /** Download waiting for the legacy (Android 8-9) storage permission result. */
    private var downloadAwaitingPermission: DownloadRequest? = null

    /** WebView voice search waiting for RECORD_AUDIO runtime permission. */
    private var pendingAudioRequest: PermissionRequest? = null
    private var pendingNativeVoiceSearch = false

    private val voiceSearchLauncher =
        registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
            if (result.resultCode == RESULT_OK) {
                val matches = result.data?.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS)
                val spoken = matches?.firstOrNull()?.trim().orEmpty()
                if (spoken.isNotEmpty()) {
                    controller?.deliverVoiceResult(spoken)
                }
            }
        }

    private val storagePermission =
        registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
            val request = downloadAwaitingPermission
            downloadAwaitingPermission = null
            when {
                request == null -> Unit
                granted -> startDownload(request)
                else -> toast(R.string.download_permission_denied)
            }
        }

    private val audioPermission =
        registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
            val req = pendingAudioRequest
            pendingAudioRequest = null
            if (req != null) {
                if (granted) req.grant(req.resources) else req.deny()
            }
            if (pendingNativeVoiceSearch) {
                pendingNativeVoiceSearch = false
                if (granted) startNativeSpeechIntent() else toast(R.string.download_permission_denied)
            }
        }

    private val startupPermissions =
        registerForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) {
            try { InAppDownloadService.ensureDownloadFolderExists() } catch (_: Exception) { }
        }

    override fun onCreate(savedInstanceState: Bundle?) {
        // Must run before super.onCreate. Dismisses on first frame; no artificial hold timer.
        val systemSplash = installSplashScreen()
        // Soft hand-off from the system splash to the animated in-app splash.
        systemSplash.setOnExitAnimationListener { provider ->
            provider.view.animate().alpha(0f).setDuration(220L).withEndAction { provider.remove() }.start()
        }
        super.onCreate(savedInstanceState)

        // The app background is always dark, so bar icons are always light.
        enableEdgeToEdge(
            statusBarStyle = SystemBarStyle.dark(Color.TRANSPARENT),
            navigationBarStyle = SystemBarStyle.dark(Color.TRANSPARENT),
        )

        val problem = AppConfig.configurationProblem()
        if (problem != null) {
            // Development guard: never load a site from an unconfigured app.
            setContent { AnimoraTheme { ConfigWarning(problem) } }
            return
        }

        val prefs = AppPrefs(this)
        val browser = BrowserController(
            activity = this,
            prefs = prefs,
            savedWebState = savedInstanceState?.getBundle(BrowserController.KEY_WEB_STATE),
        )
        controller = browser
        browser.onAutoDownload = this::startDownload
        browser.onAudioPermissionRequested = this::requestAudioPermission
        browser.onVoiceSearchRequested = this::launchVoiceSearch

        networkMonitor = NetworkMonitor(this) { online -> browser.onNetworkChanged(online) }
            .also {
                browser.setInitialConnectivity(it.isOnline())
                browser.connectivityProbe = it::isOnline
            }

        requestInitialPermissions()
        handleIntent(intent)

        setContent {
            AnimoraTheme {
                AnimoraApp(
                    controller = browser,
                    prefs = prefs,
                    settingsOpen = settingsOpen,
                    onSettingsOpenChange = { settingsOpen = it },
                    onConfirmDownload = this::startDownload,
                    onExit = this::finish,
                )
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        requestInitialPermissions()
        handleIntent(intent)
    }

    private fun handleIntent(intent: Intent?) {
        if (intent?.action == ACTION_OPEN_SETTINGS) settingsOpen = true
    }

    override fun onStart() {
        super.onStart()
        networkMonitor?.register()
    }

    override fun onResume() {
        super.onResume()
        controller?.onResume()
    }

    override fun onPause() {
        controller?.onPause()
        super.onPause()
    }

    override fun onStop() {
        networkMonitor?.unregister()
        super.onStop()
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) controller?.fullscreen?.reapplyImmersiveIfActive()
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        controller?.saveState(outState)
    }

    override fun onDestroy() {
        controller?.destroy()
        controller = null
        super.onDestroy()
    }

    // ---- Permissions & Downloads ----

    private fun requestInitialPermissions() {
        val needed = mutableListOf<String>()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                needed.add(Manifest.permission.POST_NOTIFICATIONS)
            }
            if (ContextCompat.checkSelfPermission(this, Manifest.permission.READ_MEDIA_VIDEO) != PackageManager.PERMISSION_GRANTED) {
                needed.add(Manifest.permission.READ_MEDIA_VIDEO)
            }
        } else {
            if (ContextCompat.checkSelfPermission(this, Manifest.permission.READ_EXTERNAL_STORAGE) != PackageManager.PERMISSION_GRANTED) {
                needed.add(Manifest.permission.READ_EXTERNAL_STORAGE)
            }
            if (Build.VERSION.SDK_INT <= Build.VERSION_CODES.S_V2 &&
                ContextCompat.checkSelfPermission(this, Manifest.permission.WRITE_EXTERNAL_STORAGE) != PackageManager.PERMISSION_GRANTED) {
                needed.add(Manifest.permission.WRITE_EXTERNAL_STORAGE)
            }
        }
        try { InAppDownloadService.ensureDownloadFolderExists() } catch (_: Exception) { }
        if (needed.isNotEmpty()) {
            startupPermissions.launch(needed.toTypedArray())
        }
    }

    private fun launchVoiceSearch() {
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
            startNativeSpeechIntent()
        } else {
            pendingNativeVoiceSearch = true
            audioPermission.launch(Manifest.permission.RECORD_AUDIO)
        }
    }

    private fun startNativeSpeechIntent() {
        val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
            putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            putExtra(RecognizerIntent.EXTRA_PROMPT, "Speak to search...")
        }
        try {
            voiceSearchLauncher.launch(intent)
        } catch (_: Exception) {
            Toast.makeText(this, "Voice search is not available on this device", Toast.LENGTH_SHORT).show()
        }
    }

    private fun requestAudioPermission(request: PermissionRequest) {
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
            request.grant(request.resources)
        } else {
            pendingAudioRequest?.deny()
            pendingAudioRequest = request
            audioPermission.launch(Manifest.permission.RECORD_AUDIO)
        }
    }

    private fun startDownload(request: DownloadRequest) {
        val needsLegacyPermission = Build.VERSION.SDK_INT < Build.VERSION_CODES.Q &&
            ContextCompat.checkSelfPermission(this, Manifest.permission.WRITE_EXTERNAL_STORAGE) !=
            PackageManager.PERMISSION_GRANTED
        if (needsLegacyPermission) {
            downloadAwaitingPermission = request
            storagePermission.launch(Manifest.permission.WRITE_EXTERNAL_STORAGE)
            return
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            startupPermissions.launch(arrayOf(Manifest.permission.POST_NOTIFICATIONS))
        }
        when (DownloadHandler.enqueue(this, request)) {
            DownloadHandler.Result.STARTED -> toast(R.string.download_started)
            DownloadHandler.Result.FAILED -> toast(R.string.download_failed)
        }
    }

    private fun toast(resId: Int) = Toast.makeText(this, resId, Toast.LENGTH_LONG).show()

    companion object {
        const val ACTION_OPEN_SETTINGS = "com.hdplay4u.app.OPEN_SETTINGS"
    }
}

@androidx.compose.runtime.Composable
private fun ConfigWarning(problem: String) {
    Box(Modifier.fillMaxSize().background(Background).systemBarsPadding().padding(24.dp)) {
        androidx.compose.foundation.layout.Column {
            Text(stringResource(R.string.config_error_title), style = MaterialTheme.typography.titleLarge)
            Text(problem, style = MaterialTheme.typography.bodyLarge, modifier = Modifier.padding(top = 12.dp))
        }
    }
}
