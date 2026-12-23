package io.github.antobrandi.tassello

import android.Manifest
import android.content.Intent
import android.os.Bundle
import android.util.Log
import android.util.Size
import android.view.Gravity
import android.view.View
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.widget.FrameLayout
import android.widget.TextView
import androidx.activity.result.contract.ActivityResultContracts.RequestPermission
import androidx.appcompat.app.AppCompatActivity
import androidx.camera.core.CameraSelector
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.ImageProxy
import androidx.camera.core.Preview
import androidx.camera.core.resolutionselector.ResolutionSelector
import androidx.camera.core.resolutionselector.ResolutionStrategy
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
import androidx.core.content.ContextCompat
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import com.google.zxing.BinaryBitmap
import com.google.zxing.DecodeHintType
import com.google.zxing.LuminanceSource
import com.google.zxing.PlanarYUVLuminanceSource
import com.google.zxing.ReaderException
import com.google.zxing.common.HybridBinarizer
import com.google.zxing.qrcode.QRCodeReader
import java.util.concurrent.Executors

// The camera, until it sees a robot's code: its text is the result (CODE)
class ScanActivity : AppCompatActivity() {
  private val worker = Executors.newSingleThreadExecutor()
  private lateinit var preview: PreviewView
  private lateinit var hint: TextView

  private val permission =
      registerForActivityResult(RequestPermission()) { granted -> if (granted) look() else hint.setText(R.string.scan_denied) }

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    preview = PreviewView(this)
    hint =
        TextView(this).apply {
          setText(R.string.scan_hint)
          textSize = 16f
          gravity = Gravity.CENTER
          setTextColor(getColor(android.R.color.white))
          setBackgroundColor(getColor(R.color.scan_shade))
          accessibilityLiveRegion = View.ACCESSIBILITY_LIVE_REGION_POLITE
        }
    val page = FrameLayout(this)
    page.addView(preview, FrameLayout.LayoutParams(MATCH_PARENT, MATCH_PARENT))
    page.addView(hint, FrameLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT, Gravity.BOTTOM))
    setContentView(page)
    val padding = (20 * resources.displayMetrics.density).toInt()
    // Above the phone's own buttons
    ViewCompat.setOnApplyWindowInsetsListener(hint) { view, insets ->
      val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
      view.setPadding(padding + bars.left, padding, padding + bars.right, padding + bars.bottom)
      insets
    }
    permission.launch(Manifest.permission.CAMERA)
  }

  override fun onDestroy() {
    worker.shutdown()
    super.onDestroy()
  }

  private fun look() {
    val provider = ProcessCameraProvider.getInstance(this)
    provider.addListener(
        {
          val shown = Preview.Builder().build().apply { surfaceProvider = preview.surfaceProvider }
          val read =
              ImageAnalysis.Builder()
                  .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST)
                  .setResolutionSelector(ResolutionSelector.Builder().setResolutionStrategy(DETAIL).build())
                  .build()
          read.setAnalyzer(worker) { image -> image.use(::codeOf)?.let { runOnUiThread { seen(it) } } }
          try {
            provider.get().bindToLifecycle(this, CameraSelector.DEFAULT_BACK_CAMERA, shown, read)
          } catch (e: Exception) {
            Log.w("tassello-scan", "The camera does not start", e)
            hint.setText(R.string.scan_no_camera)
          }
        },
        ContextCompat.getMainExecutor(this),
    )
  }

  private fun seen(code: String) {
    if (!code.startsWith(LINK)) {
      hint.setText(R.string.scan_not_robot)
    } else if (!isFinishing) {
      setResult(RESULT_OK, Intent().putExtra(CODE, code))
      finish()
    }
  }

  private fun codeOf(image: ImageProxy): String? {
    val plane = image.planes[0]
    // Its last row may be shorter
    val light = ByteArray(plane.rowStride * image.height)
    plane.buffer.get(light, 0, minOf(plane.buffer.remaining(), light.size))
    return readCode(PlanarYUVLuminanceSource(light, plane.rowStride, image.height, 0, 0, image.width, image.height, false))
  }

  companion object {
    const val CODE = "code"
    // RobotLink's, of src/contract/mobile.ts
    private const val LINK = "tassello://robot?"
    // The codes are dense, with several addresses: the usual 640 x 480 is little
    private val DETAIL = ResolutionStrategy(Size(1280, 960), ResolutionStrategy.FALLBACK_RULE_CLOSEST_HIGHER_THEN_LOWER)
  }
}

// null: no code there. The page's is dark on light; read the other way round too.
fun readCode(image: LuminanceSource): String? {
  for (source in listOf(image, image.invert())) {
    try {
      return QRCodeReader().decode(BinaryBitmap(HybridBinarizer(source)), mapOf(DecodeHintType.TRY_HARDER to true)).text
    } catch (_: ReaderException) {
      // Not this way
    }
  }
  return null
}
