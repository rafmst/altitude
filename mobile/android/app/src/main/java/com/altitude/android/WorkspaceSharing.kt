package com.altitude.android

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun WorkspaceInvitationsScreen(
    model: WorkspaceViewModel,
    onBack: () -> Unit,
    onAccepted: () -> Unit,
) {
    LaunchedEffect(Unit) { model.loadIncomingInvitations() }
    BackHandler { if (!model.busy) onBack() }

    Scaffold(
        modifier = Modifier.fillMaxSize().safeDrawingPadding(),
        contentWindowInsets = WindowInsets(0),
        topBar = {
            TopAppBar(
                windowInsets = WindowInsets(0),
                title = { Text("Workspace invitations") },
                navigationIcon = {
                    IconButton(onClick = onBack, enabled = !model.busy) {
                        Icon(painterResource(R.drawable.gravity_arrow_right), "Back", Modifier.rotate(180f))
                    }
                },
                actions = {
                    IconButton(onClick = model::loadIncomingInvitations, enabled = !model.busy) {
                        Icon(painterResource(R.drawable.gravity_arrow_rotate_right), "Refresh invitations")
                    }
                },
            )
        },
    ) { padding ->
        Column(Modifier.fillMaxSize().padding(padding)) {
            if (model.busy) LoadingBar()
            model.error?.let { ErrorBanner(it, model::dismissError) }
            LazyColumn(
                Modifier.fillMaxSize(),
                contentPadding = PaddingValues(16.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                if (model.incomingInvitations.isEmpty() && !model.busy && model.error == null) {
                    item { SettingsCard { Text("No pending invitations.", color = SecondaryInk) } }
                }
                items(model.incomingInvitations, key = { it.id }) { invitation ->
                    SettingsCard {
                        Row(
                            horizontalArrangement = Arrangement.spacedBy(12.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            WorkspaceAvatar(invitation.workspaceName, invitation.workspaceColor)
                            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                Text(invitation.workspaceName, style = MaterialTheme.typography.titleMedium)
                                Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                                    UserAvatar(invitation.inviterName, "", invitation.inviterAvatar, size = 20.dp)
                                    Text("Invited by ${invitation.inviterName}", color = SecondaryInk,
                                        style = MaterialTheme.typography.bodySmall)
                                }
                            }
                        }
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) {
                            TextButton(
                                onClick = { model.respondToInvitation(invitation, accept = false) {} },
                                enabled = !model.busy,
                            ) { Text("Ignore") }
                            Spacer(Modifier.width(8.dp))
                            OutlinedButton(
                                onClick = { model.respondToInvitation(invitation, accept = true, done = onAccepted) },
                                enabled = !model.busy,
                            ) {
                                Text("Accept")
                                Spacer(Modifier.width(6.dp))
                                Icon(painterResource(R.drawable.gravity_arrow_right), null, Modifier.size(16.dp))
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
internal fun WorkspaceSharingSettings(model: WorkspaceViewModel, workspace: NamedItem) {
    var email by rememberSaveable { mutableStateOf("") }
    var feedback by remember { mutableStateOf<String?>(null) }
    var emailFeedback by remember { mutableStateOf<String?>(null) }
    val keyboard = LocalSoftwareKeyboardController.current
    val invitations = model.sentInvitations

    LaunchedEffect(workspace.id) { model.loadSentInvitations(workspace.id) }

    SettingsCard {
        Text("Invite someone with an Altitude account. After they accept, they can view and edit this workspace’s lists and tasks.",
            color = SecondaryInk)
        OutlinedTextField(
            email,
            onValueChange = { email = it.take(254); emailFeedback = null },
            modifier = Modifier.fillMaxWidth(),
            label = { Text("Account email address") },
            supportingText = emailFeedback?.let { message -> { Text(message) } },
            enabled = !model.busy,
            singleLine = true,
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email),
        )
        Button(
            onClick = {
                val existing = invitations?.firstOrNull { it.email.equals(email.trim(), ignoreCase = true) }
                if (existing != null) {
                    emailFeedback = when (existing.status) {
                        InvitationStatus.ACCEPTED -> "This account already has access."
                        InvitationStatus.INACTIVE -> "Use Invite again next to the inactive invitation."
                        InvitationStatus.PENDING -> "Use Resend next to the pending invitation."
                    }
                } else {
                    feedback = null
                    model.inviteToWorkspace(workspace.id, email) {
                        email = ""
                        keyboard?.hide()
                        feedback = "Invitation sent"
                    }
                }
            },
            enabled = !model.busy && invitations != null && email.isNotBlank(),
        ) { Text("Send invitation") }
        feedback?.let { SettingsFeedback(it) }
    }
    if (invitations == null && model.error != null) {
        OutlinedButton(onClick = { model.loadSentInvitations(workspace.id) }, enabled = !model.busy) { Text("Try again") }
    } else if (model.busy) {
        LoadingBar()
    }
    if (!invitations.isNullOrEmpty()) {
        SettingsCard {
            Text("Workspace access", style = MaterialTheme.typography.titleMedium)
            invitations.forEachIndexed { index, invitation ->
                if (index > 0) HorizontalDivider(color = Border)
                Row(
                    Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                        Text(invitation.email)
                        Text(invitation.status.label, color = SecondaryInk, style = MaterialTheme.typography.bodySmall)
                    }
                    if (invitation.status != InvitationStatus.ACCEPTED) {
                        TextButton(
                            onClick = {
                                feedback = null
                                emailFeedback = null
                                model.resendInvitation(workspace.id, invitation) {
                                    feedback = if (invitation.status == InvitationStatus.INACTIVE) "Invitation sent" else "Invitation resent"
                                }
                            },
                            enabled = !model.busy,
                        ) { Text(if (invitation.status == InvitationStatus.INACTIVE) "Invite again" else "Resend") }
                    }
                }
            }
        }
    }
}
