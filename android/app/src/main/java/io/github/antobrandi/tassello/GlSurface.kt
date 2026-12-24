package io.github.antobrandi.tassello

import com.facebook.react.ReactPackage
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.WritableMap
import com.facebook.react.module.annotations.ReactModule
import com.facebook.react.uimanager.SimpleViewManager
import com.facebook.react.uimanager.ThemedReactContext
import com.facebook.react.uimanager.UIManagerHelper
import com.facebook.react.uimanager.ViewManager
import com.facebook.react.uimanager.ViewManagerDelegate
import com.facebook.react.uimanager.events.Event
import com.facebook.react.viewmanagers.TasselloGlSurfaceManagerDelegate
import com.facebook.react.viewmanagers.TasselloGlSurfaceManagerInterface
import io.github.antobrandi.tassello.gl.GlView

// src/native/GlSurfaceNativeComponent.ts
@ReactModule(name = GlSurfaceManager.NAME)
class GlSurfaceManager : SimpleViewManager<GlView>(), TasselloGlSurfaceManagerInterface<GlView> {
  private val delegate = TasselloGlSurfaceManagerDelegate(this)

  override fun getDelegate(): ViewManagerDelegate<GlView> = delegate

  override fun getName(): String = NAME

  override fun createViewInstance(context: ThemedReactContext): GlView {
    val view =
        GlView(context) { run ->
          context.runOnJSQueueThread { context.javaScriptContextHolder?.get()?.takeIf { it != 0L }?.let(run) }
        }
    view.ready = { id -> tell(view, "topReady", Arguments.createMap().apply { putInt("id", id) }) }
    view.failed = { message -> tell(view, "topFailed", Arguments.createMap().apply { putString("message", message) }) }
    return view
  }

  override fun getExportedCustomDirectEventTypeConstants(): Map<String, Any> =
      mapOf(
          "topReady" to mapOf("registrationName" to "onReady"),
          "topFailed" to mapOf("registrationName" to "onFailed"),
      )

  private fun tell(view: GlView, name: String, data: WritableMap) {
    val context = view.context as ThemedReactContext
    UIManagerHelper.getEventDispatcherForReactTag(context, view.id)
        ?.dispatchEvent(Told(UIManagerHelper.getSurfaceId(context), view.id, name, data))
  }

  private class Told(surface: Int, view: Int, private val name: String, private val data: WritableMap) :
      Event<Told>(surface, view) {
    override fun getEventName() = name

    override fun getEventData() = data
  }

  companion object {
    const val NAME = "TasselloGlSurface"
  }
}

class GlPackage : ReactPackage {
  override fun createNativeModules(reactContext: ReactApplicationContext): List<NativeModule> = emptyList()

  override fun createViewManagers(reactContext: ReactApplicationContext): List<ViewManager<*, *>> = listOf(GlSurfaceManager())
}
