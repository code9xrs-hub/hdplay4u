package com.hdplay4u.app.ui

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.Crossfade
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.AnimationVector1D
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.MutableTransitionState
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.scaleIn
import androidx.compose.animation.slideInVertically
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.geometry.lerp
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import com.hdplay4u.app.R
import com.hdplay4u.app.ui.theme.Accent
import com.hdplay4u.app.ui.theme.Danger
import com.hdplay4u.app.ui.theme.OnAccent
import com.hdplay4u.app.ui.theme.Outline
import com.hdplay4u.app.ui.theme.Success
import com.hdplay4u.app.ui.theme.TextMuted
import com.hdplay4u.app.ui.theme.TextPrimary
import com.hdplay4u.app.ui.theme.Surface as SurfaceColor
import kotlinx.coroutines.delay
import kotlin.math.abs
import kotlin.math.min

/**
 * Animated "no connection" icon: a Wi-Fi symbol whose signal arcs search upwards in a loop,
 * a red slash that draws itself across it, a gentle float, pulsing alert ripples, and a shake
 * (once on entrance, and again whenever [shakeTrigger] changes).
 */
@Composable
fun AnimatedNoInternetIcon(
    modifier: Modifier = Modifier,
    size: Dp = 120.dp,
    shakeTrigger: Int = 0,
) {
    val slash = remember { Animatable(0f) }
    val shake = remember { Animatable(0f) }
    LaunchedEffect(Unit) {
        slash.animateTo(1f, tween(650, delayMillis = 350, easing = FastOutSlowInEasing))
        shake.wobble()
    }
    LaunchedEffect(shakeTrigger) {
        if (shakeTrigger > 0) shake.wobble()
    }

    val infinite = rememberInfiniteTransition(label = "noInternet")
    val wave by infinite.animateFloat(
        0f, 1f, infiniteRepeatable(tween(2000, easing = LinearEasing)), label = "wave",
    )
    val halo by infinite.animateFloat(
        0f, 1f, infiniteRepeatable(tween(2200, easing = LinearEasing)), label = "halo",
    )
    val bob by infinite.animateFloat(
        -1f, 1f, infiniteRepeatable(tween(2200, easing = FastOutSlowInEasing), RepeatMode.Reverse), label = "bob",
    )

    Canvas(modifier.size(size)) {
        val w = this.size.width
        val h = this.size.height
        val c = Offset(w / 2f, h / 2f)

        // Alert ripples + soft disc.
        for (k in 0..1) {
            val p = (halo + k * 0.5f) % 1f
            drawCircle(
                color = Danger.copy(alpha = (1f - p) * 0.35f),
                radius = w * (0.30f + 0.20f * p),
                center = c,
                style = Stroke(width = 2.dp.toPx()),
            )
        }
        drawCircle(Danger.copy(alpha = 0.12f), radius = w * 0.31f, center = c)

        translate(top = bob * h * 0.015f) {
            rotate(degrees = shake.value, pivot = c) {
                val dot = Offset(c.x, c.y + h * 0.17f)
                val stroke = Stroke(width = w * 0.065f, cap = StrokeCap.Round)

                // Signal arcs lighting up one after another, with a short rest at the end.
                val phase = wave * 4f
                val radii = floatArrayOf(w * 0.13f, w * 0.23f, w * 0.33f)
                for (i in radii.indices) {
                    val d = abs(phase - (i + 0.5f))
                    val a = 0.30f + 0.70f * (1f - min(d, 1f))
                    drawArc(
                        color = TextPrimary.copy(alpha = a),
                        startAngle = 225f,
                        sweepAngle = 90f,
                        useCenter = false,
                        topLeft = Offset(dot.x - radii[i], dot.y - radii[i]),
                        size = Size(radii[i] * 2f, radii[i] * 2f),
                        style = stroke,
                    )
                }
                drawCircle(TextPrimary, radius = w * 0.045f, center = dot)

                // The slash: dark underlay for contrast, then the red stroke, drawn progressively.
                val from = Offset(c.x - w * 0.27f, c.y - h * 0.28f)
                val to = Offset(c.x + w * 0.27f, c.y + h * 0.27f)
                val end = lerp(from, to, slash.value)
                if (slash.value > 0f) {
                    drawLine(Color(0xFF141519), from, end, strokeWidth = w * 0.125f, cap = StrokeCap.Round)
                    drawLine(Danger, from, end, strokeWidth = w * 0.065f, cap = StrokeCap.Round)
                }
            }
        }
    }
}

private suspend fun Animatable<Float, AnimationVector1D>.wobble() {
    for (a in floatArrayOf(9f, -9f, 6f, -6f, 3f, 0f)) animateTo(a, tween(70))
}

