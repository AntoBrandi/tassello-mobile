package io.github.antobrandi.tassello

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.os.Build
import android.provider.Settings
import android.util.Log
import com.facebook.react.BaseReactPackage
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.BaseActivityEventListener
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.WritableMap
import com.facebook.react.module.model.ReactModuleInfo
import com.facebook.react.module.model.ReactModuleInfoProvider
import java.util.concurrent.Executors

// The app's native module: src/native/NativeTassello.ts says what each does
class TasselloModule(context: ReactApplicationContext) : NativeTasselloSpec(context) {
  private val client = (context.applicationContext as MainApplication).client
  private val robots = context.getSharedPreferences("robots", Context.MODE_PRIVATE)
  private val workers = Executors.newCachedThreadPool()
  private val discovery = Discovery(context) { found ->
    val list = Arguments.createArray()
    for (robot in found) {
      list.pushMap(
          Arguments.createMap().apply {
            putString("id", robot.id)
            putString("name", robot.name)
            putString("address", robot.address)
            putInt("contract", robot.contract)
          }
      )
    }
    emitOnNearby(Arguments.createMap().apply { putArray("robots", list) })
  }

  // The scan the app waits for
  private var scanning: Promise? = null
  private val scanned =
      object : BaseActivityEventListener() {
        override fun onActivityResult(activity: Activity, requestCode: Int, resultCode: Int, data: Intent?) {
          if (requestCode == SCAN) {
            scanning?.resolve(data?.getStringExtra(ScanActivity.CODE))
            scanning = null
          }
        }
      }

  init {
    context.addActivityEventListener(scanned)
  }

  override fun invalidate() {
    reactApplicationContext.removeActivityEventListener(scanned)
    discovery.stop()
    workers.shutdownNow()
    super.invalidate()
  }

  override fun phoneName(): String =
      (Settings.Global.getString(reactApplicationContext.contentResolver, Settings.Global.DEVICE_NAME) ?: Build.MODEL).trim()

  override fun identify(address: String, promise: Promise) =
      work(promise) {
        val reached = client.identify(address)
        Arguments.createMap().apply {
          putString("identity", reached.identity)
          putString("fingerprint", reached.fingerprint)
          putBoolean("trusted", reached.trusted)
        }
      }

  override fun signIn(id: String, address: String, fingerprint: String?, credentials: String, phone: String, promise: Promise) =
      work(promise) { client.signIn(Target(id, address, fingerprint), credentials, phone).toMap() }

  override fun request(
      id: String,
      address: String,
      fingerprint: String?,
      method: String,
      path: String,
      body: String?,
      promise: Promise,
  ) = work(promise) { client.request(Target(id, address, fingerprint), method, path, body).toMap() }

  override fun forget(id: String, address: String?, fingerprint: String?, promise: Promise) =
      work(promise) {
        client.forget(id, address?.let { Target(id, it, fingerprint) })
        RobotNotes.remove(reactApplicationContext, id)
        null
      }

  override fun readRobots(promise: Promise) = work(promise) { robots.getString("list", null) }

  override fun writeRobots(text: String, promise: Promise) =
      work(promise) {
        robots.edit().putString("list", text).commit()
        null
      }

  override fun openPanels(id: String, name: String, address: String, fingerprint: String?) {
    val activity = reactApplicationContext.currentActivity ?: return
    activity.startActivity(PanelsActivity.of(activity, Target(id, address, fingerprint), name))
  }

  override fun hasDemo(): Boolean = DemoCode.isThere(reactApplicationContext)

  override fun scan(promise: Promise) {
    val activity = reactApplicationContext.currentActivity
    if (activity == null || scanning != null) {
      promise.resolve(null)
      return
    }
    scanning = promise
    activity.startActivityForResult(Intent(activity, ScanActivity::class.java), SCAN)
  }

  override fun startDiscovery() = discovery.start()

  override fun stopDiscovery() = discovery.stop()

  // Off the thread of the app's JavaScript; rejected with the problem's name
  private fun work(promise: Promise, task: () -> Any?) {
    workers.execute {
      try {
        promise.resolve(task())
      } catch (e: ReachException) {
        promise.reject(e.problem.name.lowercase(), e.message)
      } catch (e: Exception) {
        Log.e(NAME, "Failed", e)
        promise.reject("failed", e.message ?: e.javaClass.simpleName)
      }
    }
  }

  private fun Answer.toMap(): WritableMap =
      Arguments.createMap().apply {
        putInt("status", status)
        putString("body", body)
      }

  private companion object {
    const val SCAN = 1
  }
}

class TasselloPackage : BaseReactPackage() {
  override fun getModule(name: String, reactContext: ReactApplicationContext): NativeModule? =
      if (name == NativeTasselloSpec.NAME) TasselloModule(reactContext) else null

  override fun getReactModuleInfoProvider() = ReactModuleInfoProvider {
    val name = NativeTasselloSpec.NAME
    mapOf(name to ReactModuleInfo(name, TasselloModule::class.java.name, false, false, false, true))
  }
}
