package ru.streetraceing.galactrix

import org.junit.Test

class StartupWakePulseTest {
  private class Clock {
    var now = 0L
    private val scheduled = mutableListOf<Pair<Long, () -> Unit>>()

    fun schedule(delay: Long, task: () -> Unit) {
      scheduled.add((now + delay) to task)
      scheduled.sortBy { it.first }
    }

    fun advanceTo(time: Long) {
      while (scheduled.isNotEmpty() && scheduled.first().first <= time) {
        val (due, task) = scheduled.removeAt(0)
        now = due
        task()
      }
      now = time
    }

    fun resumeAt(time: Long) {
      // Android may suspend Handler callbacks while the elapsed clock advances.
      now = time
      val pending = scheduled.toList()
      scheduled.clear()
      pending.forEach { (_, task) -> task() }
    }
  }

  @Test
  fun lostNativeWakeDoesNotRequireAnotherIpcRequest() {
    val clock = Clock()
    var wakes = 0
    var responseDelivered = false
    val pulse = StartupWakePulse({ clock.now }, {
      // First wake collides with a lifecycle event; the next drains the queue.
      if (++wakes == 2) responseDelivered = true
    }, clock::schedule)
    pulse.start(35_000) { !responseDelivered }
    check(wakes == 1 && !responseDelivered)
    clock.advanceTo(250)
    check(responseDelivered && wakes == 2)
    clock.advanceTo(35_000)
    check(wakes == 2)
  }

  @Test
  fun staleForegroundEpochCannotWakeNewActivity() {
    val clock = Clock()
    var epoch = 1
    var wakes = 0
    val pulse = StartupWakePulse({ clock.now }, { wakes++ }, clock::schedule)
    pulse.start(35_000) { epoch == 1 }
    epoch = 2
    pulse.start(1_000) { epoch == 2 }
    clock.advanceTo(1_000)
    check(wakes == 5)
    clock.advanceTo(35_000)
    check(wakes == 5)
  }

  @Test
  fun expiredPulseDoesNotRunAfterHourOfSleep() {
    val clock = Clock()
    var wakes = 0
    val pulse = StartupWakePulse({ clock.now }, { wakes++ }, clock::schedule)
    pulse.start(35_000) { true }
    clock.resumeAt(3_600_000)
    check(wakes == 1)
    pulse.start(clock.now + 1_000) { true }
    clock.advanceTo(clock.now + 1_000)
    check(wakes == 5)
  }

  @Test
  fun noJavascriptReplyStillHasABoundedWakeWindow() {
    val clock = Clock()
    var wakes = 0
    val pulse = StartupWakePulse({ clock.now }, { wakes++ }, clock::schedule)
    pulse.start(35_000) { true }
    clock.advanceTo(35_000)
    check(wakes == 140)
    clock.advanceTo(3_600_000)
    check(wakes == 140)
  }
}
