package com.altitude.android

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.unit.dp

/** Parent and child boxes, matching the hierarchy indicator used on the web. */
@Composable
fun SubtaskMark() {
    Canvas(Modifier.size(16.dp)) {
        val unit = size.width / 16f
        val stroke = Stroke(1.5f * unit)
        drawRoundRect(MutedInk, Offset(2f * unit, 2f * unit), Size(12f * unit, 4f * unit), CornerRadius(unit), style = stroke)
        drawLine(MutedInk, Offset(4f * unit, 6f * unit), Offset(4f * unit, 12f * unit), stroke.width)
        drawLine(MutedInk, Offset(4f * unit, 12f * unit), Offset(8f * unit, 12f * unit), stroke.width)
        drawRoundRect(MutedInk, Offset(8f * unit, 10f * unit), Size(6f * unit, 4f * unit), CornerRadius(unit), style = stroke)
    }
}
