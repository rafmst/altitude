package com.altitude.android

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.ExitToApp
import androidx.compose.material.icons.filled.Info
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun AppSettingsScreen(model: WorkspaceViewModel, onBack: () -> Unit) {
    var aboutOpen by rememberSaveable { mutableStateOf(false) }
    fun back() { if (aboutOpen) aboutOpen = false else onBack() }
    BackHandler { back() }
    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text(if (aboutOpen) "About the app" else "Settings") },
                navigationIcon = {
                    IconButton(onClick = { back() }) {
                        Icon(Icons.AutoMirrored.Filled.ArrowBack, "Back")
                    }
                },
            )
        },
    ) { padding ->
        Column(
            Modifier.fillMaxSize().padding(padding).verticalScroll(rememberScrollState()).padding(20.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            if (aboutOpen) {
                Text("Altitude", style = MaterialTheme.typography.headlineSmall)
                Text("A personal space for lists and tasks.", color = MutedInk)
                HorizontalDivider(color = Border)
                Text("Version ${BuildConfig.VERSION_NAME}")
                Text("Build ${BuildConfig.VERSION_CODE}", color = MutedInk)
            } else {
                Text("Server", style = MaterialTheme.typography.titleMedium)
                Text(model.serverUrl.orEmpty().removeSuffix("/api"), color = MutedInk)
                TextButton(onClick = model::changeServer, enabled = !model.busy) { Text("Change server") }
                HorizontalDivider(color = Border)
                TextButton(onClick = { aboutOpen = true }) {
                    Icon(Icons.Default.Info, null, Modifier.size(18.dp))
                    Text("About the app", Modifier.padding(start = 8.dp))
                }
                HorizontalDivider(color = Border)
                TextButton(onClick = model::logout, enabled = !model.busy) {
                    Icon(Icons.AutoMirrored.Filled.ExitToApp, null, Modifier.size(18.dp))
                    Text("Sign out", Modifier.padding(start = 8.dp))
                }
            }
        }
    }
}
