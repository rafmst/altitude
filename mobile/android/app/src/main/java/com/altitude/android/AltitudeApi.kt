package com.altitude.android

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.net.CookieManager
import java.net.CookiePolicy
import java.net.HttpURLConnection
import java.net.URI

/** A single session owns its cookies. No credentials are written to disk. */
class AltitudeApi(private val base: String = BuildConfig.API_URL) {
    private val cookies = CookieManager(null, CookiePolicy.ACCEPT_ORIGINAL_SERVER)
    private var access: String? = null

    fun clearSession() { access = null; cookies.cookieStore.removeAll() }

    suspend fun authenticate(register: Boolean, name: String, email: String, password: String, confirmation: String) {
        val body = JSONObject().put("email", email).put("password", password)
        if (register) body.put("name", name).put("confirm_password", confirmation)
        access = request(if (register) "/auth/register" else "/auth/login", "POST", body).getString("access_token")
    }

    suspend fun logout() {
        try { request("/auth/logout", "POST") } finally { clearSession() }
    }

    suspend fun request(path: String, method: String = "GET", body: JSONObject? = null): JSONObject = withContext(Dispatchers.IO) {
        var result = transport(path, method, body)
        if (result.first == 401 && !path.startsWith("/auth/")) {
            val refreshed = transport("/auth/refresh", "POST", null)
            if (refreshed.first in 200..299) {
                access = JSONObject(refreshed.second).getString("access_token")
                result = transport(path, method, body)
            } else {
                clearSession()
                throw SessionExpired()
            }
        }
        if (result.first !in 200..299) {
            val message = runCatching { JSONObject(result.second).getString("error") }.getOrDefault("Server request failed (${result.first}).")
            throw IllegalStateException(message)
        }
        if (result.second.isBlank()) JSONObject() else JSONObject(result.second)
    }

    private fun transport(path: String, method: String, body: JSONObject?): Pair<Int, String> {
        val uri = URI(base + path)
        val connection = uri.toURL().openConnection() as HttpURLConnection
        try {
            connection.requestMethod = method
            connection.instanceFollowRedirects = false
            connection.connectTimeout = 15_000
            connection.readTimeout = 20_000
            connection.setRequestProperty("Accept", "application/json")
            cookies.get(uri, emptyMap()).forEach { (key, values) -> connection.setRequestProperty(key, values.joinToString("; ")) }
            access?.let { connection.setRequestProperty("Authorization", "Bearer $it") }
            if (body != null) {
                connection.doOutput = true
                connection.setRequestProperty("Content-Type", "application/json; charset=utf-8")
                connection.outputStream.use { it.write(body.toString().toByteArray(Charsets.UTF_8)) }
            }
            val status = connection.responseCode
            cookies.put(uri, connection.headerFields.filterKeys { it != null })
            val stream = if (status in 200..299) connection.inputStream else connection.errorStream
            return status to (stream?.bufferedReader(Charsets.UTF_8)?.use { it.readText() } ?: "")
        } finally { connection.disconnect() }
    }
}

class SessionExpired : IllegalStateException("Your session expired. Please sign in again.")

fun normalizeServerUrl(input: String): String {
    val uri = try { URI(input.trim()) } catch (_: Exception) { throw IllegalArgumentException("Enter a complete HTTP or HTTPS server URL.") }
    require(uri.scheme in listOf("http", "https") && !uri.host.isNullOrBlank() && uri.port in -1..65535) { "Enter a complete HTTP or HTTPS server URL." }
    require(uri.rawUserInfo == null && uri.rawQuery == null && uri.rawFragment == null) { "Use a URL without credentials, a query, or a fragment." }
    require(uri.rawPath.orEmpty().trimEnd('/') in listOf("", "/api")) { "Use the server address, optionally ending in /api." }
    return "${uri.scheme}://${uri.rawAuthority}/api"
}
