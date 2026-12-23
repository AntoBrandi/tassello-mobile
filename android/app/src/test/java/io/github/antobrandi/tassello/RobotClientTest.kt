package io.github.antobrandi.tassello

import java.io.IOException
import java.net.InetAddress
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.mockwebserver.Dispatcher
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import okhttp3.mockwebserver.RecordedRequest
import okhttp3.tls.HandshakeCertificates
import okhttp3.tls.HeldCertificate
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder

private const val ID = "AAAAAAAAAAAAAAAAAAAAAA"
private const val KEY = "tsd_key"
private const val GOOD = """{"username":"ada","password":"good"}"""

class RobotClientTest {
  private val keys =
      object : Keys {
        val kept = mutableMapOf<String, DeviceKey>()

        override fun read(robot: String) = kept[robot]

        override fun write(robot: String, key: DeviceKey) {
          kept[robot] = key
        }

        override fun remove(robot: String) {
          kept.remove(robot)
        }
      }

  // A robot as Tassello is one, as far as a phone sees
  private class Robot(val certificate: HeldCertificate? = null) : Dispatcher() {
    var id = ID
    // Of the phone's, at this robot; null: it has none
    var key: String? = KEY
    // Of the certificate the robot knows of
    var fingerprint = certificate?.let { fingerprintOf(it.certificate) }
    val server = MockWebServer()
    val requests = mutableListOf<RecordedRequest>()
    // What else it answers whoever is signed in, by path
    val files = mutableMapOf<String, String>()

    val address: String
      get() = (if (certificate == null) "" else "https://") + "localhost:${server.port}"

    init {
      server.dispatcher = this
      if (certificate != null) {
        server.useHttps(HandshakeCertificates.Builder().heldCertificate(certificate).build().sslSocketFactory(), false)
      }
      server.start()
    }

    override fun dispatch(request: RecordedRequest): MockResponse {
      synchronized(requests) { requests += request }
      val body = request.body.clone().readUtf8()
      val answer = { status: Int, text: String -> MockResponse().setResponseCode(status).setBody(text) }
      return when (request.path) {
        "/api/identity" -> answer(200, """{"id":"$id","name":"R","contract":1,"auth":true}""")
        "/api/auth/devices" ->
            if (JSONObject(body).optString("password") == "good")
                answer(201, """{"info":{"id":"d1"},"key":"$KEY","user":{"username":"ada"}}""")
            else answer(401, """{"error":"Wrong"}""")
        "/api/auth/devices/d1/proof" ->
            key?.let { answer(200, JSONObject().put("proof", proof(it, id, JSONObject(body).getString("nonce"), fingerprint)).toString()) }
                ?: answer(404, "")
        else -> if (request.getHeader("Authorization") == "Bearer $KEY") answer(200, files[request.path] ?: "for you") else answer(401, "")
      }
    }

    fun paths() = requests.map { it.path }
  }

  @get:Rule val folder = TemporaryFolder()

  private val robots = mutableListOf<Robot>()

  private fun robot(certificate: HeldCertificate? = null) = Robot(certificate).also { robots += it }

  @After fun stop() = robots.forEach { it.server.shutdown() }

  // On a phone that trusts one certificate, some other one if not said
  private fun client(trusted: HeldCertificate = certificateFor("authority")): RobotClient {
    val system = HandshakeCertificates.Builder().addTrustedCertificate(trusted.certificate).build()
    return RobotClient(keys, system = system.trustManager)
  }

  private fun certificateFor(host: String) = HeldCertificate.Builder().addSubjectAlternativeName(host).build()

  private fun problemOf(work: () -> Unit): Problem {
    try {
      work()
    } catch (e: ReachException) {
      return e.problem
    }
    throw AssertionError("It was reached")
  }

  @Test
  fun `signs in once, keeps the key to itself, and proves the robot before each use of it`() {
    val robot = robot()
    val client = client()
    val target = Target(ID, robot.address, null)
    assertEquals(401, client.signIn(target, """{"username":"ada","password":"bad"}""", "Phone").status)
    assertTrue(keys.kept.isEmpty())
    assertEquals(401, client.request(target, "GET", "/api/status", null).status)

    val answer = client.signIn(target, GOOD, "Phone")
    assertEquals(201, answer.status)
    assertFalse(answer.body.contains(KEY))
    assertEquals("ada", JSONObject(answer.body).getJSONObject("user").getString("username"))
    assertEquals(DeviceKey("d1", KEY), keys.kept[ID])

    robot.requests.clear()
    assertEquals(Answer(200, "for you"), client.request(target, "POST", "/api/panels", "{}"))
    assertEquals(listOf("/api/auth/devices/d1/proof", "/api/panels"), robot.paths())
    assertEquals(listOf(null, "Bearer $KEY"), robot.requests.map { it.getHeader("Authorization") })
    assertEquals("phone", robot.requests.last().getHeader("X-Dashboard-Client"))
  }

