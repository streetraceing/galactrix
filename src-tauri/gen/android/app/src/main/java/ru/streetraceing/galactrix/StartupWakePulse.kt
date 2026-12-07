package ru.streetraceing.galactrix

/** Retry a lost native looper wake without queuing work or waiting for IPC. */
internal class StartupWakePulse(
  private val now: () -> Long,
  private val wake: () -> Unit,
  private val schedule: (Long, () -> Unit) -> Unit,
) {
  fun start(deadline: Long, isCurrent: () -> Boolean) {
    fun pulse() {
      if (!isCurrent() || now() >= deadline) return
      wake()
      if (deadline - now() > INTERVAL_MS) schedule(INTERVAL_MS, ::pulse)
    }
    pulse()
  }

  private companion object {
    const val INTERVAL_MS = 250L
  }
}
