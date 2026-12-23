package io.github.antobrandi.tassello

import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.util.Log
import java.io.IOException
import java.net.InetAddress
import java.net.InetSocketAddress
import java.net.Socket
import java.net.SocketAddress
import javax.net.SocketFactory

// Connects through the network the robot is on. A robot's own hotspot leads
// nowhere else: Android then sends everything through the mobile network, from
// where the robot is not reached.
class RobotSockets(context: Context) : SocketFactory() {
  private val connectivity = context.getSystemService(ConnectivityManager::class.java)

  override fun createSocket(): Socket =
      object : Socket() {
        override fun connect(endpoint: SocketAddress, timeout: Int) {
          val network = (endpoint as? InetSocketAddress)?.address?.let(::networkOf)
          try {
            network?.bindSocket(this)
          } catch (e: IOException) {
            // Not for the app to choose, with some VPNs: as Android would
            Log.w("tassello-sockets", "Not through $network: ${e.message}")
          }
          super.connect(endpoint, timeout)
        }
      }

  // The one the address is a neighbour on; null: the one Android uses
  private fun networkOf(address: InetAddress): Network? {
    // Its replacement is a callback to keep for as long as the app runs
    @Suppress("DEPRECATION") val networks = connectivity.allNetworks
    val leading = networks.filter { !isMobile(it) && isNeighbour(it, address) }
    return if (connectivity.activeNetwork in leading) null else leading.firstOrNull()
  }

  // No robot is a phone's neighbour there, whatever its addresses look like
  private fun isMobile(network: Network): Boolean =
      connectivity.getNetworkCapabilities(network)?.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR) ?: true

  private fun isNeighbour(network: Network, address: InetAddress): Boolean =
      connectivity.getLinkProperties(network)?.routes.orEmpty().any { !it.isDefaultRoute && !it.hasGateway() && it.matches(address) }

  override fun createSocket(host: String, port: Int): Socket = unused()

  override fun createSocket(host: String, port: Int, localHost: InetAddress, localPort: Int): Socket = unused()

  override fun createSocket(host: InetAddress, port: Int): Socket = unused()

  override fun createSocket(address: InetAddress, port: Int, localAddress: InetAddress, localPort: Int): Socket = unused()

  private fun unused(): Nothing = throw IOException("OkHttp makes its sockets first, and connects them then")
}
