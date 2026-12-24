package io.github.antobrandi.tassello

import android.app.AlertDialog
import android.content.Context
import android.content.Intent
import android.content.res.Configuration
import android.os.Bundle
import android.os.Process
import android.os.SystemClock
import android.util.Log
import android.view.View
import android.view.WindowManager
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import com.facebook.react.ReactActivity
import com.facebook.react.ReactHost
import com.facebook.react.defaults.DefaultReactActivityDelegate
import java.io.File

// A robot's panels, in an engine (RobotEngine.kt) and a process
// (PanelsProcess.kt) of their own, that end with them
class PanelsActivity : ReactActivity() {
  private val engine by lazy {
    val target = Target(intent.getStringExtra(ID)!!, intent.getStringExtra(ADDRESS)!!, intent.getStringExtra(FINGERPRINT))
    val client = (application as MainApplication).client
    val code = if (target.id == DemoCode.ID) DemoCode(this) else RobotCodeStore(client, File(cacheDir, "robots"))
    val robot = RobotPackage { RobotModule(it, target, client, code, intent.getLongExtra(ASKED, 0)) }
    robotEngine(applicationContext, robot, ::failed)
  }

  override fun getMainComponentName(): String = "Panels"

  override fun createReactActivityDelegate() =
      object : DefaultReactActivityDelegate(this, mainComponentName) {
        override fun getReactHost(): ReactHost = engine

        override fun getLaunchOptions() = Bundle().apply {
          putString("name", intent.getStringExtra(NAME))
          putString("address", intent.getStringExtra(ADDRESS))
        }
      }

  override fun onCreate(savedInstanceState: Bundle?) {
    // Nothing kept: the engine starts anew
    super.onCreate(null)
    shown++
    colour()
    // Clear of the phone's bars
    findViewById<View>(android.R.id.content).let { content ->
      ViewCompat.setOnApplyWindowInsetsListener(content) { view, insets ->
        val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
        val keyboard = insets.getInsets(WindowInsetsCompat.Type.ime())
        view.setPadding(bars.left, bars.top, bars.right, maxOf(bars.bottom, keyboard.bottom))
        WindowInsetsCompat.CONSUMED
      }
    }
    // A robot is looked at without touching the phone
    window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
  }

  // Light or dark, as the panels follow
  override fun onConfigurationChanged(newConfig: Configuration) {
    super.onConfigurationChanged(newConfig)
    colour()
  }

  private fun colour() {
    findViewById<View>(android.R.id.content).setBackgroundColor(getColor(R.color.panels_background))
    matchBars()
  }

  override fun onDestroy() {
    super.onDestroy()
    engine.destroy("Its panels were closed", null)
    // Unless another robot's were opened meanwhile
    if (--shown == 0 && isFinishing) {
      Process.killProcess(Process.myPid())
    }
  }

  // Of the robot's code, which ended its engine: the app goes on
  private fun failed(e: Exception) {
    Log.e("tassello-panels", "The panels failed", e)
    runOnUiThread {
      if (!isFinishing) {
        AlertDialog.Builder(this)
            .setTitle(getString(R.string.panels_failed, intent.getStringExtra(NAME)))
            .setMessage(e.message?.lineSequence()?.firstOrNull()?.take(300))
            .setPositiveButton(R.string.close) { _, _ -> finish() }
            .setOnCancelListener { finish() }
            .show()
      }
    }
  }

  companion object {
    private var shown = 0

    private const val ID = "id"
    private const val NAME = "name"
    private const val ADDRESS = "address"
    private const val FINGERPRINT = "fingerprint"
    private const val ASKED = "asked"

    fun of(context: Context, target: Target, name: String): Intent =
        Intent(context, PanelsActivity::class.java)
            .putExtra(ID, target.id)
            .putExtra(NAME, name)
            .putExtra(ADDRESS, target.address)
            .putExtra(FINGERPRINT, target.fingerprint)
            .putExtra(ASKED, SystemClock.elapsedRealtime())
  }
}
