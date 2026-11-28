package com.altitude.android

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.PopupProperties

@Composable
private fun priorityColor(priority: String): Color = when (priority) {
    "High" -> if (IsDarkPalette) Color(0xFFFF939B) else Color(0xFFDC454F)
    "Medium" -> if (IsDarkPalette) Color(0xFFE2B85E) else Color(0xFFBD8A18)
    "Low" -> if (IsDarkPalette) Color(0xFF91C7F4) else Color(0xFF438AC9)
    else -> MutedInk
}

@Composable
fun PriorityLabel(priority: String, noneLabel: String = "None") {
    val color = priorityColor(priority)
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(5.dp)) {
        Icon(painterResource(R.drawable.gravity_flag), null, Modifier.size(14.dp), tint = color)
        Text(if (priority == "None") noneLabel else priority, color = color, style = MaterialTheme.typography.bodySmall, maxLines = 1)
    }
}

@Composable
fun PriorityControl(priority: String, enabled: Boolean, compact: Boolean = false, onSelect: (String) -> Unit) {
    var expanded by remember { mutableStateOf(false) }
    Box {
        OutlinedButton(onClick = { expanded = true }, enabled = enabled,
            shape = RoundedCornerShape(6.dp),
            modifier = if (compact) Modifier.height(32.dp) else Modifier.fillMaxWidth(),
            contentPadding = PaddingValues(horizontal = 10.dp, vertical = 0.dp)) {
            PriorityLabel(priority, if (compact) "Priority" else "None")
        }
        DropdownMenu(expanded, { expanded = false }, containerColor = AppSurface,
            properties = PopupProperties(focusable = false)) {
            listOf("None", "Low", "Medium", "High").forEach { value ->
                DropdownMenuItem(text = { PriorityLabel(value) }, onClick = { expanded = false; onSelect(value) })
            }
        }
    }
}
