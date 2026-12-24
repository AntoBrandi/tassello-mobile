package io.github.antobrandi.tassello.gl

import android.graphics.SurfaceTexture
import android.opengl.EGL14
import android.opengl.EGLConfig
import android.opengl.EGLContext
import android.opengl.EGLDisplay
import android.opengl.EGLSurface
import android.util.Log
import java.util.concurrent.ArrayBlockingQueue
import java.util.concurrent.TimeUnit
import kotlin.concurrent.thread

private const val TAG = "tassello-gl"

// Batches of calls JavaScript may be ahead of the phone's GPU by: at the end of
// them it waits, rather than fill the memory
private const val AHEAD = 3

private const val EGL_OPENGL_ES3_BIT = 0x40
private const val EGL_CONTEXT_ROBUST_ACCESS = 0x30BF

class GlException(message: String) : Exception(message)

// A WebGL context drawing on a view's surface, on a thread of its own
internal class GlContext(private val surface: SurfaceTexture, private val failed: (GlException) -> Unit) {
  val id = Gl.create()
  private val queue = ArrayBlockingQueue<() -> Boolean>(AHEAD)
  @Volatile private var ended = false
  private val worker = thread(name = "gl-$id", block = ::work)

  // On JavaScript's thread, with its runtime
  fun prepare(runtime: Long) = Gl.prepare(runtime, id) { put(::perform) }

  // Its surface is let go of once nothing draws on it
  fun end() {
    thread(name = "gl-$id-end") {
      Gl.destroy(id)
      put { false }
    }
  }

  private fun put(step: () -> Boolean) {
    while (!ended && !queue.offer(step, 100, TimeUnit.MILLISECONDS)) {
      // The GPU is behind
    }
  }

  private var display: EGLDisplay = EGL14.EGL_NO_DISPLAY
  private var window: EGLSurface = EGL14.EGL_NO_SURFACE
  private var context: EGLContext = EGL14.EGL_NO_CONTEXT

  private fun work() {
    try {
      begin()
    } catch (e: GlException) {
      failed(e)
    }
    // Without a context too: JavaScript may wait for a call's answer
    while (queue.take()()) {
      // Until the end
    }
    ended = true
    // What was still waiting to be put waits no longer
    queue.clear()
    if (display != EGL14.EGL_NO_DISPLAY) {
      EGL14.eglMakeCurrent(display, EGL14.EGL_NO_SURFACE, EGL14.EGL_NO_SURFACE, EGL14.EGL_NO_CONTEXT)
      EGL14.eglDestroySurface(display, window)
      EGL14.eglDestroyContext(display, context)
    }
    surface.release()
  }

  private fun perform(): Boolean {
    Gl.perform(id)
    if (Gl.isDrawn(id)) {
      if (window != EGL14.EGL_NO_SURFACE && !EGL14.eglSwapBuffers(display, window)) {
        Log.w(TAG, "A frame was not shown: ${EGL14.eglGetError()}")
      }
      Gl.shown(id)
    }
    return true
  }

  private fun begin() {
    display = EGL14.eglGetDisplay(EGL14.EGL_DEFAULT_DISPLAY)
    val version = IntArray(2)
    if (display == EGL14.EGL_NO_DISPLAY || !EGL14.eglInitialize(display, version, 0, version, 1)) {
      throw problem("This phone does not draw in 3D")
    }
    // Smooth edges where the phone has them
    val config = config(4, 24) ?: config(0, 24) ?: config(0, 16) ?: throw problem("This phone has no OpenGL ES 3")
    // What reads past a buffer's end reads nothing of others'
    val extensions = EGL14.eglQueryString(display, EGL14.EGL_EXTENSIONS) ?: ""
    if ("EGL_EXT_create_context_robustness" in extensions) {
      context = context(config, EGL14.EGL_CONTEXT_CLIENT_VERSION, 3, EGL_CONTEXT_ROBUST_ACCESS, EGL14.EGL_TRUE)
    }
    if (context == EGL14.EGL_NO_CONTEXT) {
      context = context(config, EGL14.EGL_CONTEXT_CLIENT_VERSION, 3)
    }
    if (context == EGL14.EGL_NO_CONTEXT) {
      throw problem("This phone has no OpenGL ES 3")
    }
    window = EGL14.eglCreateWindowSurface(display, config, surface, intArrayOf(EGL14.EGL_NONE), 0)
    if (window == EGL14.EGL_NO_SURFACE || !EGL14.eglMakeCurrent(display, window, window, context)) {
      throw problem("The phone could not start drawing in 3D")
    }
  }

  private fun context(config: EGLConfig, vararg attributes: Int): EGLContext =
      EGL14.eglCreateContext(display, config, EGL14.EGL_NO_CONTEXT, attributes + EGL14.EGL_NONE, 0) ?: EGL14.EGL_NO_CONTEXT

  private fun config(samples: Int, depth: Int): EGLConfig? {
    val wanted =
        intArrayOf(
            EGL14.EGL_RENDERABLE_TYPE, EGL_OPENGL_ES3_BIT,
            EGL14.EGL_RED_SIZE, 8,
            EGL14.EGL_GREEN_SIZE, 8,
            EGL14.EGL_BLUE_SIZE, 8,
            EGL14.EGL_ALPHA_SIZE, 8,
            EGL14.EGL_DEPTH_SIZE, depth,
            EGL14.EGL_STENCIL_SIZE, 8,
            EGL14.EGL_SAMPLE_BUFFERS, if (samples > 0) 1 else 0,
            EGL14.EGL_SAMPLES, samples,
            EGL14.EGL_NONE,
        )
    val found = arrayOfNulls<EGLConfig>(1)
    val count = IntArray(1)
    return if (EGL14.eglChooseConfig(display, wanted, 0, found, 0, 1, count, 0) && count[0] > 0) found[0] else null
  }

  private fun problem(message: String) = GlException("$message (EGL ${EGL14.eglGetError()})")
}
