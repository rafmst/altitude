package com.altitude.android

import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

enum class AppTheme(val title: String, val description: String) {
    LIGHT("Light", "Light surfaces throughout the app"),
    DARK("Dark", "Dark surfaces throughout the app"),
}

private val lightScheme = lightColorScheme(
    primary = Color(0xFF343434), onPrimary = Color.White,
    secondary = Color(0xFF7352BC),
    background = Color.White, surface = Color.White,
    surfaceVariant = Color(0xFFF6F6F5), surfaceContainer = Color(0xFFF6F6F5),
    onSurface = Color(0xFF343434), onSurfaceVariant = Color(0xFF666665),
    outline = Color(0xFF878786), outlineVariant = Color(0xFFE3E3E1),
)
private val darkScheme = darkColorScheme(
    primary = Color(0xFFE3E3E3), onPrimary = Color(0xFF252525),
    secondary = Color(0xFFBAA4F2),
    background = Color(0xFF252525), surface = Color(0xFF252525),
    surfaceVariant = Color(0xFF313131), surfaceContainer = Color(0xFF1C1C1C),
    onSurface = Color(0xFFE3E3E3), onSurfaceVariant = Color(0xFFB8B8B8),
    outline = Color(0xFF969696), outlineVariant = Color(0xFF3B3B3B),
)

val Ink: Color @Composable get() = MaterialTheme.colorScheme.onSurface
val SecondaryInk: Color @Composable get() = MaterialTheme.colorScheme.onSurfaceVariant
val MutedInk: Color @Composable get() = MaterialTheme.colorScheme.outline
val Border: Color @Composable get() = MaterialTheme.colorScheme.outlineVariant
val Sidebar: Color @Composable get() = MaterialTheme.colorScheme.surfaceContainer
val AppSurface: Color @Composable get() = MaterialTheme.colorScheme.surface
val IsDarkPalette: Boolean @Composable get() = AppSurface == darkScheme.surface
val Accent = Color(0xFF9271DF)
val DoneInk: Color @Composable get() = if (IsDarkPalette) Color(0xFF80DCD0) else Color(0xFF087D75)
val ProgressInk: Color @Composable get() = if (IsDarkPalette) Color(0xFFDDB586) else Color(0xFFA75A22)

fun listColor(value: String): Color = runCatching { Color(android.graphics.Color.parseColor(value)) }.getOrDefault(Accent)

@Composable
fun AltitudeTheme(theme: AppTheme, content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = if (theme == AppTheme.DARK) darkScheme else lightScheme,
        shapes = Shapes(extraSmall = RoundedCornerShape(6.dp), small = RoundedCornerShape(6.dp), medium = RoundedCornerShape(8.dp), large = RoundedCornerShape(12.dp), extraLarge = RoundedCornerShape(6.dp)),
        typography = Typography(
            headlineLarge = TextStyle(fontSize = 28.sp, lineHeight = 35.sp, fontWeight = FontWeight.SemiBold),
            headlineMedium = TextStyle(fontSize = 23.sp, lineHeight = 30.sp, fontWeight = FontWeight.SemiBold),
            titleLarge = TextStyle(fontSize = 19.sp, lineHeight = 26.sp, fontWeight = FontWeight.SemiBold),
            titleMedium = TextStyle(fontSize = 15.sp, lineHeight = 21.sp, fontWeight = FontWeight.Medium),
            bodyLarge = TextStyle(fontSize = 15.sp, lineHeight = 22.sp),
            bodyMedium = TextStyle(fontSize = 14.sp, lineHeight = 20.sp),
            bodySmall = TextStyle(fontSize = 12.sp, lineHeight = 17.sp),
            labelLarge = TextStyle(fontSize = 14.sp, lineHeight = 20.sp, fontWeight = FontWeight.Medium),
            labelMedium = TextStyle(fontSize = 12.sp, lineHeight = 16.sp, fontWeight = FontWeight.Medium),
        ),
        content = content,
    )
}
