package com.altitude.android

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.viewModels
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.ui.Modifier

class MainActivity : ComponentActivity() {
    private val model: WorkspaceViewModel by viewModels()
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            AltitudeTheme {
                Surface(Modifier.fillMaxSize()) {
                    Column(Modifier.safeDrawingPadding().imePadding()) {
                        if (model.showLoading) LinearProgressIndicator(Modifier.fillMaxWidth(), color = Accent)
                        model.error?.let { ErrorBanner(it, model::dismissError) }
                        if (model.serverUrl == null || model.editingServer) ServerConnectionScreen(model)
                        else if (model.signedIn) WorkspaceScreen(model) else SignInScreen(model)
                    }
                }
            }
        }
    }
}
