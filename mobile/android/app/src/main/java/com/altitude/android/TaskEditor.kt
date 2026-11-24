package com.altitude.android

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import java.time.LocalDate

@Composable
fun TaskEditor(model: WorkspaceViewModel, task: Task?, close: () -> Unit) {
    val initialParent = task?.listId ?: model.listId ?: return
    var title by remember { mutableStateOf(task?.title ?: "") }
    var description by remember { mutableStateOf(task?.description ?: "") }
    var status by remember { mutableStateOf(task?.status ?: "Backlog") }
    var priority by remember { mutableStateOf(task?.priority ?: "None") }
    var due by remember { mutableStateOf(task?.dueDate ?: "") }
    var parent by remember { mutableStateOf(initialParent) }
    var discard by remember { mutableStateOf(false) }
    val statuses = listOf("Backlog", "In progress", "Done")
    val priorities = listOf("None", "Low", "Medium", "High")
    val changed = title != (task?.title ?: "") || description != (task?.description ?: "") || status != (task?.status ?: "Backlog") || priority != (task?.priority ?: "None") || due != (task?.dueDate ?: "") || parent != initialParent
    val validDate = due.isBlank() || runCatching { LocalDate.parse(due).toString() == due }.getOrDefault(false)
    fun dismiss() { if (!model.busy) { if (changed) discard = true else close() } }
    Dialog(onDismissRequest = { dismiss() }, properties = DialogProperties(usePlatformDefaultWidth = false, dismissOnBackPress = false, decorFitsSystemWindows = false)) {
        BackHandler { dismiss() }
        Surface(Modifier.fillMaxSize(), color = Color.White) {
            Column(Modifier.safeDrawingPadding().imePadding()) {
                Row(Modifier.fillMaxWidth().heightIn(min = 60.dp).padding(horizontal = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                    SmallIconButton(Icons.Default.Close, "Close task", !model.busy) { dismiss() }
                    Text(task?.let { "Task #${it.id}" } ?: "New task", Modifier.weight(1f), color = SecondaryInk, style = MaterialTheme.typography.bodyMedium)
                    Button(onClick = { model.saveTask(task, title, description, status, priority, due, parent, close) }, enabled = !model.busy && title.isNotBlank() && validDate, modifier = Modifier.padding(end = 8.dp)) { Text(if (model.busy) "Saving…" else "Save") }
                }
                HorizontalDivider(color = Border)
                if (model.busy) LinearProgressIndicator(Modifier.fillMaxWidth(), color = Accent)
                model.error?.let { ErrorBanner(it, model::dismissError) }
                LazyColumn(contentPadding = PaddingValues(24.dp), verticalArrangement = Arrangement.spacedBy(18.dp)) {
                    item {
                        BasicTextField(title, { title = it }, enabled = !model.busy, textStyle = MaterialTheme.typography.headlineMedium.copy(color = Ink), modifier = Modifier.fillMaxWidth().padding(vertical = 8.dp), decorationBox = { field ->
                            if (title.isBlank()) Text("Task title", style = MaterialTheme.typography.headlineMedium, color = MutedInk)
                            field()
                        })
                    }
                    item { StatusBadge(status) }
                    item { HorizontalDivider(color = Border) }
                    item { Choice("List", model.lists.map { it.name }, model.lists.indexOfFirst { it.id == parent }, !model.busy) { parent = model.lists[it].id } }
                    item { Choice("Status", statuses, statuses.indexOf(status), !model.busy) { status = statuses[it] } }
                    item { Choice("Priority", priorities, priorities.indexOf(priority), !model.busy) { priority = priorities[it] } }
                    item {
                        OutlinedTextField(due, { due = it }, label = { Text("Due date") }, placeholder = { Text("YYYY-MM-DD") }, modifier = Modifier.fillMaxWidth(), singleLine = true, enabled = !model.busy, isError = !validDate, supportingText = { if (!validDate) Text("Use a valid date: YYYY-MM-DD") else Text("Optional") })
                    }
                    item { HorizontalDivider(color = Border) }
                    item {
                        Text("Description", style = MaterialTheme.typography.labelLarge, color = SecondaryInk)
                        BasicTextField(description, { description = it }, enabled = !model.busy, textStyle = MaterialTheme.typography.bodyLarge.copy(color = Ink), modifier = Modifier.fillMaxWidth().heightIn(min = 160.dp).padding(top = 14.dp), decorationBox = { field ->
                            if (description.isEmpty()) Text("Add a description…", color = MutedInk, style = MaterialTheme.typography.bodyLarge)
                            field()
                        })
                    }
                }
            }
        }
        if (discard) AlertDialog(onDismissRequest = { discard = false }, containerColor = Color.White, title = { Text("Discard changes?") }, text = { Text("Your unsaved changes will be lost.") }, confirmButton = { TextButton(onClick = close) { Text("Discard") } }, dismissButton = { TextButton(onClick = { discard = false }) { Text("Keep editing") } })
    }
}
