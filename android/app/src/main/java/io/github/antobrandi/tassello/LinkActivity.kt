package io.github.antobrandi.tassello

import android.app.Activity
import android.content.Intent
import android.os.Bundle

// A robot's code seen by the phone's own camera: given to the list of robots,
// in place of the panels shown if any. The list does not take it itself: opened
// again from its icon, the app would lose the panels too (singleTask).
class LinkActivity : Activity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    startActivity(
        Intent(Intent.ACTION_VIEW, intent.data, this, MainActivity::class.java)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
    )
    finish()
  }
}
