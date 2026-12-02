package com.altitude.android

import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.unit.dp

@Composable
internal fun WorkspaceDetailsSettings(
    model: WorkspaceViewModel,
    workspace: NamedItem,
    onDirty: (Boolean) -> Unit,
    onDeleted: () -> Unit,
) {
    if (!workspace.isOwner) {
        SettingsCard {
            Text(workspace.name, style = MaterialTheme.typography.titleMedium)
            if (workspace.description.isNotBlank()) Text(workspace.description, color = SecondaryInk)
            Text("Shared with you", color = SecondaryInk)
        }
        return
    }
    var name by rememberSaveable { mutableStateOf(workspace.name) }
    var description by rememberSaveable { mutableStateOf(workspace.description) }
    var color by rememberSaveable { mutableStateOf(workspace.color) }
    var saved by rememberSaveable { mutableStateOf(false) }
    var deleting by rememberSaveable { mutableStateOf(false) }
    var confirmation by rememberSaveable { mutableStateOf("") }
    val enabled = !model.busy
    val dirty = name != workspace.name || description != workspace.description || color != workspace.color
    SideEffect { onDirty(dirty) }

    SettingsCard {
        OutlinedTextField(name, { name = it.take(120); saved = false }, Modifier.fillMaxWidth(),
            label = { Text("Name") }, singleLine = true, enabled = enabled,
            keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences))
        OutlinedTextField(description, { description = it.take(2000); saved = false }, Modifier.fillMaxWidth(),
            label = { Text("Description") }, minLines = 3, maxLines = 6, enabled = enabled,
            keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences))
        CreationColorPicker(color, enabled) { color = it; saved = false }

        Button(onClick = {
            model.updateWorkspace(workspace.id, name, description, color) {
                name = name.trim()
                description = description.trim()
                saved = true
            }
        }, enabled = enabled && dirty && name.isNotBlank()) { Text("Save changes") }
        if (saved) SettingsFeedback("Workspace saved")
    }
    SettingsCard {
        Text("Delete workspace", style = MaterialTheme.typography.titleMedium)
        Text("Permanently delete this workspace and all its lists and tasks.", color = SecondaryInk)
        OutlinedButton(onClick = {
            model.dismissError()
            confirmation = ""
            deleting = true
        }, enabled = enabled,
            colors = ButtonDefaults.outlinedButtonColors(contentColor = MaterialTheme.colorScheme.error)) {
            Text("Delete workspace")
        }
    }
    if (deleting) {
        val cancel = {
            deleting = false
            model.dismissError()
        }
        AlertDialog(
            onDismissRequest = { if (enabled) cancel() },
            title = { Text("Delete workspace?") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(confirmation, { confirmation = it }, Modifier.fillMaxWidth(),
                        label = { Text("Type the workspace name") },
                        supportingText = { Text(workspace.name) }, enabled = enabled, singleLine = true)
                    model.error?.let { SettingsFeedback(it, isError = true) }
                }
            },
            confirmButton = {
                TextButton(onClick = { model.deleteWorkspace(workspace.id, confirmation, onDeleted) },
                    enabled = enabled && confirmation == workspace.name,
                    colors = ButtonDefaults.textButtonColors(contentColor = MaterialTheme.colorScheme.error)) {
                    Text("Delete workspace")
                }
            },
            dismissButton = { TextButton(onClick = cancel, enabled = enabled) { Text("Cancel") } },
        )
    }
}
