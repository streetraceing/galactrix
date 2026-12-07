use ndk::looper::ForeignLooper;
use std::sync::OnceLock;

// Tao 0.35 can lose a wake when another Android looper event is ready at the
// same time (tao#1271, tao#1304). Keep a ref-counted handle to the actual Rust
// event loop, not Android's Java UI looper. Remove this compatibility shim
// after upgrading to a Tao version containing both upstream fixes.
static EVENT_LOOP: OnceLock<ForeignLooper> = OnceLock::new();

pub(crate) fn capture_event_loop() {
    // Builder::build has constructed the Tao loop on this thread; App::run
    // has not yet entered the main polling loop.
    if let Some(looper) = ForeignLooper::for_thread() {
        let _ = EVENT_LOOP.set(looper);
    }
}

#[export_name = "Java_ru_streetraceing_galactrix_MainActivity_wakeStartupEventLoop"]
pub extern "system" fn wake_startup_event_loop<'local>(
    _env: jni::EnvUnowned<'local>,
    _activity: jni::objects::JObject<'local>,
) -> jni::sys::jboolean {
    // This is a thread-safe wake only. Do not send another IPC, call into the
    // WebView, lock AppState or enqueue a task on the potentially stalled loop.
    if let Some(looper) = EVENT_LOOP.get() {
        looper.wake();
        jni::sys::JNI_TRUE
    } else {
        jni::sys::JNI_FALSE
    }
}
