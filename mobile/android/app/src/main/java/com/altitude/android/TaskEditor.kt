package com.altitude.android

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import java.time.LocalDate

@Composable
fun TaskEditor(model: WorkspaceViewModel, task: Task?, openTask: (Task) -> Unit, close: () -> Unit) {
    val initialParent = task?.listId ?: model.listId ?: return
    var title by remember { mutableStateOf(task?.title ?: "") }
    var description by remember { mutableStateOf(task?.description ?: "") }
    var status by remember { mutableStateOf(task?.status ?: "Backlog") }
    var priority by remember { mutableStateOf(task?.priority ?: "None") }
    var due by remember { mutableStateOf(task?.dueDate ?: "") }
    var parent by remember { mutableStateOf(initialParent) }
    var newSubtask by remember { mutableStateOf(false) }
    var subtaskTitle by remember { mutableStateOf("") }
    var navigationTarget by remember { mutableStateOf<Task?>(null) }
    val parentTask = model.tasks.firstOrNull { it.id == task?.parentId }
    val subtasks = model.tasks.filter { it.parentId == task?.id && task != null }
    var discard by remember { mutableStateOf(false) }
    val statuses = listOf("Backlog", "In progress", "Done")
    val changed = title != (task?.title ?: "") || description != (task?.description ?: "") || status != (task?.status ?: "Backlog") || priority != (task?.priority ?: "None") || due != (task?.dueDate ?: "") || parent != initialParent || subtaskTitle.isNotBlank()
    val validDate = due.isBlank() || runCatching { LocalDate.parse(due).toString() == due }.getOrDefault(false)
    fun navigate(target: Task) {
        if (model.busy) return
        if (changed) { navigationTarget = target; discard = true } else openTask(target)
    }
    fun dismiss() { navigationTarget = null; if (!model.busy) { if (changed) discard = true else close() } }
    Dialog(onDismissRequest = { dismiss() }, properties = DialogProperties(usePlatformDefaultWidth = false, dismissOnBackPress = false, decorFitsSystemWindows = false)) {
        BackHandler { dismiss() }
        Surface(Modifier.fillMaxSize(), color = AppSurface) {
            Column(Modifier.safeDrawingPadding().imePadding()) {
                Row(Modifier.fillMaxWidth().heightIn(min = 60.dp).padding(horizontal = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                    SmallIconButton(R.drawable.gravity_xmark, "Close task", !model.busy) { dismiss() }
                    Text(when { task == null -> "New task"; model.showTaskIds -> "Task ${taskReference(task, listTaskPrefixes(model.lists))}"; else -> "Task" }, Modifier.weight(1f), color = SecondaryInk, style = MaterialTheme.typography.bodyMedium)
                    Button(onClick = { model.saveTask(task, title, description, status, priority, due, parent, close) }, enabled = !model.busy && title.isNotBlank() && validDate && subtaskTitle.isBlank(), modifier = Modifier.padding(end = 8.dp)) { Text(if (model.busy) "Saving…" else "Save") }
                }
                HorizontalDivider(color = Border)
                if (model.busy) LoadingBar()
                model.error?.let { ErrorBanner(it, model::dismissError) }
                LazyColumn(contentPadding = PaddingValues(24.dp), verticalArrangement = Arrangement.spacedBy(18.dp)) {
                    if (parentTask != null) item {
                        TextButton(onClick = { navigate(parentTask) }, enabled = !model.busy) {
                            SubtaskMark()
                            Text("Subtask of ${parentTask.title}", Modifier.padding(start = 8.dp))
                        }
                    }
                    item {
                        BasicTextField(title, { title = it }, enabled = !model.busy,
                            keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences), textStyle = MaterialTheme.typography.headlineMedium.copy(color = Ink), modifier = Modifier.fillMaxWidth().padding(vertical = 8.dp), decorationBox = { field ->
                            if (title.isBlank()) Text("Task title", style = MaterialTheme.typography.headlineMedium, color = MutedInk)
                            field()
                        })
                    }
                    item { StatusBadge(status) }
                    item { HorizontalDivider(color = Border) }
                    item { Choice("List", model.lists.map { it.name }, model.lists.indexOfFirst { it.id == parent }, !model.busy && task?.parentId == null) { parent = model.lists[it].id } }
                    item { Choice("Status", statuses, statuses.indexOf(status), !model.busy) { status = statuses[it] } }
                    item { PriorityControl(priority, !model.busy) { priority = it } }
                    item {
                        OutlinedTextField(due, { due = it }, label = { Text("Due date") }, placeholder = { Text("YYYY-MM-DD") }, modifier = Modifier.fillMaxWidth(), singleLine = true, enabled = !model.busy, isError = !validDate, supportingText = { if (!validDate) Text("Use a valid date: YYYY-MM-DD") else Text("Optional") })
                    }
                    if (task != null && task.parentId == null) item {
                        Surface(color = AppSurface, shape = MaterialTheme.shapes.medium, border = androidx.compose.foundation.BorderStroke(1.dp, Border)) {
                            Column(Modifier.fillMaxWidth().padding(12.dp)) {
                                Text("Subtasks", style = MaterialTheme.typography.labelLarge, color = SecondaryInk)
                                subtasks.forEach { child ->
                                    TaskRow(child, !model.busy, model.completingTaskId == child.id, { model.toggle(child) }, compact = true) { navigate(child) }
                                }
                                if (newSubtask) {
                                    OutlinedTextField(subtaskTitle, { subtaskTitle = it }, label = { Text("Subtask title") },
                                        singleLine = true, enabled = !model.busy, modifier = Modifier.fillMaxWidth(),
                                        keyboardOptions = KeyboardOptions(
                                            capitalization = KeyboardCapitalization.Sentences,
                                            imeAction = ImeAction.Done
                                        ),
                                        keyboardActions = androidx.compose.foundation.text.KeyboardActions(onDone = {
                                            if (subtaskTitle.isNotBlank() && !model.busy) model.createSubtask(task, subtaskTitle) { subtaskTitle = ""; newSubtask = false }
                                        }))
                                    Row {
                                        TextButton(onClick = { model.createSubtask(task, subtaskTitle) { subtaskTitle = ""; newSubtask = false } }, enabled = !model.busy && subtaskTitle.isNotBlank()) { Text("Add") }
                                        TextButton(onClick = { subtaskTitle = ""; newSubtask = false }, enabled = !model.busy) { Text("Cancel") }
                                    }
                                } else TextButton(onClick = { newSubtask = true }, enabled = !model.busy) {
                                    Icon(painterResource(R.drawable.gravity_plus), null, Modifier.size(18.dp)); Text("New subtask", Modifier.padding(start = 6.dp))
                                }
                            }
                        }
                    }
                    item { HorizontalDivider(color = Border) }
                    item {
                        Text("Description", style = MaterialTheme.typography.labelLarge, color = SecondaryInk)
                        BasicTextField(description, { description = it }, enabled = !model.busy,
                            keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences), textStyle = MaterialTheme.typography.bodyLarge.copy(color = Ink), modifier = Modifier.fillMaxWidth().heightIn(min = 60.dp).padding(top = 14.dp), decorationBox = { field ->
                            if (description.isEmpty()) Text("Add a description…", color = MutedInk, style = MaterialTheme.typography.bodyLarge)
                            field()
                        })
                    }
                }
            }
        }
        if (discard) AlertDialog(onDismissRequest = { discard = false }, containerColor = AppSurface, title = { Text("Discard changes?") }, text = { Text("Your unsaved changes will be lost.") }, confirmButton = { TextButton(onClick = { navigationTarget?.let(openTask) ?: close() }) { Text("Discard") } }, dismissButton = { TextButton(onClick = { discard = false }) { Text("Keep editing") } })
    }
}
