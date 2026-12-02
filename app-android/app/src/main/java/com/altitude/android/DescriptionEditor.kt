package com.altitude.android

import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.net.Uri
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebMessage
import android.webkit.WebMessagePort
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.ime
import androidx.compose.foundation.relocation.BringIntoViewRequester
import androidx.compose.foundation.relocation.bringIntoViewRequester
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import org.json.JSONObject

private const val editorOrigin = "https://altitude-editor.invalid/"

@OptIn(ExperimentalFoundationApi::class)
@Composable
internal fun DescriptionEditor(
    value: String,
    savedValue: String,
    listColor: String,
    enabled: Boolean,
    saving: Boolean,
    onChange: (String) -> Unit,
    onSave: (String) -> Unit,
    modifier: Modifier = Modifier,
) {
    val change by rememberUpdatedState(onChange)
    val save by rememberUpdatedState(onSave)
    val canEdit by rememberUpdatedState(enabled)
    var height by remember { mutableIntStateOf(94) }
    var failed by remember { mutableStateOf(false) }
    var focused by remember { mutableStateOf(false) }
    val bringIntoView = remember { BringIntoViewRequester() }
    val density = LocalDensity.current
    val keyboardBottom = WindowInsets.ime.getBottom(density)
    LaunchedEffect(focused, keyboardBottom) {
        if (focused && keyboardBottom > 0) {
            val visibleHeight = with(density) { minOf(height, 200).dp.toPx() }
            bringIntoView.bringIntoView(Rect(0f, 0f, 1f, visibleHeight))
        }
    }
    val configuration = JSONObject()
        .put("savedValue", savedValue)
        .put("listColor", listColor)
        .put("dark", IsDarkPalette)
        .put("disabled", !enabled)
        .put("saving", saving)

    if (failed) {
        Text("Could not load the description editor. Reopen this task to try again.", modifier)
    } else AndroidView(
        modifier = modifier.fillMaxWidth().height(height.dp).bringIntoViewRequester(bringIntoView),
        factory = { context ->
            DescriptionWebView(context) { message ->
                when (message.optString("type")) {
                    "change" -> if (canEdit) change(message.getString("value"))
                    "save" -> if (canEdit) save(message.getString("value"))
                    "height" -> height = message.getInt("value").coerceIn(94, 640)
                    "link" -> if (canEdit) openDescriptionLink(context, message.getString("value"))
                    "failed" -> failed = true
                }
            }.apply {
                setOnFocusChangeListener { _, hasFocus -> focused = hasFocus }
            }
        },
        update = { it.configure(value, configuration) },
        onRelease = { it.release() },
    )
}

private class DescriptionWebView(
    context: Context,
    private val onMessage: (JSONObject) -> Unit,
) : WebView(context) {
    private var started = false
    private var channel: WebMessagePort? = null
    private var config = "{}"
    private var initialValue = ""
    private var released = false

    init {
        setBackgroundColor(Color.TRANSPARENT)
        settings.javaScriptEnabled = true
        settings.allowFileAccess = false
        settings.allowContentAccess = false
        settings.blockNetworkLoads = true
        webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest) = true

            override fun onPageFinished(view: WebView, url: String) {
                if (url != editorOrigin || channel != null || released) return
                val ports = createWebMessageChannel()
                // Transfer the port to the bundled page's origin only. The editor has no API or file access.
                channel = ports[0].apply {
                    setWebMessageCallback(object : WebMessagePort.WebMessageCallback() {
                        override fun onMessage(port: WebMessagePort, message: WebMessage) {
                            if (released) return
                            val payload = runCatching { JSONObject(message.data.orEmpty()) }.getOrNull() ?: return
                            this@DescriptionWebView.onMessage(payload)
                        }
                    })
                }
                val initial = JSONObject(config).put("value", initialValue).toString()
                postWebMessage(WebMessage(initial, arrayOf(ports[1])), Uri.parse(editorOrigin))
            }

            override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
                onMessage(JSONObject().put("type", "failed"))
                return true
            }
        }
    }

    fun configure(value: String, configuration: JSONObject) {
        val next = configuration.toString()
        if (!started) {
            started = true
            config = next
            initialValue = value
            val page = context.assets.open("description-editor.html").bufferedReader().use { it.readText() }
            loadDataWithBaseURL(editorOrigin, page, "text/html", "UTF-8", editorOrigin)
        } else if (channel == null) {
            config = next
            initialValue = value
        } else if (config != next) {
            config = next
            channel?.postMessage(WebMessage(next))
        }
    }

    fun release() {
        released = true
        channel?.close()
        channel = null
        destroy()
    }
}

private fun openDescriptionLink(context: Context, url: String) {
    val uri = Uri.parse(url)
    if (uri.scheme !in listOf("http", "https", "mailto") || uri.host == Uri.parse(editorOrigin).host) return
    try {
        context.startActivity(Intent(Intent.ACTION_VIEW, uri))
    } catch (_: ActivityNotFoundException) {
        // The device has no handler for this link type.
    }
}
