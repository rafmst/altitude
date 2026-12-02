package com.altitude.android

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp

@Composable
internal fun PasswordResetContent(
    model: WorkspaceViewModel,
    step: PasswordResetStep,
    email: String,
    onEmailChange: (String) -> Unit,
) {
    val title = when (step) {
        PasswordResetStep.EMAIL -> "Reset your password"
        PasswordResetStep.CODE -> "Enter your reset code"
        PasswordResetStep.PASSWORD -> "Create a new password"
    }
    Column(Modifier.padding(top = 12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(title, style = MaterialTheme.typography.headlineMedium)
        when (step) {
            PasswordResetStep.EMAIL -> Text("Enter the email address you use to sign in.", color = MutedInk)
            PasswordResetStep.CODE -> Text(
                "If there’s an account for ${model.passwordResetEmail}, you’ll receive a six-digit code. It expires after 10 minutes.",
                color = MutedInk,
            )
            PasswordResetStep.PASSWORD -> Text("Choose a password with at least 12 characters.", color = MutedInk)
        }
    }

    when (step) {
        PasswordResetStep.EMAIL -> {
            AuthField("Email", email, { onEmailChange(it.take(254)) }, !model.busy, keyboardType = KeyboardType.Email)
            AuthSubmitButton("Send reset code", model.busy, email.isNotBlank()) { model.requestPasswordReset(email) }
        }
        PasswordResetStep.CODE -> {
            // Keep the code in memory and preserve leading zeroes.
            var code by remember { mutableStateOf("") }
            AuthField(
                "Six-digit code", code, { code = it.filter { digit -> digit in '0'..'9' }.take(6) },
                !model.busy, keyboardType = KeyboardType.Number, placeholder = "000000",
            )
            AuthSubmitButton("Verify code", model.busy, code.length == 6) { model.verifyPasswordReset(code) }
            TextButton(onClick = model::beginPasswordReset, enabled = !model.busy) { Text("Request another code") }
        }
        PasswordResetStep.PASSWORD -> {
            var password by remember { mutableStateOf("") }
            var confirmation by remember { mutableStateOf("") }
            AuthField("New password", password, { password = it.take(128) }, !model.busy, secret = true)
            AuthField("Confirm new password", confirmation, { confirmation = it.take(128) }, !model.busy, secret = true)
            if (confirmation.isNotEmpty() && confirmation != password) {
                SettingsFeedback("Passwords do not match.", isError = true)
            }
            val valid = password.length >= 12 && password.toByteArray(Charsets.UTF_8).size <= 128 && confirmation == password
            AuthSubmitButton("Save new password", model.busy, valid) { model.completePasswordReset(password, confirmation) }
        }
    }
    TextButton(onClick = model::cancelPasswordReset, enabled = !model.busy) { Text("Back to sign in") }
}
