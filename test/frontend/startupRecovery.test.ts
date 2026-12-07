import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  loadStartupData,
  retryStartupData,
  StartupTimeoutError,
} from '../../src/lib/startup.ts';
const read = (path: string) =>
  readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
const deferred = <T>() => {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
};

test('startup preserves jobs-before-snapshot ordering', async () => {
  const order: string[] = [];
  const result = await loadStartupData(
    async () => {
      order.push('jobs');
      return [1];
    },
    async () => {
      order.push('snapshot');
      return { ready: true };
    },
  );
  assert.deepEqual(order, ['jobs', 'snapshot']);
  assert.deepEqual(result, { jobs: [1], snapshot: { ready: true } });
});
test('hung job IPC reaches a recoverable deadline and cannot start a late snapshot', async () => {
  const jobs = deferred<number[]>();
  let snapshots = 0;
  await assert.rejects(
    loadStartupData(
      () => jobs.promise,
      async () => {
        snapshots++;
        return 1;
      },
      10,
    ),
    StartupTimeoutError,
  );
  jobs.resolve([]);
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(snapshots, 0);
});
test('hung snapshot IPC times out and a fresh attempt succeeds independently', async () => {
  const snapshot = deferred<string>();
  await assert.rejects(
    loadStartupData(
      async () => [],
      () => snapshot.promise,
      10,
    ),
    StartupTimeoutError,
  );
  assert.equal(
    (
      await loadStartupData(
        async () => [],
        async () => 'fresh',
        100,
      )
    ).snapshot,
    'fresh',
  );
  snapshot.resolve('stale');
});
test('startup propagates read failures instead of masking them as timeouts', async () => {
  const error = new Error('database unavailable');
  await assert.rejects(
    loadStartupData(
      async () => {
        throw error;
      },
      async () => 'unused',
      100,
    ),
    (candidate) => candidate === error,
  );
});
test('startup clears its deadline after successful and failed reads', async () => {
  const original = globalThis.clearTimeout;
  let cleared = 0;
  globalThis.clearTimeout = ((...args: Parameters<typeof clearTimeout>) => {
    cleared++;
    return original(...args);
  }) as typeof clearTimeout;
  try {
    await loadStartupData(
      async () => [],
      async () => 1,
    );
    await assert.rejects(
      loadStartupData(
        async () => [],
        async () => {
          throw new Error('read');
        },
      ),
    );
    assert.equal(cleared, 2);
  } finally {
    globalThis.clearTimeout = original;
  }
});
test('boot accepts only its latest attempt, invalidates on unmount and uses existing retry UI', () => {
  const controller = read('src/app/useAppController.ts');
  const boot = controller.slice(
    controller.indexOf('  const boot ='),
    controller.indexOf('    if (loading || activeTab'),
  );
  assert.match(
    boot,
    /await retryStartupData\(\s*\(\) =>\s*loadStartupData\(\s*listGenerationJobs,\s*loadSnapshot,\s*STARTUP_ATTEMPT_MS,\s*\{/,
  );
  assert.match(boot, /if \(request !== bootRequestRef.current\) return;/);
  assert.ok(
    boot.indexOf('if (request !== bootRequestRef.current) return;') <
      boot.indexOf('setSnapshot(data)'),
  );
  assert.match(controller, /bootRequestRef.current \+= 1/);
  assert.match(boot, /bootAbortRef.current\?\.abort\(\)/);
  assert.match(boot, /signal: abort.signal/);
  assert.doesNotMatch(controller, /addEventListener\('focus', resume\)/);
  assert.match(
    controller,
    /if \(loading \|\| fatalError\) return;\s*saveChatNavigationState/,
  );
  assert.match(controller, /provider === originalProviders.get\(provider.id\)/);
  assert.match(read('src/App.tsx'), /<AppError/);
});
test('snapshot and native setup never synchronously access secure storage', () => {
  const rust = read('src-tauri/src/lib.rs');
  const snapshot = rust.slice(
    rust.indexOf('async fn get_app_snapshot'),
    rust.indexOf('async fn refresh_provider_secret_presence'),
  );
  assert.match(snapshot, /spawn_blocking/);
  assert.doesNotMatch(snapshot, /secure_storage::/);
  const setup = rust.slice(
    rust.indexOf('.setup('),
    rust.indexOf('.invoke_handler('),
  );
  assert.doesNotMatch(setup, /secure_storage::initialize/);
  const reconcile = rust.slice(
    rust.indexOf('async fn refresh_provider_secret_presence'),
    rust.indexOf('fn get_usage_history'),
  );
  assert.match(reconcile, /spawn_blocking/);
  assert.match(reconcile, /compare_exchange/);
  assert.match(
    reconcile,
    /let ids = \{[\s\S]*?db::unknown_provider_secret_ids\(&database\)\?\s*\};/,
  );
  assert.match(reconcile, /has_secret IS NULL/);
});
test('advanced provider fields reuse project selectors, switches and surfaces without custom menus', () => {
  const source = read(
    'src/features/telescope/components/ProviderAdvancedSettings.tsx',
  );
  assert.match(source, /<Select/);
  assert.match(source, /<Select.Popover>/);
  assert.match(source, /<ListBox.Item/);
  assert.match(source, /<SettingSwitchRow/);
  assert.match(source, /<AppPanel/);
  assert.match(source, /<SectionHeader/);
  assert.doesNotMatch(
    source,
    /<select|type="checkbox"|<details|const controlClass/,
  );
  assert.match(source, /min-w-0 max-w-full/);
  const editor = read(
    'src/features/telescope/components/ProviderEditorModal.tsx',
  );
  const details = editor.slice(
    editor.indexOf('<details'),
    editor.indexOf('</details>'),
  );
  assert.match(details, /<GenerationSettings/);
  assert.match(details, /<ProviderAdvancedSettings/);
});

test('startup retries a failed read once and stops retrying obsolete requests', async () => {
  let attempts = 0;
  assert.equal(
    await retryStartupData(
      async () => {
        if (++attempts === 1) throw new StartupTimeoutError();
        return 'ready';
      },
      () => true,
    ),
    'ready',
  );
  assert.equal(attempts, 2);
  await assert.rejects(
    retryStartupData(
      async () => {
        attempts++;
        throw new StartupTimeoutError();
      },
      () => false,
    ),
    StartupTimeoutError,
  );
  assert.equal(attempts, 3);
});

test('foreground wake expires a suspended read without waiting for its frozen timer', async () => {
  const wakeTarget = new EventTarget();
  const jobs = deferred<number[]>();
  let now = 100;
  let snapshots = 0;
  const pending = loadStartupData(
    () => jobs.promise,
    async () => ++snapshots,
    10_000,
    { now: () => now, wakeTarget },
  );
  now += 60 * 60 * 1000;
  wakeTarget.dispatchEvent(new Event('galactrix:resume'));
  await assert.rejects(pending, StartupTimeoutError);
  jobs.resolve([]);
  await Promise.resolve();
  assert.equal(snapshots, 0);
});

test('resume signals within the deadline do not restart healthy startup work', async () => {
  const wakeTarget = new EventTarget();
  let now = 0;
  let reads = 0;
  const jobs = deferred<number[]>();
  const pending = loadStartupData(
    () => {
      reads++;
      return jobs.promise;
    },
    async () => 'ready',
    10_000,
    { now: () => now, wakeTarget },
  );
  now = 500;
  for (const event of [
    'focus',
    'pageshow',
    'visibilitychange',
    'galactrix:resume',
  ])
    wakeTarget.dispatchEvent(new Event(event));
  jobs.resolve([1]);
  assert.deepEqual(await pending, { jobs: [1], snapshot: 'ready' });
  assert.equal(reads, 1);
});

test('aborting a superseded startup prevents a late second IPC and another retry', async () => {
  const abort = new AbortController();
  const jobs = deferred<number[]>();
  let reads = 0;
  let snapshots = 0;
  const pending = retryStartupData(
    () => {
      reads++;
      return loadStartupData(
        () => jobs.promise,
        async () => ++snapshots,
        10_000,
        { signal: abort.signal },
      );
    },
    () => !abort.signal.aborted,
  );
  abort.abort();
  await assert.rejects(pending, { name: 'AbortError' });
  jobs.resolve([]);
  await Promise.resolve();
  assert.equal(reads, 1);
  assert.equal(snapshots, 0);
});

test('a suspended read retries once with a fresh deadline despite repeated foreground events', async () => {
  const wakeTarget = new EventTarget();
  let now = 0;
  let reads = 0;
  const first = deferred<number[]>();
  const second = deferred<number[]>();
  const started = deferred<void>();
  const pending = retryStartupData(
    () =>
      loadStartupData(
        () => {
          if (++reads === 1) return first.promise;
          started.resolve();
          return second.promise;
        },
        async () => 'fresh',
        10_000,
        { now: () => now, wakeTarget },
      ),
    () => true,
  );
  now = 3_600_000;
  wakeTarget.dispatchEvent(new Event('focus'));
  await started.promise;
  wakeTarget.dispatchEvent(new Event('pageshow'));
  wakeTarget.dispatchEvent(new Event('galactrix:resume'));
  first.resolve([1]);
  second.resolve([2]);
  assert.deepEqual(await pending, { jobs: [2], snapshot: 'fresh' });
  assert.equal(reads, 2);
});

test('Android recovery is foreground-only, bounded and never auto-reloads a ready page', () => {
  const root =
    'src-tauri/gen/android/app/src/main/java/ru/streetraceing/galactrix/';
  const activity = read(`${root}MainActivity.kt`);
  const recovery = read(`${root}StartupRecovery.kt`);
  assert.match(
    activity,
    /override fun onWebViewCreate\(webView: WebView\)[\s\S]*?super.onWebViewCreate\(webView\)[\s\S]*?startupRecovery.attach\(webView\)/,
  );
  assert.match(
    activity,
    /override fun onResume\(\)[\s\S]*?super.onResume\(\)[\s\S]*?startupRecovery.resume\(\)/,
  );
  assert.match(
    activity,
    /override fun onPause\(\)[\s\S]*?startupRecovery.pause\(\)/,
  );
  assert.match(
    activity,
    /override fun onDestroy\(\)[\s\S]*?startupRecovery.destroy\(\)/,
  );
  assert.match(recovery, /Handler\(Looper.getMainLooper\(\)\)/);
  assert.match(recovery, /SystemClock.elapsedRealtime\(\)/);
  assert.match(recovery, /foreground && ticket == epoch && webView === view/);
  assert.match(recovery, /handler.removeCallbacksAndMessages\(null\)/);
  assert.match(
    recovery,
    /if \(reloaded\) \{\s*showRecovery\(view, reason\)\s*return/,
  );
  assert.match(
    recovery,
    /"\\"ready\\"" -> \{[\s\S]*?reloaded = false\s*stopMonitoring\(\)/,
  );
  assert.match(recovery, /WebView probe did not complete/);
  assert.doesNotMatch(
    recovery,
    /killProcess|clearCache|clearHistory|clearAllBrowsingData|sessionStorage/,
  );
  assert.match(
    read('src/App.tsx'),
    /useLayoutEffect\(\(\) => \{\s*document\.documentElement\.dataset\.startupPhase = controller\.startupPhase;\s*\}, \[controller\.startupPhase\]\)/,
  );
  assert.match(
    read('src/components/layout/AppErrorBoundary.tsx'),
    /componentDidCatch\(\) \{\s*document.documentElement.dataset.startupPhase = 'error'/,
  );
});

test('boot skips StrictMode duplicate and native snapshot uses independent reader', () => {
  const controller = read('src/app/useAppController.ts');
  assert.match(
    controller,
    /queueMicrotask\(\(\) => \{\s*if \(!disposed\) void boot\(\)/,
  );
  const startup = read('src/lib/startup.ts');
  assert.match(
    startup,
    /'visibilitychange',\s*'pageshow',\s*'focus',\s*'galactrix:resume'/,
  );
  assert.match(startup, /removeEventListener\(event, onWake, true\)/);
  const rust = read('src-tauri/src/lib.rs');
  const snapshot = rust.slice(
    rust.indexOf('async fn get_app_snapshot'),
    rust.indexOf('async fn refresh_provider_secret_presence'),
  );
  assert.match(snapshot, /SQLITE_OPEN_READ_ONLY/);
  assert.match(snapshot, /unchecked_transaction\(\)/);
  assert.doesNotMatch(snapshot, /state\.database\.lock\(/);
});

test('startup phase follows the controller state and is published only by the view', () => {
  const controller = read('src/app/useAppController.ts');
  assert.doesNotMatch(controller, /document\.documentElement/);
  assert.match(controller, /setLoading\(true\);\s*setStartupFailure\(null\)/);
  assert.match(
    controller,
    /if \(request !== bootRequestRef.current\) return;\s*setStartupFailure\(\{\s*phase: error instanceof StartupTimeoutError \? 'timeout' : 'error'/,
  );
  assert.match(
    controller,
    /startupPhase: loading \? 'loading' : \(startupFailure\?\.phase \?\? 'ready'\)/,
  );
});

test('Android wakes the native Tao event loop independently of startup IPC and WebView attachment', () => {
  const root =
    'src-tauri/gen/android/app/src/main/java/ru/streetraceing/galactrix/';
  const recovery = read(`${root}StartupRecovery.kt`);
  const activity = read(`${root}MainActivity.kt`);
  const native = read('src-tauri/src/android_startup.rs');
  const entry = read('src-tauri/src/lib.rs');
  const monitor = recovery.slice(
    recovery.indexOf('private fun monitor('),
    recovery.indexOf('private fun isCurrent('),
  );
  assert.match(native, /OnceLock<ForeignLooper>/);
  assert.match(native, /ForeignLooper::for_thread\(\)/);
  assert.match(native, /EVENT_LOOP\.get\(\)[\s\S]*?looper\.wake\(\)/);
  assert.match(
    native,
    /Java_ru_streetraceing_galactrix_MainActivity_wakeStartupEventLoop/,
  );
  assert.match(
    activity,
    /private external fun wakeStartupEventLoop\(\): Boolean/,
  );
  assert.match(
    entry,
    /\.build\(tauri::generate_context!\(\)\)[\s\S]*?android_startup::capture_event_loop\(\);\s*app\.run\(/,
  );
  assert.match(recovery, /activity\.wakeStartupRuntime\(\)/);
  assert.match(
    monitor,
    /wakePulse\.start\(deadline\)\s*\{\s*isCurrent\(ticket, view\)\s*\}/,
  );
  assert.doesNotMatch(monitor, /webView\s*\?:\s*return/);
  assert.ok(monitor.indexOf('wakePulse.start') < monitor.indexOf('probe(view'));
  assert.match(monitor, /showRecovery\(view, reason\)/);
  assert.match(recovery, /if \(view == null\)[\s\S]*?finishAndRemoveTask\(\)/);
  const pulse = read(`${root}StartupWakePulse.kt`);
  assert.match(pulse, /if \(!isCurrent\(\) \|\| now\(\) >= deadline\) return/);
  assert.match(pulse, /wake\(\)[\s\S]*?schedule\(INTERVAL_MS, ::pulse\)/);
  assert.match(
    read('src-tauri/Cargo.toml'),
    /ndk = \{ version = "0\.9", default-features = false \}/,
  );
  assert.match(
    read('src-tauri/Cargo.lock'),
    /name = "ndk"\s*version = "0\.9\.0"/,
  );
});
