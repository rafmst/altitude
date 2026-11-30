package com.altitude.android

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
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
    var due by remember { mutableStateOf(task?.dueDate?.let { runCatching { LocalDate.parse(it) }.getOrNull() }) }
    var parent by remember { mutableStateOf(initialParent) }
    var newSubtask by remember { mutableStateOf(false) }
    var navigationError by remember { mutableStateOf<String?>(null) }
    val parentTask = task?.parentId?.let { id -> model.tasks.firstOrNull { it.id == id } }
    val subtasks = task?.let { parentTask ->
        model.tasks.filter { it.parentId == parentTask.id }.sortedWith(compareBy(Task::position, Task::id))
    }.orEmpty()
    var discard by remember { mutableStateOf(false) }
    var deleting by remember { mutableStateOf(false) }
    var menuOpen by remember { mutableStateOf(false) }
    var moveOpen by remember { mutableStateOf(false) }
    val dueValue = due?.toString().orEmpty()
    val reference = remember(task, model.lists) { task?.let { taskReference(it, model.lists) } }
    val changed = title != (task?.title ?: "") || description != (task?.description ?: "") ||
        status != (task?.status ?: "Backlog") || priority != (task?.priority ?: "None") ||
        dueValue != (task?.dueDate ?: "") || parent != initialParent
    val canSave = title.isNotBlank()
    fun save(done: () -> Unit) {
        navigationError = null
        model.saveTask(task, title, description, status, priority, dueValue, parent, done)
    }
    fun navigate(target: Task) {
        if (model.busy) return
        if (!canSave) {
            navigationError = "Enter a title before opening another task."
            return
        }
        navigationError = null
        if (changed) save {
            model.tasks.firstOrNull { it.id == target.id }?.let(openTask)
        } else openTask(target)
    }
    fun dismiss() {
        if (!model.busy) {
            if (changed) discard = true else close()
        }
    }
    Dialog(onDismissRequest = { dismiss() }, properties = DialogProperties(usePlatformDefaultWidth = false, dismissOnBackPress = false, decorFitsSystemWindows = false)) {
        BackHandler { dismiss() }
        Surface(Modifier.fillMaxSize(), color = Sidebar, contentColor = Ink) {
            Column(Modifier.safeDrawingPadding().imePadding()) {
                Row(
                    Modifier.fillMaxWidth().padding(start = 14.dp, end = 4.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Row(Modifier.weight(1f), verticalAlignment = Alignment.CenterVertically) {
                        Text(if (task == null) "New task" else "Task details", style = MaterialTheme.typography.bodyMedium)
                        if (reference != null) {
                            Text(" / $reference", color = MutedInk, style = MaterialTheme.typography.bodyMedium,
                                maxLines = 1, overflow = TextOverflow.Ellipsis)
                        }
                    }
                    if (changed || task == null) {
                        TextButton(onClick = { save(close) }, enabled = !model.busy && canSave) {
                            Text("Save")
                        }
                    }
                    if (task != null) Box {
                        SmallIconButton(R.drawable.task_ellipsis, "Task actions", !model.busy) { menuOpen = true }
                        DropdownMenu(menuOpen, { menuOpen = false }, containerColor = AppSurface) {
                            if (task.parentId == null) DropdownMenuItem(
                                text = { Text("Move to list") },
                                onClick = { menuOpen = false; moveOpen = true },
                            )
                            DropdownMenuItem(
                                text = {
                                    Text(if (task.parentId == null) "Delete task" else "Delete subtask",
                                        color = MaterialTheme.colorScheme.error)
                                },
                                onClick = { menuOpen = false; model.dismissError(); deleting = true },
                            )
                        }
                    }
                    SmallIconButton(R.drawable.gravity_xmark, "Close task", !model.busy) { dismiss() }
                }
                if (model.busy) LoadingBar()
                if (!deleting && !newSubtask) model.error?.let { ErrorBanner(it, model::dismissError) }
                navigationError?.let { ErrorBanner(it) { navigationError = null } }
                LazyColumn(contentPadding = PaddingValues(start = 14.dp, top = 4.dp, end = 14.dp, bottom = 24.dp)) {
                    if (parentTask != null) item {
                        TextButton(onClick = { navigate(parentTask) }, enabled = !model.busy) {
                            SubtaskMark()
                            Text("Subtask of ${parentTask.title}", Modifier.padding(start = 8.dp))
                        }
                    }
                    item {
                        var focused by remember { mutableStateOf(false) }
                        val shape = RoundedCornerShape(7.dp)
                        Surface(
                            Modifier.fillMaxWidth().padding(bottom = 16.dp),
                            shape = shape,
                            color = AppSurface,
                            border = BorderStroke(1.dp, if (focused) MutedInk else Border),
                        ) {
                            TaskDetailField(
                                value = title,
                                onChange = { if (it.length <= 240) title = it },
                                label = "Task title",
                                placeholder = "Task title",
                                modifier = Modifier.fillMaxWidth().heightIn(min = 46.dp)
                                    .padding(horizontal = 12.dp, vertical = 10.dp).onFocusChanged { focused = it.isFocused },
                                enabled = !model.busy,
                                singleLine = true,
                                style = MaterialTheme.typography.titleLarge.copy(fontWeight = FontWeight.Normal),
                            )
                        }
                    }
                    item {
                        TaskProperties(
                            status, priority, due, enabled = !model.busy,
                            onStatus = { status = it }, onPriority = { priority = it }, onDue = { due = it },
                        )
                    }
                    if (task != null && task.parentId == null) {
                        item {
                            Surface(color = AppSurface, shape = RoundedCornerShape(topStart = 7.dp, topEnd = 7.dp)) {
                                Text("Subtasks", Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, top = 14.dp, bottom = 8.dp),
                                    style = MaterialTheme.typography.bodyMedium)
                            }
                        }
                        items(subtasks, key = { it.id }) { child ->
                            Surface(color = AppSurface) {
                                Box(Modifier.fillMaxWidth().padding(horizontal = 12.dp)) {
                                    TaskRow(
                                        child, !model.busy, model.completingTaskId == child.id,
                                        { model.toggle(child) }, compact = true,
                                    ) { navigate(child) }
                                }
                            }
                        }
                        item(key = "subtask-composer") {
                            Surface(
                                Modifier.fillMaxWidth().padding(bottom = 18.dp),
                                color = AppSurface,
                                shape = RoundedCornerShape(bottomStart = 7.dp, bottomEnd = 7.dp),
                            ) {
                                Column(Modifier.padding(start = 12.dp, end = 12.dp, bottom = 8.dp)) {
                                    TextButton(
                                        onClick = {
                                            model.dismissError()
                                            newSubtask = true
                                        },
                                        enabled = !model.busy,
                                        contentPadding = PaddingValues(horizontal = 6.dp),
                                        colors = ButtonDefaults.textButtonColors(contentColor = SecondaryInk),
                                    ) {
                                        SquarePlusIcon(SecondaryInk, Modifier.size(16.dp))
                                        Text("New subtask", Modifier.padding(start = 8.dp))
                                    }
                                }
                            }
                        }
                    }
                    item {
                        Surface(Modifier.fillMaxWidth(), color = AppSurface, shape = RoundedCornerShape(7.dp)) {
                            Column(Modifier.padding(16.dp)) {
                                TaskPropertyLabel(R.drawable.task_description, "Description")
                                TaskDetailField(
                                    value = description,
                                    onChange = { description = it },
                                    label = "Description",
                                    placeholder = "Add a little more detail…",
                                    modifier = Modifier.fillMaxWidth().padding(start = 4.dp, top = 16.dp).heightIn(min = 95.dp),
                                    enabled = !model.busy,
                                    style = MaterialTheme.typography.bodyMedium,
                                )
                            }
                        }
                    }
                }
            }
        }
        if (moveOpen) AlertDialog(
            onDismissRequest = { moveOpen = false },
            containerColor = AppSurface,
            title = { Text("Move to list") },
            text = {
                Choice("List", model.lists.map { it.name }, model.lists.indexOfFirst { it.id == parent }) {
                    parent = model.lists[it].id
                    moveOpen = false
                }
            },
            confirmButton = { TextButton(onClick = { moveOpen = false }) { Text("Cancel") } },
        )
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
    if (newSubtask && task != null) {
        NewTaskDialog(model, status = "Backlog", parentTask = task) {
            model.dismissError()
            newSubtask = false
        }
    }
}
