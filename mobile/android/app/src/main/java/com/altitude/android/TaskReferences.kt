package com.altitude.android

import java.text.Normalizer
import java.util.Locale

/** Match desktop prefixes in list creation order, independently of favorites and sorting. */
fun listTaskPrefixes(lists: List<NamedItem>): Map<Int, String> {
    val used = mutableSetOf<String>()
    return lists.sortedBy { it.id }.associate { list ->
        val letters = Normalizer.normalize(list.name, Normalizer.Form.NFKD)
            .replace(Regex("\\p{M}"), "").uppercase(Locale.ROOT).codePoints().toArray()
            .filter { Character.isLetter(it) }.map { String(Character.toChars(it)) }
        val initial = letters.firstOrNull() ?: "L"
        val prefix = if (initial !in used) initial else {
            letters.drop(1).map { initial + it }.firstOrNull { it !in used }
                ?: (65..Character.MAX_CODE_POINT).asSequence()
                    .filter { Character.getType(it) == Character.UPPERCASE_LETTER.toInt() }
                    .map { initial + String(Character.toChars(it)) }
                    .first { it !in used }
        }
        used.add(prefix)
        list.id to prefix
    }
}

fun taskReference(task: Task, prefixes: Map<Int, String>): String =
    prefixes[task.listId]?.let { "$it-${task.id}" } ?: task.id.toString()
