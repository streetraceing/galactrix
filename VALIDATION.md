# Validation: generation failure presentation

Application remains version 1.10.4. All original input files retained; version fields, lockfiles, dependency manifests and .packagerc preserved byte-for-byte.

## Passed

- New generationFailures.test.ts: 12 tests covering status/code classification, unknown errors, credential redaction, minimal JSON diagnostics, bounded text, safe target selection, error/persistence-marker identity, controller scoping/cancellation, backend retry contract and mobile/shared-component source guards.
- Targeted error/streaming/chat-experience tests: 24/24 passed.
- Combined error/startup/provider-reliability/streaming regressions: 31/31 passed.
- Full npm test: 279 discovered, 276 passed, 3 dependency-load failures. The three files cannot load absent project dependencies: appArchitecture.test.ts (i18next), designSystemRefactor.test.ts (clsx), recoveryUi.test.ts (@heroui/react). No tests removed or skipped.
- Isolated strict TypeScript check for the pure generation-failure module and its types passed. This is NOT a full application typecheck.
- esbuild parsed/bundled edited controller/router/chat screen/notice/IPC adapter with external imports. Syntax validation only, not a dependency-backed UI build.
- npm run i18n:check: 2 locales / 8 namespaces consistent. npm run version:check: 1.10.4 synchronized across npm, Cargo and Tauri.
- Edited frontend files formatted with local Prettier.
- Python SQLite smoke executed the exact retry SELECT from db.rs: chat isolation and latest-row ordering for equal timestamps, no writes. This does not execute Rust validation code.
- ZIP integrity, per-file hashes/sizes/modes, canonical rootHash, CRCs, retention of every input file and unchanged version/package configuration independently verified during packaging.

## Blocked / not verified

- Full npm run typecheck: TS2688, missing Node type definitions.
- npm run lint: eslint not installed.
- cargo fmt --check, cargo test, cargo clippy --all-targets -- -D warnings: cargo not installed. New Rust DB test was added, NOT executed; successful native compilation is NOT claimed.
- HeroUI documentation CLI unavailable; official Alert documentation and existing shared components used.
- No Android device, native build, rendered layout/keyboard QA or live provider outage tests. Source assertions are not a substitute for rendering or Rust compilation.
- No npm install, curl or wget, package hooks, dependency changes, version mutation or automatic external diagnostic upload was performed.
- Official package CLI check/apply --dry-run unavailable; custom archive verification is not its replacement.

## Maintainer smoke test

With dependencies and Rust installed run cargo fmt, npm run test:rust, npm run typecheck, npm run lint and npm test. On Android and desktop test invalid keys/401, 429 rate limit versus exhausted quota, network offline/timeout, 400 unsupported parameters and empty responses. Confirm the notice remains after switching chats/screens, appears only in its own chat, can be dismissed, and does not appear for cancellation. Retry a failed initial send several times and confirm exactly one user row; test regenerate/continue and custom instructions; change/archive/delete the target while an error is visible; confirm safe rejection of stale targets. Check 360px, large fonts, keyboard overlay, long technical text and horizontal modal actions. Inspect copied diagnostics before sharing; arbitrary provider prose can still contain sensitive context despite common credential redaction.

## Follow-up: budget boundaries and focused refactoring (v1.10.5 baseline)

- Fixed the date-dependent budget fixture using 2026-12-03 UTC. Added previous/next-month exclusion, equivalent budget rules with different limits, and first/last-day calendar cases including leap February.
- The 47 targeted frontend tests passed using Node's type stripping and a local extension-resolution hook (no test code was skipped in this subset).
- Full frontend run with the same workaround: 292 discovered, 289 passed, 3 test-file load failures (`appArchitecture`, `designSystemRefactor`, `recoveryUi`). The regular `npm test` command cannot load the missing `tsx` dependency in this environment.
- Strict TypeScript check of the five changed pure chat-domain modules passed; all 12 changed TS/TSX files transpiled without diagnostics. Full typecheck and lint remain blocked by missing project dependencies.
- The translation check passed for 2 locales / 8 namespaces. Version check passed: 1.10.5 remains synchronized across npm, Cargo and Tauri.
- Executed the actual new budget SELECT statements against SQLite with the test fixture: 790 tokens / 4 requests for the day, 5880 tokens / 3 requests for the provider month. Both query plans use the new range indexes. Independently cross-checked a Python port of the calendar algorithm on 4824 first/last days of months from 1900 through 2100. Neither check is a Rust test run.
- Synthetic microbenchmarks (Node 22.16, median of 9 runs after 3 warm-ups): collections for 10000 chats, 500 characters and 500 providers, 60.62 ms to 1.69 ms; stats for 100000 messages, 57.58 ms to 27.39 ms; search within 200 chats among 100000 messages, 19.05 ms to 4.14 ms. Results matched the input implementation on these valid fixtures. These timings are not device or end-to-end rendering measurements.
- Cargo, rustfmt, Clippy, the full dependency-backed frontend checks, HeroUI documentation CLI and native/device QA were unavailable. The new Rust tests are not claimed to pass until run on the maintainer's machine. No HeroUI component contract was changed. The generated HeroUI documentation index is byte-for-byte unchanged.
- Packaging follows the input manifest and the previous verified shift format. The documentation site and official package CLI were unavailable; the archive is checked independently, not applied through the CLI.

