package io.github.antobrandi.tassello

import java.io.IOException
import java.net.Proxy
import java.security.KeyStore
import java.security.MessageDigest
import java.security.SecureRandom
import java.security.cert.CertificateException
import java.security.cert.X509Certificate
import java.util.Base64
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.TimeUnit
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec
import javax.net.SocketFactory
import javax.net.ssl.HostnameVerifier
import javax.net.ssl.SSLContext
import javax.net.ssl.SSLPeerUnverifiedException
import javax.net.ssl.SSLSocket
import javax.net.ssl.TrustManagerFactory
import javax.net.ssl.X509TrustManager
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.internal.tls.OkHostnameVerifier
import org.json.JSONException
import org.json.JSONObject

// How robots are reached: the rules are src/native/connection.ts's, and
// test/node_connection.ts is the same on Node. Nothing of Android here: tested
// on the JVM (RobotClientTest).

// ReachProblem of connection.ts
enum class Problem {
  UNREACHABLE,
  CERTIFICATE,
  IMPOSTOR,
}

class ReachException(val problem: Problem, message: String, cause: Throwable? = null) : IOException(message, cause)

// fingerprint: of the certificate confirmed, null for only one the phone trusts
data class Target(val id: String, val address: String, val fingerprint: String?)

data class Reached(val identity: String, val fingerprint: String?, val trusted: Boolean)

data class Answer(val status: Int, val body: String)

// What a robot gave the phone: the phone's id there, and its key
data class DeviceKey(val device: String, val key: String)

interface Keys {
  fun read(robot: String): DeviceKey?

  fun write(robot: String, key: DeviceKey)

  fun remove(robot: String)
}

class RobotClient(
    private val keys: Keys,
    sockets: SocketFactory = SocketFactory.getDefault(),
    private val system: X509TrustManager = systemTrust(),
) {
  private val plain =
      OkHttpClient.Builder()
          .socketFactory(sockets)
          // A robot is reached directly: a proxy would read what is not encrypted
          .proxy(Proxy.NO_PROXY)
          // Nor does it send the phone, and its key, elsewhere
          .followRedirects(false)
          .followSslRedirects(false)
          .connectTimeout(3, TimeUnit.SECONDS)
          .readTimeout(5, TimeUnit.SECONDS)
          .writeTimeout(5, TimeUnit.SECONDS)
          // Of the connection: what the response has of it is empty for a
          // certificate no authority vouches for
          .addNetworkInterceptor { chain ->
            val session = (chain.connection()?.socket() as? SSLSocket)?.session
            chain.request().tag(Leaf::class.java)?.certificate = session?.peerCertificates?.firstOrNull() as? X509Certificate
            chain.proceed(chain.request())
          }
          .build()

  // By the certificate confirmed, "" for none: each keeps its connections
  private val clients = ConcurrentHashMap<String, OkHttpClient>()

  // Which robot is there, whatever its certificate: seen first, by a connection
  // that fails, then accepted for this one question
  fun identify(address: String): Reached {
    if (!address.startsWith("https://")) {
      return Reached(send(plain, address, "GET", IDENTITY).body, null, false)
    }
    val trust = PinnedTrust(system, null)
    return try {
      val seen = send(secured(trust), address, "GET", IDENTITY)
      Reached(seen.body, seen.fingerprint, true)
    } catch (e: ReachException) {
      val fingerprint = trust.seen
      if (e.problem != Problem.CERTIFICATE || fingerprint == null) {
        throw e
      }
      Reached(send(secured(PinnedTrust(system, fingerprint)), address, "GET", IDENTITY).body, fingerprint, false)
    }
  }

  // credentials: JSON. The robot's answer, without the key: that stays here.
  fun signIn(target: Target, credentials: String, phone: String): Answer {
    val client = clientOf(target)
    check(client, target)
    val request = JSONObject(credentials).put("name", phone)
    val answer = send(client, target.address, "POST", DEVICES, request.toString())
    if (answer.status != 201) {
      return Answer(answer.status, answer.body)
    }
    val given = json(answer.body)
    val key = given.optString("key")
    val device = given.optJSONObject("info")?.optString("id").orEmpty()
    if (key.isEmpty() || device.isEmpty()) {
      throw ReachException(Problem.UNREACHABLE, "The robot gave no key")
    }
    keys.write(target.id, DeviceKey(device, key))
    given.remove("key")
    return Answer(answer.status, given.toString())
  }

  // With the robot's key if there is one, once it proved it gave it
  fun request(target: Target, method: String, path: String, body: String?): Answer {
    val client = clientOf(target)
    val seen = check(client, target)
    val key = keys.read(target.id)
    if (key != null && !proves(client, target, key, seen.fingerprint)) {
      return Answer(401, "")
    }
    val answer = send(client, target.address, method, path, body, key?.key)
    return Answer(answer.status, answer.body)
  }

  // target: where the robot can be told, null if nowhere
  fun forget(id: String, target: Target?) {
    try {
      if (target != null && keys.read(id) != null) {
        request(target, "DELETE", "$DEVICES/self", null)
      }
    } catch (_: IOException) {
      // It ends by itself, unused
    } finally {
      keys.remove(id)
    }
  }

  // It is the robot that answers there, by what it says: another may have its
  // address now
  private fun check(client: OkHttpClient, target: Target): Seen {
    val seen = send(client, target.address, "GET", IDENTITY)
    if (json(seen.body).optString("id") != target.id) {
      throw ReachException(Problem.UNREACHABLE, "Another robot has that address")
    }
    return seen
  }

  // false: the key ended there
  private fun proves(client: OkHttpClient, target: Target, key: DeviceKey, fingerprint: String?): Boolean {
    val nonce = base64(ByteArray(16).also { SecureRandom().nextBytes(it) })
    val body = JSONObject().put("nonce", nonce).toString()
    val answer = send(client, target.address, "POST", "$DEVICES/${key.device}/proof", body)
    if (answer.status == 404) {
      return false
    }
    val given = if (answer.status == 200) json(answer.body).optString("proof") else ""
    // Of no certificate: behind a proxy the robot does not know the proxy's,
    // which was checked already
    val expected = listOf(fingerprint, null).map { proof(key.key, target.id, nonce, it) }
    if (expected.none { MessageDigest.isEqual(it.toByteArray(), given.toByteArray()) }) {
      throw ReachException(Problem.IMPOSTOR, "It cannot prove it is the robot")
    }
    return true
  }

  private fun clientOf(target: Target): OkHttpClient =
      if (target.address.startsWith("https://")) {
        clients.getOrPut(target.fingerprint.orEmpty()) { secured(PinnedTrust(system, target.fingerprint)) }
      } else {
        plain
      }

  private fun secured(trust: PinnedTrust): OkHttpClient {
    val context = SSLContext.getInstance("TLS").apply { init(null, arrayOf(trust), null) }
    return plain.newBuilder().sslSocketFactory(context.socketFactory, trust).hostnameVerifier(trust.hosts).build()
  }

  // The certificate a request was sent to
  private class Leaf {
    @Volatile var certificate: X509Certificate? = null
  }

  private data class Seen(val status: Int, val body: String, val fingerprint: String?)

  private fun send(
      client: OkHttpClient,
      address: String,
      method: String,
      path: String,
      body: String? = null,
      key: String? = null,
  ): Seen {
    val url = (if (address.startsWith("https://")) address else "http://$address") + path
    try {
      val content = body?.toRequestBody(JSON) ?: if (method in WITH_BODY) "".toRequestBody() else null
      // Tassello asks for the header of whoever changes something
      val leaf = Leaf()
      val request = Request.Builder().url(url).method(method, content).tag(Leaf::class.java, leaf).header("X-Dashboard-Client", "phone")
      if (key != null) {
        request.header("Authorization", "Bearer $key")
      }
      client.newCall(request.build()).execute().use { response ->
        return Seen(response.code, response.body?.string().orEmpty(), leaf.certificate?.let(::fingerprintOf))
      }
    } catch (e: IOException) {
      val refused = e is SSLPeerUnverifiedException || generateSequence<Throwable>(e) { it.cause }.any { it is CertificateException }
      throw if (refused) ReachException(Problem.CERTIFICATE, "Not a certificate that was confirmed", e)
      else ReachException(Problem.UNREACHABLE, "Nothing answers at $address: is the phone on the robot’s network, and the robot on?", e)
    } catch (e: IllegalArgumentException) {
      throw ReachException(Problem.UNREACHABLE, "Not an address: $address", e)
    }
  }

  private fun json(text: String): JSONObject =
      try {
        JSONObject(text)
      } catch (e: JSONException) {
        throw ReachException(Problem.UNREACHABLE, "What answers there is not a Tassello", e)
      }

  private companion object {
    const val IDENTITY = "/api/identity"
    const val DEVICES = "/api/auth/devices"
    val JSON = "application/json".toMediaType()
    val WITH_BODY = setOf("POST", "PUT", "PATCH")
  }
}

