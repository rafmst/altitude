package com.altitude.android

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.unit.*
import androidx.compose.ui.window.*
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.time.format.TextStyle
import java.time.temporal.WeekFields
import java.util.Locale

/** Anchor the calendar near its control, preferring the space above it. */
@Composable
fun DueDatePopup(
    value: LocalDate?,
    accent: Color,
    dismiss: () -> Unit,
    focusable: Boolean = false,
    select: (LocalDate?) -> Unit,
) {
    val gap = with(LocalDensity.current) { 8.dp.roundToPx() }
    val position = remember(gap) {
        object : PopupPositionProvider {
            override fun calculatePosition(anchorBounds: IntRect, windowSize: IntSize, layoutDirection: LayoutDirection, popupContentSize: IntSize): IntOffset {
                val x = (anchorBounds.left + (anchorBounds.width - popupContentSize.width) / 2)
                    .coerceIn(gap, (windowSize.width - popupContentSize.width - gap).coerceAtLeast(gap))
                val above = anchorBounds.top - popupContentSize.height - gap
                val below = anchorBounds.bottom + gap
                val bottomLimit = (windowSize.height - popupContentSize.height - gap).coerceAtLeast(gap)
                val y = if (above >= gap) above else below.coerceIn(gap, bottomLimit)
                return IntOffset(x, y)
            }
        }
    }
    val locale = Locale.getDefault()
    val firstDay = WeekFields.of(locale).firstDayOfWeek
    var month by remember { mutableStateOf((value ?: LocalDate.now()).withDayOfMonth(1)) }
    Popup(popupPositionProvider = position, onDismissRequest = dismiss, properties = PopupProperties(focusable = focusable)) {
        Surface(shape = RoundedCornerShape(12.dp), color = AppSurface, shadowElevation = 8.dp, border = BorderStroke(1.dp, Border)) {
            CompositionLocalProvider(LocalMinimumInteractiveComponentSize provides 0.dp) {
                Column(Modifier.width(300.dp).padding(10.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text(month.format(DateTimeFormatter.ofPattern("MMMM yyyy", locale)), Modifier.weight(1f), color = Ink, style = MaterialTheme.typography.labelLarge)
                        IconButton(onClick = { month = month.minusMonths(1) }, modifier = Modifier.size(32.dp)) { Icon(painterResource(R.drawable.gravity_chevron_left), "Previous month", tint = accent) }
                        IconButton(onClick = { month = month.plusMonths(1) }, modifier = Modifier.size(32.dp)) { Icon(painterResource(R.drawable.gravity_chevron_right), "Next month", tint = accent) }
                    }
                    Row {
                        repeat(7) { index ->
                            Box(Modifier.weight(1f).height(26.dp), contentAlignment = Alignment.Center) {
                                Text(firstDay.plus(index.toLong()).getDisplayName(TextStyle.NARROW, locale), color = MutedInk, style = MaterialTheme.typography.bodySmall)
                            }
                        }
                    }
                    val offset = (month.dayOfWeek.value - firstDay.value + 7) % 7
                    val weeks = (offset + month.lengthOfMonth() + 6) / 7
                    repeat(weeks) { week ->
                        Row {
                            repeat(7) { column ->
                                val day = week * 7 + column - offset + 1
                                Box(Modifier.weight(1f).height(34.dp), contentAlignment = Alignment.Center) {
                                    if (day in 1..month.lengthOfMonth()) {
                                        val date = month.withDayOfMonth(day)
                                        TextButton(onClick = { select(date) }, modifier = Modifier.fillMaxSize(),
                                            shape = RoundedCornerShape(6.dp), contentPadding = PaddingValues(0.dp),
                                            colors = ButtonDefaults.textButtonColors(contentColor = if (date == value || date == LocalDate.now()) accent else Ink,
                                                containerColor = if (date == value) accent.copy(alpha = .14f) else Color.Transparent)) {
                                            Text(day.toString(), style = MaterialTheme.typography.bodySmall)
                                        }
                                    }
                                }
                            }
                        }
                    }
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) {
                        TextButton(onClick = { select(null) }, colors = ButtonDefaults.textButtonColors(contentColor = accent)) { Text("Clear") }
                        TextButton(onClick = dismiss, colors = ButtonDefaults.textButtonColors(contentColor = accent)) { Text("Cancel") }
                    }
                }
            }
        }
    }
}
