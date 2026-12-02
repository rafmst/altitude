package com.altitude.android

import androidx.activity.compose.BackHandler
import androidx.annotation.DrawableRes
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp

private enum class SettingsSection(val title: String, @DrawableRes val icon: Int) {
    GENERAL("General", R.drawable.gravity_gear),
    APPEARANCE("Appearance", R.drawable.gravity_palette),
    LIST_SHORTCUTS("Bottom tab shortcuts", R.drawable.gravity_layout_list),
    ABOUT("About the app", R.drawable.gravity_circle_info),
    PROFILE("Profile", R.drawable.gravity_person),
    SECURITY("Security", R.drawable.gravity_lock),
    WORKSPACE("Workspace details", R.drawable.gravity_layout_cells),
    LISTS("Lists", R.drawable.gravity_layout_list),
    OVERVIEW("Overview", R.drawable.gravity_chart_column),
    MEMBERS("Members", R.drawable.gravity_persons),
    SHARING("Sharing", R.drawable.gravity_envelope),
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun AppSettingsScreen(
    model: WorkspaceViewModel,
    onBack: () -> Unit,
    onOpenList: (Int) -> Unit,
    onCreateList: () -> Unit,
    openSharing: Boolean = false,
) {
    var section by rememberSaveable { mutableStateOf(if (openSharing) SettingsSection.SHARING else null) }
    var dirty by remember { mutableStateOf(false) }
    var confirmDiscard by rememberSaveable { mutableStateOf(false) }
    val workspace = model.workspaces.firstOrNull { it.id == model.workspaceId }

    fun closeSection() {
        model.dismissError()
        dirty = false
        confirmDiscard = false
        if (section == null) onBack() else section = null
    }
    fun back() {
        if (model.busy) return
        if (dirty) confirmDiscard = true else closeSection()
    }

    BackHandler { back() }
    Scaffold(
        contentWindowInsets = WindowInsets(0),
        topBar = {
            TopAppBar(
                windowInsets = WindowInsets(0),
                title = { Text(section?.title ?: "Settings") },
                navigationIcon = {
                    IconButton(onClick = { back() }, enabled = !model.busy) {
                        Icon(painterResource(R.drawable.gravity_arrow_right), "Back", Modifier.rotate(180f))
                    }
                },
            )
        },
    ) { padding ->
        Box(Modifier.fillMaxSize().padding(padding)) {
            key(section) {
                when (section) {
                    null -> Surface(color = Sidebar, contentColor = Ink) {
                        Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp),
                            verticalArrangement = Arrangement.spacedBy(16.dp)) {
                            SettingsGroup("Application", listOf(SettingsSection.GENERAL, SettingsSection.APPEARANCE, SettingsSection.LIST_SHORTCUTS, SettingsSection.ABOUT)) { section = it }
                            SettingsGroup("Account", listOf(SettingsSection.PROFILE, SettingsSection.SECURITY)) { section = it }
                            if (workspace != null) {
                                val sections = listOf(SettingsSection.WORKSPACE, SettingsSection.LISTS, SettingsSection.OVERVIEW, SettingsSection.MEMBERS)
                                SettingsGroup(workspace.name, if (workspace.isOwner) sections + SettingsSection.SHARING else sections) { section = it }
                            }
                        }
                    }
                    SettingsSection.LISTS -> WorkspaceListsSettings(model, onOpenList, onCreateList)
                    SettingsSection.LIST_SHORTCUTS -> ListShortcutSettings(model) { dirty = it }
                    else -> Column(
                        Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp),
                        verticalArrangement = Arrangement.spacedBy(16.dp),
                    ) {
                        when (section) {
                            SettingsSection.GENERAL -> GeneralSettings(model)
                            SettingsSection.APPEARANCE -> AppearanceSettings(model.theme, model::selectTheme)
                            SettingsSection.ABOUT -> AboutSettings()
                            SettingsSection.PROFILE -> ProfileSettings(model) { dirty = it }
                            SettingsSection.SECURITY -> PasswordSettings(model)
                            SettingsSection.WORKSPACE -> if (workspace != null) {
                                key(workspace.id) {
                                    WorkspaceDetailsSettings(model, workspace, onDirty = { dirty = it }, onDeleted = { closeSection() })
                                }
                            }
                            SettingsSection.SHARING -> if (workspace?.isOwner == true) {
                                key(workspace.id) { WorkspaceSharingSettings(model, workspace) }
                            }
                            SettingsSection.MEMBERS -> if (workspace != null) {
                                key(workspace.id) { WorkspaceMembersSettings(model, workspace, onLeft = onBack) }
                            }
                            SettingsSection.OVERVIEW -> if (workspace != null) {
                                SettingsCard {
                                    SettingValue("Workspace", workspace.name)
                                    HorizontalDivider()
                                    SettingValue("Lists", model.lists.size.toString())
                                    HorizontalDivider()
                                    SettingValue("Tasks", model.tasks.size.toString())
                                }
                            }
                            SettingsSection.LISTS, SettingsSection.LIST_SHORTCUTS, null -> Unit
                        }
                    }
                }
            }
        }
    }
    if (confirmDiscard) {
        AlertDialog(
            onDismissRequest = { confirmDiscard = false },
            title = { Text("Discard changes?") },
            text = { Text("Your unsaved changes will be lost.") },
            confirmButton = { TextButton(onClick = { closeSection() }) { Text("Discard") } },
            dismissButton = { TextButton(onClick = { confirmDiscard = false }) { Text("Keep editing") } },
        )
    }
}

