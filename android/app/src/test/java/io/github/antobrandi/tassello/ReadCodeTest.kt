package io.github.antobrandi.tassello

import com.google.zxing.BarcodeFormat
import com.google.zxing.RGBLuminanceSource
import com.google.zxing.qrcode.QRCodeWriter
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class ReadCodeTest {
  // As long as they get (MAX_LINK_BYTES), at a third of a camera's picture
  private val link = "tassello://robot?v=1&i=AAAAAAAAAAAAAAAAAAAAAA&n=Warehouse&a=" + "192.168.100.100:8080,".repeat(12) + "10.0.0.1:80"

  private fun picture(dark: Int, light: Int): RGBLuminanceSource {
    val code = QRCodeWriter().encode(link, BarcodeFormat.QR_CODE, 420, 420)
    val pixels = IntArray(1280 * 960) { light }
    for (y in 0 until code.height) {
      for (x in 0 until code.width) {
        if (code[x, y]) {
          pixels[(y + 200) * 1280 + x + 300] = dark
        }
      }
    }
    return RGBLuminanceSource(1280, 960, pixels)
  }

  @Test
  fun `a robot's code is read, dark on light or the other way round`() {
    assertEquals(link, readCode(picture(0x202020, 0xE0E0E0)))
    assertEquals(link, readCode(picture(0xE0E0E0, 0x202020)))
    assertNull(readCode(picture(0x808080, 0x808080)))
  }
}
