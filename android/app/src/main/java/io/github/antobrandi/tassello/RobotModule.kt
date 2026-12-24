package io.github.antobrandi.tassello

import android.app.Activity
import android.app.AlertDialog
import android.content.ActivityNotFoundException
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Intent
import android.net.Uri
import android.os.SystemClock
import android.util.Log
import com.facebook.react.BaseReactPackage
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.ArrayBuffer
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.module.model.ReactModuleInfo
import com.facebook.react.module.model.ReactModuleInfoProvider
import java.io.IOException
import java.nio.ByteBuffer
import java.security.SecureRandom
import java.util.concurrent.Callable
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.ConcurrentLinkedQueue
import java.util.concurrent.ExecutionException
import java.util.concurrent.Executors
import java.util.concurrent.Future
import java.util.concurrent.atomic.AtomicInteger
import okhttp3.Call
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import okio.ByteString

// One robot, for the code of its widgets: src/native/NativeRobot.ts says what
// each does. It knows neither the robot's key nor of any other robot.
class RobotModule(
    context: ReactApplicationContext,
    private val target: Target,
    private val client: RobotClient,
    private val code: PanelsCode,
    // SystemClock.elapsedRealtime when the user asked for the panels
    private val asked: Long,
) : NativeRobotSpec(context) {
  private val workers = Executors.newCachedThreadPool()
  // Those open or opening, by the id JavaScript gave them: what others say is
  // not heard
  private val connections = ConcurrentHashMap<Int, Connection>()
  private val files = PhoneFiles(context)
  private val notes = RobotNotes(context, target.id)
  private val random = SecureRandom()
  // What JavaScript was told of and did not take yet
  private val answered = ConcurrentHashMap<Int, ByteArray>()
  private val ids = AtomicInteger()
  private val transfers = ConcurrentHashMap<Int, Call>()
  // The modules' parts, by hash
  private val parts = ConcurrentHashMap<String, Part>()

  override fun modules(promise: Promise) =
      work(promise) {
        val list = Arguments.createArray()
        val modules = code.list(target)
        // Not waited for: they are seldom shown
        for (module in modules.filter { it.part != null }) {
          parts[module.hash] = Part(module, workers.submit(Callable { code.codeOf(target, module) }))
        }
        for (module in modules) {
          list.pushMap(
              Arguments.createMap().apply {
                putString("plugin", module.plugin)
                putString("part", module.part)
                putString("version", module.version)
                putString("hash", module.hash)
                putString("code", if (module.part == null) code.codeOf(target, module) else null)
              }
          )
        }
        list
      }

  // Here by then, mostly: else JavaScript waits for it
  override fun part(hash: String): String {
    val part = parts[hash] ?: throw IOException("The robot has no such code")
    return try {
      part.code.get()
    } catch (_: ExecutionException) {
      // Once more, the network being back
      code.codeOf(target, part.module)
    }
  }

  override fun demo(): String? = (code as? DemoCode)?.robot()

  override fun request(method: String, path: String, body: String?, promise: Promise) =
      work(promise) { toMap(client.request(target, method, path, body, patient = true)) }

  override fun bytes(path: String, promise: Promise) =
      work(promise) {
        val answer =
            client.transfer(target, path) { response ->
              val source = response.body?.source()
              if (source?.request(MOST_BYTES + 1) == true) {
                throw PhoneFileException("Too large for the app: over ${MOST_BYTES shr 20} MB")
              }
              response.code to (source?.readByteArray() ?: ByteArray(0))
            } ?: (401 to ByteArray(0))
        val file = ids.incrementAndGet()
        answered[file] = answer.second
        Arguments.createMap().apply {
          putInt("status", answer.first)
          putInt("file", file)
        }
      }

  override fun takeFile(file: Double): ArrayBuffer? =
      answered.remove(file.toInt())?.let { ArrayBuffer.arrayBufferWithCopiedBytes(ByteBuffer.wrap(it)) }

  override fun save(id: Double, path: String, name: String, promise: Promise) =
      work(promise) {
        files.place(name)?.let { place ->
          var whole = false
          try {
            transferring(id) { started, progress ->
              client.transfer(target, path, started = started) { response ->
                if (response.isSuccessful) {
                  response.body?.byteStream()?.let { files.write(place, it, progress) }
                  whole = true
                  Answer(response.code, "")
                } else {
                  Answer(response.code, response.body?.string().orEmpty())
                }
              }
            }
          } finally {
            if (!whole) {
              files.remove(place)
            }
          }
        }
      }

  override fun saveText(text: String, name: String, promise: Promise) =
      work(promise) {
        val place = files.place(name)
        place?.let { files.write(it, text.byteInputStream()) {} }
        place != null
      }

  override fun pick(promise: Promise) =
      work(promise) {
        val list = Arguments.createArray()
        for (file in files.pick()) {
          list.pushMap(
              Arguments.createMap().apply {
                putString("id", file.id)
                putString("name", file.name)
                putDouble("size", file.size.toDouble())
              }
          )
        }
        list
      }

  override fun readText(file: String, promise: Promise) = work(promise) { files.text(file) }

  override fun upload(id: Double, file: String, path: String, promise: Promise) =
      work(promise) {
        transferring(id) { started, progress ->
          client.transfer(target, path, files.body(file, progress), started) { Answer(it.code, it.body?.string().orEmpty()) }
        }
      }

  override fun cancel(id: Double) {
    transfers.remove(id.toInt())?.cancel()
  }

  private fun transferring(id: Double, transfer: (started: (Call) -> Unit, progress: (Long) -> Unit) -> Answer?): Any {
    val number = id.toInt()
    val progress = { bytes: Long ->
      emitOnTransfer(
          Arguments.createMap().apply {
            putInt("id", number)
            putDouble("bytes", bytes.toDouble())
          }
      )
    }
    try {
      return toMap(transfer({ transfers[number] = it }, progress) ?: Answer(401, ""))
    } finally {
      transfers.remove(number)
    }
  }

  private fun toMap(answer: Answer) =
      Arguments.createMap().apply {
        putInt("status", answer.status)
        putString("body", answer.body)
      }

  override fun random(size: Double): ArrayBuffer {
    val bytes = ByteArray(size.toInt().coerceIn(0, 1024)).also(random::nextBytes)
    return ArrayBuffer.arrayBufferWithCopiedBytes(ByteBuffer.wrap(bytes))
  }

  override fun kept(key: String): String? = notes.read(key)

  override fun keep(key: String, text: String?): Boolean = notes.write(key, text)

  override fun copy(text: String) {
    val clipboard = reactApplicationContext.getSystemService(ClipboardManager::class.java)
    clipboard.setPrimaryClip(ClipData.newPlainText("", text))
  }

  override fun paste(promise: Promise) {
    val clip = reactApplicationContext.getSystemService(ClipboardManager::class.java).primaryClip
    promise.resolve(clip?.takeIf { it.itemCount > 0 }?.getItemAt(0)?.coerceToText(reactApplicationContext)?.toString().orEmpty())
  }

  override fun connect(id: Double, path: String) {
    val connection = Connection(id.toInt())
    connections.put(connection.id, connection)?.close()
    workers.execute { connection.open(path) }
  }

  override fun send(id: Double, text: String): Boolean = connections[id.toInt()]?.socket?.send(text) ?: false

  override fun takeFrame(id: Double): ArrayBuffer? =
      connections[id.toInt()]?.frames?.poll()?.let { ArrayBuffer.arrayBufferWithCopiedBytes(it.asByteBuffer()) }

  override fun disconnect(id: Double) {
    connections.remove(id.toInt())?.close()
  }

  // Web pages only, no other app's addresses; another's than the robot's once the
  // user says so: its code may ask by itself
  override fun openUrl(url: String) {
    val address = Uri.parse(url)
    val activity = reactApplicationContext.currentActivity
    if (activity == null || address.scheme !in WEB || address.host.isNullOrEmpty()) {
      return
    }
    activity.runOnUiThread {
      if (address.host == Uri.parse(if ("://" in target.address) target.address else "http://${target.address}").host) {
        browse(activity, address)
      } else {
        AlertDialog.Builder(activity)
            .setMessage(activity.getString(R.string.open_page, address.host))
            .setPositiveButton(R.string.open) { _, _ -> browse(activity, address) }
            .setNegativeButton(android.R.string.cancel, null)
            .show()
      }
    }
  }

  private fun browse(activity: Activity, address: Uri) {
    try {
      activity.startActivity(Intent(Intent.ACTION_VIEW, address).addCategory(Intent.CATEGORY_BROWSABLE))
    } catch (e: ActivityNotFoundException) {
      Log.w(NAME, "No browser", e)
    }
  }

  override fun close() {
    reactApplicationContext.currentActivity?.let { it.runOnUiThread(it::finish) }
  }

  override fun drawn() {
    Log.i(NAME, "Panels drawn ${SystemClock.elapsedRealtime() - asked} ms after they were asked for")
  }

  override fun invalidate() {
    connections.keys.forEach { connections.remove(it)?.close() }
    transfers.values.forEach(Call::cancel)
    files.close()
    workers.shutdownNow()
    super.invalidate()
  }

  private inner class Connection(val id: Int) : WebSocketListener() {
    @Volatile var socket: WebSocket? = null
    @Volatile private var closed = false
    // Those JavaScript was told of and did not take yet: the robot sends the next
    // of a stream once the last was seen
    val frames = ConcurrentLinkedQueue<ByteString>()

    fun open(path: String) {
      try {
        val opened = client.socket(target, path, this)
        if (opened == null) {
          say("closed", "", SIGNED_OUT)
        }
        socket = opened
        if (closed) {
          opened?.cancel()
        }
      } catch (e: Exception) {
        // Not reached, or no path of the robot's
        say("closed", e.message.orEmpty(), GONE)
      }
    }

    fun close() {
      closed = true
      socket?.close(1000, null)
    }

    private fun say(kind: String, data: String, code: Int) {
      if (connections[id] === this) {
        emitOnSocket(
            Arguments.createMap().apply {
              putInt("id", id)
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

    override fun onMessage(webSocket: WebSocket, bytes: ByteString) {
      frames += bytes
      say("frame", "", 0)
    }

    override fun onClosing(webSocket: WebSocket, code: Int, reason: String) {
      webSocket.close(1000, null)
      say("closed", reason, code)
    }

    override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) = say("closed", t.message.orEmpty(), GONE)
  }

  private class Part(val module: RobotCode, val code: Future<String>)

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
    const val MOST_BYTES = 64L shl 20
    val WEB = setOf("http", "https")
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
