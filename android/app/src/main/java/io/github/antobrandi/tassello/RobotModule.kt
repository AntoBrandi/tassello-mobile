package io.github.antobrandi.tassello

import android.os.SystemClock
import android.util.Log
import com.facebook.react.BaseReactPackage
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.module.model.ReactModuleInfo
import com.facebook.react.module.model.ReactModuleInfoProvider
import java.io.IOException
import java.util.concurrent.Executors
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener

// One robot, for the code of its widgets: src/native/NativeRobot.ts says what
// each does. It knows neither the robot's key nor of any other robot.
class RobotModule(
    context: ReactApplicationContext,
    private val target: Target,
    private val client: RobotClient,
    private val code: RobotCodeStore,
    // SystemClock.elapsedRealtime when the user asked for the panels
    private val asked: Long,
) : NativeRobotSpec(context) {
  private val workers = Executors.newCachedThreadPool()
  // The connection wanted now: what an older one says is not heard
  @Volatile private var connection: Connection? = null

  override fun modules(promise: Promise) =
      work(promise) {
        val list = Arguments.createArray()
        for (module in code.load(target)) {
          list.pushMap(
              Arguments.createMap().apply {
                putString("plugin", module.plugin)
                putString("version", module.version)
                putString("code", module.code)
              }
          )
        }
        list
      }

  override fun request(method: String, path: String, body: String?, promise: Promise) =
      work(promise) {
        val answer = client.request(target, method, path, body)
        Arguments.createMap().apply {
          putInt("status", answer.status)
          putString("body", answer.body)
        }
      }

  override fun connect() {
    disconnect()
    val next = Connection()
    connection = next
    workers.execute { next.open() }
  }

  override fun send(text: String): Boolean = connection?.socket?.send(text) ?: false

  override fun disconnect() {
    connection?.close()
    connection = null
  }

  override fun drawn() {
    Log.i(NAME, "Panels drawn ${SystemClock.elapsedRealtime() - asked} ms after they were asked for")
  }

  override fun invalidate() {
    disconnect()
    workers.shutdownNow()
    super.invalidate()
  }

  private inner class Connection : WebSocketListener() {
    @Volatile var socket: WebSocket? = null
    @Volatile private var closed = false

    fun open() {
      try {
        val opened = client.socket(target, this)
        if (opened == null) {
          say("closed", "", SIGNED_OUT)
        }
        socket = opened
        if (closed) {
          opened?.cancel()
        }
      } catch (e: IOException) {
        say("closed", e.message.orEmpty(), GONE)
      }
    }

    fun close() {
      closed = true
      socket?.close(1000, null)
    }

    private fun say(kind: String, data: String, code: Int) {
      if (connection === this) {
        emitOnSocket(
            Arguments.createMap().apply {
              putString("kind", kind)
              putString("data", data)
              putInt("code", code)
            }
        )
      }
    }

    override fun onOpen(webSocket: WebSocket, response: Response) {
      socket = webSocket
      say("open", "", 0)
    }

    override fun onMessage(webSocket: WebSocket, text: String) = say("text", text, 0)

    override fun onClosing(webSocket: WebSocket, code: Int, reason: String) {
      webSocket.close(1000, null)
      say("closed", reason, code)
    }

    override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) = say("closed", t.message.orEmpty(), GONE)
  }

  private fun work(promise: Promise, task: () -> Any?) {
    workers.execute {
      try {
        promise.resolve(task())
      } catch (e: Exception) {
        promise.reject((e as? ReachException)?.problem?.name?.lowercase() ?: "failed", e.message ?: e.javaClass.simpleName)
      }
    }
  }

  private companion object {
    // As WebSocket codes: the server's own for a key that ended, and none
    const val SIGNED_OUT = 4401
    const val GONE = 1006
  }
}

class RobotPackage(private val make: (ReactApplicationContext) -> RobotModule) : BaseReactPackage() {
  override fun getModule(name: String, reactContext: ReactApplicationContext): NativeModule? =
      if (name == NativeRobotSpec.NAME) make(reactContext) else null

  override fun getReactModuleInfoProvider() = ReactModuleInfoProvider {
    val name = NativeRobotSpec.NAME
    mapOf(name to ReactModuleInfo(name, RobotModule::class.java.name, false, false, false, true))
  }
}