  @Test
  fun `the proof is the one the server makes`() {
    // Of node -e, with Tassello's proofText and deviceProof
    assertEquals(PROOF_PLAIN, proof("tsd_abc", ID, "nonce-nonce-nonce-nonce", null))
    assertEquals(PROOF_SECURE, proof("tsd_abc", ID, "nonce-nonce-nonce-nonce", "F"))
  }

  @Test
  fun `a key that ended is said so, and not sent`() {
    val robot = robot().apply { key = null }
    keys.kept[ID] = DeviceKey("d1", KEY)
    assertEquals(Answer(401, ""), client().request(Target(ID, robot.address, null), "GET", "/api/status", null))
    assertTrue(robot.requests.none { it.getHeader("Authorization") != null })
  }

  @Test
  fun `neither an impostor nor another robot at the address gets the key`() {
    keys.kept[ID] = DeviceKey("d1", KEY)
    val impostor = robot().apply { key = "tsd_guess" }
    assertEquals(Problem.IMPOSTOR, problemOf { client().request(Target(ID, impostor.address, null), "GET", "/api/status", null) })
    // The answers of a robot over HTTPS, passed on in the clear
    val relay = robot().apply { fingerprint = "of the robot" }
    assertEquals(Problem.IMPOSTOR, problemOf { client().request(Target(ID, relay.address, null), "GET", "/api/status", null) })
    // Which knows this phone too, or not
    val others = listOf(KEY, null).map { robot().apply { id = "BBBBBBBBBBBBBBBBBBBBBB"; key = it } }
    for (other in others) {
      assertEquals(Problem.UNREACHABLE, problemOf { client().request(Target(ID, other.address, null), "GET", "/api/status", null) })
    }
    assertTrue((impostor.requests + relay.requests + others.flatMap { it.requests }).none { it.getHeader("Authorization") != null })
  }

  @Test
  fun `a certificate nobody vouches for is seen, and nothing sent until it is confirmed`() {
    val certificate = certificateFor("robot")
    val robot = robot(certificate)
    val client = client()
    val seen = client.identify(robot.address)
    assertEquals(fingerprintOf(certificate.certificate), seen.fingerprint)
    assertFalse(seen.trusted)
    robot.requests.clear()
    for (fingerprint in listOf(null, "another")) {
      assertEquals(Problem.CERTIFICATE, problemOf { client.signIn(Target(ID, robot.address, fingerprint), GOOD, "Phone") })
    }
    assertTrue(robot.requests.isEmpty())
    val target = Target(ID, robot.address, seen.fingerprint)
    assertEquals(201, client.signIn(target, GOOD, "Phone").status)
    assertEquals(200, client.request(target, "GET", "/api/status", null).status)
  }

  @Test
  fun `a certificate the phone trusts needs no confirming, for its own host only`() {
    val good = certificateFor("localhost")
    val robot = robot(good)
    // As behind a proxy: the robot does not know of the certificate
    robot.fingerprint = null
    val client = client(trusted = good)
    assertTrue(client.identify(robot.address).trusted)
    val target = Target(ID, robot.address, null)
    assertEquals(201, client.signIn(target, GOOD, "Phone").status)
    assertEquals(200, client.request(target, "GET", "/api/status", null).status)

    val elsewhere = certificateFor("another.example.com")
    val other = robot(elsewhere)
    val trusting = client(trusted = elsewhere)
    assertFalse(trusting.identify(other.address).trusted)
    assertEquals(Problem.CERTIFICATE, problemOf { trusting.signIn(Target(ID, other.address, null), GOOD, "Phone") })
  }

  @Test
  fun `what is no robot, or sends elsewhere, is not one`() {
    val client = client()
    assertEquals(Problem.UNREACHABLE, problemOf { client.identify("localhost:1") })
    assertEquals(Problem.UNREACHABLE, problemOf { client.identify("not an address") })
    val robot = robot()
    val site = MockWebServer()
    site.enqueue(MockResponse().setResponseCode(302).setHeader("Location", "http://${robot.address}/api/identity"))
    site.start()
    assertEquals(
        Problem.UNREACHABLE,
        problemOf { client.request(Target(ID, "localhost:${site.port}", null), "GET", "/api/status", null) },
    )
    assertTrue(robot.requests.isEmpty())
    site.shutdown()
  }

