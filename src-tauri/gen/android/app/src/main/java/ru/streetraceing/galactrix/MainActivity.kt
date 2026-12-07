package ru.streetraceing.galactrix

import android.content.Context
import android.os.Bundle
import android.util.Log
import android.view.View
import android.view.WindowManager
import android.webkit.WebView
import androidx.activity.enableEdgeToEdge
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import io.crates.keyring.Keyring

class MainActivity : TauriActivity() {
  private val startupRecovery = StartupRecovery(this)

  private external fun initializeRustlsPlatformVerifier(context: Context)
  private external fun wakeStartupEventLoop(): Boolean

  internal fun wakeStartupRuntime(): Boolean = wakeStartupEventLoop()

  override fun onCreate(savedInstanceState: Bundle?) {
    System.loadLibrary("galactrix_lib")
    runCatching { initializeRustlsPlatformVerifier(applicationContext) }
      .onFailure { error -> Log.e(TAG, "Failed to initialize Android TLS verifier", error) }
    runCatching { Keyring.initializeNdkContext(applicationContext) }
      .onFailure { error -> Log.e(TAG, "Failed to initialize Android secure storage", error) }
    enableEdgeToEdge()
    super.onCreate(savedInstanceState)

    // The software keyboard must overlay the content instead of resizing or
    // panning it: input visibility is handled inside the webview itself, and
    // any window-level movement reads as the whole interface jumping. Set
    // programmatically so no manifest merge can silently revert it.
    window.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_NOTHING)

    val contentView = findViewById<View>(android.R.id.content)
    // The keyboard overlays the content instead of squeezing it: adjustPan
    // pans the window so the focused input stays visible.
    ViewCompat.setOnApplyWindowInsetsListener(contentView) { view, windowInsets ->
      val systemArea = windowInsets.getInsets(
        WindowInsetsCompat.Type.systemBars() or
          WindowInsetsCompat.Type.displayCutout(),
      )
      view.setPadding(
        systemArea.left,
        systemArea.top,
        systemArea.right,
        systemArea.bottom,
      )
      windowInsets
    }
    ViewCompat.requestApplyInsets(contentView)
  }

  override fun onWebViewCreate(webView: WebView) {
    super.onWebViewCreate(webView)
    startupRecovery.attach(webView)
  }

  override fun onResume() {
    super.onResume()
    startupRecovery.resume()
  }

  override fun onPause() {
    startupRecovery.pause()
    super.onPause()
  }

  override fun onDestroy() {
    startupRecovery.destroy()
    super.onDestroy()
  }

  private companion object {
    const val TAG = "Galactrix"
  }
}
