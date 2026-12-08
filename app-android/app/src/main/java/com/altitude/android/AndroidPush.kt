package com.altitude.android

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import com.google.firebase.FirebaseApp
import com.google.firebase.messaging.FirebaseMessaging
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage
import kotlinx.coroutines.flow.MutableStateFlow
import java.util.UUID

internal object AndroidPush {
    const val channelId = "workspace-activity"
    const val registrationExtra = "altitude.push.registration"

    val token = MutableStateFlow<String?>(null)

    private fun preferences(context: Context) = context.getSharedPreferences("android_push", Context.MODE_PRIVATE)

    fun available(context: Context) = FirebaseApp.getApps(context).isNotEmpty()

    fun allowed(context: Context) =
        (Build.VERSION.SDK_INT < 33 ||
            context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED) &&
            context.getSystemService(NotificationManager::class.java).areNotificationsEnabled()

    fun requestPermissionOnce(context: Context): Boolean {
        val preferences = preferences(context)
        if (preferences.getBoolean("permission_prompted", false)) return false
        preferences.edit().putBoolean("permission_prompted", true).apply()
        return true
    }

    fun refreshToken(context: Context) {
        if (!available(context) || !allowed(context)) return
        FirebaseMessaging.getInstance().token.addOnSuccessListener { token.value = it }
    }

    fun currentRegistration(context: Context) = preferences(context).getString("registration", null)

    fun registration(context: Context): String =
        currentRegistration(context) ?: UUID.randomUUID().toString().also {
            preferences(context).edit().putString("registration", it).apply()
        }

    fun clearRegistration(context: Context) {
        preferences(context).edit().remove("registration").apply()
        context.getSystemService(NotificationManager::class.java).cancelAll()
    }

    fun dismiss(context: Context, id: Long) {
        context.getSystemService(NotificationManager::class.java).cancel(id.toString(), 0)
    }
}

class AltitudeMessagingService : FirebaseMessagingService() {
    override fun onNewToken(token: String) {
        AndroidPush.token.value = token
    }

    override fun onMessageReceived(message: RemoteMessage) {
        val registration = message.data["registration_id"] ?: return
        if (registration != AndroidPush.currentRegistration(this) || !AndroidPush.allowed(this)) return
        val id = message.data["notification_id"]?.toLongOrNull()?.takeIf { it > 0 } ?: return
        val text = when (message.data["kind"]) {
            "workspace_invited" -> "New workspace invitation"
            "task_completed" -> "A workspace task was completed"
            else -> return
        }
        val manager = getSystemService(NotificationManager::class.java)
        manager.createNotificationChannel(
            NotificationChannel(AndroidPush.channelId, "Workspace activity", NotificationManager.IMPORTANCE_DEFAULT),
        )
        val open = Intent(this, MainActivity::class.java)
            .setData(Uri.parse("altitude-push://notification/$id"))
            .putExtra(AndroidPush.registrationExtra, registration)
            .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
        val tap = PendingIntent.getActivity(this, 0, open, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        manager.notify(
            id.toString(), 0,
            Notification.Builder(this, AndroidPush.channelId)
                .setSmallIcon(R.drawable.gravity_bell)
                .setContentTitle("Altitude")
                .setContentText(text)
                .setContentIntent(tap)
                .setVisibility(Notification.VISIBILITY_PRIVATE)
                .setAutoCancel(true)
                .build(),
        )
    }
}