// Trusts what the phone trusts, for the host it is of, and the one certificate
// whose fingerprint was confirmed, for any host
class PinnedTrust(private val system: X509TrustManager, private val fingerprint: String?) : X509TrustManager {
  // Of the last certificate seen
  @Volatile
  var seen: String? = null
    private set

  val hosts = HostnameVerifier { host, session ->
    val certificate = session.peerCertificates.firstOrNull() as? X509Certificate
    certificate != null && (fingerprintOf(certificate) == fingerprint || OkHostnameVerifier.verify(host, certificate))
  }

  override fun checkServerTrusted(chain: Array<X509Certificate>, authType: String) {
    val certificate = fingerprintOf(chain[0])
    seen = certificate
    if (certificate != fingerprint) {
      system.checkServerTrusted(chain, authType)
    }
  }

  override fun checkClientTrusted(chain: Array<X509Certificate>, authType: String) = system.checkClientTrusted(chain, authType)

  override fun getAcceptedIssuers(): Array<X509Certificate> = system.acceptedIssuers
}

fun systemTrust(): X509TrustManager =
    TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm())
        .apply { init(null as KeyStore?) }
        .trustManagers
        .filterIsInstance<X509TrustManager>()
        .first()

// As the server says them: SHA-256, base64url
fun fingerprintOf(certificate: X509Certificate): String = base64(sha256(certificate.encoded))

// proofText of src/contract/mobile.ts, signed with the hash of the phone's key
fun proof(key: String, robot: String, nonce: String, fingerprint: String?): String {
  val mac = Mac.getInstance("HmacSHA256").apply { init(SecretKeySpec(sha256(key.toByteArray()), "HmacSHA256")) }
  return base64(mac.doFinal("tassello-proof\n$robot\n$nonce\n${fingerprint.orEmpty()}".toByteArray()))
}

private fun sha256(data: ByteArray): ByteArray = MessageDigest.getInstance("SHA-256").digest(data)

private fun base64(data: ByteArray): String = Base64.getUrlEncoder().withoutPadding().encodeToString(data)
