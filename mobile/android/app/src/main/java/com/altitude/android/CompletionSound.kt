package com.altitude.android

import android.content.Context
import android.media.AudioAttributes
import android.media.SoundPool

/** Short completion/reopen chimes; audio failure never interrupts a task save. */
class CompletionSound(context: Context) {
    private val ready = mutableSetOf<Int>()
    private val pool = runCatching {
        SoundPool.Builder().setMaxStreams(2).setAudioAttributes(
            AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_ASSISTANCE_SONIFICATION)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build()
        ).build()
    }.getOrNull()
    private var complete = 0
    private var reopen = 0

    init {
        pool?.let { audio ->
            audio.setOnLoadCompleteListener { _, id, status -> if (status == 0) ready.add(id) }
            runCatching {
                complete = audio.load(context, R.raw.task_complete, 1)
                reopen = audio.load(context, R.raw.task_reopen, 1)
            }
        }
    }

    fun play(reverse: Boolean = false) {
        val id = if (reverse) reopen else complete
        if (id in ready) runCatching { pool?.play(id, 1f, 1f, 1, 0, 1f) }
    }

    fun release() {
        ready.clear()
        runCatching { pool?.release() }
    }
}
