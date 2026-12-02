package com.altitude.android

import androidx.annotation.DrawableRes
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.tween
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.graphics.graphicsLayer
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.sin
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp

@Composable
internal fun LoadingBar() {
    LinearProgressIndicator(
        modifier = Modifier.fillMaxWidth(),
        color = if (IsDarkPalette) Color.White else Color.Black,
        trackColor = Border,
    )
}

@Composable
fun BrandMark(modifier: Modifier = Modifier) {
    Image(painterResource(R.drawable.altitude_logo), contentDescription = "Altitude", modifier = modifier.size(30.dp))
}

@Composable
fun SmallIconButton(@DrawableRes icon: Int, label: String, enabled: Boolean = true, onClick: () -> Unit) {
    IconButton(onClick, enabled = enabled) { Icon(painterResource(icon), label, Modifier.size(20.dp), tint = if (enabled) SecondaryInk else MutedInk.copy(alpha = .45f)) }
}

@Composable
fun StatusMark(status: String, completing: Boolean = false) {
    val splash = remember { Animatable(0f) }
    LaunchedEffect(completing) {
        splash.snapTo(0f)
        if (completing) splash.animateTo(1f, tween(500))
    }
    val done = status == "Done"
    val progress = status == "In progress"
    val fill = when {
        done -> Color(0xFF16ADA4)
        progress && IsDarkPalette -> Color(0xFF332B22)
        progress -> Color(0xFFFFF8F1)
        else -> AppSurface
    }
    val outline = when {
        done -> fill
        progress && IsDarkPalette -> Color(0xFF735B40)
        progress -> Color(0xFFF1C7A6)
        else -> Border
    }
    Box(Modifier.size(19.dp).drawBehind {
        if (completing) {
            val progress = splash.value
            val color = Color(0xFF16ADA4).copy(alpha = .7f * (1f - progress))
            val radius = (10f + 10f * progress).dp.toPx()
            drawCircle(color, radius, style = Stroke(1.5.dp.toPx()))
            repeat(8) { index ->
                val angle = index * PI / 4
                val inner = radius + 2.dp.toPx()
                val outer = inner + 3.dp.toPx()
                drawLine(color,
                    center + Offset(cos(angle).toFloat() * inner, sin(angle).toFloat() * inner),
                    center + Offset(cos(angle).toFloat() * outer, sin(angle).toFloat() * outer),
                    strokeWidth = 1.5.dp.toPx())
            }
        }
    }.graphicsLayer {
        val scale = if (completing) 1f + .16f * sin(splash.value * PI).toFloat() else 1f
        scaleX = scale; scaleY = scale
    }.background(fill, RoundedCornerShape(5.dp))
        .border(1.dp, outline, RoundedCornerShape(5.dp)), contentAlignment = Alignment.Center) {
        if (done || progress) Icon(painterResource(if (done) R.drawable.gravity_check else R.drawable.gravity_arrow_right), null, Modifier.size(13.dp), tint = if (done) Color.White else ProgressInk)
    }
}

@Composable
fun StatusBadge(status: String) {
    val color = when (status) { "Done" -> DoneInk; "In progress" -> ProgressInk; else -> SecondaryInk }
    val background = when (status) {
        "Done" -> if (IsDarkPalette) Color(0xFF203B36) else Color(0xFFDEF3EF)
        "In progress" -> if (IsDarkPalette) Color(0xFF3B3025) else Color(0xFFFFF0E3)
        else -> Sidebar
    }
    Text(status, Modifier.background(background, RoundedCornerShape(4.dp)).padding(horizontal = 7.dp, vertical = 3.dp), color = color, style = MaterialTheme.typography.labelMedium)
}

@Composable
fun ErrorBanner(message: String, dismiss: () -> Unit) {
    Surface(color = MaterialTheme.colorScheme.errorContainer) {
        Row(Modifier.fillMaxWidth().padding(start = 16.dp), verticalAlignment = Alignment.CenterVertically) {
            Text(message, Modifier.weight(1f).padding(vertical = 10.dp), style = MaterialTheme.typography.bodySmall)
            SmallIconButton(R.drawable.gravity_xmark, "Dismiss error", onClick = dismiss)
        }
    }
}

