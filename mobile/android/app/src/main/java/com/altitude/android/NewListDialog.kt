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
import androidx.compose.ui.res.painterResource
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
fun ListDialog(model: WorkspaceViewModel, list: NamedItem? = null, close: () -> Unit) {
    var icon by rememberSaveable { mutableStateOf(list?.icon ?: listIcons.random().first) }
    var color by rememberSaveable { mutableStateOf(list?.color ?: listColors.random().second) }
    var confirmingDelete by rememberSaveable { mutableStateOf(false) }
    val accent = listColor(color)
    val enabled = !model.busy
    val controlShape = RoundedCornerShape(6.dp)
    val labelStyle = MaterialTheme.typography.bodySmall.copy(fontSize = 13.sp)

    CreateItemDialog(
        title = if (list == null) "New list" else "Edit list",
        description = "Give your list a name and a little personality.",
        placeholder = "e.g. next-steps",
        actionLabel = if (list == null) "Create list" else "Save list",
        enabled = enabled,
        error = model.error.takeUnless { confirmingDelete },
        close = close,
        initialList = list,
        onDelete = if (list == null) null else {
            { model.dismissError(); confirmingDelete = true }
        },
        formatName = { name ->
            name.lowercase()
                .replace(whitespace, "-")
                .replace(invalidNameCharacters, "")
                .replace(repeatedDashes, "-")
                .trim('-')
        },
        onSubmit = { name, description ->
            if (list == null) model.createList(name, icon, color, close)
            else model.updateList(list.id, name, description, icon, color, close)
        },
    ) {
        Spacer(Modifier.height(18.dp))
        Text("Icon", style = labelStyle, color = SecondaryInk)
        Spacer(Modifier.height(9.dp))
        BoxWithConstraints(Modifier.fillMaxWidth()) {
            val columns = ((maxWidth.value + 5) / 37).toInt().coerceIn(1, 8)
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
                                    .background(if (selected) accent.copy(alpha = .11f) else AppSurface)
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

    if (list != null && confirmingDelete) {
        val cancel = {
            confirmingDelete = false
            model.dismissError()
        }
        AlertDialog(
            onDismissRequest = { if (enabled) cancel() },
            title = { Text("Delete list?") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("“${list.name}” and all its tasks will be permanently deleted.")
                    model.error?.let { SettingsFeedback(it, isError = true) }
                }
            },
            confirmButton = {
                TextButton(
                    onClick = { model.deleteList(list.id, close) },
                    enabled = enabled,
                    colors = ButtonDefaults.textButtonColors(contentColor = MaterialTheme.colorScheme.error),
                ) { Text(if (enabled) "Delete list" else "Deleting…") }
            },
            dismissButton = { TextButton(onClick = cancel, enabled = enabled) { Text("Cancel") } },
        )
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
        onSubmit = { name, _ -> model.createWorkspace(name, color, close) },
    ) {
        CreationColorPicker(color, !model.busy) { color = it }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun CreationColorPicker(color: String, enabled: Boolean, onSelect: (String) -> Unit) {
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
                    if (selected) Icon(painterResource(R.drawable.gravity_check), null, Modifier.size(14.dp), tint = Color.White)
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
    onSubmit: (String, String) -> Unit,
    initialList: NamedItem? = null,
    onDelete: (() -> Unit)? = null,
    appearance: @Composable () -> Unit = {},
) {
    var name by rememberSaveable { mutableStateOf(initialList?.name.orEmpty()) }
    var listDescription by rememberSaveable { mutableStateOf(initialList?.description.orEmpty()) }
    var nameFocused by remember { mutableStateOf(false) }
    val formattedName = if (name == initialList?.name) name else formatName(name)
    val controlShape = RoundedCornerShape(6.dp)
    val labelStyle = MaterialTheme.typography.bodySmall.copy(fontSize = 13.sp)

    Dialog(
        onDismissRequest = { if (enabled) close() },
        properties = DialogProperties(usePlatformDefaultWidth = false),
    ) {
        val nameFocus = remember { FocusRequester() }
        if (initialList == null) LaunchedEffect(Unit) { nameFocus.requestFocus() }
        val view = LocalView.current
        SideEffect {
            (view.parent as? DialogWindowProvider)?.window?.apply {
                setDimAmount(.15f)
                setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE)
            }
        }
        Box(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 16.dp), contentAlignment = Alignment.Center) {
            Surface(
                Modifier.widthIn(max = if (initialList == null) 400.dp else 500.dp).fillMaxWidth(),
                shape = RoundedCornerShape(12.dp),
                color = AppSurface,
                border = BorderStroke(1.dp, Border),
                shadowElevation = 12.dp,
            ) {
                Column(Modifier.verticalScroll(rememberScrollState()).padding(20.dp)) {
                    Text(
                        title,
                        Modifier.semantics { heading() },
                        fontSize = 18.sp,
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
                            capitalization = KeyboardCapitalization.Sentences,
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

                    if (initialList != null) {
                        var descriptionFocused by remember { mutableStateOf(false) }
                        Spacer(Modifier.height(14.dp))
                        Text("Description", style = labelStyle, color = SecondaryInk)
                        Spacer(Modifier.height(6.dp))
                        BasicTextField(
                            value = listDescription,
                            onValueChange = { listDescription = it.take(2000) },
                            modifier = Modifier.fillMaxWidth()
                                .onFocusChanged { descriptionFocused = it.isFocused }
                                .semantics { contentDescription = "Description" },
                            textStyle = MaterialTheme.typography.bodyMedium.copy(color = Ink),
                            cursorBrush = SolidColor(Ink),
                            keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences),
                            enabled = enabled,
                            minLines = 4,
                            maxLines = 6,
                            decorationBox = { field ->
                                Box(
                                    Modifier.fillMaxWidth().heightIn(min = 84.dp)
                                        .border(1.dp, if (descriptionFocused) SecondaryInk else Border, controlShape)
                                        .padding(8.dp),
                                ) {
                                    if (listDescription.isEmpty()) {
                                        Text("What is this space for?", style = MaterialTheme.typography.bodyMedium, color = MutedInk)
                                    }
                                    field()
                                }
                            },
                        )
                    }

                    appearance()
                    error?.let {
                        Spacer(Modifier.height(8.dp))
                        Text(it, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall)
                    }

                    Spacer(Modifier.height(18.dp))
                    OutlinedButton(
                        onClick = { onSubmit(formattedName, listDescription) },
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
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                            Text(if (enabled) actionLabel else "Saving…", style = labelStyle)
                            DesktopSubmitArrow()
                        }
                    }
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) {
                        if (onDelete != null) {
                            TextButton(
                                onClick = onDelete,
                                enabled = enabled,
                                colors = ButtonDefaults.textButtonColors(contentColor = MaterialTheme.colorScheme.error),
                            ) { Text("Delete list", style = labelStyle) }
                            Spacer(Modifier.weight(1f))
                        }
                        TextButton(
                            onClick = close,
                            enabled = enabled,
                            colors = ButtonDefaults.textButtonColors(contentColor = SecondaryInk),
                        ) { Text("Cancel", style = labelStyle) }
                    }
                }
            }
        }
    }
}
