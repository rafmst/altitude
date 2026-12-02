package com.altitude.android

import android.content.ContentResolver
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.ImageDecoder
import android.graphics.Paint
import android.graphics.Rect
import android.net.Uri
import android.os.Build
import android.util.Base64
import androidx.core.graphics.createBitmap
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.ByteArrayOutputStream
import java.nio.ByteBuffer

private const val AVATAR_SIZE = 192
private const val MAX_IMAGE_BYTES = 5 * 1024 * 1024
private val avatarFormats = setOf("image/jpeg", "image/png", "image/webp")

internal suspend fun prepareAvatar(resolver: ContentResolver, uri: Uri): String = withContext(Dispatchers.IO) {
    val bytes = checkNotNull(resolver.openInputStream(uri)) { "Could not open this image." }.use { stream ->
        val content = ByteArrayOutputStream()
        val buffer = ByteArray(8192)
        while (true) {
            val count = stream.read(buffer)
            if (count == -1) break
            require(content.size() + count <= MAX_IMAGE_BYTES) { "Choose an image up to 5 MB." }
            content.write(buffer, 0, count)
        }
        content.toByteArray()
    }
    val options = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    BitmapFactory.decodeByteArray(bytes, 0, bytes.size, options)
    require(options.outMimeType in avatarFormats && options.outWidth > 0 && options.outHeight > 0) {
        "Choose a valid PNG, JPEG or WebP image."
    }

    // Bound the decoded size even for panoramas and highly compressed files.
    val longestEdge = maxOf(options.outWidth, options.outHeight)
    var sample = 1
    while (longestEdge / sample > 1536) sample *= 2
    val bitmap = if (Build.VERSION.SDK_INT >= 28) {
        ImageDecoder.decodeBitmap(ImageDecoder.createSource(ByteBuffer.wrap(bytes))) { decoder, _, _ ->
            decoder.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
            decoder.setTargetSampleSize(sample)
        }
    } else {
        options.inJustDecodeBounds = false
        options.inSampleSize = sample
        checkNotNull(BitmapFactory.decodeByteArray(bytes, 0, bytes.size, options)) { "Could not decode this image." }
    }
    try {
        val output = createBitmap(AVATAR_SIZE, AVATAR_SIZE)
        try {
            val crop = minOf(bitmap.width, bitmap.height)
            val left = (bitmap.width - crop) / 2
            val top = (bitmap.height - crop) / 2
            Canvas(output).apply {
                drawColor(Color.WHITE)
                drawBitmap(bitmap, Rect(left, top, left + crop, top + crop),
                    Rect(0, 0, AVATAR_SIZE, AVATAR_SIZE), Paint(Paint.FILTER_BITMAP_FLAG))
            }
            val jpeg = ByteArrayOutputStream()
            check(output.compress(Bitmap.CompressFormat.JPEG, 85, jpeg)) { "Could not encode this image." }
            val avatar = "data:image/jpeg;base64," + Base64.encodeToString(jpeg.toByteArray(), Base64.NO_WRAP)
            require(avatar.length <= 48_000) { "Choose a simpler image so the avatar can be saved." }
            avatar
        } finally {
            output.recycle()
        }
    } finally {
        bitmap.recycle()
    }
}
