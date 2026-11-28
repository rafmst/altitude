package com.altitude.android

import androidx.compose.foundation.layout.size
import androidx.compose.material3.Icon
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.unit.dp

/** Parent and child boxes, matching the hierarchy indicator used on the web. */
@Composable
fun SubtaskMark() {
    Icon(painterResource(R.drawable.gravity_hierarchy), null, Modifier.size(16.dp), tint = MutedInk)
}
