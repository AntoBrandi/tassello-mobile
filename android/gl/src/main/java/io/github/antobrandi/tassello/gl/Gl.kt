package io.github.antobrandi.tassello.gl

// The library's, by the context's id (src/main/cpp/jni.cpp). A context's calls
// are queued by JavaScript, and performed on its GL thread.
internal object Gl {
  init {
    System.loadLibrary("tassello-gl")
  }

  external fun create(): Int

  // On JavaScript's thread: puts it in global.__EXGLContexts. flusher is run
  // there, when there are calls to perform.
  external fun prepare(runtime: Long, id: Int, flusher: Runnable)

  // On its GL thread
  external fun perform(id: Int)

  // Whether what was performed ended a frame, to show; that it was shown
  external fun isDrawn(id: Int): Boolean

  external fun shown(id: Int)

  // Waits for JavaScript's call going on, so not on the GL thread it waits for
  external fun destroy(id: Int)
}
