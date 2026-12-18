package com.hdplay4u.app.ui.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable

/** Dark by default (PRD 5). The website keeps its own colors inside the WebView. */
private val AnimoraColors = darkColorScheme(
    primary = Accent,
    onPrimary = OnAccent,
    background = Background,
    onBackground = TextPrimary,
    surface = Surface,
    onSurface = TextPrimary,
    surfaceVariant = SurfaceHigh,
    onSurfaceVariant = TextMuted,
    outline = Outline,
    error = Accent,
)

@Composable
fun AnimoraTheme(content: @Composable () -> Unit) {
    MaterialTheme(colorScheme = AnimoraColors, typography = AnimoraTypography, content = content)
}