  @Test
  fun `forgetting a robot tells it, if it can be told, and always ends here`() {
    val robot = robot()
    keys.kept[ID] = DeviceKey("d1", KEY)
    client().forget(ID, Target(ID, robot.address, null))
    assertEquals("/api/auth/devices/self", robot.paths().last())
    assertNull(keys.kept[ID])
    keys.kept[ID] = DeviceKey("d1", KEY)
    client().forget(ID, Target(ID, "localhost:1", null))
    assertNull(keys.kept[ID])
  }

  @Test
  fun `an announced address is as the robots' links say it`() {
    val v4 = InetAddress.getByName("192.168.1.40")
    val v6 = InetAddress.getByName("fd00::5")
    val link = InetAddress.getByName("fe80::1")
    assertEquals("192.168.1.40:8080", addressOf(listOf(link, v6, v4), 8080, false))
    assertEquals("https://192.168.1.40", addressOf(listOf(v4), 443, true))
    assertEquals("https://[fd00:0:0:0:0:0:0:5]:8443", addressOf(listOf(link, v6), 8443, true))
    assertNull(addressOf(listOf(link), 8080, false))
  }

  private companion object {
    const val PROOF_PLAIN = "H2w8_rWCYpqCEEZKzwk0u81AEO1L1ynD9oHgwjtw3z0"
    const val PROOF_SECURE = "FKaqkf0NBdFLr_3w0us8ZUzBadf7EtMzgdJnAPJKnEY"
  }

  @Test
  fun `a widget's request goes to its robot, whatever path it asks for`() {
    val robot = robot()
    val other = robot()
    keys.kept[ID] = DeviceKey("d1", KEY)
    val target = Target(ID, robot.address, null)
    assertEquals(200, client().request(target, "GET", "/api/maps?of=today", null).status)
    for (path in listOf("//${other.address}/x", "/\\${other.address}/x", "http://${other.address}/x", "@${other.address}/x", "", "x")) {
      assertEquals(path, Problem.UNREACHABLE, problemOf { client().request(target, "GET", path, null) })
    }
    assertTrue(other.requests.isEmpty())
  }

  @Test
  fun `what is transferred is as the robot has it, and can be stopped`() {
    val robot = robot()
    val target = Target(ID, robot.address, null)
    val client = client()
    assertNull("Signed out", client.also { robot.key = null; keys.write(ID, DeviceKey("d1", KEY)) }.transfer(target, "/api/files") { it.code })
    robot.key = KEY
    robot.files["/api/files?path=a"] = "\u0000bytes"
    assertEquals("\u0000bytes", client.transfer(target, "/api/files?path=a") { it.body!!.string() })
    assertEquals(200, client.transfer(target, "/api/upload", "of the phone".toRequestBody()) { it.code })
    robot.requests.last().let {
      assertEquals("POST", it.method)
      assertEquals("of the phone", it.body.readUtf8())
      assertEquals("Bearer $KEY", it.getHeader("Authorization"))
    }
    assertThrows(ReachException::class.java) { client.transfer(target, "/api/files", started = { it.cancel() }) { it.code } }
  }

  @Test
  fun `a robot's code is fetched once, and is what the robot said or is not run`() {
    val robot = robot()
    keys.kept[ID] = DeviceKey("d1", KEY)
    val target = Target(ID, robot.address, null)
    val hash = "2c26b46b68ffc68ff99b453c1d30413413422d706483bfa0f98a5e886266e7ae" // of foo
    fun serve(code: String, named: String = hash) {
      robot.files["/api/mobile"] =
          """{"contract":1,"modules":[{"plugin":null,"version":"2.0.0","url":"/api/mobile/$named.js","hash":"$named","size":3}]}"""
      robot.files["/api/mobile/$named.js"] = code
    }
    val store = RobotCodeStore(client(), folder.root)
    serve("bar")
    assertThrows(IOException::class.java) { store.load(target) }
    assertEquals(0, folder.root.list()?.size)
    serve("foo")
    repeat(2) { assertEquals(listOf(RobotCode(null, "2.0.0", "foo")), store.load(target)) }
    assertEquals(2, robot.paths().count { it == "/api/mobile/$hash.js" })
    // Changed on the phone
    folder.root.resolve("$hash.js").writeText("bar")
    assertEquals("foo", store.load(target).single().code)
    // A name that leaves the folder
    serve("foo", "../$hash")
    assertThrows(IOException::class.java) { store.load(target) }
    robot.key = null
    assertEquals("The robot signed this phone out", assertThrows(IOException::class.java) { store.load(target) }.message)
  }
}