@Composable
fun Choice(label: String, options: List<String>, selected: Int, enabled: Boolean = true, onSelect: (Int) -> Unit) {
    var expanded by remember { mutableStateOf(false) }
    Box {
        OutlinedButton(onClick = { expanded = true }, enabled = enabled, modifier = Modifier.fillMaxWidth(), border = androidx.compose.foundation.BorderStroke(1.dp, Border)) {
            Text(label, color = MutedInk, modifier = Modifier.padding(end = 12.dp))
            Text(options.getOrNull(selected) ?: "Select", Modifier.weight(1f))
            Icon(painterResource(R.drawable.gravity_chevron_down), null, Modifier.size(18.dp))
        }
        DropdownMenu(expanded, { expanded = false }, containerColor = AppSurface) {
            options.forEachIndexed { index, text -> DropdownMenuItem(text = { Text(text) }, onClick = { expanded = false; onSelect(index) }) }
        }
    }
}

val SidebarControlShape = RoundedCornerShape(12.dp)

@Composable
internal fun WorkspaceAvatar(name: String, colorValue: String, shared: Boolean = false) {
    val color = listColor(colorValue)
    Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
        Box(Modifier.size(28.dp).clip(RoundedCornerShape(9.dp)).background(lerp(AppSurface, color, .18f)), contentAlignment = Alignment.Center) {
            Text(name.trim().take(1).uppercase().ifEmpty { "?" }, color = lerp(Ink, color, .45f),
                style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.SemiBold)
        }
        if (shared) {
            Icon(painterResource(R.drawable.gravity_persons), "Shared workspace", Modifier.size(16.dp), tint = SecondaryInk)
        }
    }
}

@Composable
fun WorkspaceSelector(
    workspaces: List<NamedItem>,
    selected: Int,
    enabled: Boolean,
    onSelect: (Int) -> Unit,
    onCreate: () -> Unit,
    invitationCount: Int,
    onInvitations: () -> Unit,
    onShare: (() -> Unit)?,
) {
    var expanded by remember { mutableStateOf(false) }
    Box(Modifier.fillMaxWidth()) {
        OutlinedButton(onClick = { expanded = true }, enabled = enabled,
            modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp), shape = SidebarControlShape,
            contentPadding = PaddingValues(horizontal = 10.dp, vertical = 8.dp),
            border = androidx.compose.foundation.BorderStroke(1.dp, Border)) {
            workspaces.getOrNull(selected)?.let { WorkspaceAvatar(it.name, it.color, it.isShared); Spacer(Modifier.width(9.dp)) }
            Text(workspaces.getOrNull(selected)?.name ?: "Select workspace", Modifier.weight(1f), color = Ink,
                maxLines = 1, overflow = TextOverflow.Ellipsis, fontWeight = FontWeight.SemiBold)
            Icon(painterResource(R.drawable.gravity_chevron_down), "Select workspace", Modifier.size(18.dp), tint = SecondaryInk)
        }
        DropdownMenu(expanded && enabled, { expanded = false }, containerColor = AppSurface) {
            workspaces.forEachIndexed { index, workspace ->
                DropdownMenuItem(text = { Text(workspace.name, maxLines = 1, overflow = TextOverflow.Ellipsis) },
                    leadingIcon = { WorkspaceAvatar(workspace.name, workspace.color, workspace.isShared) },
                    trailingIcon = { if (index == selected) Icon(painterResource(R.drawable.gravity_check), "Selected", Modifier.size(18.dp)) },
                    onClick = { expanded = false; onSelect(index) })
            }
            if (workspaces.isNotEmpty()) HorizontalDivider(color = Border)
            if (onShare != null) {
                DropdownMenuItem(
                    text = { Text("Share workspace") },
                    leadingIcon = { Icon(painterResource(R.drawable.gravity_persons), null) },
                    onClick = { expanded = false; onShare() },
                )
            }
            DropdownMenuItem(
                text = { Text(if (invitationCount > 0) "Workspace invitations ($invitationCount)" else "Workspace invitations") },
                leadingIcon = { Icon(painterResource(R.drawable.gravity_envelope), null) },
                onClick = { expanded = false; onInvitations() },
            )
            DropdownMenuItem(
                text = { Text("New workspace") },
                leadingIcon = { Icon(painterResource(R.drawable.gravity_plus), contentDescription = null) },
                onClick = {
                    expanded = false
                    onCreate()
                },
            )
        }
    }
}
