package com.altitude.android

import androidx.annotation.DrawableRes
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.gestures.snapping.SnapPosition
import androidx.compose.foundation.gestures.snapping.rememberSnapFlingBehavior
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import java.text.Collator

private val boardStatuses = listOf("Backlog", "In progress", "Done")
private val priorityOrder = listOf("High", "Medium", "Low", "None")

enum class ListTaskSort(
    val serverValue: String,
    val menuLabel: String? = null,
    @DrawableRes val menuIcon: Int? = null,
) {
    CUSTOM("custom", "Custom sort", R.drawable.view_sort_custom),
    NEWEST("newest", "Most recent first", R.drawable.view_sort_newest),
    OLDEST("oldest", "Oldest first", R.drawable.view_sort_oldest),
    AZ("az", "By name A–Z", R.drawable.view_sort_az),
    ZA("za", "By name Z–A", R.drawable.view_sort_za),
    STATUS("status"),
    PRIORITY("priority"),
    DUE_DATE("due_date");

    fun comparator(descending: Boolean): Comparator<Task> {
        val names = Collator.getInstance()
        return Comparator { a, b ->
            val completion = (a.status == "Done").compareTo(b.status == "Done")
            if (completion != 0) return@Comparator completion
            if (this == DUE_DATE && (a.dueDate.isBlank() || b.dueDate.isBlank())) {
                val undated = a.dueDate.isBlank().compareTo(b.dueDate.isBlank())
                return@Comparator if (undated != 0) undated else a.id.compareTo(b.id)
            }
            val order = when (this) {
                CUSTOM -> a.position.compareTo(b.position)
                NEWEST -> b.id.compareTo(a.id)
                OLDEST -> a.id.compareTo(b.id)
                AZ -> names.compare(a.title, b.title)
                ZA -> names.compare(b.title, a.title)
                STATUS -> boardStatuses.indexOf(a.status).compareTo(boardStatuses.indexOf(b.status))
                PRIORITY -> priorityOrder.indexOf(a.priority).compareTo(priorityOrder.indexOf(b.priority))
                DUE_DATE -> a.dueDate.compareTo(b.dueDate)
            }
            when {
                order == 0 -> a.id.compareTo(b.id)
                descending -> -order
                else -> order
            }
        }
    }
}

@Composable
internal fun ListSettingsButton(enabled: Boolean) {
    var expanded by remember { mutableStateOf(false) }
    Box {
        SmallIconButton(R.drawable.list_settings, "List settings", enabled) { expanded = true }
        DropdownMenu(expanded, { expanded = false }, containerColor = AppSurface) {
            Spacer(Modifier.size(width = 144.dp, height = 32.dp))
        }
    }
}

@Composable
internal fun ListFilterButton(list: NamedItem, model: WorkspaceViewModel) {
    ListOptionsButton(
        label = if (list.statusFilter == ListStatusFilter.ALL) "Filters" else list.statusFilter.label,
        enabled = !model.busy,
        icon = R.drawable.list_filter,
    ) { close ->
        ListStatusFilter.entries.forEach { filter ->
            ListMenuOption(filter.label, list.statusFilter == filter, !model.busy) {
                close()
                model.setListStatusFilter(list, filter)
            }
        }
    }
}

