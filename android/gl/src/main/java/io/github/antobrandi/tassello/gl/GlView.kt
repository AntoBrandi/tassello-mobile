package io.github.antobrandi.tassello.gl

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.SurfaceTexture
import android.view.TextureView

// Drawn in by JavaScript, through a WebGL context: a new one each time it gets a
// surface
@SuppressLint("ViewConstructor")
class GlView(
    context: Context,
    // Runs on JavaScript's thread, with its runtime
    private val onJavaScript: ((Long) -> Unit) -> Unit,
) : TextureView(context), TextureView.SurfaceTextureListener {
  // On JavaScript's thread
  var ready: (Int) -> Unit = {}
  // On any
  var failed: (String) -> Unit = {}

  private var gl: GlContext? = null

  init {
    surfaceTextureListener = this
    isOpaque = false
  }

  override fun onSurfaceTextureAvailable(surface: SurfaceTexture, width: Int, height: Int) {
    begin(surface, width, height)
  }

  // Its first size may be none
  override fun onSurfaceTextureSizeChanged(surface: SurfaceTexture, width: Int, height: Int) {
    begin(surface, width, height)
  }

  // Let go of by the context, which may be drawing
  override fun onSurfaceTextureDestroyed(surface: SurfaceTexture): Boolean {
    val ending = gl ?: return true
    gl = null
    ending.end()
    return false
  }

  override fun onSurfaceTextureUpdated(surface: SurfaceTexture) = Unit

  private fun begin(surface: SurfaceTexture, width: Int, height: Int) {
    if (gl != null || width == 0 || height == 0) {
      return
    }
    val begun = GlContext(surface) { failed(it.message ?: "") }
    gl = begun
    onJavaScript { runtime ->
      begun.prepare(runtime)
      ready(begun.id)
    }
  }
}
