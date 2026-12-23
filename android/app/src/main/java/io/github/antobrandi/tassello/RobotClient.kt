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
import okhttp3.Call
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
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
  // patient: for what takes the robot a while, e.g. to copy a folder
  fun request(target: Target, method: String, path: String, body: String?, patient: Boolean = false): Answer {
    val client = clientOf(target)
    val access = accessOf(client, target) as? Access.Open ?: return Answer(401, "")
    val waiting = if (patient) client.newBuilder().readTimeout(PATIENCE_S, TimeUnit.SECONDS).build() else client
    return send(waiting, target.address, method, path, body, access.key).let { Answer(it.status, it.body) }
  }

  // As request, for what may be long or slow: read takes the answer as it comes.
  // body: null for a GET. started: the call, to cancel it. null: the key ended.
  fun <T> transfer(target: Target, path: String, body: RequestBody? = null, started: (Call) -> Unit = {}, read: (Response) -> T): T? {
    val client = clientOf(target)
    val access = accessOf(client, target) as? Access.Open ?: return null
    val patient = client.newBuilder().readTimeout(PATIENCE_S, TimeUnit.SECONDS).writeTimeout(PATIENCE_S, TimeUnit.SECONDS).build()
    return exchange(patient, target.address, if (body == null) "GET" else "POST", path, body, access.key, started) { response, _ ->
      read(response)
    }
  }

  // A WebSocket of the robot's, as request; null: the key ended
  fun socket(target: Target, path: String, listener: WebSocketListener): WebSocket? {
    val client = clientOf(target)
    val access = accessOf(client, target) as? Access.Open ?: return null
    // What a silent connection says after a while: the robot is gone
    return client.newBuilder().pingInterval(5, TimeUnit.SECONDS).build().newWebSocket(requestTo(target.address, path, access.key).build(), listener)
  }

  private sealed interface Access {
    data object Ended : Access

    // key: null for a robot the phone has none of
    data class Open(val key: String?) : Access
  }

  private fun accessOf(client: OkHttpClient, target: Target): Access {
    val key = keys.read(target.id)
    if (key != null && proves(client, target, key)) {
      return Access.Open(key.key)
    }
    // A key that robot does not know: it ended, unless another is there now
    check(client, target)
    return if (key == null) Access.Open(null) else Access.Ended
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
  private fun check(client: OkHttpClient, target: Target) {
    if (json(send(client, target.address, "GET", IDENTITY).body).optString("id") != target.id) {
      throw ReachException(Problem.UNREACHABLE, "Another robot has that address")
    }
  }

  // false: the key ended there
  private fun proves(client: OkHttpClient, target: Target, key: DeviceKey): Boolean {
    val nonce = base64(ByteArray(16).also { SecureRandom().nextBytes(it) })
    val body = JSONObject().put("nonce", nonce).toString()
    val answer = send(client, target.address, "POST", "$DEVICES/${key.device}/proof", body)
    if (answer.status == 404) {
      return false
    }
    val given = if (answer.status == 200) json(answer.body).optString("proof") else ""
    // Of no certificate: behind a proxy the robot does not know the proxy's,
    // which was checked already
    val expected = listOf(answer.fingerprint, null).map { proof(key.key, target.id, nonce, it) }
    if (expected.none { MessageDigest.isEqual(it.toByteArray(), given.toByteArray()) }) {
      check(client, target)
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
  ): Seen =
      exchange(client, address, method, path, body?.toRequestBody(JSON), key) { response, leaf ->
        Seen(response.code, response.body?.string().orEmpty(), leaf.certificate?.let(::fingerprintOf))
      }

  // path may be of a robot's own code: whatever it says, it is one at the
  // address, where the key may go
  private fun requestTo(address: String, path: String, key: String?): Request.Builder {
    val base = (if (address.startsWith("https://")) address else "http://$address").toHttpUrl()
    val url = if (path.startsWith("/")) base.newBuilder(path) else null
    require(url != null && url.build().let { it.scheme == base.scheme && it.host == base.host && it.port == base.port }) { path }
    // Tassello asks for the header of whoever changes something
    val request = Request.Builder().url(url.build()).header("X-Dashboard-Client", "phone")
    return if (key == null) request else request.header("Authorization", "Bearer $key")
  }

  private fun <T> exchange(
      client: OkHttpClient,
      address: String,
      method: String,
      path: String,
      body: RequestBody?,
      key: String?,
      started: (Call) -> Unit = {},
      read: (Response, Leaf) -> T,
  ): T {
    try {
      val content = body ?: if (method in WITH_BODY) "".toRequestBody() else null
      val leaf = Leaf()
      val request = requestTo(address, path, key).method(method, content).tag(Leaf::class.java, leaf).build()
      return client.newCall(request).also(started).execute().use { read(it, leaf) }
    } catch (e: IOException) {
      val refused = e is SSLPeerUnverifiedException || generateSequence<Throwable>(e) { it.cause }.any { it is CertificateException }
      throw if (refused) ReachException(Problem.CERTIFICATE, "Not a certificate that was confirmed", e)
      else ReachException(Problem.UNREACHABLE, "Nothing answers at $address: is the phone on the robot’s network, and the robot on?", e)
    } catch (e: IllegalArgumentException) {
      throw ReachException(Problem.UNREACHABLE, "Not an address, or not a path of it: $address $path", e)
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
    const val PATIENCE_S = 120L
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
