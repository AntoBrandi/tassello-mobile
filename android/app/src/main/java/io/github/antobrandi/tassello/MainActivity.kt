package io.github.antobrandi.tassello

import com.facebook.react.ReactActivity
import com.facebook.react.ReactActivityDelegate
import com.facebook.react.defaults.DefaultReactActivityDelegate

class MainActivity : ReactActivity() {
  private val panels = PanelsProcess.Ready(this)

  // app.json's
  override fun getMainComponentName(): String = "Tassello"

  override fun createReactActivityDelegate(): ReactActivityDelegate =
      DefaultReactActivityDelegate(this, mainComponentName)

  override fun onStart() {
    super.onStart()
    panels.start()
  }

  override fun onStop() {
    panels.stop()
    super.onStop()
  }
}
