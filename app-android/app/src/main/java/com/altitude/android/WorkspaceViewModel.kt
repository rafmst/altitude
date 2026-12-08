package com.altitude.android

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import android.app.Application
import android.os.SystemClock
import java.util.concurrent.TimeUnit
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import kotlinx.coroutines.delay
import org.json.JSONArray
import org.json.JSONObject

enum class ListStatusFilter(val label: String, val serverValue: String) {
    ALL("All tasks", "all"),
    OPEN("Open tasks", "open"),
    DONE("Completed", "done");

    fun matches(status: String) = when (this) {
        ALL -> true
        OPEN -> status != "Done"
        DONE -> status == "Done"
    }
}

enum class ListViewMode(val label: String, val serverValue: String) {
    LIST("List", "list"),
    BOARD("Kanban", "board"),
}

data class NamedItem(
    val id: Int,
    val name: String,
    val color: String = "#9271df",
    val description: String = "",
    val favorite: Boolean = false,
    val icon: String = "orbit",
    val favoritePosition: Int = Int.MAX_VALUE,
    val statusFilter: ListStatusFilter = ListStatusFilter.ALL,
    val viewMode: ListViewMode = ListViewMode.LIST,
    val taskSort: ListTaskSort = ListTaskSort.CUSTOM,
    val sortDescending: Boolean = false,
    val isOwner: Boolean = true,
    val isShared: Boolean = false,
)
data class ShortcutList(val list: NamedItem, val workspaceId: Int, val workspaceName: String)
data class Task(val id: Int, val listId: Int, val title: String, val description: String, val status: String, val priority: String, val dueDate: String, val parentId: Int? = null, val position: Int = id)
private fun JSONArray.objects() = (0 until length()).map { getJSONObject(it) }
private fun JSONObject.namedItem() = NamedItem(
    id = getInt("id"),
    name = getString("name"),
    color = optString("color", "#9271df"),
    description = optString("description"),
    favorite = optBoolean("is_favorite"),
    icon = optString("icon", "orbit"),
    favoritePosition = optInt("favorite_position", Int.MAX_VALUE),
    statusFilter = ListStatusFilter.entries.firstOrNull { it.serverValue == optString("status_filter") } ?: ListStatusFilter.ALL,
    viewMode = ListViewMode.entries.firstOrNull { it.serverValue == optString("view_mode") } ?: ListViewMode.LIST,
    taskSort = ListTaskSort.entries.firstOrNull { it.serverValue == optString("task_sort") } ?: ListTaskSort.CUSTOM,
    sortDescending = optBoolean("sort_descending"),
    isOwner = optBoolean("is_owner", true),
    isShared = optBoolean("is_shared"),
)
private fun JSONObject.shortcutList() = ShortcutList(namedItem(), getInt("workspace_id"), getString("workspace_name"))

internal data class WorkspaceMember(val id: Int, val name: String, val avatar: String?)

private fun JSONArray.workspaceMembers() = objects().map {
    WorkspaceMember(it.getInt("id"), it.getString("name"), if (it.isNull("avatar")) null else it.getString("avatar"))
}

data class IncomingInvitation(
    val id: Int,
    val workspaceId: Int,
    val workspaceName: String,
    val workspaceColor: String,
    val inviterName: String,
    val inviterAvatar: String?,
)

enum class InvitationStatus(val label: String, val serverValue: String) {
    PENDING("Pending", "pending"),
    ACCEPTED("Accepted", "accepted"),
    INACTIVE("Inactive", "inactive"),
}

data class SentInvitation(val id: Int, val email: String, val status: InvitationStatus)

private fun JSONObject.incomingInvitation() = IncomingInvitation(
    id = getInt("id"),
    workspaceId = getInt("workspace_id"),
    workspaceName = getString("workspace_name"),
    workspaceColor = optString("workspace_color", "#9271df"),
    inviterName = getString("inviter_name"),
    inviterAvatar = if (isNull("inviter_avatar")) null else getString("inviter_avatar"),
)

private fun JSONObject.sentInvitation() = SentInvitation(
    getInt("id"),
    getString("email"),
    InvitationStatus.entries.first { it.serverValue == getString("status") },
)

private fun JSONObject.task() = Task(
    id = getInt("id"),
    listId = getInt("list_id"),
    title = getString("title"),
    description = optString("description"),
    status = getString("status"),
    priority = getString("priority"),
    dueDate = if (isNull("due_date")) "" else getString("due_date"),
    parentId = if (isNull("parent_id")) null else getInt("parent_id"),
    position = optInt("position", getInt("id")),
)

