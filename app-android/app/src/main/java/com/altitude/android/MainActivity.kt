package com.altitude.android

import android.Manifest
import android.content.Intent
import android.graphics.Color
import android.os.Build
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.activity.viewModels
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import kotlinx.coroutines.flow.first
import androidx.compose.ui.Modifier
import androidx.core.view.WindowCompat

class MainActivity : ComponentActivity() {
    private val model: WorkspaceViewModel by viewModels()
    private var pushIntent by mutableStateOf<Intent?>(null)
    private var resumeCount by mutableIntStateOf(0)
    private val pushPermission = registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        if (granted) AndroidPush.refreshToken(this)
    }

    override fun onResume() {
        super.onResume()
        resumeCount++
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        capturePush(intent)
    }

    private fun capturePush(intent: Intent) {
        if (intent.data?.scheme == "altitude-push") {
            pushIntent = Intent(intent)
            intent.data = null
            intent.removeExtra(AndroidPush.registrationExtra)
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        capturePush(intent)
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
                        val token by AndroidPush.token.collectAsState()
                        LaunchedEffect(resumeCount) {
                            if (!AndroidPush.available(this@MainActivity)) return@LaunchedEffect
                            if (AndroidPush.allowed(this@MainActivity)) {
                                AndroidPush.refreshToken(this@MainActivity)
                            } else if (Build.VERSION.SDK_INT >= 33 && AndroidPush.requestPermissionOnce(this@MainActivity)) {
                                pushPermission.launch(Manifest.permission.POST_NOTIFICATIONS)
                            }
                        }
                        LaunchedEffect(token, resumeCount) {
                            val activeToken = token ?: return@LaunchedEffect
                            snapshotFlow { model.busy }.first { !it }
                            model.registerAndroidPush(activeToken)
                        }
                        val pending = pushIntent?.takeIf {
                            it.getStringExtra(AndroidPush.registrationExtra) == AndroidPush.currentRegistration(this@MainActivity)
                        }?.data?.lastPathSegment?.toLongOrNull()?.takeIf { it > 0 }
                        WorkspaceScreen(model, pending) { pushIntent = null }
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
