package com.altitude.android

import android.view.WindowManager
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Check
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.compose.ui.window.DialogWindowProvider

private val listIcons = listOf(
    "orbit" to "Orbit",
    "grid" to "Four circles",
    "stack" to "Stack",
    "diamond" to "Diamond",
    "flower" to "Flower",
    "spark" to "Spark",
    "waves" to "Waves",
    "rings" to "Rings",
    "offset" to "Three circles",
    "hexagon" to "Hexagon",
    "asterisk" to "Asterisk",
    "spline" to "Four squares diamond",
    "sun" to "Sunburst",
    "prism" to "Prism",
    "split" to "Crescent moon",
    "facets" to "Inverted triangle",
    "bud" to "Semicircle",
    "lightning" to "Lightning",
    "triangle" to "Triangle",
    "columns" to "Three vertical rectangles",
    "leaf" to "Chevron",
    "smartphone" to "Nested squares",
    "laptop" to "X",
    "cog" to "Bullet point",
)

private val listColors = listOf(
    "Violet" to "#9271df",
    "Lime" to "#9cbd45",
    "Blue" to "#659bd3",
    "Coral" to "#de7882",
    "Pink" to "#cb61b0",
    "Gold" to "#d4ad48",
    "Orange" to "#e5a15f",
    "Teal" to "#69a68d",
    "Cyan" to "#59afbc",
    "Slate" to "#8593a6",
)

private val whitespace = Regex("[\\p{Zs}\\t-\\r\\u2028\\u2029\\uFEFF]+")
private val invalidNameCharacters = Regex("[^\\p{L}\\p{N}-]")
private val repeatedDashes = Regex("-+")

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun NewListDialog(model: WorkspaceViewModel, close: () -> Unit) {
    var icon by rememberSaveable { mutableStateOf(listIcons.random().first) }
    var color by rememberSaveable { mutableStateOf(listColors.random().second) }
    val accent = listColor(color)
    val enabled = !model.busy
    val controlShape = RoundedCornerShape(6.dp)
    val labelStyle = MaterialTheme.typography.bodySmall.copy(fontSize = 13.sp)

    CreateItemDialog(
        title = "New list",
        description = "Give your list a name and a little personality.",
        placeholder = "e.g. next-steps",
        actionLabel = "Create list",
        enabled = enabled,
        error = model.error,
        close = close,
        formatName = { name ->
            name.lowercase()
                .replace(whitespace, "-")
                .replace(invalidNameCharacters, "")
                .replace(repeatedDashes, "-")
                .trim('-')
        },
        onCreate = { model.createList(it, icon, color, close) },
    ) {
        Spacer(Modifier.height(18.dp))
        Text("Icon", style = labelStyle, color = SecondaryInk)
        Spacer(Modifier.height(9.dp))
        BoxWithConstraints(Modifier.fillMaxWidth()) {
            val columns = ((maxWidth.value + 5) / 41).toInt().coerceIn(1, 8)
            Column(
                Modifier.fillMaxWidth().selectableGroup(),
                verticalArrangement = Arrangement.spacedBy(5.dp),
            ) {
                listIcons.chunked(columns).forEach { icons ->
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                        icons.forEach { (id, label) ->
                            val selected = icon == id
                            Box(
                                Modifier.weight(1f).height(40.dp)
                                    .clip(controlShape)
                                    .background(if (selected) accent.copy(alpha = .11f) else Color.White)
                                    .border(1.dp, if (selected) accent.copy(alpha = .5f) else Border, controlShape)
                                    .selectable(selected, enabled = enabled, role = Role.RadioButton) { icon = id }
                                    .semantics { contentDescription = label },
                                contentAlignment = Alignment.Center,
                            ) {
                                ListMark(accent, Modifier.size(21.dp), id)
                            }
                        }
                        repeat(columns - icons.size) { Spacer(Modifier.weight(1f)) }
                    }
                }
            }
        }

        CreationColorPicker(color, enabled) { color = it }
    }
}

