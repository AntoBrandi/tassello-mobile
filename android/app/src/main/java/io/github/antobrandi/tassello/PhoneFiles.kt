package io.github.antobrandi.tassello

import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.ContentResolver
import android.content.Intent
import android.net.Uri
import android.provider.DocumentsContract
import android.provider.OpenableColumns
import android.webkit.MimeTypeMap
import com.facebook.react.bridge.BaseActivityEventListener
import com.facebook.react.bridge.ReactApplicationContext
import java.io.IOException
import java.io.InputStream
import java.io.OutputStream
import java.util.concurrent.CompletableFuture
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicInteger
import okhttp3.MediaType
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.RequestBody
import okio.BufferedSink
import okio.buffer
import okio.source

// Of the phone, not of reaching the robot
class PhoneFileException(message: String, cause: Throwable? = null) : RuntimeException(message, cause)

// The phone's files that a robot's widgets reach: those the user chooses there
// and then, in the phone's own screen for it. What waits for the user is not to
// be called from the main thread.
class PhoneFiles(private val context: ReactApplicationContext) {
  class Picked(val id: String, val name: String, val size: Long, val uri: Uri)

  private val picked = ConcurrentHashMap<String, Picked>()
  private val ids = AtomicInteger()
  // Of the phone's screen, open: one at a time
  @Volatile private var asked: CompletableFuture<Intent?>? = null

  private val listener =
      object : BaseActivityEventListener() {
        override fun onActivityResult(activity: Activity, requestCode: Int, resultCode: Int, data: Intent?) {
          if (requestCode == REQUEST) {
            asked?.complete(data.takeIf { resultCode == Activity.RESULT_OK })
          }
        }
      }

  init {
    context.addActivityEventListener(listener)
  }

  fun close() {
    context.removeActivityEventListener(listener)
    asked?.complete(null)
  }

  // To send to the robot; empty: none chosen
  fun pick(): List<Picked> {
    val intent = Intent(Intent.ACTION_OPEN_DOCUMENT).setType("*/*").putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true)
    val answer = ask(intent) ?: return emptyList()
    val several = answer.clipData?.let { clip -> (0 until clip.itemCount).map { clip.getItemAt(it).uri } }
    return (several ?: listOfNotNull(answer.data)).map { uri ->
      val (name, size) = describe(uri)
      Picked("${ids.incrementAndGet()}", name, size, uri).also { picked[it.id] = it }
    }
  }

  fun body(id: String, progress: (Long) -> Unit): RequestBody {
    val file = picked[id] ?: throw PhoneFileException("Not a file that was chosen")
    return object : RequestBody() {
      override fun contentType(): MediaType = BINARY

      override fun contentLength(): Long = file.size

      // The file is of what the robot was told, should it change meanwhile
      override fun writeTo(sink: BufferedSink) {
        val from = local { resolver.openInputStream(file.uri) } ?: throw PhoneFileException("${file.name} cannot be read")
        from.use { copy(it, sink.outputStream(), progress, reading = true) }
      }
    }
  }

  fun text(id: String): String {
    val file = picked[id] ?: throw PhoneFileException("Not a file that was chosen")
    val bytes =
        local {
          resolver.openInputStream(file.uri)?.source()?.buffer()?.use {
            it.request(MAX_TEXT + 1L)
            it.buffer.readByteArray()
          }
        }
            ?: throw PhoneFileException("${file.name} cannot be read")
    if (bytes.size > MAX_TEXT) {
      throw PhoneFileException("${file.name} is over ${MAX_TEXT / 1024 / 1024} MB")
    }
    return bytes.decodeToString()
  }

  // Where the user wants a file of the robot's; null: nowhere
  fun place(name: String): Uri? {
    val type = MimeTypeMap.getSingleton().getMimeTypeFromExtension(name.substringAfterLast('.', "").lowercase())
    return ask(Intent(Intent.ACTION_CREATE_DOCUMENT).setType(type ?: "application/octet-stream").putExtra(Intent.EXTRA_TITLE, name))?.data
  }

  fun write(place: Uri, from: InputStream, progress: (Long) -> Unit) {
    val to = local { resolver.openOutputStream(place, "wt") } ?: throw PhoneFileException("The file cannot be written")
    to.use { copy(from, it, progress, reading = false) }
  }

  // One that did not get to its end
  fun remove(place: Uri) {
    try {
      DocumentsContract.deleteDocument(resolver, place)
    } catch (_: Exception) {
      // Of a place that does not let its files be removed
    }
  }

  private val resolver: ContentResolver
    get() = context.contentResolver

  private fun ask(intent: Intent): Intent? {
    val activity = context.currentActivity ?: return null
    val answer = CompletableFuture<Intent?>()
    asked?.complete(null)
    asked = answer
    try {
      activity.startActivityForResult(intent.addCategory(Intent.CATEGORY_OPENABLE), REQUEST)
    } catch (e: ActivityNotFoundException) {
      throw PhoneFileException("This phone has no app for its files", e)
    }
    return answer.get()
  }

  private fun describe(uri: Uri): Pair<String, Long> {
    resolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE), null, null, null)?.use { row ->
      if (row.moveToFirst()) {
        return (row.getString(0) ?: "file") to (if (row.isNull(1)) -1 else row.getLong(1))
      }
    }
    return (uri.lastPathSegment ?: "file") to -1
  }

  // Told a few times a second
  private fun copy(from: InputStream, to: OutputStream, progress: (Long) -> Unit, reading: Boolean) {
    val buffer = ByteArray(64 * 1024)
    var copied = 0L
    var told = System.nanoTime()
    while (true) {
      val count = if (reading) local { from.read(buffer) } else from.read(buffer)
      if (count < 0) {
        break
      }
      if (reading) to.write(buffer, 0, count) else local { to.write(buffer, 0, count) }
      copied += count
      if (System.nanoTime() - told > 200_000_000) {
        told = System.nanoTime()
        progress(copied)
      }
    }
    progress(copied)
  }

  // The phone's side of a copy: its errors are not the robot's
  private fun <T> local(work: () -> T): T =
      try {
        work()
      } catch (e: IOException) {
        throw PhoneFileException(e.message ?: "The phone’s file failed", e)
      } catch (e: SecurityException) {
        throw PhoneFileException("The phone does not let the app have that file", e)
      }

  private companion object {
    const val REQUEST = 4711
    const val MAX_TEXT = 8 * 1024 * 1024
    val BINARY = "application/octet-stream".toMediaType()
  }
}
