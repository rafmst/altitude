package com.altitude.android

import androidx.compose.foundation.Canvas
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
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp

@Composable
fun SignInScreen(model: WorkspaceViewModel) {
    var register by rememberSaveable { mutableStateOf(false) }
    var name by rememberSaveable { mutableStateOf("") }
    var email by rememberSaveable { mutableStateOf("") }
    // Credentials remain in memory, excluded from saved instance state.
    var password by remember { mutableStateOf("") }
    var confirmation by remember { mutableStateOf("") }
    Surface(color = Color.White, modifier = Modifier.fillMaxSize()) {
        Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
            LazyColumn(Modifier.widthIn(max = 440.dp).fillMaxWidth(), contentPadding = PaddingValues(horizontal = 24.dp, vertical = 32.dp), verticalArrangement = Arrangement.Center) {
                item {
                    Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(18.dp)) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            BrandMark(Modifier.size(36.dp)); Spacer(Modifier.width(11.dp))
                            Text("Altitude", style = MaterialTheme.typography.titleLarge)
                        }
                        Column(Modifier.padding(top = 12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            Text(if (register) "Create your account" else "Welcome back", style = MaterialTheme.typography.headlineMedium)
                            Text(if (register) "A simple space for your lists and tasks." else "Sign in to your lists and tasks.", style = MaterialTheme.typography.bodyMedium, color = MutedInk)
                        }
                        Text(model.serverUrl.orEmpty().removeSuffix("/api"), color = MutedInk, style = MaterialTheme.typography.bodySmall)
                        TextButton(onClick = model::changeServer, enabled = !model.busy) { Text("Change server") }
                        if (register) AuthField("Name", name, { name = it }, !model.busy)
                        AuthField("Email", email, { email = it }, !model.busy, keyboardType = KeyboardType.Email)
                        key(register) {
                            AuthField("Password", password, { password = it }, !model.busy, secret = true)
                            if (register) AuthField("Confirm password", confirmation, { confirmation = it }, !model.busy, secret = true)
                        }
                        OutlinedButton(onClick = { model.authenticate(register, name, email, password, confirmation) }, enabled = !model.busy && email.isNotBlank() && password.isNotBlank() && (!register || (name.isNotBlank() && password == confirmation)), modifier = Modifier.fillMaxWidth().heightIn(min = 46.dp),
                            shape = RoundedCornerShape(12.dp), border = BorderStroke(1.dp, Border),
                            colors = ButtonDefaults.outlinedButtonColors(containerColor = Sidebar, contentColor = SecondaryInk)) {
                            Text(if (model.busy) "Just a moment…" else if (register) "Create account" else "Sign in")
                            Spacer(Modifier.width(6.dp))
                            DesktopSubmitArrow()
                        }
                        TextButton(onClick = { register = !register; model.dismissError() }, enabled = !model.busy, modifier = Modifier.align(Alignment.CenterHorizontally), contentPadding = PaddingValues(0.dp)) {
                            Text(if (register) "Already have an account? Sign in" else "New here? Create an account", style = MaterialTheme.typography.bodySmall, color = SecondaryInk)
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun AuthField(label: String, value: String, change: (String) -> Unit, enabled: Boolean, secret: Boolean = false, keyboardType: KeyboardType = KeyboardType.Text) {
    var visible by remember { mutableStateOf(false) }
    Column(verticalArrangement = Arrangement.spacedBy(7.dp)) {
        Text(label, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Medium)
        OutlinedTextField(value, change, modifier = Modifier.fillMaxWidth(), singleLine = true, enabled = enabled,
            placeholder = { Text(if (label == "Email") "you@example.com" else if (secret) "Enter your password" else "Your name", style = MaterialTheme.typography.bodyMedium, color = MutedInk) },
            visualTransformation = if (secret && !visible) PasswordVisualTransformation() else androidx.compose.ui.text.input.VisualTransformation.None,
            trailingIcon = if (secret) ({
                IconButton(onClick = { visible = !visible }, enabled = enabled,
                    modifier = Modifier.semantics { contentDescription = "${if (visible) "Hide" else "Show"} ${label.lowercase()}" }) {
                    PasswordEye(visible, if (enabled) SecondaryInk else MutedInk)
                }
            }) else null,
            keyboardOptions = KeyboardOptions(keyboardType = if (secret) KeyboardType.Password else keyboardType),
            colors = OutlinedTextFieldDefaults.colors(unfocusedBorderColor = Border, focusedBorderColor = SecondaryInk),
            shape = RoundedCornerShape(12.dp))
    }
}


@Composable
private fun PasswordEye(visible: Boolean, color: Color) {
    Canvas(Modifier.size(20.dp)) {
        val line = 1.5.dp.toPx()
        val eye = Path().apply {
            moveTo(size.width * .05f, size.height * .5f)
            cubicTo(size.width * .3f, size.height * .1f, size.width * .7f, size.height * .1f, size.width * .95f, size.height * .5f)
            cubicTo(size.width * .7f, size.height * .9f, size.width * .3f, size.height * .9f, size.width * .05f, size.height * .5f)
            close()
        }
        drawPath(eye, color, style = Stroke(line))
        drawCircle(color, size.width * .13f, style = Stroke(line))
        if (visible) drawLine(color, Offset(size.width * .12f, size.height * .1f), Offset(size.width * .88f, size.height * .9f), line, cap = StrokeCap.Round)
    }
}

@Composable
internal fun DesktopSubmitArrow() {
    val color = LocalContentColor.current
    Canvas(Modifier.size(15.dp)) {
        val line = 1.5.dp.toPx()
        drawLine(color, Offset(size.width * .25f, size.height * .75f), Offset(size.width * .75f, size.height * .25f), line, cap = StrokeCap.Round)
        drawLine(color, Offset(size.width * .25f, size.height * .25f), Offset(size.width * .75f, size.height * .25f), line, cap = StrokeCap.Round)
        drawLine(color, Offset(size.width * .75f, size.height * .25f), Offset(size.width * .75f, size.height * .75f), line, cap = StrokeCap.Round)
    }
}
