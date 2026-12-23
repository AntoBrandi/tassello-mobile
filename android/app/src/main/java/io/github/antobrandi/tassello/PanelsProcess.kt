package io.github.antobrandi.tassello

import android.app.Service
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.ServiceConnection
import android.os.Binder
import android.os.IBinder

// The process a robot's panels run in, theirs alone: it ends with them, for what
// React Native and Skia keep of an engine that ended, and what breaks in it
// leaves the app standing. A service only for the system to start the process
// before panels are asked for: that takes longer than showing them.
class PanelsProcess : Service() {
  override fun onBind(intent: Intent?): IBinder {
    System.loadLibrary("rnskia")
    return Binder()
  }

  // Keeps one ready while the list of robots is shown
  class Ready(private val context: Context) : ServiceConnection {
    private var wanted = false

    fun start() {
      wanted = context.bindService(Intent(context, PanelsProcess::class.java), this, Context.BIND_AUTO_CREATE)
    }

    fun stop() {
      if (wanted) {
        wanted = false
        context.unbindService(this)
      }
    }

    override fun onServiceConnected(name: ComponentName?, service: IBinder?) = Unit

    // The last panels were closed: another one at once, where the system waits
    override fun onServiceDisconnected(name: ComponentName?) {
      if (wanted) {
        stop()
        start()
      }
    }
  }
}
