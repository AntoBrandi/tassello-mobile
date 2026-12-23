package io.github.antobrandi.tassello

import android.app.Application
import com.facebook.react.PackageList
import com.facebook.react.ReactApplication
import com.facebook.react.ReactHost
import com.facebook.react.ReactNativeApplicationEntryPoint.loadReactNative
import com.facebook.react.defaults.DefaultReactHost.getDefaultReactHost

class MainApplication : Application(), ReactApplication {

  override val reactHost: ReactHost by lazy {
    getDefaultReactHost(
      context = applicationContext,
      packageList =
        PackageList(this).packages.apply {
          add(TasselloPackage())
        },
    )
  }

  // One for the app's engine and those of the robots' panels: it keeps the
  // connections, and the keys it read
  val client by lazy { RobotClient(KeyVault(this), RobotSockets(this)) }

  override fun onCreate() {
    super.onCreate()
    loadReactNative(this)
  }
}