@Composable
internal fun ListViewButton(list: NamedItem, model: WorkspaceViewModel) {
    ListOptionsButton(
        label = list.viewMode.label,
        enabled = !model.busy,
        icon = list.viewMode.icon,
        wideMenu = true,
    ) { close ->
        val accent = listColor(list.color)
        Row(
            Modifier.fillMaxWidth().padding(start = 12.dp, end = 12.dp, top = 4.dp, bottom = 12.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            ListViewMode.entries.forEach { mode ->
                val active = list.viewMode == mode
                Surface(
                    onClick = {
                        close()
                        model.setListViewMode(list, mode)
                    },
                    modifier = Modifier.weight(1f).semantics { selected = active },
                    enabled = !model.busy,
                    color = if (active) lerp(AppSurface, accent, 0.15f) else Sidebar,
                    contentColor = if (active) Ink else SecondaryInk,
                    shape = RoundedCornerShape(10.dp),
                    border = if (active) BorderStroke(1.dp, lerp(AppSurface, accent, 0.65f)) else null,
                ) {
                    Column(
                        Modifier.heightIn(min = 82.dp).padding(10.dp),
                        verticalArrangement = Arrangement.spacedBy(6.dp, Alignment.CenterVertically),
                        horizontalAlignment = Alignment.CenterHorizontally,
                    ) {
                        Icon(painterResource(mode.icon), null, Modifier.size(24.dp))
                        Text(mode.label, style = MaterialTheme.typography.bodyMedium)
                    }
                }
            }
        }
        if (list.viewMode == ListViewMode.LIST) {
            HorizontalDivider(color = Border)
            ListMenuHeading("Display")
            ListMenuOption(
                "Show completed tasks",
                list.statusFilter != ListStatusFilter.OPEN,
                !model.busy,
                R.drawable.view_completed,
            ) {
                model.setListStatusFilter(
                    list,
                    if (list.statusFilter == ListStatusFilter.OPEN) ListStatusFilter.ALL else ListStatusFilter.OPEN,
                )
            }
        }
        HorizontalDivider(color = Border)
        ListMenuHeading("Sort order")
        val selectedSort = when {
            list.taskSort == ListTaskSort.AZ && list.sortDescending -> ListTaskSort.ZA
            list.taskSort == ListTaskSort.ZA && list.sortDescending -> ListTaskSort.AZ
            else -> list.taskSort
        }
        ListTaskSort.entries.forEach { sort ->
            sort.menuLabel?.let { label ->
                ListMenuOption(label, selectedSort == sort, !model.busy, sort.menuIcon) {
                    model.setListTaskSort(list, sort)
                }
            }
        }
    }
}

private val ListViewMode.icon: Int
    get() = when (this) {
        ListViewMode.LIST -> R.drawable.gravity_layout_list
        ListViewMode.BOARD -> R.drawable.view_kanban
    }

@Composable
private fun ListMenuHeading(label: String) {
    Text(
        label,
        Modifier.padding(start = 16.dp, top = 12.dp, bottom = 4.dp),
        color = MutedInk,
        style = MaterialTheme.typography.labelMedium,
    )
}

@Composable
private fun ListOptionsButton(
    label: String,
    enabled: Boolean,
    @DrawableRes icon: Int,
    wideMenu: Boolean = false,
    content: @Composable ColumnScope.(close: () -> Unit) -> Unit,
) {
    var expanded by remember { mutableStateOf(false) }
    Box {
        Surface(
            onClick = { expanded = true },
            enabled = enabled,
            shape = RoundedCornerShape(8.dp),
            color = lerp(AppSurface, Ink, if (enabled) 0.09f else 0.05f),
            contentColor = if (enabled) Ink else MutedInk,
            border = BorderStroke(1.dp, Border),
        ) {
            Row(
                Modifier.heightIn(min = 32.dp).padding(horizontal = 10.dp, vertical = 5.dp),
                horizontalArrangement = Arrangement.spacedBy(6.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Icon(painterResource(icon), null, Modifier.size(16.dp))
                Text(label, style = MaterialTheme.typography.bodyMedium)
                Icon(painterResource(R.drawable.gravity_chevron_down), null, Modifier.size(12.dp))
            }
        }
        DropdownMenu(
            expanded,
            { expanded = false },
            modifier = if (wideMenu) Modifier.width(304.dp) else Modifier,
            shape = RoundedCornerShape(if (wideMenu) 12.dp else 6.dp),
            containerColor = AppSurface,
            border = if (wideMenu) BorderStroke(1.dp, Border) else null,
        ) {
            content { expanded = false }
        }
    }
}

@Composable
private fun ListMenuOption(
    label: String,
    checked: Boolean,
    enabled: Boolean = true,
    @DrawableRes icon: Int? = null,
    onClick: () -> Unit,
) {
    DropdownMenuItem(
        text = { Text(label) },
        onClick = onClick,
        enabled = enabled,
        modifier = Modifier.semantics { selected = checked },
        leadingIcon = icon?.let { { Icon(painterResource(it), null, Modifier.size(16.dp), tint = SecondaryInk) } },
        trailingIcon = {
            Box(Modifier.size(16.dp)) {
                if (checked) Icon(painterResource(R.drawable.gravity_check), null, Modifier.fillMaxSize())
            }
        },
    )
}

@Composable
internal fun KanbanBoard(
    tasks: List<Task>,
    model: WorkspaceViewModel,
    newTask: (String) -> Unit,
    openTask: (Task) -> Unit,
) {
    val byStatus = tasks.groupBy { it.status }
    val dark = IsDarkPalette
    val boardScroll = rememberLazyListState()
    BoxWithConstraints(Modifier.fillMaxSize()) {
        val columnWidth = ((maxWidth - 48.dp) / 3)
            .coerceAtLeast(296.dp)
            .coerceAtMost((maxWidth - 36.dp).coerceAtLeast(0.dp))
        LazyRow(
            Modifier.fillMaxSize(),
            state = boardScroll,
            flingBehavior = rememberSnapFlingBehavior(boardScroll, snapPosition = SnapPosition.Start),
            contentPadding = PaddingValues(start = 12.dp, end = 12.dp, bottom = 12.dp),
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            items(boardStatuses, key = { it }) { status ->
                val cards = byStatus[status].orEmpty()
                // Match the web board backgrounds in both themes.
                val background = when (status) {
                    "In progress" -> if (dark) Color(0xFF2E2A25) else Color(0xFFFBF5EE)
                    "Done" -> if (dark) Color(0xFF252E2B) else Color(0xFFE5F7F5)
                    else -> if (dark) Color(0xFF313131) else Color(0xFFEEEEEC)
                }
                Surface(Modifier.width(columnWidth).fillMaxHeight(), shape = RoundedCornerShape(8.dp), color = background) {
                    Column {
                        Row(Modifier.padding(start = 12.dp, end = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                            Text(status, style = MaterialTheme.typography.titleMedium)
                            Text(cards.size.toString(), Modifier.padding(start = 8.dp),
                                color = MutedInk, style = MaterialTheme.typography.bodySmall)
                            Spacer(Modifier.weight(1f))
                            SmallIconButton(R.drawable.gravity_plus, "Add $status task", !model.busy) { newTask(status) }
                        }
                        LazyColumn(Modifier.weight(1f).fillMaxWidth(), contentPadding = PaddingValues(8.dp),
                            verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            items(cards, key = { it.id }) { task ->
                                Surface(shape = RoundedCornerShape(8.dp), color = AppSurface) {
                                    TaskRow(task, !model.busy, model.completingTaskId == task.id, { model.toggle(task) }) { openTask(task) }
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}
