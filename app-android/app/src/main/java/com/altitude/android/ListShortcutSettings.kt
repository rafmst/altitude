package com.altitude.android

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.selection.toggleable
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp

private const val MAX_SHORTCUTS = 3

@Composable
internal fun ListShortcutSettings(model: WorkspaceViewModel, onDirty: (Boolean) -> Unit) {
    var draft by rememberSaveable { mutableStateOf<IntArray?>(null) }
    var saved by rememberSaveable { mutableStateOf(false) }
    val choices = model.shortcutChoices
    val byId = choices.orEmpty().associateBy { it.list.id }
    val savedIds = model.listShortcuts.map { it.list.id }
    val selected = draft?.toList()?.filter { choices == null || it in byId } ?: savedIds
    val canEdit = choices != null && !model.busy
    val dirty = selected != savedIds
    SideEffect { onDirty(dirty) }
    LaunchedEffect(Unit) { model.loadShortcutChoices() }

    fun change(ids: List<Int>) {
        draft = ids.toIntArray()
        saved = false
    }

    Column(Modifier.fillMaxSize()) {
        LazyColumn(
            Modifier.weight(1f).fillMaxWidth(),
            contentPadding = PaddingValues(16.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            item {
                Text("Choose one to three lists from any workspace. Your shortcuts are saved to your account.",
                    color = SecondaryInk, style = MaterialTheme.typography.bodyMedium)
            }
            if (selected.isNotEmpty()) {
                item {
                    SettingsCard {
                        Text("Tab order", style = MaterialTheme.typography.titleMedium)
                        selected.forEachIndexed { index, id ->
                            val shortcut = byId[id] ?: model.listShortcuts.firstOrNull { it.list.id == id }
                            if (shortcut != null) {
                                ShortcutOrderRow(shortcut, index, selected.lastIndex, canEdit) { target ->
                                    change(selected.toMutableList().apply { add(target, removeAt(index)) })
                                }
                            }
                        }
                    }
                }
            }
            item {
                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                    Text("Available lists", Modifier.weight(1f), style = MaterialTheme.typography.titleMedium)
                    TextButton(onClick = model::loadShortcutChoices, enabled = !model.busy) { Text("Refresh") }
                }
            }
            when {
                choices == null && model.busy -> item { Text("Loading lists…", color = SecondaryInk) }
                choices == null -> item { Text("Could not load lists. Refresh to try again.", color = SecondaryInk) }
                choices.isEmpty() -> item { Text("Create a list in any workspace to add a shortcut.", color = SecondaryInk) }
                else -> choices.groupBy { it.workspaceId }.forEach { (workspaceId, lists) ->
                    item(key = "workspace-$workspaceId") {
                        Text(lists.first().workspaceName, Modifier.padding(top = 8.dp),
                            color = SecondaryInk, style = MaterialTheme.typography.labelLarge)
                    }
                    items(lists, key = { it.list.id }) { shortcut ->
                        val id = shortcut.list.id
                        val checked = id in selected
                        val canToggle = canEdit && (checked || selected.size < MAX_SHORTCUTS)
                        Row(
                            Modifier.fillMaxWidth().heightIn(min = 48.dp)
                                .toggleable(checked, enabled = canToggle, role = Role.Checkbox) { value ->
                                    change(if (value) selected + id else selected - id)
                                }
                                .padding(horizontal = 8.dp),
                            horizontalArrangement = Arrangement.spacedBy(12.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            ListMark(listColor(shortcut.list.color), icon = shortcut.list.icon)
                            Text(shortcut.list.name, Modifier.weight(1f))
                            Checkbox(checked, onCheckedChange = null, enabled = canToggle)
                        }
                    }
                }
            }
        }

        HorizontalDivider()
        Row(
            Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Box(Modifier.weight(1f)) {
                if (saved) SettingsFeedback("Shortcuts saved")
                else Text("${selected.size} of $MAX_SHORTCUTS selected", color = SecondaryInk)
            }
            Button(
                onClick = {
                    model.saveListShortcuts(selected) {
                        draft = null
                        saved = true
                    }
                },
                enabled = canEdit && dirty && selected.size in 1..MAX_SHORTCUTS,
            ) { Text("Save shortcuts") }
        }
    }
}

@Composable
private fun ShortcutOrderRow(
    shortcut: ShortcutList,
    index: Int,
    lastIndex: Int,
    enabled: Boolean,
    move: (Int) -> Unit,
) {
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        Text("${index + 1}", Modifier.padding(end = 12.dp), color = SecondaryInk)
        Column(Modifier.weight(1f)) {
            Text(shortcut.list.name, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text(shortcut.workspaceName, color = SecondaryInk, style = MaterialTheme.typography.bodySmall,
                maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
        IconButton(onClick = { move(index - 1) }, enabled = enabled && index > 0) {
            Icon(painterResource(R.drawable.gravity_chevron_down), "Move ${shortcut.list.name} up", Modifier.rotate(180f))
        }
        IconButton(onClick = { move(index + 1) }, enabled = enabled && index < lastIndex) {
            Icon(painterResource(R.drawable.gravity_chevron_down), "Move ${shortcut.list.name} down")
        }
    }
}