@Composable
fun NewWorkspaceDialog(model: WorkspaceViewModel, close: () -> Unit) {
    var color by rememberSaveable { mutableStateOf("#9271df") }
    CreateItemDialog(
        title = "New workspace",
        description = "Give your workspace a name.",
        placeholder = "e.g. Personal",
        actionLabel = "Create workspace",
        enabled = !model.busy,
        error = model.error,
        close = close,
        formatName = { it.trim() },
        onCreate = { model.createWorkspace(it, color, close) },
    ) {
        CreationColorPicker(color, !model.busy) { color = it }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun CreationColorPicker(color: String, enabled: Boolean, onSelect: (String) -> Unit) {
    val labelStyle = MaterialTheme.typography.bodySmall.copy(fontSize = 13.sp)
    Spacer(Modifier.height(16.dp))
    Text("Color", style = labelStyle, color = SecondaryInk)
    Spacer(Modifier.height(5.dp))
    FlowRow(Modifier.fillMaxWidth().selectableGroup()) {
        listColors.forEach { (label, hex) ->
            val selected = color == hex
            Box(
                Modifier.size(width = 33.dp, height = 40.dp)
                    .clip(CircleShape)
                    .selectable(selected, enabled = enabled, role = Role.RadioButton) { onSelect(hex) }
                    .semantics { contentDescription = label },
                contentAlignment = Alignment.Center,
            ) {
                if (selected) Box(Modifier.size(32.dp).border(2.dp, Border, CircleShape))
                Box(
                    Modifier.size(24.dp).background(listColor(hex), CircleShape),
                    contentAlignment = Alignment.Center,
                ) {
                    if (selected) Icon(Icons.Default.Check, null, Modifier.size(14.dp), tint = Color.White)
                }
            }
        }
    }
}

@Composable
private fun CreateItemDialog(
    title: String,
    description: String,
    placeholder: String,
    actionLabel: String,
    enabled: Boolean,
    error: String?,
    close: () -> Unit,
    formatName: (String) -> String,
    onCreate: (String) -> Unit,
    appearance: @Composable () -> Unit = {},
) {
    var name by rememberSaveable { mutableStateOf("") }
    var nameFocused by remember { mutableStateOf(false) }
    val formattedName = formatName(name)
    val controlShape = RoundedCornerShape(6.dp)
    val labelStyle = MaterialTheme.typography.bodySmall.copy(fontSize = 13.sp)

    Dialog(
        onDismissRequest = { if (enabled) close() },
        properties = DialogProperties(usePlatformDefaultWidth = false),
    ) {
        val nameFocus = remember { FocusRequester() }
        LaunchedEffect(Unit) { nameFocus.requestFocus() }
        val view = LocalView.current
        SideEffect {
            (view.parent as? DialogWindowProvider)?.window?.apply {
                setDimAmount(.15f)
                setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE)
            }
        }
        Box(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 16.dp), contentAlignment = Alignment.Center) {
            Surface(
                Modifier.widthIn(max = 400.dp).fillMaxWidth(),
                shape = RoundedCornerShape(12.dp),
                color = Color.White,
                border = BorderStroke(1.dp, Border),
                shadowElevation = 12.dp,
            ) {
                Column(Modifier.verticalScroll(rememberScrollState()).padding(20.dp)) {
                    Text(
                        title,
                        Modifier.semantics { heading() },
                        fontSize = 16.sp,
                        fontWeight = FontWeight.Medium,
                    )
                    Spacer(Modifier.height(8.dp))
                    Text(description, style = labelStyle, color = SecondaryInk)

                    Spacer(Modifier.height(14.dp))
                    Text("Name", style = labelStyle, color = SecondaryInk)
                    Spacer(Modifier.height(6.dp))
                    BasicTextField(
                        value = name,
                        onValueChange = { name = it.take(120) },
                        modifier = Modifier.fillMaxWidth()
                            .focusRequester(nameFocus)
                            .onFocusChanged { nameFocused = it.isFocused }
                            .semantics { contentDescription = "Name" },
                        textStyle = MaterialTheme.typography.bodyMedium.copy(color = Ink),
                        cursorBrush = SolidColor(Ink),
                        keyboardOptions = KeyboardOptions(
                            capitalization = KeyboardCapitalization.None,
                            autoCorrectEnabled = false,
                        ),
                        singleLine = true,
                        enabled = enabled,
                        decorationBox = { field ->
                            Box(
                                Modifier.fillMaxWidth().heightIn(min = 40.dp)
                                    .border(1.dp, if (nameFocused) SecondaryInk else Border, controlShape)
                                    .padding(horizontal = 8.dp, vertical = 8.dp),
                                contentAlignment = Alignment.CenterStart,
                            ) {
                                if (name.isEmpty()) Text(placeholder, style = MaterialTheme.typography.bodyMedium, color = MutedInk)
                                field()
                            }
                        },
                    )

                    appearance()
                    error?.let {
                        Spacer(Modifier.height(8.dp))
                        Text(it, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall)
                    }

                    Spacer(Modifier.height(18.dp))
                    OutlinedButton(
                        onClick = { onCreate(formattedName) },
                        enabled = enabled && formattedName.isNotEmpty(),
                        modifier = Modifier.fillMaxWidth().heightIn(min = 44.dp),
                        shape = controlShape,
                        colors = ButtonDefaults.outlinedButtonColors(
                            containerColor = Sidebar,
                            contentColor = SecondaryInk,
                            disabledContainerColor = Sidebar.copy(alpha = .45f),
                        ),
                        border = BorderStroke(1.dp, Border),
                        contentPadding = PaddingValues(horizontal = 12.dp, vertical = 8.dp),
                    ) {
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                            Text(if (enabled) actionLabel else "Saving…", style = labelStyle)
                            DesktopSubmitArrow()
                        }
                    }
                    TextButton(
                        onClick = close,
                        enabled = enabled,
                        modifier = Modifier.align(Alignment.End),
                        colors = ButtonDefaults.textButtonColors(contentColor = SecondaryInk),
                    ) {
                        Text("Cancel", style = labelStyle)
                    }
                }
            }
        }
    }
}
