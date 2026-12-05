package ru.streetraceing.galactrix

import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.util.Log
import android.webkit.WebView
import androidx.appcompat.app.AlertDialog

/** Foreground-only watchdog, independent of WebView JavaScript timers and storage. */
internal class StartupRecovery(private val activity: MainActivity) {
  private val handler = Handler(Looper.getMainLooper())
  private var webView: WebView? = null
  private var foreground = false
  private var epoch = 0
  private var reloaded = false
  private var deadline = 0L
  private var dialog: AlertDialog? = null

  fun attach(view: WebView) {
    stopMonitoring()
    webView = view
    reloaded = false
    if (foreground) monitor()
  }

  fun resume() {
    foreground = true
    monitor()
  }

  fun pause() {
    foreground = false
    stopMonitoring()
  }

  fun destroy() {
    pause()
    webView = null
  }

  private fun stopMonitoring() {
    epoch++
    handler.removeCallbacksAndMessages(null)
    dialog?.dismiss()
    dialog = null
  }

  private fun monitor(notifyResume: Boolean = true) {
    stopMonitoring()
    val view = webView ?: return
    if (!foreground || activity.isFinishing || activity.isDestroyed) return
    val ticket = epoch
    Log.d(TAG, "Monitoring foreground startup")
    deadline = SystemClock.elapsedRealtime() + STARTUP_LIMIT_MS
    // If even evaluateJavascript cannot answer, do not assume the chat is safe to reload.
    handler.postDelayed({
      if (isCurrent(ticket, view)) showRecovery(view, "WebView probe did not complete")
    }, STARTUP_LIMIT_MS + PROBE_GRACE_MS)
    probe(view, ticket, notifyResume)
  }

  private fun isCurrent(ticket: Int, view: WebView): Boolean =
    foreground && ticket == epoch && webView === view &&
      !activity.isFinishing && !activity.isDestroyed

  private fun probe(view: WebView, ticket: Int, notifyResume: Boolean) {
    if (!isCurrent(ticket, view)) return
    val resumeEvent = if (notifyResume) "window.dispatchEvent(new Event('galactrix:resume'));" else ""
    view.evaluateJavascript(
      "(function() { $resumeEvent return document.documentElement?.dataset.startupPhase || 'loading'; })()"
    ) { result ->
      if (!isCurrent(ticket, view)) return@evaluateJavascript
      when (result) {
        "\"ready\"" -> {
          Log.i(TAG, "WebView ready")
          reloaded = false
          stopMonitoring()
        }
        "\"error\"" -> stopMonitoring() // The existing application error screen owns retry.
        "\"timeout\"" -> {
          // Immediately recover the first timeout. A reload may briefly expose
          // the old document, so give the second navigation its own deadline.
          if (!reloaded || SystemClock.elapsedRealtime() >= deadline) {
            recoverStartup(view, "Startup IPC timed out")
          } else {
            handler.postDelayed({ probe(view, ticket, false) }, PROBE_INTERVAL_MS)
          }
        }
        "\"loading\"" -> {
          if (SystemClock.elapsedRealtime() >= deadline) {
            recoverStartup(view, "Startup did not finish in the foreground")
          } else {
            handler.postDelayed({ probe(view, ticket, false) }, PROBE_INTERVAL_MS)
          }
        }
        else -> {
          // Page navigation can briefly produce null. Wait for a definite phase.
          if (SystemClock.elapsedRealtime() >= deadline) {
            showRecovery(view, "Unknown WebView startup phase")
          } else {
            handler.postDelayed({ probe(view, ticket, false) }, PROBE_INTERVAL_MS)
          }
        }
      }
    }
  }

  private fun recoverStartup(view: WebView, reason: String) {
    if (reloaded) {
      showRecovery(view, reason)
      return
    }
    Log.w(TAG, "$reason; reloading startup WebView once")
    reload(view)
  }

  private fun reload(view: WebView) {
    reloaded = true
    stopMonitoring()
    view.reload()
    // Let navigation begin before reading a marker from the old document.
    val ticket = epoch
    handler.postDelayed({
      if (isCurrent(ticket, view)) monitor(notifyResume = false)
    }, PROBE_INTERVAL_MS)
  }

  private fun showRecovery(view: WebView, reason: String) {
    Log.w(TAG, reason)
    stopMonitoring()
    if (!foreground || activity.isFinishing || activity.isDestroyed) return
    dialog = AlertDialog.Builder(activity)
      .setTitle(R.string.startup_recovery_title)
      .setMessage(R.string.startup_recovery_message)
      .setPositiveButton(R.string.startup_recovery_reload) { _, _ ->
        if (foreground && webView === view && !activity.isFinishing && !activity.isDestroyed) {
          reload(view)
        }
      }
      .setNegativeButton(android.R.string.cancel, null)
      .show()
  }

  private companion object {
    const val TAG = "GalactrixStartup"
    // Two 15-second frontend attempts, plus time to commit the first frame.
    const val STARTUP_LIMIT_MS = 35_000L
    const val PROBE_GRACE_MS = 3_000L
    const val PROBE_INTERVAL_MS = 1_000L
  }
}
