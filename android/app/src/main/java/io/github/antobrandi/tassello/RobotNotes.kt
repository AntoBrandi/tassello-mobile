package io.github.antobrandi.tassello

import android.content.Context

// What a robot's code has the phone keep: its own only, and until the robot is
// removed from the phone
class RobotNotes(context: Context, robot: String) {
  private val kept = context.getSharedPreferences(fileOf(robot), Context.MODE_PRIVATE)

  fun read(key: String): String? = kept.getString(key, null)

  // false: too much
  @Synchronized
  fun write(key: String, text: String?): Boolean {
    if (text == null) {
      kept.edit().remove(key).apply()
      return true
    }
    val others = kept.all.entries.sumOf { (name, value) -> if (name == key) 0 else name.length + value.toString().length }
    if (others + key.length + text.length > MOST_CHARACTERS) {
      return false
    }
    kept.edit().putString(key, text).apply()
    return true
  }

  companion object {
    // Of all a robot keeps
    private const val MOST_CHARACTERS = 256 * 1024

    fun remove(context: Context, robot: String) = context.deleteSharedPreferences(fileOf(robot))

    private fun fileOf(robot: String) = "robot-$robot"
  }
}
