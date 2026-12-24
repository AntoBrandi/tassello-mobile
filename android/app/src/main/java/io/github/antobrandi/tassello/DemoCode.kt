package io.github.antobrandi.tassello

import android.content.Context

// The demo robot, for who has none at hand: the app holds the code a robot would
// serve, and the module that stands for the robot (scripts/demo.mjs puts them
// in the app's assets). It is on no network.
class DemoCode(context: Context) : PanelsCode {
  private val assets = context.applicationContext.assets

  override fun list(target: Target): List<RobotCode> = RobotCodeStore.modulesOf(read("modules.json"))

  override fun codeOf(target: Target, module: RobotCode): String = read(module.url)

  // The robot itself
  fun robot(): String = read("demo.js")

  private fun read(name: String) = assets.open("$DIR/$name").bufferedReader().use { it.readText() }

  companion object {
    const val ID = "demo"
    private const val DIR = "demo"

    // Not in an app built without it
    fun isThere(context: Context): Boolean = context.assets.list(DIR)?.contains("demo.js") == true
  }
}
