package com.heyitsyajat.carbon.ui.theme

import android.app.Activity
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.SideEffect
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.view.WindowCompat

object CarbonPalette {
    // macOS graphite-inspired neutrals; the burgundy stays as the accent.
    val Canvas = Color(0xFFF5F5F7)
    val Raised = Color(0xFFFFFFFF)
    val Panel = Color(0xFFECECEF)
    val Chrome = Color(0xFFEFEFF1)
    val Sunken = Color(0xFFE9E9EC)
    val Hover = Color(0xFFE2E2E7)
    val Selected = Color(0xFFE7DDE1)

    val Ink = Color(0xFF1D1D1F)
    val InkSoft = Color(0xFF3D3D42)
    val InkMuted = Color(0xFF6E6E73)
    val InkFaint = Color(0xFF8E8E93)

    val Line = Color(0xFFD8D8DD)
    val LineStrong = Color(0xFFC5C5CB)

    val Accent = Color(0xFF7A1F33)
    val AccentHover = Color(0xFF681829)
    val AccentSoft = Color(0xFFF6E0E2)
    val Peach = Color(0xFFF4A58A)
    val PeachSoft = Color(0xFFFDEEE5)

    val Success = Color(0xFF3F6F4F)
    val Danger = Color(0xFF9A2430)
    val Warning = Color(0xFF8A5A12)

    val DarkCanvas = Color(0xFF1E1E20)
    val DarkRaised = Color(0xFF2C2C2E)
    val DarkPanel = Color(0xFF232325)
    val DarkChrome = Color(0xFF242427)
    val DarkSunken = Color(0xFF262629)
    val DarkHover = Color(0xFF2F2F32)
    val DarkSelected = Color(0xFF3A2530)

    val DarkInk = Color(0xFFF5F5F7)
    val DarkInkSoft = Color(0xFFD1D1D6)
    val DarkInkMuted = Color(0xFF98989D)
    val DarkInkFaint = Color(0xFF6E6E73)
    val DarkLine = Color(0xFF38383D)
    val DarkLineStrong = Color(0xFF4A4A50)
    val DarkAccent = Color(0xFFE9A08D)
    val DarkAccentSoft = Color(0xFF3A2530)
}

private val LightScheme = lightColorScheme(
    primary = CarbonPalette.Accent,
    onPrimary = Color(0xFFFFF5F2),
    primaryContainer = CarbonPalette.AccentSoft,
    onPrimaryContainer = CarbonPalette.Accent,
    secondary = CarbonPalette.Peach,
    onSecondary = Color(0xFF3A1420),
    secondaryContainer = CarbonPalette.PeachSoft,
    onSecondaryContainer = Color(0xFF6A3426),
    background = CarbonPalette.Canvas,
    onBackground = CarbonPalette.Ink,
    surface = CarbonPalette.Raised,
    onSurface = CarbonPalette.Ink,
    surfaceVariant = CarbonPalette.Panel,
    onSurfaceVariant = CarbonPalette.InkSoft,
    outline = CarbonPalette.LineStrong,
    outlineVariant = CarbonPalette.Line,
    error = CarbonPalette.Danger,
    onError = Color.White,
    surfaceContainer = CarbonPalette.Panel,
    surfaceContainerHigh = CarbonPalette.Chrome,
    surfaceContainerLow = CarbonPalette.Raised,
    surfaceContainerLowest = CarbonPalette.Raised,
    surfaceContainerHighest = CarbonPalette.Sunken,
)

