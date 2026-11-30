package com.altitude.android

import androidx.compose.foundation.background
import androidx.compose.foundation.border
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
import androidx.compose.material3.*
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.disabled
import androidx.activity.compose.BackHandler
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun WorkspaceScreen(model: WorkspaceViewModel) {
    var listsOpen by rememberSaveable(model.serverUrl, model.userEmail) { mutableStateOf(true) }
    var query by rememberSaveable { mutableStateOf("") }
    var naming by remember { mutableStateOf<String?>(null) }
    var editing by remember { mutableStateOf(false) }
    var selected by remember { mutableStateOf<Task?>(null) }
    var settingsOpen by rememberSaveable { mutableStateOf(false) }
    BackHandler(enabled = !listsOpen && !editing && !settingsOpen) { listsOpen = true }
    val taskPrefixes = listTaskPrefixes(model.lists)
    val list = model.lists.firstOrNull { it.id == model.listId }
    val statusFilter = list?.statusFilter ?: ListStatusFilter.ALL
    val accent = listColor(list?.color ?: "#9271df")
    val favorites = model.lists.filter { it.favorite }.sortedBy { it.favoritePosition }
    val tabLists = model.listShortcuts.ifEmpty {
        val workspace = model.workspaces.firstOrNull { it.id == model.workspaceId }
        if (workspace == null) emptyList() else (favorites + model.lists.filterNot { it.favorite }).take(3)
            .map { ShortcutList(it, workspace.id, workspace.name) }
    }
    var completedLimit by rememberSaveable(model.serverUrl, model.userEmail, model.workspaceId, model.listId, query, statusFilter) { mutableStateOf(24) }
    val matching = model.tasks.filter {
        it.listId == model.listId && (it.title.contains(query, true) || it.description.contains(query, true)) &&
            statusFilter.matches(it.status)
    }.sortedBy { it.status == "Done" }
    val remainingCompleted = (matching.count { it.status == "Done" } - completedLimit).coerceAtLeast(0)
    var completedSeen = 0
    val paginated = matching.filter { it.status != "Done" || ++completedSeen <= completedLimit }
    var collapsedParents by remember(model.serverUrl, model.userEmail, model.workspaceId) { mutableStateOf(emptySet<Int>()) }
    val childCounts = model.tasks.groupingBy { it.parentId }.eachCount()
    val contextParents = model.tasks.filter { candidate ->
        candidate.listId == model.listId && paginated.any { it.parentId == candidate.id } && paginated.none { it.id == candidate.id }
    }
    val contextual = paginated + contextParents
    val children = contextual.filter { it.parentId != null }.groupBy { it.parentId }
    val visible = contextual.filter { it.parentId == null || contextual.none { parent -> parent.id == it.parentId } }
        .flatMap { parent -> listOf(parent) + if (parent.id in collapsedParents) emptyList() else children[parent.id].orEmpty() }
    fun newTask() { model.dismissError(); selected = null; editing = true }

        Scaffold(
            contentWindowInsets = WindowInsets(0),
            floatingActionButton = {
                if (!listsOpen && !settingsOpen && list != null) {
                    FloatingActionButton(
                        onClick = { if (!model.busy) newTask() },
                        containerColor = MaterialTheme.colorScheme.primary,
                        contentColor = MaterialTheme.colorScheme.onPrimary,
                        shape = RoundedCornerShape(16.dp),
                        modifier = Modifier.alpha(if (model.busy) .45f else 1f).semantics {
                            contentDescription = "New task"
                            if (model.busy) disabled()
                        },
                    ) { Icon(painterResource(R.drawable.gravity_plus), null, Modifier.size(26.dp)) }
                }
            },
            bottomBar = {
                if (!settingsOpen) {
                    WorkspaceTabs(tabLists, model.listId, listsOpen, !model.busy,
                        openSettings = { model.dismissError(); settingsOpen = true },
                        openLists = { listsOpen = true },
                        select = { shortcut -> model.openShortcut(shortcut) { listsOpen = false; query = "" } })
                }
            },
        ) { contentPadding ->
        if (settingsOpen) {
            Box(Modifier.fillMaxSize().padding(contentPadding)) {
                AppSettingsScreen(
                    model = model,
                    onBack = { settingsOpen = false; listsOpen = true },
                    onOpenList = { id ->
                        model.selectList(id)
                        settingsOpen = false
                        listsOpen = false
                        query = ""
                    },
                    onCreateList = {
                        settingsOpen = false
                        listsOpen = true
                        naming = "list"
                    },
                )
            }
        } else if (listsOpen) {
            Surface(color = Sidebar, contentColor = Ink) {
                ListsPage(model, favorites, Modifier.padding(contentPadding),
                    select = { id -> model.selectList(id); listsOpen = false; query = "" },
                    name = { model.dismissError(); naming = it })
            }
        } else Column(Modifier.fillMaxSize().padding(contentPadding)) {
            Row(Modifier.fillMaxWidth().heightIn(min = 60.dp).padding(horizontal = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                Row(Modifier.weight(1f).padding(horizontal = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                    ListMark(accent, Modifier.size(17.dp), list?.icon ?: "orbit")
                    Spacer(Modifier.width(6.dp))
                    Text(list?.name ?: "Your lists", fontWeight = FontWeight.SemiBold, style = MaterialTheme.typography.titleMedium, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
                SmallIconButton(R.drawable.gravity_arrow_rotate_right, "Refresh workspace", !model.busy, model::refresh)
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
                                Row(Modifier.clickable(enabled = !model.busy) { filterOpen = true }.heightIn(min = 40.dp).padding(horizontal = 10.dp), verticalAlignment = Alignment.CenterVertically) {
                                    Text(statusFilter.label, style = MaterialTheme.typography.bodySmall)
                                    Icon(painterResource(R.drawable.gravity_chevron_down), null, Modifier.padding(start = 4.dp).size(16.dp))
                                }
                            }
                            DropdownMenu(filterOpen, { filterOpen = false }, containerColor = AppSurface) {
                                ListStatusFilter.entries.forEach { filter ->
                                    DropdownMenuItem(text = { Text(filter.label) }, enabled = !model.busy, onClick = {
                                        filterOpen = false
                                        model.setListStatusFilter(list, filter)
                                    })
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
                                    if (model.workspaceId == null) null else "Create list", !model.busy) {
                                    model.dismissError()
                                    naming = "list"
                                }
                            }
                        }
                    } else if (visible.isEmpty()) {
                        item {
                            Box(Modifier.fillParentMaxSize()) {
                                EmptyWorkspace(if (query.isNotBlank() || statusFilter != ListStatusFilter.ALL) "No matching tasks" else "A little room to think",
                                    if (query.isNotBlank() || statusFilter != ListStatusFilter.ALL) "Try another search or status." else "Add your first task to ${list.name}.",
                                    null, !model.busy) { newTask() }
                            }
                        }
                    } else {
                        items(visible, key = { it.id }) { task ->
                            TaskRow(task, !model.busy, model.completingTaskId == task.id, { model.toggle(task) },
                                taskId = if (model.showTaskIds) taskReference(task, taskPrefixes) else null, childCount = childCounts[task.id] ?: 0, expanded = task.id !in collapsedParents,
                                collapse = { collapsedParents = if (task.id in collapsedParents) collapsedParents - task.id else collapsedParents + task.id }) { model.dismissError(); selected = task; editing = true }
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
    when (naming) {
        "workspace" -> NewWorkspaceDialog(model) { naming = null }
        "list" -> NewListDialog(model) { naming = null }
    }
    if (editing) key(selected?.id) {
        if (selected == null) NewTaskDialog(model) { editing = false }
        else TaskEditor(model, selected, openTask = { selected = it }) { editing = false }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun WorkspaceTabs(lists: List<ShortcutList>, selectedId: Int?, listsOpen: Boolean, enabled: Boolean,
    openSettings: () -> Unit, openLists: () -> Unit, select: (ShortcutList) -> Unit) {
    Column {
        HorizontalDivider(color = Border)
        NavigationBar(containerColor = AppSurface, tonalElevation = 0.dp, windowInsets = WindowInsets(0)) {
            NavigationBarItem(
                selected = false,
                onClick = openSettings,
                enabled = enabled,
                icon = { Icon(painterResource(R.drawable.gravity_gear), null, Modifier.size(22.dp)) },
                label = { Text("Settings", maxLines = 1) },
                colors = NavigationBarItemDefaults.colors(selectedIconColor = Ink, selectedTextColor = Ink,
                    unselectedIconColor = SecondaryInk, unselectedTextColor = SecondaryInk, indicatorColor = Sidebar),
            )
            lists.forEach { shortcut ->
                val favorite = shortcut.list
                key(favorite.id) {
                    val color = listColor(favorite.color)
                    val interactions = remember(favorite.id) { MutableInteractionSource() }
                    val hovered by interactions.collectIsHoveredAsState()
                    val pressed by interactions.collectIsPressedAsState()
                    val focused by interactions.collectIsFocusedAsState()
                    val active = favorite.id == selectedId && !listsOpen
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
                        onClick = { select(shortcut) },
                        enabled = enabled,
                        modifier = Modifier.semantics {
                            contentDescription = "${favorite.name}, ${shortcut.workspaceName}"
                        },
                        icon = {
                            Box(Modifier.size(22.dp).drawBehind {
                                val width = 64.dp.toPx()
                                val height = 32.dp.toPx()
                                drawRoundRect(
                                    color = hoverTint,
                                    topLeft = androidx.compose.ui.geometry.Offset((size.width - width) / 2, (size.height - height) / 2),
                                    size = androidx.compose.ui.geometry.Size(width, height),
                                    cornerRadius = androidx.compose.ui.geometry.CornerRadius(height / 2),
                                )
                            }) {
                                ListMark(if (enabled) color else color.copy(alpha = .45f), Modifier.size(22.dp), favorite.icon)
                            }
                        },
                        label = { Text(favorite.name, maxLines = 1, overflow = TextOverflow.Ellipsis) },
                        colors = NavigationBarItemDefaults.colors(selectedTextColor = lerp(Ink, color, .35f),
                            unselectedTextColor = SecondaryInk, indicatorColor = color.copy(alpha = 38f / 255f)),
                    )
                    }
                }
            }
            NavigationBarItem(
                selected = listsOpen || lists.none { it.list.id == selectedId },
                onClick = openLists,
                icon = { Icon(painterResource(R.drawable.gravity_layout_list), null, Modifier.size(22.dp)) },
                label = { Text("Lists", maxLines = 1) },
                modifier = Modifier.semantics { contentDescription = "Open workspaces and lists" },
                colors = NavigationBarItemDefaults.colors(selectedIconColor = Ink, selectedTextColor = Ink,
                    unselectedIconColor = SecondaryInk, unselectedTextColor = SecondaryInk, indicatorColor = Sidebar),
            )
        }
    }
}

@Composable
private fun ListsPage(model: WorkspaceViewModel, favorites: List<NamedItem>, modifier: Modifier = Modifier,
    select: (Int) -> Unit, name: (String) -> Unit) {
    Column(modifier.fillMaxSize().background(Sidebar)) {
        Row(Modifier.fillMaxWidth().heightIn(min = 60.dp).padding(horizontal = 20.dp), verticalAlignment = Alignment.CenterVertically) {
            UserAvatar(model.userName, model.userEmail, model.userAvatar)
            Column(Modifier.weight(1f).padding(horizontal = 10.dp)) {
                Text(model.userName.ifEmpty { "Your account" }, maxLines = 1, overflow = TextOverflow.Ellipsis, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
                if (model.userEmail.isNotBlank()) Text(model.userEmail, maxLines = 1, overflow = TextOverflow.Ellipsis, style = MaterialTheme.typography.bodySmall, color = MutedInk)
            }
            SmallIconButton(R.drawable.gravity_arrow_rotate_right, "Refresh workspace", !model.busy, model::refresh)
        }
        HorizontalDivider(color = Border)
        model.error?.let { ErrorBanner(it, model::dismissError) }
        LazyColumn(Modifier.weight(1f), contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            item {
                WorkspaceSelector(
                    workspaces = model.workspaces,
                    selected = model.workspaces.indexOfFirst { it.id == model.workspaceId },
                    enabled = !model.busy,
                    onSelect = { model.selectWorkspace(model.workspaces[it].id) },
                    onCreate = { name("workspace") },
                )
                Spacer(Modifier.height(16.dp))
            }
            if (favorites.isNotEmpty()) {
                item { Text("Favorites", Modifier.padding(horizontal = 8.dp, vertical = 8.dp), style = MaterialTheme.typography.labelMedium, color = SecondaryInk) }
                items(favorites, key = { "favorite-${it.id}" }) { entry ->
                    ListPageRow(entry, !model.busy) { select(entry.id) }
                }
                item { Spacer(Modifier.height(12.dp)) }
            }
            item {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text("Lists", Modifier.weight(1f).padding(start = 8.dp), style = MaterialTheme.typography.labelMedium, color = SecondaryInk)
                    val canCreateList = !model.busy && model.workspaceId != null
                    IconButton(onClick = { name("list") }, enabled = canCreateList) {
                        NewListMark(
                            color = if (canCreateList) SecondaryInk else MutedInk.copy(alpha = .45f),
                            label = "Create list",
                        )
                    }
                }
            }
            items(model.lists.filterNot { it.favorite }, key = { it.id }) { entry ->
                ListPageRow(entry, !model.busy) { select(entry.id) }
            }
            item {
                TextButton(onClick = { name("list") }, enabled = !model.busy && model.workspaceId != null) {
                    NewListMark(color = MutedInk)
                    Spacer(Modifier.width(8.dp))
                    Text("New list", color = MutedInk)
                }
            }
        }

    }
}

@Composable
private fun ListPageRow(list: NamedItem, enabled: Boolean, select: () -> Unit) {
    val accent = listColor(list.color)
    val interactions = remember(list.id) { MutableInteractionSource() }
    val hovered by interactions.collectIsHoveredAsState()
    val pressed by interactions.collectIsPressedAsState()
    val focused by interactions.collectIsFocusedAsState()
    val background = when {
        enabled && pressed -> accent.copy(alpha = .12f)
        enabled && (hovered || focused) -> accent.copy(alpha = .08f)
        else -> Color.Transparent
    }
    Row(Modifier.fillMaxWidth().clip(SidebarControlShape).background(background)
        .clickable(interactionSource = interactions, indication = null, enabled = enabled, onClick = select)
        .heightIn(min = 48.dp).padding(horizontal = 10.dp), verticalAlignment = Alignment.CenterVertically) {
        ListMark(listColor(list.color), icon = list.icon); Spacer(Modifier.width(10.dp))
        Text(list.name, fontWeight = FontWeight.Normal, color = SecondaryInk, maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
}

@Composable
private fun SearchField(value: String, change: (String) -> Unit) {
    Surface(color = AppSurface, shape = RoundedCornerShape(6.dp), border = androidx.compose.foundation.BorderStroke(1.dp, Border)) {
        Row(Modifier.fillMaxWidth().heightIn(min = 44.dp).padding(horizontal = 12.dp), verticalAlignment = Alignment.CenterVertically) {
            Icon(painterResource(R.drawable.gravity_magnifier), null, Modifier.size(18.dp), tint = MutedInk)
            BasicTextField(value, change, modifier = Modifier.weight(1f).padding(horizontal = 9.dp, vertical = 12.dp), singleLine = true, textStyle = MaterialTheme.typography.bodyMedium.copy(color = Ink), cursorBrush = SolidColor(Ink), decorationBox = { field ->
                if (value.isEmpty()) Text("Search tasks…", color = MutedInk, style = MaterialTheme.typography.bodyMedium)
                field()
            })
            if (value.isNotEmpty()) SmallIconButton(R.drawable.gravity_xmark, "Clear search") { change("") }
        }
    }
}

@Composable
fun TaskRow(task: Task, enabled: Boolean, completing: Boolean, toggle: () -> Unit, taskId: String? = null, childCount: Int = 0, expanded: Boolean = true, collapse: (() -> Unit)? = null, compact: Boolean = false, open: () -> Unit) {
    Column(Modifier.padding(start = if (task.parentId != null && !compact) 20.dp else 0.dp)) {
        Row(Modifier.fillMaxWidth().clickable(enabled = enabled, onClick = open).padding(end = 20.dp).heightIn(min = 68.dp), verticalAlignment = Alignment.CenterVertically) {
            IconButton(onClick = toggle, enabled = enabled, modifier = Modifier.padding(start = 6.dp).semantics { contentDescription = if (completing) "Completing ${task.title}" else if (task.status == "Done") "Reopen ${task.title}" else "Complete ${task.title}" }) {
                StatusMark(if (completing) "Done" else task.status, completing)
            }
            Column(Modifier.weight(1f).padding(vertical = 12.dp), verticalArrangement = Arrangement.spacedBy(5.dp)) {
                Text(
                    task.title,
                    color = if (task.status == "Done" || completing) MutedInk else Ink,
                    textDecoration = if (task.status == "Done" || completing) TextDecoration.LineThrough else null,
                    style = MaterialTheme.typography.bodyLarge.copy(fontSize = 17.sp, lineHeight = 22.sp),
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis
                )
                if (!compact && (taskId != null || childCount > 0 || task.priority != "None" || task.dueDate.isNotBlank())) Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    if (taskId != null) Text(taskId, style = MaterialTheme.typography.bodySmall, color = MutedInk)
                    if (childCount > 0) {
                        SubtaskMark()
                        Text("$childCount", modifier = Modifier.semantics { contentDescription = "$childCount subtasks" }, style = MaterialTheme.typography.bodySmall, color = MutedInk)
                    }
                    if (task.priority != "None") PriorityLabel(task.priority)
                    if (task.dueDate.isNotBlank()) Text(displayDate(task.dueDate), style = MaterialTheme.typography.bodySmall, color = MutedInk)
                }
            }
            if (childCount > 0 && collapse != null) SmallIconButton(
                if (expanded) R.drawable.gravity_chevron_down else R.drawable.gravity_chevron_right,
                "${if (expanded) "Hide" else "Show"} subtasks: ${task.title}", enabled, collapse)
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
        if (action != null) OutlinedButton(onClick = click, enabled = enabled) {
            NewListMark(color = LocalContentColor.current)
            Text(action, Modifier.padding(start = 8.dp))
        }
    }
}

@Composable
private fun NewListMark(color: Color, label: String? = null) {
    Box(
        Modifier.size(16.dp).border(1.dp, color, RoundedCornerShape(4.dp)),
        contentAlignment = Alignment.Center,
    ) {
        Icon(painterResource(R.drawable.gravity_plus), label, Modifier.size(12.dp), tint = color)
    }
}