/** Green ring + tick that draw themselves; shown when the connection comes back. */
@Composable
fun AnimatedOnlineCheck(modifier: Modifier = Modifier, size: Dp = 120.dp) {
    val progress = remember { Animatable(0f) }
    LaunchedEffect(Unit) { progress.animateTo(1f, tween(750, easing = FastOutSlowInEasing)) }
    Canvas(modifier.size(size)) {
        val w = this.size.width
        val h = this.size.height
        val p = progress.value
        val ringP = (p / 0.6f).coerceIn(0f, 1f)
        drawCircle(Success.copy(alpha = 0.12f * ringP), radius = w * 0.40f, center = Offset(w / 2f, h / 2f))
        drawArc(
            color = Success,
            startAngle = -90f,
            sweepAngle = 360f * ringP,
            useCenter = false,
            topLeft = Offset(w * 0.1f, h * 0.1f),
            size = Size(w * 0.8f, h * 0.8f),
            style = Stroke(width = w * 0.055f, cap = StrokeCap.Round),
        )
        val t = ((p - 0.5f) / 0.5f).coerceIn(0f, 1f)
        val a = Offset(w * 0.30f, h * 0.52f)
        val b = Offset(w * 0.44f, h * 0.66f)
        val c = Offset(w * 0.72f, h * 0.36f)
        val t1 = (t / 0.4f).coerceIn(0f, 1f)
        val t2 = ((t - 0.4f) / 0.6f).coerceIn(0f, 1f)
        if (t1 > 0f) drawLine(Success, a, lerp(a, b, t1), strokeWidth = w * 0.07f, cap = StrokeCap.Round)
        if (t2 > 0f) drawLine(Success, b, lerp(b, c, t2), strokeWidth = w * 0.07f, cap = StrokeCap.Round)
    }
}

/**
 * Popup shown whenever the device has no connection. Appears after a short grace period (so brief
 * network flaps don't flash it), cannot be dismissed, and turns into a "back online" tick before
 * closing by itself once the connection returns.
 */
@Composable
fun NoInternetDialogHost(
    offline: Boolean,
    retryNudge: Int,
    onTryAgain: () -> Unit,
    onOpenNetworkSettings: () -> Unit,
) {
    var visible by rememberSaveable { mutableStateOf(false) }
    var restored by remember { mutableStateOf(false) }

    LaunchedEffect(offline) {
        if (offline) {
            restored = false
            if (!visible) {
                delay(700) // grace period; cancelled automatically if the connection returns
                visible = true
            }
        } else {
            if (visible) {
                restored = true
                delay(1600)
                visible = false
                restored = false
            }
        }
    }

    if (!visible) return

    Dialog(
        onDismissRequest = { /* not dismissible: it closes itself when the connection returns */ },
        properties = DialogProperties(
            dismissOnBackPress = false,
            dismissOnClickOutside = false,
            usePlatformDefaultWidth = false,
        ),
    ) {
        val enter = remember { MutableTransitionState(false).apply { targetState = true } }
        AnimatedVisibility(
            visibleState = enter,
            enter = fadeIn(tween(220)) +
                scaleIn(
                    initialScale = 0.82f,
                    animationSpec = spring(Spring.DampingRatioMediumBouncy, Spring.StiffnessMediumLow),
                ) +
                slideInVertically(tween(320, easing = FastOutSlowInEasing)) { it / 10 },
        ) {
            val shape = RoundedCornerShape(28.dp)
            Column(
                modifier = Modifier
                    .padding(horizontal = 24.dp)
                    .widthIn(max = 380.dp)
                    .clip(shape)
                    .background(SurfaceColor)
                    .border(1.dp, Outline, shape)
                    .padding(horizontal = 24.dp, vertical = 28.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                Crossfade(targetState = restored, animationSpec = tween(300), label = "iconSwap") { isRestored ->
                    if (isRestored) {
                        AnimatedOnlineCheck(size = 120.dp)
                    } else {
                        AnimatedNoInternetIcon(size = 120.dp, shakeTrigger = retryNudge)
                    }
                }
                Spacer(Modifier.height(16.dp))
                Column(
                    modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
                    horizontalAlignment = Alignment.CenterHorizontally,
                ) {
                    Text(
                        text = stringResource(if (restored) R.string.back_online_title else R.string.no_internet_title),
                        style = MaterialTheme.typography.titleLarge,
                        color = TextPrimary,
                        textAlign = TextAlign.Center,
                    )
                    Spacer(Modifier.height(8.dp))
                    Text(
                        text = stringResource(if (restored) R.string.back_online_message else R.string.no_internet_message),
                        style = MaterialTheme.typography.bodyMedium,
                        color = TextMuted,
                        textAlign = TextAlign.Center,
                    )
                }
                if (!restored) {
                    Spacer(Modifier.height(24.dp))
                    val buttonModifier = Modifier.fillMaxWidth().defaultMinSize(minHeight = 48.dp)
                    Button(
                        onClick = onTryAgain,
                        modifier = buttonModifier,
                        colors = ButtonDefaults.buttonColors(containerColor = Accent, contentColor = OnAccent),
                    ) { Text(stringResource(R.string.try_again)) }
                    Spacer(Modifier.height(10.dp))
                    OutlinedButton(onClick = onOpenNetworkSettings, modifier = buttonModifier) {
                        Text(stringResource(R.string.network_settings))
                    }
                }
            }
        }
    }
}
