package com.altitude.android

import android.graphics.Color
import android.os.Build
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.viewModels
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.SideEffect
import androidx.compose.ui.Modifier
import androidx.core.view.WindowCompat

class MainActivity : ComponentActivity() {
    private val model: WorkspaceViewModel by viewModels()
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        WindowCompat.setDecorFitsSystemWindows(window, false)
        @Suppress("DEPRECATION")
        window.statusBarColor = Color.TRANSPARENT
        @Suppress("DEPRECATION")
        window.navigationBarColor = Color.TRANSPARENT
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            window.isNavigationBarContrastEnforced = false
        }
        setContent {
            AltitudeTheme(model.theme) {
                val dark = IsDarkPalette
                SideEffect {
                    WindowCompat.getInsetsController(window, window.decorView).apply {
                        isAppearanceLightStatusBars = !dark
                        isAppearanceLightNavigationBars = !dark
                    }
                }
                Surface(Modifier.fillMaxSize()) {
                    if (model.signedIn && !model.editingServer && model.serverUrl != null) {
                        WorkspaceScreen(model)
                    } else Column(Modifier.safeDrawingPadding().imePadding()) {
                        if (model.showLoading) LoadingBar()
                        model.error?.let { ErrorBanner(it, model::dismissError) }
                        if (model.serverUrl == null || model.editingServer) ServerConnectionScreen(model)
                        else SignInScreen(model)
                    }
                }
            }
        }
    }
}
