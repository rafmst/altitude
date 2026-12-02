package com.altitude.android

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp

@Composable
fun ServerConnectionScreen(model: WorkspaceViewModel) {
    var input by rememberSaveable { mutableStateOf(model.serverUrl ?: BuildConfig.API_URL.removeSuffix("/api")) }
    BackHandler(enabled = model.serverUrl != null) { model.cancelServerChange() }
    Box(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(24.dp), contentAlignment = Alignment.Center) {
        Column(Modifier.widthIn(max = 440.dp).fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(18.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                BrandMark(Modifier.size(36.dp))
                Text("Altitude", Modifier.padding(start = 11.dp), style = MaterialTheme.typography.titleLarge)
            }
            Text("Connect to your server", style = MaterialTheme.typography.headlineMedium)
            Text("Choose where your lists and tasks are hosted.", color = MutedInk)
            OutlinedTextField(input, { input = it }, modifier = Modifier.fillMaxWidth(),
                label = { Text("Server URL") }, placeholder = { Text("http://your-server:8788") },
                singleLine = true, enabled = !model.busy,
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Uri))
            Text("Include HTTP or HTTPS and the app’s port. HTTP works with private LAN or Tailscale servers. Your choice is saved on this device.", color = MutedInk, style = MaterialTheme.typography.bodySmall)
            if (model.serverUrl != null) Text("Connecting signs you out of the previous server on this device.", color = MutedInk, style = MaterialTheme.typography.bodySmall)
            OutlinedButton(onClick = { model.connectServer(input) }, enabled = !model.busy && input.isNotBlank(), modifier = Modifier.fillMaxWidth()) {
                Text(if (model.busy) "Connecting…" else "Connect")
            }
            if (model.serverUrl != null) TextButton(onClick = model::cancelServerChange, enabled = !model.busy, modifier = Modifier.align(Alignment.CenterHorizontally)) { Text("Cancel") }
        }
    }
}
