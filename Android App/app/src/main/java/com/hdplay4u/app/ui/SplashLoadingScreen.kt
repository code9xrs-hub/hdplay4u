package com.hdplay4u.app.ui

import android.provider.Settings
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.hdplay4u.app.R
import com.hdplay4u.app.ui.theme.Accent
import com.hdplay4u.app.ui.theme.Background
import com.hdplay4u.app.ui.theme.SurfaceHigh
import com.hdplay4u.app.ui.theme.TextMuted
import com.hdplay4u.app.ui.theme.TextPrimary
import kotlin.math.roundToInt

/**
 * YouTube-style launch screen: crisp vector logo popping smoothly on a quiet #0F0F0F surface,
 * followed by the wordmark and a minimal red progress indicator.
 */
@Composable
fun SplashLoadingScreen(modifier: Modifier = Modifier) {
    val context = LocalContext.current
    val animationsOn = remember {
        Settings.Global.getFloat(context.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f) != 0f
    }
    val description = stringResource(R.string.loading_description)
    val semanticsModifier = modifier
        .fillMaxSize()
        .semantics {
            contentDescription = description
            liveRegion = LiveRegionMode.Polite
        }
    if (animationsOn) YouTubeStyleSplash(semanticsModifier) else StaticSplash(semanticsModifier)
}

@Composable
private fun StaticSplash(modifier: Modifier) {
    Box(modifier.background(Background)) {
        Column(
            Modifier.fillMaxSize(),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.Center,
        ) {
            Image(
                painter = painterResource(R.drawable.ic_logo),
                contentDescription = null,
                contentScale = ContentScale.Fit,
                modifier = Modifier.size(width = 112.dp, height = 77.dp),
            )
            Spacer(Modifier.height(20.dp))
            Text(
                text = stringResource(R.string.app_name),
                style = MaterialTheme.typography.headlineMedium,
                fontWeight = FontWeight.SemiBold,
                color = TextPrimary,
            )
        }
    }
}

@Composable
private fun YouTubeStyleSplash(modifier: Modifier) {
    var started by remember { mutableStateOf(false) }
    var textStarted by remember { mutableStateOf(false) }

    LaunchedEffect(Unit) {
        started = true
        kotlinx.coroutines.delay(140)
        textStarted = true
    }

    val logoScale by animateFloatAsState(
        targetValue = if (started) 1f else 0.72f,
        animationSpec = spring(
            dampingRatio = Spring.DampingRatioMediumBouncy,
            stiffness = Spring.StiffnessMediumLow,
        ),
        label = "ytLogoScale",
    )

    val logoAlpha by animateFloatAsState(
        targetValue = if (started) 1f else 0f,
        animationSpec = tween(durationMillis = 280, easing = FastOutSlowInEasing),
        label = "ytLogoAlpha",
    )

    val wordmarkAlpha by animateFloatAsState(
        targetValue = if (textStarted) 1f else 0f,
        animationSpec = tween(durationMillis = 320, easing = FastOutSlowInEasing),
        label = "ytWordmarkAlpha",
    )

    val wordmarkOffsetDp by animateFloatAsState(
        targetValue = if (textStarted) 0f else 12f,
        animationSpec = tween(durationMillis = 340, easing = FastOutSlowInEasing),
        label = "ytWordmarkOffset",
    )

    val infinite = rememberInfiniteTransition(label = "ytProgress")
    val barProgress by infinite.animateFloat(
        initialValue = -0.35f,
        targetValue = 1.05f,
        animationSpec = infiniteRepeatable(
            animation = tween(durationMillis = 1050, easing = LinearEasing),
            repeatMode = RepeatMode.Restart,
        ),
        label = "ytProgressSweep",
    )

    Box(modifier.background(Background)) {
        Column(
            modifier = Modifier.fillMaxSize(),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.Center,
        ) {
            Image(
                painter = painterResource(R.drawable.ic_logo),
                contentDescription = null,
                contentScale = ContentScale.Fit,
                modifier = Modifier
                    .size(width = 120.dp, height = 82.dp)
                    .graphicsLayer {
                        scaleX = logoScale
                        scaleY = logoScale
                        alpha = logoAlpha
                    },
            )
            Spacer(Modifier.height(20.dp))
            Text(
                text = stringResource(R.string.app_name),
                color = TextPrimary,
                fontSize = 26.sp,
                fontWeight = FontWeight.SemiBold,
                modifier = Modifier
                    .offset { IntOffset(0, wordmarkOffsetDp.dp.toPx().roundToInt()) }
                    .graphicsLayer { alpha = wordmarkAlpha },
            )
            Spacer(Modifier.height(6.dp))
            Text(
                text = stringResource(R.string.splash_tagline),
                color = TextMuted,
                fontSize = 13.sp,
                fontWeight = FontWeight.Normal,
                modifier = Modifier
                    .offset { IntOffset(0, wordmarkOffsetDp.dp.toPx().roundToInt()) }
                    .graphicsLayer { alpha = wordmarkAlpha * 0.85f },
            )
            Spacer(Modifier.height(28.dp))
            Box(
                modifier = Modifier
                    .width(128.dp)
                    .height(2.dp)
                    .clip(RoundedCornerShape(1.dp))
                    .background(SurfaceHigh),
            ) {
                Box(
                    modifier = Modifier
                        .fillMaxWidth(0.38f)
                        .height(2.dp)
                        .graphicsLayer {
                            translationX = barProgress * 128.dp.toPx()
                        }
                        .background(Accent),
                )
            }
        }
    }
}
