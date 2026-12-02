package com.altitude.android

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch

@Composable
internal fun ProfileSettings(model: WorkspaceViewModel, onDirty: (Boolean) -> Unit) {
    var name by rememberSaveable(model.userEmail) { mutableStateOf(model.userName) }
    // Only the prepared thumbnail (at most 48 KB) goes into saved state.
    var avatar by rememberSaveable(model.userEmail) { mutableStateOf(model.userAvatar) }
    var preparing by remember { mutableStateOf(false) }
    var saved by rememberSaveable { mutableStateOf(false) }
    var photoError by remember { mutableStateOf<String?>(null) }
    val dirty = name != model.userName || avatar != model.userAvatar
    SideEffect { onDirty(dirty) }
    val enabled = !model.busy && !preparing
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val picker = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri != null) {
            preparing = true
            photoError = null
            scope.launch {
                try {
                    avatar = prepareAvatar(context.contentResolver, uri)
                    saved = false
                } catch (e: CancellationException) {
                    throw e
                } catch (e: Exception) {
                    photoError = e.message ?: "Could not prepare this image."
                } finally {
                    preparing = false
                }
            }
        }
    }

    SettingsCard {
        Text("Your profile is shared across all workspaces.", color = SecondaryInk)
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            UserAvatar(name, model.userEmail, avatar, size = 56.dp)
            Column(Modifier.weight(1f)) {
                OutlinedButton(onClick = { picker.launch(arrayOf("image/png", "image/jpeg", "image/webp")) }, enabled = enabled) {
                    Text(if (preparing) "Preparing image…" else "Choose avatar")
                }
                if (avatar != null) {
                    TextButton(onClick = { avatar = null; photoError = null; saved = false }, enabled = enabled) {
                        Text("Remove photo")
                    }
                }
            }
        }
        Text("PNG, JPEG or WebP up to 5 MB. The image is cropped to a square.", style = MaterialTheme.typography.bodySmall, color = SecondaryInk)
        photoError?.let { SettingsFeedback(it, isError = true) }
        OutlinedTextField(name, { name = it.take(120); saved = false }, Modifier.fillMaxWidth(),
            label = { Text("Name") }, enabled = enabled, singleLine = true,
            keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences))
        OutlinedTextField(model.userEmail, {}, Modifier.fillMaxWidth(), label = { Text("Email") },
            readOnly = true, singleLine = true, supportingText = { Text("Your email is used to sign in.") })
        Button(onClick = {
            model.saveProfile(name, avatar) {
                name = model.userName
                avatar = model.userAvatar
                saved = true
            }
        }, enabled = enabled && dirty && name.isNotBlank()) { Text("Save profile") }
        if (saved) SettingsFeedback("Profile saved")
    }
    SettingsCard {
        Text("End your session on this device.", color = SecondaryInk)
        OutlinedButton(onClick = model::logout, enabled = enabled) { Text("Sign out") }
    }
}

@Composable
internal fun PasswordSettings(model: WorkspaceViewModel) {
    var current by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var confirmation by remember { mutableStateOf("") }
    var saved by rememberSaveable { mutableStateOf(false) }
    val passwordLength = password.toByteArray(Charsets.UTF_8).size
    val mismatch = confirmation.isNotEmpty() && password != confirmation
    val enabled = !model.busy
    SettingsCard {
        Text("Use a password of at least 12 characters. Changing your password signs out other sessions.", color = SecondaryInk)
        AuthField("Current password", current, { current = it.take(128); saved = false }, enabled, secret = true)
        AuthField("New password", password, { password = it.take(128); saved = false }, enabled, secret = true)
        AuthField("Confirm new password", confirmation, { confirmation = it.take(128); saved = false }, enabled, secret = true)
        when {
            mismatch -> SettingsFeedback("Passwords do not match.", isError = true)
            passwordLength > 128 -> SettingsFeedback("The password exceeds the server’s 128-byte limit.", isError = true)
            saved -> SettingsFeedback("Password updated")
        }
        Button(onClick = {
            model.changePassword(current, password, confirmation) {
                current = ""
                password = ""
                confirmation = ""
                saved = true
            }
        }, enabled = enabled && current.toByteArray(Charsets.UTF_8).size in 1..128 &&
            passwordLength in 12..128 && confirmation == password && password != current) {
            Text("Change password")
        }
        if (password.isNotEmpty() && password == current) {
            SettingsFeedback("Choose a different new password.", isError = true)
        }
    }
}

@Composable
internal fun SettingsFeedback(text: String, isError: Boolean = false) {
    Text(text, Modifier.semantics { liveRegion = LiveRegionMode.Polite },
        style = MaterialTheme.typography.bodySmall,
        color = if (isError) MaterialTheme.colorScheme.error else SecondaryInk)
}
