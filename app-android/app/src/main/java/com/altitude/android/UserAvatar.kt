package com.altitude.android

import android.graphics.BitmapFactory
import android.util.Base64
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.ByteArrayOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest
import java.util.Locale

/** Match desktop: saved account photo, Gravatar when absent, then initials. */
@Composable
fun UserAvatar(name: String, email: String, avatar: String?, size: Dp = 34.dp) {
    val image by produceState<ImageBitmap?>(null, avatar, email) {
        value = null
        value = withContext(Dispatchers.IO) {
            if (avatar.isNullOrBlank()) loadGravatar(email) else decodeAvatar(avatar)
        }
    }
    val photo = image
    Box(Modifier.size(size).clip(CircleShape).background(Border), contentAlignment = Alignment.Center) {
        if (photo != null) {
            Image(photo, contentDescription = null, contentScale = ContentScale.Crop, modifier = Modifier.size(size))
        } else {
            Text(name.trim().take(1).uppercase().ifEmpty { "A" }, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Medium)
        }
    }
}

private fun decodeAvatar(avatar: String?): ImageBitmap? {
    if (avatar == null || avatar.length > 262_144 || !avatar.matches(Regex("^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/=\\r\\n]+$"))) return null
    return try {
        val bytes = Base64.decode(avatar.substringAfter(','), Base64.DEFAULT)
        decodeImage(bytes)
    } catch (_: IllegalArgumentException) {
        null
    }
}


private fun decodeImage(bytes: ByteArray): ImageBitmap? {
    val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    BitmapFactory.decodeByteArray(bytes, 0, bytes.size, bounds)
    if (bounds.outWidth !in 1..2048 || bounds.outHeight !in 1..2048) return null
    val options = BitmapFactory.Options().apply {
        inSampleSize = 1
        while (bounds.outWidth / inSampleSize > 192 || bounds.outHeight / inSampleSize > 192) inSampleSize *= 2
    }
    return BitmapFactory.decodeByteArray(bytes, 0, bytes.size, options)?.asImageBitmap()
}

private fun loadGravatar(email: String): ImageBitmap? {
    if (email.isBlank()) return null
    val normalized = email.trim().lowercase(Locale.ROOT)
    val hash = MessageDigest.getInstance("SHA-256").digest(normalized.toByteArray(Charsets.UTF_8))
        .joinToString("") { "%02x".format(it.toInt() and 0xff) }
    val connection = URL("https://www.gravatar.com/avatar/$hash?s=96&d=404&r=g").openConnection() as HttpURLConnection
    return try {
        connection.connectTimeout = 5_000
        connection.readTimeout = 5_000
        connection.instanceFollowRedirects = false
        if (connection.responseCode != 200) return null
        val bytes = connection.inputStream.use { stream ->
            val result = ByteArrayOutputStream()
            val buffer = ByteArray(4096)
            while (true) {
                val count = stream.read(buffer)
                if (count == -1) break
                if (result.size() + count > 262_144) return null
                result.write(buffer, 0, count)
            }
            result.toByteArray()
        }
        decodeImage(bytes)
    } catch (_: java.io.IOException) {
        null
    } catch (_: IllegalArgumentException) {
        null
    } finally {
        connection.disconnect()
    }
}
