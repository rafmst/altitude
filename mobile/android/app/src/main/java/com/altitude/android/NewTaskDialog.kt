package com.altitude.android

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import android.view.Gravity
import android.view.WindowManager
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.window.DialogWindowProvider
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.compose.ui.window.PopupProperties

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun NewTaskDialog(model: WorkspaceViewModel, status: String, close: () -> Unit) {
    val listId = remember { model.listId } ?: return
    val accent = MaterialTheme.colorScheme.primary
    var title by remember { mutableStateOf("") }
    var priority by remember { mutableStateOf("None") }
    var due by remember { mutableStateOf<java.time.LocalDate?>(null) }
    var dateOpen by remember { mutableStateOf(false) }
    var discard by remember { mutableStateOf(false) }
    val focus = remember { FocusRequester() }
    val keyboard = LocalSoftwareKeyboardController.current
    fun save() {
        if (!model.busy && title.isNotBlank()) {
            model.saveTask(null, title, "", status, priority, due?.toString().orEmpty(), listId, close)
        }
    }
    fun dismiss() {
        if (!model.busy) {
            if (title.isNotBlank() || priority != "None" || due != null) discard = true else close()
        }
    }
    Dialog(onDismissRequest = { dismiss() }, properties = DialogProperties(dismissOnBackPress = false, usePlatformDefaultWidth = false, decorFitsSystemWindows = true)) {
        BackHandler { dismiss() }
        val view = LocalView.current
        SideEffect {
            // The dialog has its own window; the activity's adjustResize does not apply here.
            (view.parent as? DialogWindowProvider)?.window?.apply {
                setGravity(Gravity.BOTTOM)
                setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE)
                setLayout(WindowManager.LayoutParams.MATCH_PARENT, WindowManager.LayoutParams.WRAP_CONTENT)
            }
        }
        Box(
            modifier = Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 8.dp),
            contentAlignment = Alignment.BottomCenter,
        ) {
        Surface(
            modifier = Modifier.fillMaxWidth(),
            shape = RoundedCornerShape(24.dp),
            color = AppSurface,
        ) {
            Column(Modifier.padding(horizontal = 20.dp, vertical = 18.dp)) {
            BasicTextField(
                value = title,
                onValueChange = { if (it.length <= 240) title = it },
                textStyle = MaterialTheme.typography.bodyLarge.copy(color = Ink),
                cursorBrush = SolidColor(accent),
                decorationBox = { field ->
                    Box {
                        if (title.isEmpty()) Text("Task title", color = MutedInk, style = MaterialTheme.typography.bodyLarge)
                        field()
                    }
                },
                singleLine = true,
                readOnly = model.busy,
                modifier = Modifier.fillMaxWidth().heightIn(min = 24.dp).focusRequester(focus)
                    .semantics { contentDescription = "Task title" },
                keyboardOptions = KeyboardOptions(
                    capitalization = KeyboardCapitalization.Sentences,
                    imeAction = ImeAction.Done
                ),
                keyboardActions = KeyboardActions(onDone = { save() }),
            )
            Row(Modifier.fillMaxWidth().padding(top = 12.dp), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                PriorityControl(priority, !model.busy, compact = true) { priority = it }
                Box {
                    OutlinedButton(onClick = { dateOpen = true }, enabled = !model.busy,
                        modifier = Modifier.height(32.dp),
                        colors = ButtonDefaults.outlinedButtonColors(contentColor = accent),
                        shape = RoundedCornerShape(6.dp),
                        contentPadding = PaddingValues(horizontal = 10.dp, vertical = 0.dp)) {
                        Text(due?.format(java.time.format.DateTimeFormatter.ofPattern("MMM d", java.util.Locale.getDefault())) ?: "Due date", maxLines = 1)
                    }

                }
                Spacer(Modifier.weight(1f))
                Button(
                    onClick = { save() },
                    enabled = !model.busy && title.isNotBlank(),
                    shape = RoundedCornerShape(6.dp),
                    colors = ButtonDefaults.buttonColors(containerColor = accent, contentColor = MaterialTheme.colorScheme.onPrimary),
                    contentPadding = PaddingValues(horizontal = 12.dp, vertical = 0.dp),
                    modifier = Modifier.height(36.dp).semantics { contentDescription = "Save task" },
                ) {
                    if (model.busy) CircularProgressIndicator(Modifier.size(18.dp), color = accent, strokeWidth = 2.dp)
                    else Icon(painterResource(R.drawable.gravity_check), contentDescription = null, modifier = Modifier.size(20.dp))
                }
            }
            model.error?.let { Text(it, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall, modifier = Modifier.padding(top = 8.dp)) }
            }
        }
            if (dateOpen) DueDatePopup(due, accent, dismiss = { dateOpen = false }) { due = it; dateOpen = false }
        }
        LaunchedEffect(Unit) {
            focus.requestFocus()
            keyboard?.show()
        }
        if (discard) AlertDialog(
            onDismissRequest = { discard = false },
            containerColor = AppSurface,
            title = { Text("Discard task?") },
            text = { Text("Your unsaved task title will be lost.") },
            confirmButton = { TextButton(onClick = close) { Text("Discard") } },
            dismissButton = { TextButton(onClick = { discard = false }) { Text("Keep editing") } },
        )
    }
}
