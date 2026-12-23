package io.github.antobrandi.tassello

import android.content.Context
import android.net.nsd.NsdManager
import android.net.nsd.NsdServiceInfo
import android.os.Build
import android.util.Log
import java.net.Inet4Address
import java.net.Inet6Address
import java.net.InetAddress

// A robot announced on the phone's networks: NearbyRobot of robot_list.ts
data class Nearby(val id: String, val name: String, val address: String, val contract: Int)

// The robots announced (mDNS, _tassello._tcp), found by Android's own. changed
// is told all of them, each time that changes.
class Discovery(context: Context, private val changed: (List<Nearby>) -> Unit) {
  private val nsd = context.getSystemService(NsdManager::class.java)
  private var search: Search? = null

  @Synchronized
  fun start() {
    if (search == null) {
      search = Search().also { it.start() }
    }
  }

  @Synchronized
  fun stop() {
    search?.stop()
    search = null
  }

  // One at a time, from start to stop
  private inner class Search : NsdManager.DiscoveryListener {
    // By the service's name
    private val robots = linkedMapOf<String, Nearby>()
    // Android asks where they are one at a time
    private val toResolve = ArrayDeque<NsdServiceInfo>()
    private var resolving = false
    private var stopped = false

    fun start() {
      try {
        nsd.discoverServices(TYPE, NsdManager.PROTOCOL_DNS_SD, this)
      } catch (e: SecurityException) {
        Log.w(TAG, "Not allowed to look for robots", e)
      }
    }

    @Synchronized
    fun stop() {
      stopped = true
      toResolve.clear()
      try {
        nsd.stopServiceDiscovery(this)
      } catch (_: IllegalArgumentException) {
        // It had not started
      }
    }

    @Synchronized
    override fun onServiceFound(service: NsdServiceInfo) {
      toResolve.addLast(service)
      resolveNext()
    }

    @Synchronized
    override fun onServiceLost(service: NsdServiceInfo) {
      toResolve.removeAll { it.serviceName == service.serviceName }
      if (robots.remove(service.serviceName) != null) {
        tell()
      }
    }

    private fun resolveNext() {
      if (resolving || stopped) {
        return
      }
      val service = toResolve.removeFirstOrNull() ?: return
      resolving = true
      // Its replacement needs Android 14, and says the same
      @Suppress("DEPRECATION") nsd.resolveService(service, Resolved())
    }

    @Synchronized
    private fun resolved(service: NsdServiceInfo?) {
      resolving = false
      val robot = service?.let(::nearbyOf)
      if (robot != null && !stopped && robots.put(service.serviceName, robot) != robot) {
        tell()
      }
      resolveNext()
    }

    private fun tell() {
      if (!stopped) {
        changed(robots.values.toList())
      }
    }

    private inner class Resolved : NsdManager.ResolveListener {
      override fun onServiceResolved(service: NsdServiceInfo) = resolved(service)

      override fun onResolveFailed(service: NsdServiceInfo, error: Int) {
        Log.w(TAG, "${service.serviceName} is announced, but not where: $error")
        resolved(null)
      }
    }

    override fun onStartDiscoveryFailed(type: String, error: Int) {
      Log.w(TAG, "Robots cannot be looked for: $error")
    }

    override fun onStopDiscoveryFailed(type: String, error: Int) {}

    override fun onDiscoveryStarted(type: String) {}

    override fun onDiscoveryStopped(type: String) {}
  }

  private companion object {
    const val TAG = "tassello-discovery"
    const val TYPE = "_tassello._tcp"
  }
}

// null: not one of a robot's, by its TXT record (ANNOUNCED_KEYS of
// src/contract/mobile.ts), or of no address to reach
private fun nearbyOf(service: NsdServiceInfo): Nearby? {
  val text = { key: String -> service.attributes[key]?.let(::String).orEmpty() }
  val contract = text("v").toIntOrNull() ?: return null
  val id = text("id").takeIf { ROBOT_ID.matches(it) } ?: return null
  @Suppress("DEPRECATION")
  val hosts = if (Build.VERSION.SDK_INT >= 34) service.hostAddresses else listOfNotNull(service.host)
  val address = addressOf(hosts, service.port, text("tls") == "1") ?: return null
  return Nearby(id, service.serviceName, address, contract)
}

private val ROBOT_ID = Regex("[A-Za-z0-9_-]{22}")

// As a RobotLink's. Not an IPv6 one of a link: it needs the phone's interface.
fun addressOf(hosts: List<InetAddress>, port: Int, tls: Boolean): String? {
  val host =
      hosts.firstOrNull { it is Inet4Address }?.hostAddress
          ?: hosts.firstOrNull { it is Inet6Address && !it.isLinkLocalAddress }?.hostAddress?.let { "[${it.substringBefore('%')}]" }
          ?: return null
  return if (tls) "https://$host" + (if (port == 443) "" else ":$port") else "$host:$port"
}
