package com.altitude.android

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp

@Composable
internal fun WorkspaceMembersSettings(
    model: WorkspaceViewModel,
    workspace: NamedItem,
    onLeft: () -> Unit,
) {
    var members by remember { mutableStateOf<List<WorkspaceMember>?>(null) }
    var target by remember { mutableStateOf<WorkspaceMember?>(null) }
    val error = model.error
    LaunchedEffect(workspace.id) { model.loadWorkspaceMembers(workspace.id) { members = it } }

    val roster = members
    if (roster == null) {
        SettingsCard {
            if (error != null) {
                Text(error, color = MaterialTheme.colorScheme.error)
                OutlinedButton(
                    onClick = { model.loadWorkspaceMembers(workspace.id) { members = it } },
                    enabled = !model.busy,
                ) { Text("Try again") }
            } else {
                Text("Loading members…", color = SecondaryInk)
            }
        }
        return
    }

    val canLeave = roster.size > 1
    SettingsCard {
        roster.forEachIndexed { index, member ->
            if (index > 0) HorizontalDivider()
            val isSelf = member.id == model.userId
            val name = member.name.ifBlank { "Unnamed member" }
            Row(
                Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(10.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                UserAvatar(member.name, "", member.avatar, size = 32.dp)
                Text(if (isSelf) "$name (You)" else name, Modifier.weight(1f))
                if (isSelf) {
                    OutlinedButton(onClick = { target = member }, enabled = canLeave && !model.busy) {
                        Text("Leave")
                    }
                } else {
                    TextButton(
                        onClick = { target = member },
                        enabled = model.userId != null && !model.busy,
                    ) {
                        Text("Remove", color = if (model.busy) SecondaryInk else MaterialTheme.colorScheme.error)
                    }
                }
            }
        }
        if (!canLeave) {
            Text("You can leave once another person joins the workspace.", color = SecondaryInk,
                style = MaterialTheme.typography.bodySmall)
        }
    }

    val selected = target ?: return
    val leaving = selected.id == model.userId
    val action = if (leaving) "Leave" else "Remove"
    fun dismiss() {
        if (!model.busy) {
            target = null
            model.dismissError()
        }
    }
    AlertDialog(
        onDismissRequest = { dismiss() },
        title = { Text(if (leaving) "Leave workspace?" else "Remove member?") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                val person = if (leaving) "You" else selected.name.ifBlank { "This member" }
                Text("$person will lose access to ${workspace.name} and its lists and tasks.")
                if (error != null) Text(error, color = MaterialTheme.colorScheme.error)
            }
        },
        confirmButton = {
            TextButton(
                onClick = {
                    if (leaving) {
                        model.leaveWorkspace(workspace.id, onLeft)
                    } else {
                        model.removeWorkspaceMember(workspace.id, selected.id) {
                            members = it
                            target = null
                        }
                    }
                },
                enabled = !model.busy,
            ) { Text(if (model.busy) "Please wait…" else action) }
        },
        dismissButton = { TextButton(onClick = { dismiss() }, enabled = !model.busy) { Text("Cancel") } },
    )
}
