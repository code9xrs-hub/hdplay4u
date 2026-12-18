package com.hdplay4u.app.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import com.hdplay4u.app.R
import com.hdplay4u.app.state.PageErrorKind
import com.hdplay4u.app.ui.theme.Accent
import com.hdplay4u.app.ui.theme.Background
import com.hdplay4u.app.ui.theme.OnAccent

/** Full-screen recoverable error. Shows plain-language text only: no URLs, tokens or traces. */
@Composable
fun ErrorScreen(
    kind: PageErrorKind,
    onRetry: () -> Unit,
    onOpenInBrowser: () -> Unit,
    onOpenSettings: () -> Unit,
    onOpenNetworkSettings: (() -> Unit)?,
    modifier: Modifier = Modifier,
) {
    Column(
        modifier = modifier
            .fillMaxSize()
            .background(Background)
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 32.dp, vertical = 24.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
    ) {
        if (kind.isNetwork) {
            AnimatedNoInternetIcon(size = 112.dp)
            Spacer(Modifier.height(16.dp))
        }
        Column(
            modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Text(
                text = stringResource(kind.title),
                style = MaterialTheme.typography.titleLarge,
                color = MaterialTheme.colorScheme.onBackground,
                textAlign = TextAlign.Center,
            )
            Spacer(Modifier.height(12.dp))
            Text(
                text = stringResource(kind.message),
                style = MaterialTheme.typography.bodyLarge,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                textAlign = TextAlign.Center,
            )
        }
        Spacer(Modifier.height(28.dp))

        val buttonModifier = Modifier.fillMaxWidth().defaultMinSize(minHeight = 48.dp)
        Button(
            onClick = onRetry,
            modifier = buttonModifier,
            colors = ButtonDefaults.buttonColors(containerColor = Accent, contentColor = OnAccent),
        ) { Text(stringResource(R.string.retry)) }

        Spacer(Modifier.height(12.dp))
        OutlinedButton(onClick = onOpenInBrowser, modifier = buttonModifier) {
            Text(stringResource(R.string.open_in_browser))
        }
        if (onOpenNetworkSettings != null) {
            Spacer(Modifier.height(12.dp))
            OutlinedButton(onClick = onOpenNetworkSettings, modifier = buttonModifier) {
                Text(stringResource(R.string.network_settings))
            }
        }
        Spacer(Modifier.height(8.dp))
        TextButton(onClick = onOpenSettings, modifier = Modifier.defaultMinSize(minHeight = 48.dp)) {
            Text(stringResource(R.string.settings), color = Accent)
        }
    }
}