enum class PasswordResetStep { EMAIL, CODE, PASSWORD }

class WorkspaceViewModel(application: Application) : AndroidViewModel(application) {
    private val applicationContext = application.applicationContext
    private var registeredPushToken: String? = null
    private var pushRegisteredAt = 0L
    private val preferences = application.getSharedPreferences("server", 0)
    private val appPreferences = application.getSharedPreferences("app_settings", 0)
    var theme by mutableStateOf(AppTheme.entries.firstOrNull {
        it.name == appPreferences.getString("theme", null)
    } ?: AppTheme.LIGHT); private set

    fun selectTheme(value: AppTheme) {
        theme = value
        appPreferences.edit().putString("theme", value.name).apply()
    }

    var serverUrl by mutableStateOf(preferences.getString("url", null)); private set
    var editingServer by mutableStateOf(false); private set
    private val completionSound = CompletionSound(application)
    private val sessionStore = SessionStore(application)
    private var api = AltitudeApi(serverUrl ?: BuildConfig.API_URL, sessionStore)
    fun changeServer() { if (!busy) { error = null; editingServer = true } }
    fun cancelServerChange() { if (!busy) { error = null; editingServer = false } }
    fun connectServer(input: String) = run {
        val normalized = normalizeServerUrl(input)
        val candidate = AltitudeApi(normalized)
        check(candidate.request("/health").optString("status") == "ok") { "This address did not return a healthy Altitude API." }
        val saved = kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO) {
            preferences.edit().putString("url", normalized).commit()
        }
        check(saved) { "Could not save the server address." }
        reset()
        api = AltitudeApi(normalized, sessionStore)
        serverUrl = normalized
        editingServer = false
    }
    var passwordResetStep by mutableStateOf<PasswordResetStep?>(null); private set
    var passwordResetEmail by mutableStateOf(""); private set
    var passwordResetComplete by mutableStateOf(false); private set
    private var passwordResetToken: String? = null
    var userName by mutableStateOf(""); private set
    var userId by mutableStateOf<Int?>(null); private set
    var userEmail by mutableStateOf(""); private set
    var userAvatar by mutableStateOf<String?>(null); private set
    var signedIn by mutableStateOf(false); private set
    var busy by mutableStateOf(false); private set
    var savingDescriptionTaskId by mutableStateOf<Int?>(null); private set
    var showLoading by mutableStateOf(false); private set
    var refreshing by mutableStateOf(false); private set
    var completingTaskId by mutableStateOf<Int?>(null); private set
    var error by mutableStateOf<String?>(null); private set
    var workspaces by mutableStateOf(emptyList<NamedItem>()); private set
    var incomingInvitations by mutableStateOf(emptyList<IncomingInvitation>()); private set
    internal var notifications by mutableStateOf(emptyList<WorkspaceNotification>()); private set
    internal var notificationError by mutableStateOf<String?>(null); private set
    internal var loadingNotifications by mutableStateOf(false); private set
    var sentInvitations by mutableStateOf<List<SentInvitation>?>(null); private set
    private var sharingWorkspaceId: Int? = null
    var lists by mutableStateOf(emptyList<NamedItem>()); private set
    var listShortcuts by mutableStateOf(emptyList<ShortcutList>()); private set
    var shortcutChoices by mutableStateOf<List<ShortcutList>?>(null); private set
    var tasks by mutableStateOf(emptyList<Task>()); private set
    var workspaceId by mutableStateOf<Int?>(null); private set
    var listId by mutableStateOf<Int?>(null); private set

    init {
        if (serverUrl != null) run {
            if (api.restore()) {
                load()
                signedIn = true
                fetchNotifications()
            }
        }
    }

    fun dismissError() { error = null }
    private fun run(showProgress: Boolean = true, action: suspend () -> Unit) {
        if (busy) return
        busy = true
        showLoading = showProgress
        error = null
        viewModelScope.launch {
            try { action() }
            catch (e: CancellationException) { throw e }
            catch (e: Exception) {
                if (e is SessionExpired) reset()
                error = e.message ?: "Could not connect to the server."
            } finally { busy = false; showLoading = false }
        }
    }
    fun authenticate(register: Boolean, name: String, email: String, password: String, confirmation: String) = run {
        api.authenticate(register, name.trim(), email.trim(), password, confirmation)
        signedIn = true
        load()
        fetchNotifications()
    }
    fun beginPasswordReset() {
        if (busy) return
        clearPasswordReset()
        dismissError()
        passwordResetStep = PasswordResetStep.EMAIL
    }

    fun cancelPasswordReset() {
        if (busy) return
        clearPasswordReset()
        dismissError()
    }

    fun requestPasswordReset(email: String) = run {
        val address = email.trim()
        api.request("/auth/password-reset/request", "POST", JSONObject().put("email", address))
        passwordResetEmail = address
        passwordResetStep = PasswordResetStep.CODE
    }

    fun verifyPasswordReset(code: String) = run {
        val response = api.request("/auth/password-reset/verify", "POST",
            JSONObject().put("email", passwordResetEmail).put("code", code))
        passwordResetToken = response.getString("reset_token")
        passwordResetStep = PasswordResetStep.PASSWORD
    }

    fun completePasswordReset(password: String, confirmation: String) = run {
        val token = checkNotNull(passwordResetToken) { "Request a new reset code and try again." }
        api.request("/auth/password-reset/complete", "POST", JSONObject()
            .put("reset_token", token).put("password", password).put("confirm_password", confirmation))
        clearPasswordReset()
        passwordResetComplete = true
    }

    private fun clearPasswordReset() {
        passwordResetStep = null
        passwordResetEmail = ""
        passwordResetToken = null
        passwordResetComplete = false
    }

    fun logout() = run {
        val registration = AndroidPush.currentRegistration(applicationContext)
        AndroidPush.clearRegistration(applicationContext)
        try {
            if (registration != null) {
                try {
                    api.request("/android-push", "DELETE", JSONObject().put("registration_id", registration))
                } catch (e: CancellationException) {
                    throw e
                } catch (_: Exception) {
                    // The local registration is already cleared, so old deliveries cannot display.
                }
            }
            api.logout()
        } finally { reset() }
    }

    internal fun registerAndroidPush(token: String) {
        if (!signedIn || !AndroidPush.allowed(applicationContext)) return
        if (token == registeredPushToken && SystemClock.elapsedRealtime() - pushRegisteredAt < TimeUnit.DAYS.toMillis(1)) return
        run(showProgress = false) {
            try {
                val registration = AndroidPush.registration(applicationContext)
                api.request("/android-push", "POST", JSONObject()
                    .put("registration_id", registration).put("token", token))
                registeredPushToken = token
                pushRegisteredAt = SystemClock.elapsedRealtime()
            } catch (e: CancellationException) {
                throw e
            } catch (e: SessionExpired) {
                throw e
            } catch (_: Exception) {
                // The inbox remains available when this server does not support push.
            }
        }
    }


    fun saveProfile(name: String, avatar: String?, done: () -> Unit) = run {
        val saved = api.request("/account", "PATCH", JSONObject()
            .put("name", name.trim())
            .put("avatar", avatar ?: JSONObject.NULL))
        applyProfile(saved)
        done()
    }

    fun changePassword(current: String, password: String, confirmation: String, done: () -> Unit) = run {
        api.request("/account/password", "POST", JSONObject()
            .put("current_password", current)
            .put("password", password)
            .put("confirm_password", confirmation))
        done()
    }

    fun updateWorkspace(id: Int, name: String, description: String, color: String, done: () -> Unit) = run {
        val saved = api.request("/workspaces/$id", "PATCH", JSONObject()
            .put("name", name.trim()).put("description", description.trim()).put("color", color)).namedItem()
        workspaces = workspaces.map { if (it.id == id) saved else it }
        done()
    }

    fun deleteWorkspace(id: Int, confirmation: String, done: () -> Unit) = run {
        val data = api.request(scope("/workspaces/$id"), "DELETE", JSONObject().put("confirmation_name", confirmation))
        applyWorkspace(data)
        done()
    }
    private fun reset() {
        AndroidPush.clearRegistration(applicationContext)
        registeredPushToken = null
        clearPasswordReset()
        userId = null
        userAvatar = null; userEmail = ""; userName = ""; signedIn = false; workspaceId = null; listId = null
        workspaces = emptyList(); lists = emptyList(); tasks = emptyList()
        listShortcuts = emptyList(); shortcutChoices = null
        incomingInvitations = emptyList(); sentInvitations = null; sharingWorkspaceId = null
        notifications = emptyList()
        notificationError = null
        api.clearSession()
    }
    private fun scope(path: String) = path + (workspaceId?.let { "?workspace_id=$it" } ?: "")
    private suspend fun load(id: Int? = workspaceId) {
        applyWorkspace(api.request("/workspace" + (id?.let { "?workspace_id=$it" } ?: "")))
    }

    private fun applyProfile(user: JSONObject?) {
        userId = user?.getInt("id")
        userName = user?.optString("name").orEmpty()
        userEmail = user?.optString("email").orEmpty()
        userAvatar = user?.takeUnless { it.isNull("avatar") }?.optString("avatar")?.takeIf { it.isNotBlank() }
    }

    private fun applyWorkspace(data: JSONObject) {
        applyProfile(data.optJSONObject("user"))
        workspaceId = data.optJSONObject("workspace")?.getInt("id")
        workspaces = data.getJSONArray("workspaces").objects().map { it.namedItem() }
        incomingInvitations = data.optJSONArray("invitations")?.objects().orEmpty().map { it.incomingInvitation() }
        if (sharingWorkspaceId != workspaceId) {
            sharingWorkspaceId = null
            sentInvitations = null
        }
        listShortcuts = data.optJSONArray("list_shortcuts")?.objects().orEmpty().map { it.shortcutList() }
        lists = data.getJSONArray("lists").objects().map { it.namedItem() }
        if (lists.none { it.id == listId }) listId = lists.firstOrNull()?.id
        tasks = data.getJSONArray("tasks").objects().map { it.task() }
    }
    fun refresh() = run(showProgress = false) {
        refreshing = true
        try {
            load()
            fetchNotifications()
        } finally { refreshing = false }
    }
    fun selectWorkspace(id: Int) = run { load(id) }

    internal fun loadWorkspaceMembers(id: Int, done: (List<WorkspaceMember>) -> Unit) = run(showProgress = false) {
        val members = api.requestArray("/workspaces/$id/members").workspaceMembers()
        workspaces = workspaces.map { if (it.id == id) it.copy(isShared = members.size > 1) else it }
        done(members)
    }

    internal fun removeWorkspaceMember(id: Int, memberId: Int, done: (List<WorkspaceMember>) -> Unit) = run(showProgress = false) {
        val members = api.requestArray("/workspaces/$id/members/$memberId", "DELETE").workspaceMembers()
        workspaces = workspaces.map { if (it.id == id) it.copy(isShared = members.size > 1) else it }
        if (sharingWorkspaceId == id) sentInvitations = null
        done(members)
    }

    internal fun leaveWorkspace(id: Int, done: () -> Unit) = run(showProgress = false) {
        val memberId = checkNotNull(userId) { "Reload the workspace and try again." }
        applyWorkspace(api.request("/workspaces/$id/members/$memberId", "DELETE"))
        shortcutChoices = null
        done()
    }
    fun selectList(id: Int) { listId = id }

    internal fun loadNotifications() = run(showProgress = false) { fetchNotifications() }

    private suspend fun fetchNotifications() {
        loadingNotifications = true
        notificationError = null
        try {
            notifications = api.requestArray("/notifications").objects()
                .filter { it.isNull("read_at") }
                .map { it.workspaceNotification() }
        } catch (e: CancellationException) {
            throw e
        } catch (e: SessionExpired) {
            throw e
        } catch (_: Exception) {
            notificationError = "Could not load notifications."
        } finally {
            loadingNotifications = false
        }
    }

    internal fun openAndroidPush(id: Long, openInvitations: () -> Unit) = run(showProgress = false) {
        val notification = api.request("/notifications/$id").workspaceNotification()
        markNotificationRead(notification)
        if (notification.invitationPending) openInvitations()
        else fetchNotifications()
    }

    internal fun readNotification(notification: WorkspaceNotification, openInvitations: () -> Unit) =
        run(showProgress = false) {
            try {
                markNotificationRead(notification)
            } catch (e: CancellationException) {
                throw e
            } catch (e: SessionExpired) {
                throw e
            } catch (_: Exception) {
                notificationError = "Could not mark the notification as read. Select it to try again."
                return@run
            }
            if (notification.invitationPending) openInvitations()
            else fetchNotifications()
        }

    private suspend fun markNotificationRead(notification: WorkspaceNotification) {
        api.request("/notifications/${notification.id}", "PATCH")
        notifications = notifications.filterNot { it.id == notification.id }
        notificationError = null
        AndroidPush.dismiss(applicationContext, notification.id)
    }

    fun loadIncomingInvitations() = run(showProgress = false) {
        incomingInvitations = api.requestArray("/workspace-invitations").objects().map { it.incomingInvitation() }
    }

    fun respondToInvitation(invitation: IncomingInvitation, accept: Boolean, done: () -> Unit) = run(showProgress = false) {
        val result = api.request("/workspace-invitations/${invitation.id}", "PATCH",
            JSONObject().put("status", if (accept) "accepted" else "ignored"))
        if (accept) load(result.getInt("workspace_id"))
        else incomingInvitations = incomingInvitations.filterNot { it.id == invitation.id }
        done()
    }

    fun loadSentInvitations(id: Int) = run(showProgress = false) {
        if (sharingWorkspaceId != id) sentInvitations = null
        sharingWorkspaceId = id
        val rows = api.requestArray("/workspaces/$id/invitations").objects().map { it.sentInvitation() }
        sentInvitations = rows
        if (rows.any { it.status == InvitationStatus.ACCEPTED }) {
            workspaces = workspaces.map { if (it.id == id) it.copy(isShared = true) else it }
        }
    }

    fun inviteToWorkspace(id: Int, email: String, done: () -> Unit) = run(showProgress = false) {
        check(sharingWorkspaceId == id) { "Reload invitations and try again." }
        val invitation = api.request("/workspaces/$id/invitations", "POST", JSONObject().put("email", email.trim())).sentInvitation()
        sentInvitations = sentInvitations.orEmpty() + invitation
        done()
    }

    fun resendInvitation(id: Int, invitation: SentInvitation, done: () -> Unit) = run(showProgress = false) {
        check(sharingWorkspaceId == id) { "Reload invitations and try again." }
        api.request("/workspace-invitations/${invitation.id}/resend", "POST")
        sentInvitations = sentInvitations?.map {
            if (it.id == invitation.id) it.copy(status = InvitationStatus.PENDING) else it
        }
        done()
    }

    fun openShortcut(shortcut: ShortcutList, done: () -> Unit) = run(showProgress = shortcut.workspaceId != workspaceId) {
        if (shortcut.workspaceId != workspaceId) load(shortcut.workspaceId)
        check(lists.any { it.id == shortcut.list.id }) { "This list is no longer available." }
        selectList(shortcut.list.id)
        done()
    }

    fun loadShortcutChoices() = run {
        val rows = api.request("/account/list-shortcuts").getJSONArray("lists").objects()
        shortcutChoices = rows.map { it.shortcutList() }
        listShortcuts = rows.filter { !it.isNull("shortcut_position") }
            .sortedBy { it.getInt("shortcut_position") }.map { it.shortcutList() }
    }

    fun saveListShortcuts(ids: List<Int>, done: () -> Unit) = run {
        val response = api.request("/account/list-shortcuts", "PATCH", JSONObject().put("list_ids", JSONArray(ids)))
        listShortcuts = response.getJSONArray("list_shortcuts").objects().map { it.shortcutList() }
        done()
    }

    fun setListStatusFilter(list: NamedItem, filter: ListStatusFilter) {
        if (filter != list.statusFilter) saveListViewSettings(list, JSONObject().put("status_filter", filter.serverValue))
    }

    fun setListViewMode(list: NamedItem, mode: ListViewMode) {
        if (mode != list.viewMode) saveListViewSettings(list, JSONObject().put("view_mode", mode.serverValue))
    }

    fun setListTaskSort(list: NamedItem, sort: ListTaskSort) {
        if (sort != list.taskSort || list.sortDescending) {
            saveListViewSettings(list, JSONObject().put("task_sort", sort.serverValue).put("sort_descending", false))
        }
    }

    private fun saveListViewSettings(list: NamedItem, settings: JSONObject) = run(showProgress = false) {
        val saved = api.request(scope("/lists/${list.id}"), "PATCH", settings)
        check(settings.keys().asSequence().all { saved.opt(it) == settings.get(it) }) {
            "The server needs an update to save list view settings."
        }
        lists = lists.map { if (it.id == list.id) saved.namedItem() else it }
    }

    fun createWorkspace(name: String, color: String, done: () -> Unit) = run {
        val created = api.request("/workspaces", "POST", JSONObject().put("name", name.trim()).put("color", color))
        load(created.getInt("id")); done()
    }
    fun createList(name: String, icon: String, color: String, done: () -> Unit) = run {
        val body = JSONObject().put("name", name).put("icon", icon).put("color", color)
        val created = api.request(scope("/lists"), "POST", body).namedItem()
        lists = lists + created
        if (listId == null) listId = created.id
        done()
    }
    fun updateList(id: Int, name: String, description: String, icon: String, color: String, done: () -> Unit) = run(showProgress = false) {
        val body = JSONObject().put("name", name).put("description", description).put("icon", icon).put("color", color)
        val saved = api.request(scope("/lists/$id"), "PATCH", body).namedItem()
        lists = lists.map { if (it.id == id) saved else it }
        listShortcuts = listShortcuts.map { if (it.list.id == id) it.copy(list = saved) else it }
        shortcutChoices = shortcutChoices?.map { if (it.list.id == id) it.copy(list = saved) else it }
        done()
    }

    fun deleteList(id: Int, done: () -> Unit) = run(showProgress = false) {
        api.request(scope("/lists/$id"), "DELETE")
        lists = lists.filterNot { it.id == id }
        tasks = tasks.filterNot { it.listId == id }
        listShortcuts = listShortcuts.filterNot { it.list.id == id }
        shortcutChoices = shortcutChoices?.filterNot { it.list.id == id }
        if (listId == id) listId = lists.firstOrNull()?.id
        done()
    }

    fun saveTask(task: Task?, title: String, status: String, priority: String, due: String, parent: Int, done: (Task) -> Unit) = run {
        val body = JSONObject().put("list_id", parent).put("title", title.trim())
            .put("status", status).put("priority", priority).put("due_date", due.trim().ifEmpty { null } ?: JSONObject.NULL)
        if (task != null) body.put("parent_id", task.parentId ?: JSONObject.NULL)
        val saved = api.request(scope(task?.let { "/tasks/${it.id}" } ?: "/tasks"), if (task == null) "POST" else "PATCH", body).task()
        if (task == null) tasks = tasks + saved
        else {
            tasks = tasks.map { item ->
                when {
                    item.id == saved.id -> saved
                    item.parentId == saved.id -> item.copy(listId = saved.listId)
                    else -> item
                }
            }
            if ((task.status == "Done") != (saved.status == "Done")) completionSound.play(saved.status == "Done")
        }
        done(saved)
    }
    fun saveTaskDescription(taskId: Int, value: String, done: (String) -> Unit) = run(showProgress = false) {
        savingDescriptionTaskId = taskId
        try {
            val saved = api.request(scope("/tasks/$taskId"), "PATCH", JSONObject().put("description", value)).task()
            tasks = tasks.map { if (it.id == taskId) saved else it }
            done(saved.description)
        } finally {
            savingDescriptionTaskId = null
        }
    }

    fun createSubtask(parent: Task, title: String, done: () -> Unit) = run(showProgress = false) {
        require(parent.parentId == null) { "Subtasks cannot have children." }
        require(title.isNotBlank()) { "Enter a subtask title." }
        val created = api.request(scope("/tasks"), "POST", JSONObject()
            .put("list_id", parent.listId).put("parent_id", parent.id).put("title", title.trim())
            .put("status", "Backlog")).task()
        check(created.parentId == parent.id) {
            "The server needs an update to support subtasks."
        }
        tasks = tasks + created
        done()
    }

    fun deleteTask(task: Task, done: () -> Unit) = run(showProgress = false) {
        api.request(scope("/tasks/${task.id}"), "DELETE")
        tasks = tasks.filterNot { it.id == task.id || it.parentId == task.id }
        done()
    }

    fun toggle(task: Task) = run(showProgress = false) {
        try {
            if (task.status != "Done") {
                completingTaskId = task.id
                // Keep the checked row in place while its completion splash is visible.
                delay(650)
            }
            val saved = api.request(scope("/tasks/${task.id}"), "PATCH", JSONObject().put("status", if (task.status == "Done") "Backlog" else "Done")).task()
            tasks = tasks.map { if (it.id == saved.id) saved else it }
            completionSound.play(task.status == "Done")
        } finally { completingTaskId = null }
    }

    override fun onCleared() {
        completionSound.release()
        super.onCleared()
    }
}
