package com.altitude.android

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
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
    var subtaskCompleted by remember { mutableStateOf(false) }
    var navigationError by remember { mutableStateOf<String?>(null) }
    val parentTask = task?.parentId?.let { id -> model.tasks.firstOrNull { it.id == id } }
    val subtasks = task?.let { parentTask ->
        model.tasks.filter { it.parentId == parentTask.id }.sortedWith(compareBy(Task::position, Task::id))
    }.orEmpty()
    var discard by remember { mutableStateOf(false) }
    var deleting by remember { mutableStateOf(false) }
    val statuses = listOf("Backlog", "In progress", "Done")
    val changed = title != (task?.title ?: "") || description != (task?.description ?: "") ||
        status != (task?.status ?: "Backlog") || priority != (task?.priority ?: "None") ||
        due != (task?.dueDate ?: "") || parent != initialParent
    val hasSubtaskDraft = subtaskTitle.isNotBlank() || subtaskCompleted
    val validDate = due.isBlank() || runCatching { LocalDate.parse(due).toString() == due }.getOrDefault(false)
    val canSave = title.isNotBlank() && validDate && !hasSubtaskDraft
    fun save(done: () -> Unit) {
        navigationError = null
        model.saveTask(task, title, description, status, priority, due, parent, done)
    }
    fun navigate(target: Task) {
        if (model.busy) return
        if (!canSave) {
            navigationError = if (hasSubtaskDraft) "Finish or cancel the subtask edit first."
            else "Enter a title and a valid due date before opening another task."
            return
        }
        navigationError = null
        if (changed) save {
            model.tasks.firstOrNull { it.id == target.id }?.let(openTask)
        } else openTask(target)
    }
    fun dismiss() {
        if (!model.busy) {
            if (changed || hasSubtaskDraft) discard = true else close()
        }
    }
    fun resetSubtaskEdit(keepCreating: Boolean = false) {
        newSubtask = keepCreating
        subtaskTitle = ""
        subtaskCompleted = false
        navigationError = null
    }
    Dialog(onDismissRequest = { dismiss() }, properties = DialogProperties(usePlatformDefaultWidth = false, dismissOnBackPress = false, decorFitsSystemWindows = false)) {
        BackHandler { dismiss() }
        Surface(Modifier.fillMaxSize(), color = AppSurface) {
            Column(Modifier.safeDrawingPadding().imePadding()) {
                Row(Modifier.fillMaxWidth().heightIn(min = 60.dp).padding(horizontal = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                    SmallIconButton(R.drawable.gravity_xmark, "Close task", !model.busy) { dismiss() }
                    Text(if (task == null) "New task" else "Task", Modifier.weight(1f), color = SecondaryInk, style = MaterialTheme.typography.bodyMedium)
                    Button(onClick = { save(close) }, enabled = !model.busy && canSave, modifier = Modifier.padding(end = 8.dp)) { Text(if (model.busy) "Saving…" else "Save") }
                }
                HorizontalDivider(color = Border)
                if (model.busy) LoadingBar()
                if (!deleting) model.error?.let { ErrorBanner(it, model::dismissError) }
                navigationError?.let { ErrorBanner(it) { navigationError = null } }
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
                    if (task != null && task.parentId == null) {
                        item { Text("Subtasks", style = MaterialTheme.typography.labelLarge, color = SecondaryInk) }
                        items(subtasks, key = { it.id }) { child ->
                            TaskRow(
                                child, !model.busy, model.completingTaskId == child.id,
                                { model.toggle(child) }, compact = true,
                            ) { navigate(child) }
                        }
                        item(key = "subtask-composer") {
                            if (newSubtask) {
                                fun create(next: Boolean) {
                                    model.createSubtask(task, subtaskTitle, subtaskCompleted) {
                                        resetSubtaskEdit(keepCreating = next)
                                    }
                                }
                                SubtaskTitleField(
                                    title = subtaskTitle,
                                    enabled = !model.busy,
                                    completed = subtaskCompleted,
                                    onToggle = { subtaskCompleted = !subtaskCompleted },
                                    onTitleChange = { subtaskTitle = it },
                                    cancel = { resetSubtaskEdit() },
                                    submitNext = { create(true) },
                                    submit = { create(false) },
                                )
                            } else {
                                TextButton(
                                    onClick = { newSubtask = true },
                                    enabled = !model.busy,
                                ) {
                                    Icon(painterResource(R.drawable.gravity_plus), null, Modifier.size(18.dp))
                                    Text("New subtask", Modifier.padding(start = 6.dp))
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
                    if (task != null) item {
                        TextButton(
                            enabled = !model.busy,
                            onClick = { model.dismissError(); deleting = true },
                            colors = ButtonDefaults.textButtonColors(contentColor = MaterialTheme.colorScheme.error),
                        ) { Text(if (task.parentId == null) "Delete task" else "Delete subtask") }
                    }
                }
            }
        }
        if (discard) AlertDialog(
            onDismissRequest = { discard = false },
            containerColor = AppSurface,
            title = { Text("Discard changes?") },
            text = { Text("Your unsaved changes will be lost.") },
            confirmButton = { TextButton(onClick = close) { Text("Discard") } },
            dismissButton = { TextButton(onClick = { discard = false }) { Text("Keep editing") } },
        )
        if (deleting && task != null) {
            val cancel = { deleting = false; model.dismissError() }
            val label = if (task.parentId == null) "Delete task" else "Delete subtask"
            AlertDialog(
                onDismissRequest = { if (!model.busy) cancel() },
                containerColor = AppSurface,
                title = { Text("$label?") },
                text = {
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text(if (subtasks.isEmpty()) "“${task.title}” will be permanently deleted."
                            else "“${task.title}” and its subtasks will be permanently deleted.")
                        model.error?.let { SettingsFeedback(it, isError = true) }
                    }
                },
                confirmButton = {
                    TextButton(
                        enabled = !model.busy,
                        colors = ButtonDefaults.textButtonColors(contentColor = MaterialTheme.colorScheme.error),
                        onClick = {
                            model.deleteTask(task) {
                                if (parentTask == null) close() else openTask(parentTask)
                            }
                        },
                    ) { Text(if (model.busy) "Deleting…" else label) }
                },
                dismissButton = { TextButton(onClick = cancel, enabled = !model.busy) { Text("Cancel") } },
            )
        }
    }
}

@Composable
private fun SubtaskTitleField(
    title: String,
    enabled: Boolean,
    onTitleChange: (String) -> Unit,
    cancel: () -> Unit,
    completed: Boolean = false,
    onToggle: () -> Unit,
    submitNext: () -> Unit,
    submit: () -> Unit,
) {
    val focus = remember { FocusRequester() }
    val keyboard = LocalSoftwareKeyboardController.current
    val canSubmit = enabled && title.isNotBlank()
    Column {
        Row(verticalAlignment = Alignment.CenterVertically) {
            IconButton(onClick = onToggle, enabled = enabled, modifier = Modifier.semantics {
                contentDescription = if (completed) "Reopen draft subtask" else "Complete draft subtask"
            }) {
                StatusMark(if (completed) "Done" else "Backlog")
            }
            OutlinedTextField(
                title,
                { if (it.length <= 240) onTitleChange(it) },
                modifier = Modifier.weight(1f).focusRequester(focus),
                label = { Text("Subtask title") },
                singleLine = true,
                readOnly = !enabled,
                keyboardOptions = KeyboardOptions(
                    capitalization = KeyboardCapitalization.Sentences,
                    imeAction = ImeAction.Next,
                ),
                keyboardActions = KeyboardActions(
                    onDone = { if (canSubmit) submit() },
                    onNext = { if (canSubmit) submitNext() },
                ),
            )
        }
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) {
            TextButton(onClick = cancel, enabled = enabled) { Text("Cancel") }
            TextButton(onClick = submit, enabled = canSubmit) { Text("Add") }
        }
    }
    LaunchedEffect(Unit) {
        focus.requestFocus()
        keyboard?.show()
    }
}
