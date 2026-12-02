package com.altitude.android

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.vector.PathParser
import androidx.compose.ui.unit.dp

/** Same 24-unit geometry and legacy aliases as the desktop ListIcon. */
@Composable
fun ListMark(color: Color, modifier: Modifier = Modifier, icon: String = "orbit") {
    val normalized = when (icon) {
        "✳" -> "asterisk"; "tiles", "petals" -> "offset"; "loop", "♡" -> "spline"
        "arcs", "spiral" -> "split"; "cross", "hourglass" -> "facets"
        "◈" -> "diamond"; "❋" -> "flower"; "◉" -> "orbit"; "✦" -> "spark"; "☀" -> "sun"; "⚑" -> "prism"
        else -> icon
    }
    Canvas(modifier.size(20.dp)) {
        scale(size.width / 24f, size.height / 24f, pivot = Offset.Zero) {
            val stroke = Stroke(1.7f, cap = StrokeCap.Round, join = StrokeJoin.Round)
            fun path(data: String) = drawPath(PathParser().parsePathString(data).toPath(), color, style = stroke)
            fun circle(x: Float, y: Float, radius: Float) = drawCircle(color, radius, Offset(x, y), style = stroke)
            fun rect(x: Float, y: Float, w: Float, h: Float, radius: Float) = drawRoundRect(color, Offset(x, y), Size(w, h), androidx.compose.ui.geometry.CornerRadius(radius), style = stroke)
            when (normalized) {
                "grid" -> listOf(7f, 17f).forEach { x -> listOf(7f, 17f).forEach { y -> circle(x, y, 3.5f) } }
                "stack" -> { rect(4f, 4f, 16f, 5f, 1.5f); rect(4f, 15f, 16f, 5f, 1.5f) }
                "diamond" -> path("M12 2L22 12L12 22L2 12ZM12 7L17 12L12 17L7 12Z")
                "flower" -> listOf(0f, 60f, 120f, 180f, 240f, 300f).forEach { angle -> rotate(angle, Offset(12f, 12f)) { drawOval(color, Offset(9.3f, 2.5f), Size(5.4f, 8f), style = stroke) } }
                "spark" -> path("M12 2c1 7 3 9 10 10-7 1-9 3-10 10-1-7-3-9-10-10 7-1 9-3 10-10Z")
                "waves" -> path("M3 7q4-4 9 0t9 0M3 12q4-4 9 0t9 0M3 17q4-4 9 0t9 0")
                "rings" -> { circle(9f, 12f, 6f); circle(15f, 12f, 6f) }
                "offset" -> { circle(12f, 6.5f, 3.5f); circle(6.5f, 16f, 3.5f); circle(17.5f, 16f, 3.5f) }
                "hexagon" -> path("m12 2 9 5v10l-9 5-9-5V7Zm0 5 4.5 2.5v5L12 17l-4.5-2.5v-5Z")
                "asterisk" -> path("M12 2v20M2 12h20M5 5l14 14M5 19L19 5")
                "spline" -> rotate(45f, Offset(12f, 12f)) { listOf(5f, 13.5f).forEach { x -> listOf(5f, 13.5f).forEach { y -> rect(x, y, 5.5f, 5.5f, .5f) } } }
                "sun" -> { circle(12f, 12f, 4f); path("M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5") }
                "prism" -> path("m12 2 9 5v10l-9 5-9-5V7Zm-9 5 9 5 9-5M12 12v10")
                "split" -> path("M20.5 14.5A9 9 0 0 1 9.5 3.5a9 9 0 1 0 11 11Z")
                "facets" -> path("M3 4.5h18L12 21Z")
                "bud" -> path("M3 17a9 9 0 0 1 18 0Z")
                "lightning" -> path("M13.5 2 4 14h7l-.5 8L20 10h-7l.5-8Z")
                "triangle" -> path("m12 3 9 16.5H3Z")
                "columns" -> listOf(3f, 10f, 17f).forEach { rect(it, 4f, 4f, 16f, .7f) }
                "leaf" -> path("m5 4 14 8-14 8 5-8Z")
                "smartphone" -> { rect(3f, 3f, 18f, 18f, 1f); rect(8f, 8f, 8f, 8f, .5f) }
                "laptop" -> rotate(45f, Offset(12f, 12f)) { path("M9 3h6v6h6v6h-6v6H9v-6H3V9h6Z") }
                "cog" -> drawCircle(color, 4f, Offset(12f, 12f))
                else -> { circle(12f, 12f, 8f); path("M12 4v16") }
            }
        }
    }
}
