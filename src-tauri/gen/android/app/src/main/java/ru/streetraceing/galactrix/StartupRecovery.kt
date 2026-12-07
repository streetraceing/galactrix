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
  private var runtimeWakeLogged = false
  private val wakePulse = StartupWakePulse(
    now = SystemClock::elapsedRealtime,
    wake = {
      if (activity.wakeStartupRuntime() && !runtimeWakeLogged) {
        runtimeWakeLogged = true
        Log.i(TAG, "Native Tao event loop wake available")
      }
    },
    schedule = { delay, task -> handler.postDelayed({ task() }, delay) },
  )

  fun attach(view: WebView) {
    stopMonitoring()
    webView = view
    Log.d(TAG, "WebView attached")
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
    val view = webView
    if (!foreground || activity.isFinishing || activity.isDestroyed) return
    val ticket = epoch
    runtimeWakeLogged = false
    Log.d(TAG, "Monitoring foreground startup; WebView attached=${view != null}")
    deadline = SystemClock.elapsedRealtime() + STARTUP_LIMIT_MS
    // Run independently of the JS probe. In particular, a lost native event
    // can prevent the WebView from being attached or an IPC reply from arriving.
    wakePulse.start(deadline) { isCurrent(ticket, view) }
    handler.postDelayed({
      if (isCurrent(ticket, view)) {
        val reason = if (view == null) "WebView was not attached" else "WebView probe did not complete"
        showRecovery(view, reason)
      }
    }, STARTUP_LIMIT_MS + PROBE_GRACE_MS)
    if (view != null) {
      if (notifyResume) probe(view, ticket, true)
      else handler.postDelayed({ probe(view, ticket, false) }, PROBE_INTERVAL_MS)
    }
  }

  private fun isCurrent(ticket: Int, view: WebView?): Boolean =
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
          // A ready page can resume before the Android lifecycle queue has
          // settled. Give pending replies a short wake window without reloading.
          val readyTicket = epoch
          wakePulse.start(SystemClock.elapsedRealtime() + READY_WAKE_MS) {
            isCurrent(readyTicket, view)
          }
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
    // Re-wake the event loop immediately; delay only the old-document probe.
    monitor(notifyResume = false)
  }

  private fun showRecovery(view: WebView?, reason: String) {
    Log.w(TAG, "$reason; native wake available=$runtimeWakeLogged")
    stopMonitoring()
    if (!foreground || activity.isFinishing || activity.isDestroyed) return
    val builder = AlertDialog.Builder(activity)
      .setTitle(R.string.startup_recovery_title)
    if (view == null) {
      builder.setMessage(R.string.startup_recovery_no_webview)
        .setPositiveButton(R.string.startup_recovery_close) { _, _ ->
          if (foreground && webView == null && !activity.isFinishing && !activity.isDestroyed) {
            activity.finishAndRemoveTask()
          }
        }
    } else {
      builder.setMessage(R.string.startup_recovery_message)
        .setPositiveButton(R.string.startup_recovery_reload) { _, _ ->
          if (foreground && webView === view && !activity.isFinishing && !activity.isDestroyed) {
            reload(view)
          }
        }
    }
    dialog = builder.setNegativeButton(android.R.string.cancel, null).show()
  }

  private companion object {
    const val TAG = "GalactrixStartup"
    // Two 15-second frontend attempts, plus time to commit the first frame.
    const val STARTUP_LIMIT_MS = 35_000L
    const val PROBE_GRACE_MS = 3_000L
    const val PROBE_INTERVAL_MS = 1_000L
    const val READY_WAKE_MS = 1_000L
  }
}
