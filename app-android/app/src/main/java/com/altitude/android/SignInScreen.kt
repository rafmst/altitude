package com.altitude.android

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.unit.dp

@Composable
fun SignInScreen(model: WorkspaceViewModel) {
    var register by rememberSaveable { mutableStateOf(false) }
    var name by rememberSaveable { mutableStateOf("") }
    var email by rememberSaveable { mutableStateOf("") }
    // Credentials remain in memory, excluded from saved instance state.
    var password by remember { mutableStateOf("") }
    var confirmation by remember { mutableStateOf("") }
    val resetStep = model.passwordResetStep
    BackHandler(enabled = resetStep != null) { model.cancelPasswordReset() }
    Surface(color = AppSurface, modifier = Modifier.fillMaxSize()) {
        Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
            LazyColumn(Modifier.widthIn(max = 440.dp).fillMaxWidth(), contentPadding = PaddingValues(horizontal = 24.dp, vertical = 32.dp), verticalArrangement = Arrangement.Center) {
                item {
                    Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(18.dp)) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            BrandMark(Modifier.size(36.dp)); Spacer(Modifier.width(11.dp))
                            Text("Altitude", style = MaterialTheme.typography.titleLarge)
                        }
                        if (resetStep != null) {
                            key(resetStep) {
                                PasswordResetContent(model, resetStep, email) { email = it }
                            }
                        } else {
                            Column(Modifier.padding(top = 12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                Text(if (register) "Create your account" else "Welcome back", style = MaterialTheme.typography.headlineMedium)
                                Text(if (register) "A simple space for your lists and tasks." else "Sign in to your lists and tasks.", style = MaterialTheme.typography.bodyMedium, color = MutedInk)
                            }
                            if (!register && model.passwordResetComplete) {
                                SettingsFeedback("Password updated. Sign in with your new password.")
                            }
                            Text(model.serverUrl.orEmpty().removeSuffix("/api"), color = MutedInk, style = MaterialTheme.typography.bodySmall)
                            TextButton(onClick = model::changeServer, enabled = !model.busy) { Text("Change server") }
                            if (register) AuthField("Name", name, { name = it }, !model.busy)
                            AuthField("Email", email, { email = it }, !model.busy, keyboardType = KeyboardType.Email)
                            key(register) {
                                AuthField("Password", password, { password = it }, !model.busy, secret = true)
                                if (register) AuthField("Confirm password", confirmation, { confirmation = it }, !model.busy, secret = true)
                            }
                            if (!register) {
                                TextButton(
                                    onClick = {
                                        password = ""
                                        confirmation = ""
                                        model.beginPasswordReset()
                                    },
                                    enabled = !model.busy,
                                    modifier = Modifier.align(Alignment.End),
                                    contentPadding = PaddingValues(horizontal = 8.dp),
                                ) { Text("Forgot password?") }
                            }
                            AuthSubmitButton(
                                label = if (register) "Create account" else "Sign in",
                                busy = model.busy,
                                enabled = email.isNotBlank() && password.isNotBlank() &&
                                    (!register || (name.isNotBlank() && password == confirmation)),
                            ) { model.authenticate(register, name, email, password, confirmation) }
                            TextButton(onClick = { register = !register; model.cancelPasswordReset() }, enabled = !model.busy, modifier = Modifier.align(Alignment.CenterHorizontally), contentPadding = PaddingValues(0.dp)) {
                                Text(if (register) "Already have an account? Sign in" else "New here? Create an account", style = MaterialTheme.typography.bodySmall, color = SecondaryInk)
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
internal fun AuthField(
    label: String,
    value: String,
    change: (String) -> Unit,
    enabled: Boolean,
    secret: Boolean = false,
    keyboardType: KeyboardType = KeyboardType.Text,
    placeholder: String = when {
        label == "Email" -> "you@example.com"
        secret -> "Enter your password"
        else -> "Your name"
    },
) {
    var visible by remember { mutableStateOf(false) }
    Column(verticalArrangement = Arrangement.spacedBy(7.dp)) {
        Text(label, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Medium)
        OutlinedTextField(value, change, modifier = Modifier.fillMaxWidth(), singleLine = true, enabled = enabled,
            placeholder = { Text(placeholder, style = MaterialTheme.typography.bodyMedium, color = MutedInk) },
            visualTransformation = if (secret && !visible) PasswordVisualTransformation() else androidx.compose.ui.text.input.VisualTransformation.None,
            trailingIcon = if (secret) ({
                IconButton(onClick = { visible = !visible }, enabled = enabled,
                    modifier = Modifier.semantics { contentDescription = "${if (visible) "Hide" else "Show"} ${label.lowercase()}" }) {
                    PasswordEye(visible, if (enabled) SecondaryInk else MutedInk)
                }
            }) else null,
            keyboardOptions = KeyboardOptions(
                capitalization = if (!secret && keyboardType == KeyboardType.Text) {
                    KeyboardCapitalization.Sentences
                } else {
                    KeyboardCapitalization.None
                },
                keyboardType = if (secret) KeyboardType.Password else keyboardType
            ),
            colors = OutlinedTextFieldDefaults.colors(unfocusedBorderColor = Border, focusedBorderColor = SecondaryInk),
            shape = RoundedCornerShape(12.dp))
    }
}

@Composable
internal fun AuthSubmitButton(label: String, busy: Boolean, enabled: Boolean, onClick: () -> Unit) {
    OutlinedButton(
        onClick = onClick,
        enabled = enabled && !busy,
        modifier = Modifier.fillMaxWidth().heightIn(min = 46.dp),
        shape = RoundedCornerShape(12.dp),
        border = BorderStroke(1.dp, Border),
        colors = ButtonDefaults.outlinedButtonColors(containerColor = Sidebar, contentColor = SecondaryInk),
    ) {
        Text(if (busy) "Just a moment…" else label)
        Spacer(Modifier.width(6.dp))
        DesktopSubmitArrow()
    }
}

@Composable
private fun PasswordEye(visible: Boolean, color: Color) {
    val icon = if (visible) R.drawable.gravity_eye_slash else R.drawable.gravity_eye
    Icon(painterResource(icon), null, Modifier.size(20.dp), tint = color)
}

@Composable
internal fun DesktopSubmitArrow() {
    Icon(painterResource(R.drawable.gravity_arrow_up_right), null, Modifier.size(15.dp))
}
