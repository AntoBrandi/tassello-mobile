package io.github.antobrandi.tassello

import java.io.File
import java.io.IOException
import java.security.MessageDigest
import org.json.JSONObject

// A module of a robot's widgets, as MobileModule of src/contract/mobile.ts;
// plugin: null for Tassello's own; part: null for the module itself
data class RobotCode(val plugin: String?, val part: String?, val version: String, val hash: String, val url: String)

// Where the code of the panels opened comes from
interface PanelsCode {
  // What there is to run, not yet its code
  fun list(target: Target): List<RobotCode>

  fun codeOf(target: Target, module: RobotCode): String
}

// What a robot serves phones to run (GET /api/mobile), each file kept by its
// hash: fetched again once it changed, and never run if it is not what the robot
// said it is.
class RobotCodeStore(private val client: RobotClient, private val dir: File) : PanelsCode {
  override fun list(target: Target): List<RobotCode> {
    val answer = client.request(target, "GET", "/api/mobile", null)
    if (answer.status != 200) {
      throw IOException(if (answer.status == 401) "The robot signed this phone out" else "The robot serves no widgets for phones")
    }
    return modulesOf(answer.body)
  }

  override fun codeOf(target: Target, module: RobotCode): String = String(fileOf(target, module.hash, module.url))

  private fun fileOf(target: Target, hash: String, path: String): ByteArray {
    if (!HASH.matches(hash)) {
      throw IOException("Not a hash: $hash")
    }
    val file = File(dir, "$hash.js")
    if (file.exists()) {
      file.readBytes().takeIf { hashOf(it) == hash }?.let { return it }
    }
    val data =
        client.transfer(target, path) { response ->
          if (response.code != 200) {
            throw IOException("$path: ${response.code}")
          }
          response.body?.bytes() ?: ByteArray(0)
        } ?: throw IOException("The robot signed this phone out")
    if (hashOf(data) != hash) {
      throw IOException("$path is not what the robot said it is")
    }
    dir.mkdirs()
    // Whole or not at all: read by another robot's panels meanwhile
    val part = File.createTempFile(hash, ".part", dir)
    part.writeBytes(data)
    if (!part.renameTo(file)) {
      part.delete()
    }
    return data
  }

  companion object {
    // Of a MobileCode
    fun modulesOf(json: String): List<RobotCode> {
      val modules = JSONObject(json).getJSONArray("modules")
      return (0 until modules.length()).map { i ->
        val module = modules.getJSONObject(i)
        fun named(key: String) = if (module.isNull(key)) null else module.getString(key)
        RobotCode(named("plugin"), named("part"), module.getString("version"), module.getString("hash"), module.getString("url"))
      }
    }

    private val HASH = Regex("[0-9a-f]{64}")

    private fun hashOf(data: ByteArray): String = MessageDigest.getInstance("SHA-256").digest(data).joinToString("") { "%02x".format(it) }
  }
}
