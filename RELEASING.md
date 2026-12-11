# Releasing Galactrix

Galactrix keeps one application version synchronized across npm, Cargo and Tauri. `package.json` is the source used by the helper script, while `package-lock.json`, `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock` and `src-tauri/tauri.conf.json` are updated together.

## Version commands

```bash
npm run version:check
npm run version:sync
npm run version:set -- 1.2.3
npm run version:patch
npm run version:minor
npm run version:major
npm run release:prepare:patch
npm run release:prepare:minor
npm run release:prepare:major
npm run release:push
npm run release:tag
```

The `release:prepare:*` shortcuts bump the requested part and immediately run the normal project checks. `version:check` is also part of CI and the release workflow. The explicit `tauri.conf.json` version is intentional: Tauri recommends it as the app version source and Android derives `versionCode` from it.

After a successful `release:prepare:patch`, `release:prepare:minor` or `release:prepare:major`, run `npm run release:push`. It verifies that the synchronized version differs from `HEAD`, stages the prepared tree, creates a commit whose message is exactly the version (for example `1.2.3`), and then runs `release:tag`. It deliberately does not push to a remote.

## Local builds

```bash
npm run tauri:build:desktop
npm run tauri:build:android
npm run tauri:build:android:apk
npm run tauri:build:all
npm run release:build:local
```

`release:build:local` verifies synchronized versions and project checks, then builds the current desktop platform and Android. Android still requires the normal Android SDK/NDK environment.

## GitHub Release

The normal path is `release:prepare:*` followed by `release:push`. If the release commit already exists, `npm run release:tag` remains available separately: it refuses to tag a dirty working tree and creates the matching annotated `vX.Y.Z` tag. Publish the resulting commit and tag explicitly with `git push origin HEAD vX.Y.Z`. Pushing that tag runs `.github/workflows/release.yml`. The workflow builds Linux, Windows, macOS and a signed Android APK/AAB, then uploads them to one GitHub Release. It can also be started manually; in that case the release tag is derived from `package.json`.

Android release signing uses these GitHub Actions secrets:

- `ANDROID_KEYSTORE_BASE64` — base64-encoded `.jks`/`.keystore` file.
- `ANDROID_KEY_ALIAS` — signing key alias.
- `ANDROID_KEYSTORE_PASSWORD` — keystore password.
- `ANDROID_KEY_PASSWORD` — key password; optional when it matches the keystore password.

The Android Gradle project also remains compatible with the existing local `src-tauri/gen/android/keystore.properties` file. Release signing environment variables take precedence when present.

## Android CI

CI intentionally runs a real Tauri Android debug APK build instead of `cargo ndk check`. Tauri mobile builds configure Rust/NDK details and then exercise the Gradle, JNI and bundled Android integration used by the application. This catches more relevant failures and avoids false failures caused by compiling the Tauri library outside its mobile build pipeline.

Both Android workflows keep the Gradle dependency cache and retry the Tauri build only if Gradle reports an HTTP 429 for a repository GET or HEAD request. There are at most three attempts, with 60 and 120 seconds between attempts. A rate limit from Maven Central switches the next attempt to the [Google Cloud hosted Maven Central mirror](https://storage-download.googleapis.com/maven-central/index.html). If that mirror is rate limited, the next attempt switches back. A CI-only Gradle init script replaces the Central URL in project, buildscript and settings repositories, including Tauri plugin projects; Google Maven and other repositories are unchanged. Other errors fail immediately. The retry preserves the build exit code and arguments, including signing and target settings. If both endpoints remain rate limited, rerun the failed job later. CI tests retry behavior with mock commands (`bash .github/scripts/test-retry-gradle-build.sh`) and verifies the repository configuration with the Gradle wrapper in offline mode (`bash .github/scripts/test-gradle-mirror.sh`, requires the Gradle distribution).
