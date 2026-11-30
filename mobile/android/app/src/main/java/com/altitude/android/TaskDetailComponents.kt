package com.altitude.android

import androidx.annotation.DrawableRes
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import java.text.Normalizer
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle
import java.util.Locale

internal fun taskReference(task: Task, lists: List<NamedItem>): String {
    // Match the web app's creation-order allocation, including collisions between list initials.
    val used = mutableSetOf<String>()
    for (list in lists.sortedBy(NamedItem::id)) {
        val letters = Normalizer.normalize(list.name, Normalizer.Form.NFKD)
            .replace(Regex("\\p{M}"), "").uppercase(Locale.ROOT).codePoints().toArray()
            .filter { Character.isLetter(it) }.map { String(Character.toChars(it)) }
        val initial = letters.firstOrNull() ?: "L"
        val prefix = if (initial !in used) initial else {
            letters.drop(1).map { initial + it }.firstOrNull { it !in used }
                ?: (65..Character.MAX_CODE_POINT).asSequence().filter { Character.isUpperCase(it) }
                    .map { initial + String(Character.toChars(it)) }.firstOrNull { it !in used }
        } ?: continue
        if (list.id == task.listId) return "$prefix-${task.id}"
        used.add(prefix)
    }
    return task.id.toString()
}

@Composable
internal fun TaskDetailField(
    value: String,
    onChange: (String) -> Unit,
    label: String,
    placeholder: String,
    modifier: Modifier,
    enabled: Boolean,
    style: TextStyle,
    singleLine: Boolean = false,
) {
    BasicTextField(
        value = value,
        onValueChange = onChange,
        modifier = modifier.semantics { contentDescription = label },
        enabled = enabled,
        singleLine = singleLine,
        keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences),
        textStyle = style.copy(color = Ink),
        cursorBrush = SolidColor(Ink),
        decorationBox = { field ->
            Box {
                if (value.isEmpty()) Text(placeholder, color = MutedInk, style = style)
                field()
            }
        },
    )
}

@Composable
internal fun TaskPropertyLabel(@DrawableRes icon: Int, label: String) {
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        Icon(painterResource(icon), null, Modifier.size(16.dp), tint = SecondaryInk)
        Text(label, color = SecondaryInk, style = MaterialTheme.typography.bodySmall)
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun TaskProperties(
    status: String,
    priority: String,
    due: LocalDate?,
    enabled: Boolean,
    onStatus: (String) -> Unit,
    onPriority: (String) -> Unit,
    onDue: (LocalDate?) -> Unit,
) {
    var statusOpen by remember { mutableStateOf(false) }
    var priorityOpen by remember { mutableStateOf(false) }
    var dateOpen by remember { mutableStateOf(false) }
    val dateLabel = due?.format(DateTimeFormatter.ofLocalizedDate(FormatStyle.MEDIUM))
    Surface(Modifier.fillMaxWidth().padding(bottom = 18.dp), color = AppSurface, shape = RoundedCornerShape(7.dp)) {
        FlowRow(Modifier.padding(horizontal = 12.dp, vertical = 6.dp), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
            Box(Modifier.widthIn(min = 86.dp).weight(1f)) {
                TaskProperty(R.drawable.task_status, "Status", status, enabled, { statusOpen = true }) { StatusBadge(status) }
                DropdownMenu(statusOpen, { statusOpen = false }, containerColor = AppSurface) {
                    listOf("Backlog", "In progress", "Done").forEach { option ->
                        DropdownMenuItem(
                            text = { StatusBadge(option) },
                            onClick = { statusOpen = false; onStatus(option) },
                        )
                    }
                }
            }
            Box(Modifier.widthIn(min = 86.dp).weight(1f)) {
                TaskProperty(R.drawable.gravity_flag, "Priority", priority, enabled, { priorityOpen = true }) {
                    PriorityLabel(priority, noneLabel = "—")
                }
                DropdownMenu(priorityOpen, { priorityOpen = false }, containerColor = AppSurface) {
                    listOf("None", "Low", "Medium", "High").forEach { option ->
                        DropdownMenuItem(
                            text = { PriorityLabel(option) },
                            onClick = { priorityOpen = false; onPriority(option) },
                        )
                    }
                }
            }
            Box(Modifier.widthIn(min = 86.dp).weight(1f)) {
                TaskProperty(R.drawable.task_calendar, "Due date", dateLabel ?: "None", enabled, { dateOpen = true }) {
                    if (dateLabel == null) Icon(painterResource(R.drawable.task_calendar), null, Modifier.size(16.dp), tint = MutedInk)
                    else Text(dateLabel, style = MaterialTheme.typography.bodySmall, maxLines = 2, overflow = TextOverflow.Ellipsis)
                }
                if (dateOpen) DueDatePopup(due, Ink, dismiss = { dateOpen = false }, focusable = true) {
                    onDue(it)
                    dateOpen = false
                }
            }
        }
    }
}

@Composable
private fun TaskProperty(
    @DrawableRes icon: Int,
    label: String,
    value: String,
    enabled: Boolean,
    onClick: () -> Unit,
    content: @Composable () -> Unit,
) {
    Column(
        Modifier.fillMaxWidth().heightIn(min = 60.dp).clickable(enabled = enabled, role = Role.Button, onClick = onClick)
            .semantics { contentDescription = "$label, $value" }.padding(4.dp),
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        TaskPropertyLabel(icon, label)
        Box(Modifier.heightIn(min = 24.dp), contentAlignment = Alignment.CenterStart) { content() }
    }
}