private val DarkScheme = darkColorScheme(
    primary = CarbonPalette.DarkAccent,
    onPrimary = Color(0xFF2A1016),
    primaryContainer = CarbonPalette.DarkAccentSoft,
    onPrimaryContainer = Color(0xFFF2B6A3),
    secondary = CarbonPalette.Peach,
    onSecondary = Color(0xFF2A1016),
    secondaryContainer = Color(0xFF33201D),
    onSecondaryContainer = Color(0xFFF7B79F),
    background = CarbonPalette.DarkCanvas,
    onBackground = CarbonPalette.DarkInk,
    surface = CarbonPalette.DarkRaised,
    onSurface = CarbonPalette.DarkInk,
    surfaceVariant = CarbonPalette.DarkPanel,
    onSurfaceVariant = CarbonPalette.DarkInkSoft,
    outline = CarbonPalette.DarkLineStrong,
    outlineVariant = CarbonPalette.DarkLine,
    error = Color(0xFFF08A8A),
    onError = Color(0xFF341A1D),
    surfaceContainer = CarbonPalette.DarkPanel,
    surfaceContainerHigh = CarbonPalette.DarkChrome,
    surfaceContainerLow = CarbonPalette.DarkRaised,
    surfaceContainerLowest = CarbonPalette.DarkRaised,
    surfaceContainerHighest = CarbonPalette.DarkSunken,
)

// Continuous macOS-style corners; Material 3 buttons derive from shapes.small.
private val CarbonShapes = Shapes(
    extraSmall = RoundedCornerShape(4.dp),
    small = RoundedCornerShape(8.dp),
    medium = RoundedCornerShape(12.dp),
    large = RoundedCornerShape(16.dp),
    extraLarge = RoundedCornerShape(22.dp),
)

private val CarbonTypography = Typography(
    displayLarge = TextStyle(fontFamily = FontFamily.Serif, fontSize = 40.sp, lineHeight = 46.sp, fontWeight = FontWeight.Medium),
    headlineLarge = TextStyle(fontFamily = FontFamily.Serif, fontSize = 30.sp, lineHeight = 36.sp, fontWeight = FontWeight.Medium),
    headlineMedium = TextStyle(fontFamily = FontFamily.Serif, fontSize = 25.sp, lineHeight = 31.sp, fontWeight = FontWeight.Medium),
    headlineSmall = TextStyle(fontFamily = FontFamily.Serif, fontSize = 21.sp, lineHeight = 27.sp, fontWeight = FontWeight.Medium),
    titleLarge = TextStyle(fontFamily = FontFamily.Serif, fontSize = 20.sp, lineHeight = 26.sp, fontWeight = FontWeight.Medium),
    titleMedium = TextStyle(fontSize = 15.sp, lineHeight = 21.sp, fontWeight = FontWeight.SemiBold),
    titleSmall = TextStyle(fontSize = 13.sp, lineHeight = 18.sp, fontWeight = FontWeight.Medium),
    bodyLarge = TextStyle(fontSize = 15.sp, lineHeight = 23.sp),
    bodyMedium = TextStyle(fontSize = 13.5.sp, lineHeight = 20.sp),
    bodySmall = TextStyle(fontSize = 12.sp, lineHeight = 17.sp),
    labelLarge = TextStyle(fontSize = 13.sp, lineHeight = 18.sp, fontWeight = FontWeight.Medium),
    labelMedium = TextStyle(fontSize = 11.5.sp, lineHeight = 16.sp, fontWeight = FontWeight.Medium),
    labelSmall = TextStyle(fontSize = 10.5.sp, lineHeight = 14.sp, fontWeight = FontWeight.Medium, letterSpacing = 0.4.sp),
)

@Composable
fun CarbonTheme(
    theme: String = "system",
    content: @Composable () -> Unit,
) {
    val dark = when (theme) {
        "light" -> false
        "dark" -> true
        else -> isSystemInDarkTheme()
    }
    val view = LocalView.current
    if (!view.isInEditMode) {
        SideEffect {
            val window = (view.context as Activity).window
            WindowCompat.getInsetsController(window, view).apply {
                isAppearanceLightStatusBars = !dark
                isAppearanceLightNavigationBars = !dark
            }
        }
    }
    MaterialTheme(
        colorScheme = if (dark) DarkScheme else LightScheme,
        typography = CarbonTypography,
        shapes = CarbonShapes,
        content = content,
    )
}
