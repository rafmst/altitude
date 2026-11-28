package com.altitude.android

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.viewModels
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.SideEffect
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.toArgb
import androidx.core.view.WindowCompat

class MainActivity : ComponentActivity() {
    private val model: WorkspaceViewModel by viewModels()
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            AltitudeTheme(model.theme) {
                val dark = IsDarkPalette
                val systemBarColor = AppSurface.toArgb()
                SideEffect {
                    WindowCompat.getInsetsController(window, window.decorView).apply {
                        isAppearanceLightStatusBars = !dark
                        isAppearanceLightNavigationBars = !dark
                    }
                    @Suppress("DEPRECATION")
                    window.statusBarColor = systemBarColor
                    @Suppress("DEPRECATION")
                    window.navigationBarColor = systemBarColor
                }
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
