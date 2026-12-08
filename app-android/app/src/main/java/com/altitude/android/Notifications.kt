package com.altitude.android

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.DpOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import org.json.JSONObject
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle

internal data class WorkspaceNotification(
    val id: Long,
    val message: String,
    val createdAt: Instant,
    val invitation: Boolean,
    val invitationPending: Boolean,
)

internal fun JSONObject.workspaceNotification(): WorkspaceNotification {
    val actor = takeUnless { it.isNull("actor_name") }?.getString("actor_name")
        ?.takeIf { it.isNotBlank() } ?: "A workspace member"
    val workspace = getString("workspace_name")
    val kind = getString("kind")
    val message = when (kind) {
        "workspace_invited" -> "$actor invited you to $workspace"
        "task_completed" -> "$actor completed “${getString("task_title")}” in $workspace"
        else -> "New activity in $workspace"
    }
    return WorkspaceNotification(
        id = getLong("id"),
        message = message,
        createdAt = Instant.ofEpochSecond(getLong("created_at")),
        invitation = kind == "workspace_invited",
        invitationPending = optBoolean("invitation_pending"),
    )
}

@Composable
internal fun NotificationMenu(model: WorkspaceViewModel, openInvitations: () -> Unit) {
    var expanded by remember { mutableStateOf(false) }
    val unread = model.notifications.isNotEmpty()
    val rowShape = MaterialTheme.shapes.extraSmall
    val itemText = MaterialTheme.typography.bodyMedium.copy(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.Normal,
        fontSize = 13.sp,
        lineHeight = 18.sp,
        letterSpacing = 0.sp,
    )
    val detailText = itemText.copy(fontSize = 11.sp, lineHeight = 15.sp)
    val dateFormat = remember {
        DateTimeFormatter.ofLocalizedDateTime(FormatStyle.MEDIUM, FormatStyle.SHORT)
            .withZone(ZoneId.systemDefault())
    }

    Box {
        Surface(
            onClick = {
                expanded = true
                model.loadNotifications()
            },
            enabled = !model.busy,
            shape = rowShape,
            color = AppSurface,
            contentColor = if (expanded) Ink else MutedInk,
            border = BorderStroke(1.dp, if (expanded) MutedInk else Border),
        ) {
            Box(Modifier.size(36.dp), contentAlignment = Alignment.Center) {
                Box(Modifier.size(18.dp)) {
                    Icon(
                        painterResource(if (unread) R.drawable.gravity_bell_dot else R.drawable.gravity_bell),
                        if (unread) "Notifications (unread)" else "Notifications",
                        Modifier.fillMaxSize(),
                    )
                    if (unread) Canvas(Modifier.matchParentSize()) {
                        drawCircle(
                            Color(0xFFFF3333),
                            radius = size.width * 2 / 16,
                            center = Offset(size.width * 12.5f / 16, size.height * 3.5f / 16),
                        )
                    }
                }
            }
        }
        DropdownMenu(
            expanded = expanded,
            onDismissRequest = { expanded = false },
            modifier = Modifier.width(314.dp).heightIn(max = 360.dp),
            offset = DpOffset(0.dp, 6.dp),
            shape = MaterialTheme.shapes.large,
            containerColor = AppSurface,
            tonalElevation = 0.dp,
            shadowElevation = 8.dp,
            border = BorderStroke(1.dp, Border),
        ) {
            model.notificationError?.let { error ->
                DropdownMenuItem(
                    text = { Text("$error Retry", style = itemText) },
                    onClick = model::loadNotifications,
                    enabled = !model.busy,
                )
            }
            if (model.notifications.isEmpty() && model.notificationError == null) {
                Text(
                    if (model.loadingNotifications) "Loading notifications…" else "No unread notifications",
                    modifier = Modifier.padding(horizontal = 13.dp, vertical = 9.dp),
                    color = MutedInk,
                    style = itemText,
                )
            }
            model.notifications.forEach { notification ->
                key(notification.id) {
                    DropdownMenuItem(
                        text = {
                            Row(
                                horizontalArrangement = Arrangement.spacedBy(9.dp),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Icon(
                                    painterResource(
                                        if (notification.invitation) R.drawable.gravity_envelope
                                        else R.drawable.gravity_circle_check,
                                    ),
                                    contentDescription = null,
                                    modifier = Modifier.size(16.dp),
                                    tint = SecondaryInk,
                                )
                                Column(verticalArrangement = Arrangement.spacedBy(3.dp)) {
                                    Text(notification.message, style = itemText)
                                    Text(
                                        dateFormat.format(notification.createdAt) +
                                            if (notification.invitationPending) " · View invitation" else "",
                                        color = MutedInk,
                                        style = detailText,
                                    )
                                }
                            }
                        },
                        enabled = !model.busy,
                        onClick = {
                            model.readNotification(notification) {
                                expanded = false
                                openInvitations()
                            }
                        },
                        modifier = Modifier.padding(horizontal = 5.dp).clip(rowShape),
                        contentPadding = PaddingValues(horizontal = 8.dp, vertical = 9.dp),
                    )
                }
            }
        }
    }
}
