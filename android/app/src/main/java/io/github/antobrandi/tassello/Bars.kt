package io.github.antobrandi.tassello

import android.app.Activity
import android.content.res.Configuration
import androidx.core.view.WindowCompat

// The phone's bars, light or dark as the phone is: Android sets them when a
// screen starts, and these stay while the phone changes
fun Activity.matchBars() {
  val light = resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK != Configuration.UI_MODE_NIGHT_YES
  WindowCompat.getInsetsController(window, window.decorView).run {
    isAppearanceLightStatusBars = light
    isAppearanceLightNavigationBars = light
  }
}
