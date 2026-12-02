package com.altitude.android

import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveableStateHolder
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import java.time.LocalDate

@Composable
fun TaskEditor(model: WorkspaceViewModel, task: Task, openTask: (Task) -> Unit, close: () -> Unit) {
    val screenState = rememberSaveableStateHolder()
    Surface(Modifier.fillMaxSize(), color = Sidebar, contentColor = Ink) {
        AnimatedContent(
            targetState = task,
            modifier = Modifier.fillMaxSize(),
            contentKey = { it.id },
            transitionSpec = {
                val direction = if (targetState.parentId == initialState.id) 1 else -1
                (slideInHorizontally(tween(220)) { direction * it / 5 } + fadeIn(tween(180)))
                    .togetherWith(slideOutHorizontally(tween(220)) { -direction * it / 5 } + fadeOut(tween(140)))
            },
            label = "Task details navigation",
        ) { displayedTask ->
            screenState.SaveableStateProvider(displayedTask.id) {
                TaskEditorContent(model, displayedTask, displayedTask.id == task.id, openTask, close)
            }
        }
    }
}

@Composable
private fun TaskEditorContent(
    model: WorkspaceViewModel,
    task: Task,
    active: Boolean,
    openTask: (Task) -> Unit,
    close: () -> Unit,
) {
    var savedTask by remember { mutableStateOf(task) }
    val focus = LocalFocusManager.current
    var title by remember { mutableStateOf(task.title) }
    var description by remember { mutableStateOf(task.description) }
    var savedDescription by remember { mutableStateOf(task.description) }
    var status by remember { mutableStateOf(task.status) }
    var priority by remember { mutableStateOf(task.priority) }
    var due by remember { mutableStateOf(runCatching { LocalDate.parse(task.dueDate) }.getOrNull()) }
    var parent by remember { mutableStateOf(task.listId) }
    var newSubtask by remember { mutableStateOf(false) }
    var navigationError by remember { mutableStateOf<String?>(null) }
    val parentTask = task.parentId?.let { id -> model.tasks.firstOrNull { it.id == id } }
    val subtasks = model.tasks.filter { it.parentId == task.id }.sortedWith(compareBy(Task::position, Task::id))
    var discard by remember { mutableStateOf(false) }
    var returnToParentOnDiscard by remember { mutableStateOf(false) }
    var deleting by remember { mutableStateOf(false) }
    var menuOpen by remember { mutableStateOf(false) }
    var moveOpen by remember { mutableStateOf(false) }
    val dueValue = due?.toString().orEmpty()
    val reference = remember(savedTask, model.lists) { taskReference(savedTask, model.lists) }
    val descriptionDirty = description != savedDescription
    val changed = title != savedTask.title ||
        status != savedTask.status || priority != savedTask.priority ||
        dueValue != savedTask.dueDate || parent != savedTask.listId
    val canSave = title.isNotBlank()
    fun save(done: () -> Unit = {}) {
        navigationError = null
        model.saveTask(savedTask, title, status, priority, dueValue, parent) { saved ->
            savedTask = saved
            title = saved.title
            status = saved.status
            priority = saved.priority
            due = saved.dueDate.takeIf(String::isNotEmpty)?.let(LocalDate::parse)
            parent = saved.listId
            done()
        }
    }
    fun navigate(target: Task) {
        if (!active || model.busy) return
        if (descriptionDirty) {
            navigationError = "Save your description before opening another task."
            return
        }
        if (!canSave) {
            navigationError = "Enter a title before opening another task."
            return
        }
        navigationError = null
        focus.clearFocus(force = true)
        if (changed) save {
            model.tasks.firstOrNull { it.id == target.id }?.let(openTask)
        } else openTask(target)
    }
    fun dismiss() {
        if (!active || model.busy) return
        if (changed || descriptionDirty) {
            returnToParentOnDiscard = false
            discard = true
        } else close()
    }
    BackHandler(enabled = active) {
        if (!model.busy) {
            if (parentTask == null) dismiss()
            else if (canSave && !descriptionDirty) navigate(parentTask)
            else {
                returnToParentOnDiscard = true
                discard = true
            }
        }
    }
    Column(Modifier.fillMaxSize().safeDrawingPadding().imePadding()) {
        Row(
            Modifier.fillMaxWidth().padding(start = 14.dp, end = 4.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Row(Modifier.weight(1f), verticalAlignment = Alignment.CenterVertically) {
                Text("Task details", style = MaterialTheme.typography.bodyMedium)
                Text(" / $reference", color = MutedInk, style = MaterialTheme.typography.bodyMedium,
                    maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
            if (changed) {
                TextButton(
                    onClick = { save() },
                    enabled = active && !model.busy && canSave,
                ) {
                    Text("Save")
                }
            }
            Box {
                SmallIconButton(R.drawable.task_ellipsis, "Task actions", active && !model.busy) { menuOpen = true }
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
            SmallIconButton(R.drawable.gravity_xmark, "Close task", active && !model.busy) { dismiss() }
        }
        if (model.busy) LoadingBar()
        if (!deleting && !newSubtask) model.error?.let { ErrorBanner(it, model::dismissError) }
        navigationError?.let { ErrorBanner(it) { navigationError = null } }
        // Keep the editor attached when the keyboard shrinks the visible viewport.
        Column(
            Modifier.fillMaxWidth().verticalScroll(rememberScrollState())
                .padding(start = 14.dp, top = 4.dp, end = 14.dp, bottom = 24.dp),
        ) {
            if (parentTask != null) {
                Row(
                    Modifier.fillMaxWidth().heightIn(min = 48.dp)
                        .clickable(enabled = active && !model.busy, role = Role.Button) { navigate(parentTask) }
                        .padding(horizontal = 4.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    SubtaskMark()
                    Text("Subtask of", color = MutedInk, style = MaterialTheme.typography.bodySmall)
                    Text(parentTask.title, color = SecondaryInk, style = MaterialTheme.typography.bodyMedium,
                        maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
            }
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
                    enabled = active && !model.busy,
                    singleLine = true,
                    style = MaterialTheme.typography.titleLarge.copy(fontWeight = FontWeight.Normal),
                )
            }
            TaskProperties(
                status, priority, due, enabled = active && !model.busy,
                onStatus = { status = it }, onPriority = { priority = it }, onDue = { due = it },
            )
            if (task.parentId == null) {
                Surface(color = AppSurface, shape = RoundedCornerShape(topStart = 7.dp, topEnd = 7.dp)) {
                    Text("Subtasks", Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, top = 14.dp, bottom = 8.dp),
                        style = MaterialTheme.typography.bodyMedium)
                }
                subtasks.forEach { child ->
                    Surface(color = AppSurface) {
                        Box(Modifier.fillMaxWidth().padding(horizontal = 12.dp)) {
                            TaskRow(
                                child, active && !model.busy, model.completingTaskId == child.id,
                                { model.toggle(child) }, compact = true,
                            ) { navigate(child) }
                        }
                    }
                }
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
                            enabled = active && !model.busy,
                            contentPadding = PaddingValues(horizontal = 6.dp),
                            colors = ButtonDefaults.textButtonColors(contentColor = SecondaryInk),
                        ) {
                            Icon(painterResource(R.drawable.gravity_square_plus), null, Modifier.size(16.dp), tint = SecondaryInk)
                            Text("New subtask", Modifier.padding(start = 8.dp))
                        }
                    }
                }
            }
            Surface(Modifier.fillMaxWidth(), color = AppSurface, shape = RoundedCornerShape(7.dp)) {
                Column(Modifier.padding(16.dp)) {
                    TaskPropertyLabel(R.drawable.task_description, "Description")
                    DescriptionEditor(
                        value = description,
                        savedValue = savedDescription,
                        listColor = model.lists.firstOrNull { it.id == parent }?.color ?: "#9271df",
                        enabled = active && !model.busy,
                        saving = model.savingDescriptionTaskId == task.id,
                        modifier = Modifier.padding(top = 10.dp),
                        onChange = { description = it },
                        onSave = { value ->
                            if (value != savedDescription) {
                                navigationError = null
                                description = value
                                model.saveTaskDescription(task.id, value) { savedDescription = it }
                            }
                        },
                    )
                }
            }
        }
    }
    if (active && moveOpen) AlertDialog(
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
    if (active && discard) AlertDialog(
        onDismissRequest = { discard = false },
        containerColor = AppSurface,
        title = { Text("Discard changes?") },
        text = { Text("Your unsaved changes will be lost.") },
        confirmButton = {
            TextButton(onClick = {
                discard = false
                if (returnToParentOnDiscard && parentTask != null) openTask(parentTask) else close()
            }) { Text("Discard") }
        },
        dismissButton = { TextButton(onClick = { discard = false }) { Text("Keep editing") } },
    )
    if (active && deleting) {
        val cancel = { deleting = false; model.dismissError() }
        val label = if (task.parentId == null) "Delete task" else "Delete subtask"
        AlertDialog(
            onDismissRequest = { if (!model.busy) cancel() },
            containerColor = AppSurface,
            title = { Text("$label?") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(if (subtasks.isEmpty()) "“${savedTask.title}” will be permanently deleted."
                        else "“${savedTask.title}” and its subtasks will be permanently deleted.")
                    model.error?.let { SettingsFeedback(it, isError = true) }
                }
            },
            confirmButton = {
                TextButton(
                    enabled = active && !model.busy,
                    colors = ButtonDefaults.textButtonColors(contentColor = MaterialTheme.colorScheme.error),
                    onClick = {
                        model.deleteTask(task) {
                            deleting = false
                            if (parentTask == null) close() else openTask(parentTask)
                        }
                    },
                ) { Text(if (model.busy) "Deleting…" else label) }
            },
            dismissButton = { TextButton(onClick = cancel, enabled = active && !model.busy) { Text("Cancel") } },
        )
    }
    if (active && newSubtask) {
        NewTaskDialog(model, status = "Backlog", parentTask = savedTask) {
            model.dismissError()
            newSubtask = false
        }
    }
}
