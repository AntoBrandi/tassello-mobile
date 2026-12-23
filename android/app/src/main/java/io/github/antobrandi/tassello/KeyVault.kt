package io.github.antobrandi.tassello

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import android.util.Log
import java.security.GeneralSecurityException
import java.security.KeyStore
import java.util.concurrent.ConcurrentHashMap
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec
import org.json.JSONException
import org.json.JSONObject

// The robots' keys, encrypted with one of the phone's Keystore, which never
// leaves the phone: what is copied off it holds none. One that cannot be read
// is none: the robot is signed in on again.
class KeyVault(context: Context) : Keys {
  private val kept = context.getSharedPreferences("keys", Context.MODE_PRIVATE)
  // Those read since the app started: the Keystore may take half a second
  private val known = ConcurrentHashMap<String, DeviceKey>()

  override fun read(robot: String): DeviceKey? = known[robot] ?: decrypted(robot)?.also { known[robot] = it }

  private fun decrypted(robot: String): DeviceKey? {
    val text = kept.getString(robot, null) ?: return null
    return try {
      val data = Base64.decode(text, Base64.NO_WRAP)
      val cipher = cipher(Cipher.DECRYPT_MODE, robot, GCMParameterSpec(TAG_BITS, data, 0, IV_BYTES))
      val key = JSONObject(String(cipher.doFinal(data, IV_BYTES, data.size - IV_BYTES)))
      DeviceKey(key.getString("device"), key.getString("key"))
    } catch (e: GeneralSecurityException) {
      unreadable(e)
    } catch (e: JSONException) {
      unreadable(e)
    } catch (e: IllegalArgumentException) {
      unreadable(e)
    }
  }

  override fun write(robot: String, key: DeviceKey) {
    val cipher = cipher(Cipher.ENCRYPT_MODE, robot, null)
    val text = JSONObject().put("device", key.device).put("key", key.key).toString()
    val data = cipher.iv + cipher.doFinal(text.toByteArray())
    kept.edit().putString(robot, Base64.encodeToString(data, Base64.NO_WRAP)).commit()
    known[robot] = key
  }

  override fun remove(robot: String) {
    known.remove(robot)
    kept.edit().remove(robot).commit()
  }

  private fun unreadable(e: Exception): DeviceKey? {
    Log.w(NAME, "A robot's key cannot be read: ${e.javaClass.simpleName}")
    return null
  }

  // One robot's is not another's
  private fun cipher(mode: Int, robot: String, parameters: GCMParameterSpec?): Cipher =
      Cipher.getInstance("AES/GCM/NoPadding").apply {
        init(mode, phoneKey(), parameters)
        updateAAD(robot.toByteArray())
      }

  @Synchronized
  private fun phoneKey(): SecretKey {
    val store = KeyStore.getInstance(STORE).apply { load(null) }
    (store.getKey(NAME, null) as? SecretKey)?.let { return it }
    val purposes = KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT
    val spec =
        KeyGenParameterSpec.Builder(NAME, purposes)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256)
            .build()
    return KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, STORE).apply { init(spec) }.generateKey()
  }

  private companion object {
    const val STORE = "AndroidKeyStore"
    const val NAME = "tassello-keys"
    const val IV_BYTES = 12
    const val TAG_BITS = 128
  }
}