## Follow-up: Android cold-start recovery (v1.10.8 baseline)

- Startup reads retain their 15-second attempt deadline and jobs-before-snapshot ordering. Foreground events expire a suspended attempt rather than starting competing boot sequences. Superseded attempts are aborted locally; native IPC already in flight is not cancelled.
- The Android activity monitors only foreground WebView startup. A confirmed incomplete startup can trigger one automatic WebView reload; an unanswered probe or repeated failure offers a native recovery dialog instead of resetting a possibly healthy chat. Polling stops on ready/error, pause or destruction. No database or WebView storage is cleared.
- Targeted startup tests cover an hour of suspension, duplicate wake events, aborted attempts and late replies. The expanded frontend suite uses Node type stripping and a local extension-resolution hook because project dependencies are absent. Full frontend typecheck/lint and Android APK/runtime verification are still blocked in this environment.
- On a release APK, open a chat with a draft, lock the device for at least one hour, unlock and return directly to Galactrix. Repeat with the app backgrounded and with a genuine cold start after OS process death. Verify successful startup, no repeated reloads, preserved saved chats, and no restart of a healthy chat. If the startup still stalls, capture `adb logcat -d -s GalactrixStartup` before closing the app. A fully blocked Android UI thread or killed renderer cannot be verified or ruled out here.

## Follow-up: provider icons, response cleanup, combined styles and UX (v1.10.9 baseline)

- Provider favicon discovery uses a best-effort HTTPS request to the website domain's conventional favicon.ico path, same-site redirects only, bounded response size and local cache; no connection credentials are sent. Domain extraction covers common country-code and hosted suffixes, not the entire public suffix list. Unavailable or unsupported icons retain the bundled fallback. Existing providers fetch on their next save, not at every startup.
- Saved styles retain the existing primary reference and add ordered secondary references. A nonempty chat selection replaces the character selection; an empty selection inherits it. The built-in character style remains a single fallback. Existing backups and settings without the new fields remain readable. Provider usage without an attributable ID (including deleted providers and legacy aggregated backups) is shown as unassigned.
- Latest-message activity uses the newest variant creation timestamp, not selection time. Historical regenerations do not move the chat to the top. Backup restoration preserves provider attribution for new backups. The response cleanup punctuation options default to off and preserve fenced and inline code.
- Node type-stripping and local extension resolution: 304 checks passed, three test files could not load (appArchitecture, designSystemRefactor, recoveryUi). The four new frontend checks passed. All 32 changed TS/TSX files transpiled without syntax diagnostics. Translation consistency passed (2 locales, 8 namespaces); version check passed through the frontend suite (1.10.9).
- Full typecheck, lint, dependency-backed test execution, Rust test execution, HeroUI documentation CLI and native/device rendering checks remain unavailable here. New Rust tests cover punctuation cleanup, multi-style resolution/deletion, usage backup attribution and recent chat activity; they must be run on the maintainer's machine. No claim is made that every animation is flicker-free on a physical device. No application version was bumped.

## Follow-up: native Android event-loop wake (v1.11.0 baseline)

- Tao 0.35.3 is locked in this project. Upstream Tao issues/PRs #1271 and #1304 address lost Android looper wakes, including a stalled first IPC response (https://github.com/tauri-apps/tao/pull/1304). This is a plausible cause of the reported symptom, not a confirmed device diagnosis.
- The compatibility shim retains the Rust event-loop looper and wakes it directly through JNI. It does not enqueue another IPC call, access the database or clear storage. The existing NDK crate version 0.9.0 is reused as a direct Android-only dependency. No Tauri or Tao version is upgraded. The wake window is limited to foreground startup and a short ready/resume interval; stale epochs and elapsed deadlines terminate it. The existing single reload fallback remains in place. Remove the shim after upgrading to a Tao version containing the upstream fixes and verifying Android behavior.
- All 17 frontend startup tests passed using Node type stripping. Expanded run: 305 passed; three test files failed to load due to missing dependencies or unsupported directory imports in the local test runner. Four deterministic Kotlin wake-pulse test bodies passed on the JVM using the production helper and a temporary JUnit annotation shim. Translation consistency passed. These checks do not execute the Android JNI bridge or the Tao event loop.
- Cargo, Clippy, Gradle/Android SDK and device verification were unavailable. Run the locked Rust checks and build the Android APK, then verify cold launch after process death and direct resume after at least an hour of screen-off. Record `adb logcat -d -s GalactrixStartup AndroidRuntime` before closing a stalled app. The `Native Tao event loop wake available` log confirms that a native looper handle was obtained, not that the app has finished loading. A blocked Android UI thread or dead renderer remains a separate possibility.
