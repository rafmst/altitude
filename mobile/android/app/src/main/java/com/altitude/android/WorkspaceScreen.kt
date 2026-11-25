package com.altitude.android

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsHoveredAsState
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.interaction.collectIsFocusedAsState
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material.icons.automirrored.filled.ExitToApp
import androidx.compose.material3.*
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.disabled
import kotlinx.coroutines.launch
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun WorkspaceScreen(model: WorkspaceViewModel) {
    val drawer = rememberDrawerState(DrawerValue.Closed)
    val scope = rememberCoroutineScope()
    var query by rememberSaveable { mutableStateOf("") }
    var statusFilter by rememberSaveable { mutableStateOf("All statuses") }
    var naming by remember { mutableStateOf<String?>(null) }
    var editing by remember { mutableStateOf(false) }
    var selected by remember { mutableStateOf<Task?>(null) }
    var settingsOpen by rememberSaveable { mutableStateOf(false) }
    val list = model.lists.firstOrNull { it.id == model.listId }
    val accent = listColor(list?.color ?: "#9271df")
    val favorites = model.lists.filter { it.favorite }.sortedBy { it.favoritePosition }
    var completedLimit by rememberSaveable(model.serverUrl, model.userEmail, model.workspaceId, model.listId, query, statusFilter) { mutableStateOf(24) }
    val matching = model.tasks.filter {
        it.listId == model.listId && (it.title.contains(query, true) || it.description.contains(query, true)) &&
            (statusFilter == "All statuses" || it.status == statusFilter)
    }.sortedBy { it.status == "Done" }
    val remainingCompleted = (matching.count { it.status == "Done" } - completedLimit).coerceAtLeast(0)
    var completedSeen = 0
    val visible = matching.filter { it.status != "Done" || ++completedSeen <= completedLimit }
    fun newTask() { model.dismissError(); selected = null; editing = true }

    if (settingsOpen) {
        AppSettingsScreen(model) { settingsOpen = false }
        return
    }

    ModalNavigationDrawer(drawerState = drawer, gesturesEnabled = !editing, drawerContent = {
        ModalDrawerSheet(drawerContainerColor = Sidebar, drawerShape = RoundedCornerShape(topEnd = 12.dp, bottomEnd = 12.dp), modifier = Modifier.widthIn(max = 400.dp).fillMaxWidth(.9f)) {
            LazyColumn(Modifier.weight(1f), contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                item {
                    WorkspaceSelector(model.workspaces, model.workspaces.indexOfFirst { it.id == model.workspaceId }, !model.busy) {
                        model.selectWorkspace(model.workspaces[it].id); query = ""
                    }
                    Spacer(Modifier.height(16.dp))
                }
                if (favorites.isNotEmpty()) {
                    item { Text("Favorites", Modifier.padding(horizontal = 8.dp, vertical = 8.dp), style = MaterialTheme.typography.labelMedium, color = SecondaryInk) }
                    items(favorites, key = { "favorite-${it.id}" }) { entry ->
                        DrawerList(entry, entry.id == model.listId, !model.busy) { model.selectList(entry.id); query = ""; scope.launch { drawer.close() } }
                    }
                    item { Spacer(Modifier.height(12.dp)) }
                }
                item {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text("Lists", Modifier.weight(1f).padding(start = 8.dp), style = MaterialTheme.typography.labelMedium, color = SecondaryInk)
                        SmallIconButton(Icons.Default.Add, "Create list", !model.busy && model.workspaceId != null) { model.dismissError(); naming = "list" }
                    }
                }
                items(model.lists.filterNot { it.favorite }, key = { it.id }) { entry ->
                    DrawerList(entry, entry.id == model.listId, !model.busy) { model.selectList(entry.id); query = ""; scope.launch { drawer.close() } }
                }
                item {
                    TextButton(onClick = { model.dismissError(); naming = "list" }, enabled = !model.busy && model.workspaceId != null) {
                        Icon(Icons.Default.Add, null, Modifier.size(16.dp)); Spacer(Modifier.width(8.dp)); Text("New list", color = MutedInk)
                    }
                    TextButton(onClick = { model.dismissError(); naming = "workspace" }, enabled = !model.busy) { Text("Create workspace", color = MutedInk) }
                }
            }
            HorizontalDivider(color = Border)
            TextButton(
                onClick = { scope.launch { drawer.close(); settingsOpen = true } },
                modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp),
            ) {
                Icon(Icons.Default.Settings, null, Modifier.size(18.dp))
                Text("Settings", Modifier.padding(start = 8.dp))
            }
            Row(Modifier.fillMaxWidth().padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
                UserAvatar(model.userName, model.userEmail, model.userAvatar)
                Text(model.userName.ifEmpty { "Your account" }, Modifier.weight(1f).padding(horizontal = 10.dp), maxLines = 1, overflow = TextOverflow.Ellipsis, style = MaterialTheme.typography.bodyMedium)
                SmallIconButton(Icons.AutoMirrored.Filled.ExitToApp, "Sign out", !model.busy, model::logout)
            }
        }
    }) {
        Scaffold(
            contentWindowInsets = WindowInsets(0),
            floatingActionButton = {
                if (list != null) {
                    FloatingActionButton(
                        onClick = { if (!model.busy) newTask() },
                        containerColor = accent,
                        contentColor = Color.White,
                        shape = RoundedCornerShape(16.dp),
                        modifier = Modifier.alpha(if (model.busy) .45f else 1f).semantics {
                            contentDescription = "New task"
                            if (model.busy) disabled()
                        },
                    ) { Icon(Icons.Default.Add, null, Modifier.size(26.dp)) }
                }
            },
            bottomBar = {
                FavoriteTabs(favorites.take(3), model.listId, drawer.isOpen, !model.busy,
                    openDrawer = { scope.launch { drawer.open() } },
                    select = { id -> model.selectList(id); query = ""; statusFilter = "All statuses" })
            },
        ) { contentPadding ->
        Column(Modifier.fillMaxSize().padding(contentPadding)) {
            Row(Modifier.fillMaxWidth().heightIn(min = 60.dp).padding(horizontal = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                Row(Modifier.weight(1f).padding(horizontal = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                    ListMark(accent, Modifier.size(17.dp), list?.icon ?: "orbit")
                    Spacer(Modifier.width(6.dp))
                    Text(list?.name ?: "Your lists", fontWeight = FontWeight.SemiBold, style = MaterialTheme.typography.titleMedium, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
                SmallIconButton(Icons.Default.Refresh, "Refresh workspace", !model.busy, model::refresh)
            }
            HorizontalDivider(color = Border)
            if (list != null) {
                Column(Modifier.padding(horizontal = 20.dp, vertical = 12.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    if (list.description.isNotBlank()) Text(list.description, style = MaterialTheme.typography.bodySmall, color = MutedInk, maxLines = 2, overflow = TextOverflow.Ellipsis)
                    SearchField(query) { query = it }
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text("Tasks", fontWeight = FontWeight.SemiBold, style = MaterialTheme.typography.bodyMedium)
                        Text("${matching.size}", Modifier.padding(start = 8.dp), color = MutedInk, style = MaterialTheme.typography.bodySmall)
                        Spacer(Modifier.weight(1f))
                        var filterOpen by remember { mutableStateOf(false) }
                        Box {
                            Surface(shape = RoundedCornerShape(6.dp), color = Sidebar, border = androidx.compose.foundation.BorderStroke(1.dp, Border)) {
                                Row(Modifier.clickable { filterOpen = true }.heightIn(min = 40.dp).padding(horizontal = 10.dp), verticalAlignment = Alignment.CenterVertically) {
                                    Text(statusFilter, style = MaterialTheme.typography.bodySmall)
                                    Icon(Icons.Default.KeyboardArrowDown, null, Modifier.padding(start = 4.dp).size(16.dp))
                                }
                            }
                            DropdownMenu(filterOpen, { filterOpen = false }, containerColor = Color.White) {
                                listOf("All statuses", "Backlog", "In progress", "Done").forEach { status ->
                                    DropdownMenuItem(text = { Text(status) }, onClick = { statusFilter = status; filterOpen = false })
                                }
                            }
                        }
                    }
                }
            }
            PullToRefreshBox(
                isRefreshing = model.refreshing,
                onRefresh = { if (!editing && naming == null) model.refresh() },
                modifier = Modifier.weight(1f).fillMaxWidth(),
            ) {
                // A scrollable container also lets short and empty lists receive the gesture.
                LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(bottom = 88.dp)) {
                    if (list == null) {
                        item {
                            Box(Modifier.fillParentMaxSize()) {
                                EmptyWorkspace(if (model.workspaceId == null) "Make space for your ideas" else "Your workspace, your way",
                                    if (model.workspaceId == null) "Start with a workspace for your lists and tasks." else "Create a list to bring your tasks together.",
                                    if (model.workspaceId == null) "Create workspace" else "Create list", !model.busy) { model.dismissError(); naming = if (model.workspaceId == null) "workspace" else "list" }
                            }
                        }
                    } else if (visible.isEmpty()) {
                        item {
                            Box(Modifier.fillParentMaxSize()) {
                                EmptyWorkspace(if (query.isNotBlank() || statusFilter != "All statuses") "No matching tasks" else "A little room to think",
                                    if (query.isNotBlank() || statusFilter != "All statuses") "Try another search or status." else "Add your first task to ${list.name}.",
                                    null, !model.busy) { newTask() }
                            }
                        }
                    } else {
                        items(visible, key = { it.id }) { task ->
                            TaskRow(task, !model.busy, model.completingTaskId == task.id, { model.toggle(task) }) { model.dismissError(); selected = task; editing = true }
                        }
                        if (remainingCompleted > 0) {
                            item(key = "load-completed") {
                                Column(Modifier.fillMaxWidth().padding(16.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                                    OutlinedButton(onClick = { completedLimit += 24 }) {
                                        Text("Load ${minOf(24, remainingCompleted)} more completed tasks")
                                    }
                                    Text("$remainingCompleted remaining", style = MaterialTheme.typography.bodySmall, color = MutedInk)
                                }
                            }
                        }
                    }
                }
            }
        }
        }
    }
    naming?.let { kind -> NameDialog(model, kind, { naming = null }) }
    if (editing) TaskEditor(model, selected) { editing = false }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun FavoriteTabs(favorites: List<NamedItem>, selectedId: Int?, drawerOpen: Boolean, enabled: Boolean,
    openDrawer: () -> Unit, select: (Int) -> Unit) {
    Column {
        HorizontalDivider(color = Border)
        NavigationBar(containerColor = Color.White, tonalElevation = 0.dp, windowInsets = WindowInsets(0)) {
            NavigationBarItem(
                selected = drawerOpen || favorites.none { it.id == selectedId },
                onClick = openDrawer,
                icon = { Icon(Icons.Default.Menu, null, Modifier.size(22.dp)) },
                label = { Text("Lists", maxLines = 1) },
                modifier = Modifier.semantics { contentDescription = "Open workspaces and lists" },
                colors = NavigationBarItemDefaults.colors(selectedIconColor = Ink, selectedTextColor = Ink,
                    unselectedIconColor = SecondaryInk, unselectedTextColor = SecondaryInk, indicatorColor = Sidebar),
            )
            favorites.forEach { favorite ->
                key(favorite.id) {
                    val color = listColor(favorite.color)
                    val interactions = remember(favorite.id) { MutableInteractionSource() }
                    val hovered by interactions.collectIsHoveredAsState()
                    val pressed by interactions.collectIsPressedAsState()
                    val focused by interactions.collectIsFocusedAsState()
                    val active = favorite.id == selectedId && !drawerOpen
                    val hoverTint = when {
                        !enabled || active -> Color.Transparent
                        pressed -> color.copy(alpha = .12f)
                        hovered || focused -> color.copy(alpha = .08f)
                        else -> Color.Transparent
                    }
                    CompositionLocalProvider(LocalRippleConfiguration provides null) {
                    NavigationBarItem(
                        selected = active,
                        interactionSource = interactions,
                        modifier = Modifier.clip(SidebarControlShape).background(hoverTint),
                        onClick = { select(favorite.id) },
                        enabled = enabled,
                        icon = { ListMark(if (enabled) color else color.copy(alpha = .45f), Modifier.size(22.dp), favorite.icon) },
                        label = { Text(favorite.name, maxLines = 1, overflow = TextOverflow.Ellipsis) },
                        colors = NavigationBarItemDefaults.colors(selectedTextColor = lerp(Color(0xFF111827), color, .35f),
                            unselectedTextColor = SecondaryInk, indicatorColor = color.copy(alpha = 38f / 255f)),
                    )
                    }
                }
            }
        }
    }
}

@Composable
private fun DrawerList(list: NamedItem, selected: Boolean, enabled: Boolean, select: () -> Unit) {
    val accent = listColor(list.color)
    val interactions = remember(list.id) { MutableInteractionSource() }
    val hovered by interactions.collectIsHoveredAsState()
    val pressed by interactions.collectIsPressedAsState()
    val focused by interactions.collectIsFocusedAsState()
    val background = when {
        selected -> accent.copy(alpha = 38f / 255f)
        enabled && pressed -> accent.copy(alpha = .12f)
        enabled && (hovered || focused) -> accent.copy(alpha = .08f)
        else -> Color.Transparent
    }
    Row(Modifier.fillMaxWidth().clip(SidebarControlShape).background(background)
        .clickable(interactionSource = interactions, indication = null, enabled = enabled, onClick = select)
        .heightIn(min = 48.dp).padding(horizontal = 10.dp), verticalAlignment = Alignment.CenterVertically) {
        ListMark(listColor(list.color), icon = list.icon); Spacer(Modifier.width(10.dp))
        Text(list.name, fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Normal, color = if (selected) lerp(Color(0xFF111827), accent, .35f) else SecondaryInk, maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
}

@Composable
private fun SearchField(value: String, change: (String) -> Unit) {
    Surface(color = Color.White, shape = RoundedCornerShape(6.dp), border = androidx.compose.foundation.BorderStroke(1.dp, Border)) {
        Row(Modifier.fillMaxWidth().heightIn(min = 44.dp).padding(horizontal = 12.dp), verticalAlignment = Alignment.CenterVertically) {
            Icon(Icons.Default.Search, null, Modifier.size(18.dp), tint = MutedInk)
            BasicTextField(value, change, modifier = Modifier.weight(1f).padding(horizontal = 9.dp, vertical = 12.dp), singleLine = true, textStyle = MaterialTheme.typography.bodyMedium.copy(color = Ink), decorationBox = { field ->
                if (value.isEmpty()) Text("Search tasks…", color = MutedInk, style = MaterialTheme.typography.bodyMedium)
                field()
            })
            if (value.isNotEmpty()) SmallIconButton(Icons.Default.Close, "Clear search") { change("") }
        }
    }
}

@Composable
private fun TaskRow(task: Task, enabled: Boolean, completing: Boolean, toggle: () -> Unit, open: () -> Unit) {
    Column {
        Row(Modifier.fillMaxWidth().clickable(enabled = enabled, onClick = open).padding(end = 20.dp).heightIn(min = 68.dp), verticalAlignment = Alignment.CenterVertically) {
            IconButton(onClick = toggle, enabled = enabled, modifier = Modifier.padding(start = 6.dp).semantics { contentDescription = if (completing) "Completing ${task.title}" else if (task.status == "Done") "Reopen ${task.title}" else "Complete ${task.title}" }) {
                StatusMark(if (completing) "Done" else task.status, completing)
            }
            Column(Modifier.weight(1f).padding(vertical = 12.dp), verticalArrangement = Arrangement.spacedBy(5.dp)) {
                Text(task.title, color = if (task.status == "Done" || completing) MutedInk else Ink, textDecoration = if (task.status == "Done" || completing) TextDecoration.LineThrough else null, style = MaterialTheme.typography.bodyLarge, maxLines = 2, overflow = TextOverflow.Ellipsis)
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    if (task.priority != "None") Text(task.priority, style = MaterialTheme.typography.bodySmall, color = if (task.priority == "High") Color(0xFFBE625A) else MutedInk)
                    if (task.dueDate.isNotBlank()) Text(displayDate(task.dueDate), style = MaterialTheme.typography.bodySmall, color = MutedInk)
                    if (task.priority == "None" && task.dueDate.isBlank()) Text("#${task.id}", style = MaterialTheme.typography.bodySmall, color = MutedInk)
                }
            }
        }
        HorizontalDivider(Modifier.padding(start = 54.dp), color = Border.copy(alpha = .65f))
    }
}

private fun displayDate(date: String) = runCatching { LocalDate.parse(date).format(DateTimeFormatter.ofLocalizedDate(FormatStyle.MEDIUM)) }.getOrDefault(date)

@Composable
private fun EmptyWorkspace(title: String, subtitle: String, action: String?, enabled: Boolean, click: () -> Unit) {
    Column(Modifier.fillMaxSize().padding(32.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center) {
        BrandMark(Modifier.size(48.dp)); Spacer(Modifier.height(22.dp))
        Text(title, style = MaterialTheme.typography.titleLarge)
        Text(subtitle, Modifier.padding(top = 8.dp, bottom = 22.dp), color = MutedInk, style = MaterialTheme.typography.bodyMedium, textAlign = androidx.compose.ui.text.style.TextAlign.Center)
        if (action != null) OutlinedButton(onClick = click, enabled = enabled) { Icon(Icons.Default.Add, null, Modifier.size(17.dp)); Text(action, Modifier.padding(start = 8.dp)) }
    }
}

@Composable
private fun NameDialog(model: WorkspaceViewModel, kind: String, close: () -> Unit) {
    var name by remember { mutableStateOf("") }
    AlertDialog(onDismissRequest = { if (!model.busy) close() }, containerColor = Color.White, title = { Text("New $kind") }, text = {
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            model.error?.let { Text(it, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall) }
            OutlinedTextField(name, { name = it }, label = { Text("Name") }, singleLine = true, enabled = !model.busy)
        }
    }, confirmButton = { TextButton(onClick = { if (kind == "workspace") model.createWorkspace(name, close) else model.createList(name, close) }, enabled = !model.busy && name.isNotBlank()) { Text("Create") } }, dismissButton = { TextButton(onClick = close, enabled = !model.busy) { Text("Cancel") } })
}
