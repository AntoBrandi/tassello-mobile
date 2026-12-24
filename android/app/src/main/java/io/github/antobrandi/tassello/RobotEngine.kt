package io.github.antobrandi.tassello

import android.content.Context
import com.facebook.react.BaseReactPackage
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.JSBundleLoader
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.common.annotations.UnstableReactNativeAPI
import com.facebook.react.defaults.DefaultComponentsRegistry
import com.facebook.react.defaults.DefaultReactHostDelegate
import com.facebook.react.defaults.DefaultTurboModuleManagerDelegate
import com.facebook.react.fabric.ComponentFactory
import com.facebook.react.module.model.ReactModuleInfoProvider
import com.facebook.react.runtime.ReactHostImpl
import com.facebook.react.shell.MainReactPackage
import com.facebook.react.uimanager.ViewManager
import com.horcrux.svg.SvgPackage
import com.reactnative.skia.RNSkiaPackage
import com.swmansion.gesturehandler.RNGestureHandlerPackage

// A JavaScript engine of a robot's own, that its widgets' code runs in: it sees
// nothing of the app's, nor of another robot's. Of Android it has what draws and
// what is touched, and RobotModule, which reaches that robot and nothing else.
// The app's bundle is run in it first (index.js: "Panels"), for React and the
// components.
@OptIn(UnstableReactNativeAPI::class)
fun robotEngine(context: Context, robot: ReactPackage, failed: (Exception) -> Unit): ReactHostImpl {
  val delegate =
      DefaultReactHostDelegate(
          jsMainModulePath = "index",
          jsBundleLoader = JSBundleLoader.createAssetLoader(context, "assets://index.android.bundle", true),
          reactPackages = listOf(DrawingPackage(), RNSkiaPackage(), RNGestureHandlerPackage(), ShapesPackage(), GlPackage(), robot),
          exceptionHandler = failed,
          turboModuleManagerDelegateBuilder = DefaultTurboModuleManagerDelegate.Builder(),
      )
  val components = ComponentFactory()
  DefaultComponentsRegistry.register(components)
  return ReactHostImpl(context, delegate, components, allowPackagerServerAccess = false, useDevSupport = false)
}

// Of React Native's own, what is listed: left out is all that reaches the
// network (Networking, WebSocketModule, ImageLoader; images are drawn with Skia),
// other apps (IntentAndroid, ShareModule, Clipboard) or permissions
private class DrawingPackage : BaseReactPackage() {
  private val all = MainReactPackage()

  override fun getModule(name: String, reactContext: ReactApplicationContext): NativeModule? =
      if (name in MODULES) all.getModule(name, reactContext) else null

  override fun getReactModuleInfoProvider(): ReactModuleInfoProvider {
    val infos = all.getReactModuleInfoProvider()
    return ReactModuleInfoProvider { infos.getReactModuleInfos().filterKeys { it in MODULES } }
  }

  override fun createViewManagers(reactContext: ReactApplicationContext): List<ViewManager<*, *>> =
      all.createViewManagers(reactContext).filter { it.name !in REACHING_VIEWS }

  private companion object {
    val MODULES = setOf("AccessibilityInfo", "Appearance", "AppState", "I18nManager", "NativeAnimatedModule", "StatusBarManager")
    // From any address
    val REACHING_VIEWS = setOf("RCTImageView")
  }
}

// SVG's, but for its images, from any address too
private class ShapesPackage : BaseReactPackage() {
  private val all = SvgPackage()

  override fun getModule(name: String, reactContext: ReactApplicationContext): NativeModule? = all.getModule(name, reactContext)

  override fun getReactModuleInfoProvider(): ReactModuleInfoProvider = all.getReactModuleInfoProvider()

  override fun createViewManagers(reactContext: ReactApplicationContext): List<ViewManager<*, *>> =
      all.createViewManagers(reactContext).filter { it.name != "RNSVGImage" }
}