@Composable
private fun SettingsGroup(title: String, sections: List<SettingsSection>, select: (SettingsSection) -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Text(title, Modifier.padding(horizontal = 12.dp), style = MaterialTheme.typography.labelLarge, color = SecondaryInk)
        OutlinedCard(
            colors = CardDefaults.outlinedCardColors(containerColor = AppSurface),
            border = androidx.compose.foundation.BorderStroke(1.dp, Border),
        ) {
            sections.forEachIndexed { index, section ->
                if (index > 0) HorizontalDivider(color = Border)
                Surface(onClick = { select(section) }, color = AppSurface) {
                    Row(
                        Modifier.fillMaxWidth().heightIn(min = 52.dp).padding(horizontal = 14.dp, vertical = 8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        Icon(painterResource(section.icon), null, Modifier.size(20.dp), tint = SecondaryInk)
                        Text(section.title, Modifier.weight(1f), style = MaterialTheme.typography.bodyLarge)
                        Icon(painterResource(R.drawable.gravity_chevron_right), null, Modifier.size(16.dp), tint = SecondaryInk)
                    }
                }
            }
        }
    }
}

@Composable
internal fun SettingsCard(content: @Composable ColumnScope.() -> Unit) {
    OutlinedCard(
        Modifier.fillMaxWidth(),
        colors = CardDefaults.outlinedCardColors(containerColor = AppSurface),
        border = androidx.compose.foundation.BorderStroke(1.dp, Border),
    ) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp), content = content)
    }
}

@Composable
private fun GeneralSettings(model: WorkspaceViewModel) {
    SettingsCard {
        SettingValue("Server", model.serverUrl.orEmpty().removeSuffix("/api"))
        OutlinedButton(onClick = model::changeServer, enabled = !model.busy) { Text("Change server") }
    }
}

@Composable
private fun AppearanceSettings(theme: AppTheme, select: (AppTheme) -> Unit) {
    Text("The theme is saved on this device.", color = SecondaryInk)
    Column(Modifier.selectableGroup(), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        AppTheme.entries.forEach { option ->
            val selected = option == theme
            val shape = MaterialTheme.shapes.large
            Row(
                Modifier.fillMaxWidth().clip(shape)
                    .border(1.dp, if (selected) Ink else Border, shape)
                    .selectable(selected, role = Role.RadioButton) { select(option) }
                    .padding(12.dp),
                horizontalArrangement = Arrangement.spacedBy(12.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                ThemePreview(option)
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    Text(option.title, style = MaterialTheme.typography.titleMedium)
                    Text(option.description, style = MaterialTheme.typography.bodySmall, color = SecondaryInk)
                }
                RadioButton(selected = selected, onClick = null)
            }
        }
    }
}

@Composable
private fun ThemePreview(theme: AppTheme) {
    AltitudeTheme(theme) {
        val shape = MaterialTheme.shapes.small
        Row(Modifier.size(64.dp, 44.dp).clip(shape).background(AppSurface).border(1.dp, Border, shape)) {
            Column(Modifier.width(20.dp).fillMaxHeight().background(Sidebar).padding(5.dp),
                verticalArrangement = Arrangement.spacedBy(4.dp)) {
                repeat(3) { Box(Modifier.fillMaxWidth().height(2.dp).background(SecondaryInk)) }
            }
            Column(Modifier.fillMaxSize().padding(7.dp), verticalArrangement = Arrangement.spacedBy(5.dp)) {
                Box(Modifier.fillMaxWidth().height(3.dp).background(Ink))
                repeat(2) { Box(Modifier.fillMaxWidth(.75f).height(2.dp).background(SecondaryInk)) }
            }
        }
    }
}

@Composable
private fun AboutSettings() {
    SettingsCard {
        BrandMark()
        Text("Altitude", style = MaterialTheme.typography.headlineSmall)
        Text("A personal space for lists and tasks.", color = SecondaryInk)
        HorizontalDivider()
        SettingValue("Version", BuildConfig.VERSION_NAME)
        SettingValue("Build", BuildConfig.VERSION_CODE.toString())
    }
}

@Composable
private fun SettingValue(label: String, value: String) {
    Column(verticalArrangement = Arrangement.spacedBy(3.dp)) {
        Text(label, style = MaterialTheme.typography.titleMedium)
        Text(value, color = SecondaryInk)
    }
}

@Composable
private fun WorkspaceListsSettings(model: WorkspaceViewModel, open: (Int) -> Unit, create: () -> Unit) {
    LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp)) {
        items(model.lists, key = { it.id }) { list ->
            SettingsCard {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    ListMark(listColor(list.color), icon = list.icon)
                    Column(Modifier.weight(1f)) {
                        Text(list.name, style = MaterialTheme.typography.titleMedium)
                        if (list.description.isNotBlank()) Text(list.description, color = SecondaryInk)
                    }
                    TextButton(onClick = { open(list.id) }, enabled = !model.busy) { Text("Open") }
                }
            }
        }
        item {
            if (model.lists.isEmpty()) Text("No lists in this workspace yet.", color = SecondaryInk)
            Button(onClick = create, enabled = !model.busy && model.workspaceId != null) { Text("Create list") }
        }
    }
}
