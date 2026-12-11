#!/usr/bin/env bash
set -euo pipefail

script_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
root=$(cd -- "$script_dir/../.." && pwd)
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
mkdir -p "$work/plugin"

# No remote artifacts are needed: check the real Gradle repository API offline.
cat > "$work/settings.gradle" <<'GRADLE'
pluginManagement {
    repositories {
        assert mavenCentral().url.toString().replaceAll('/+$', '') == System.getenv('EXPECTED_CENTRAL')
    }
}
dependencyResolutionManagement {
    repositories {
        assert mavenCentral().url.toString().replaceAll('/+$', '') == System.getenv('EXPECTED_CENTRAL')
    }
}
rootProject.name = 'mirror-test'
include 'plugin'
GRADLE
cat > "$work/build.gradle" <<'GRADLE'
buildscript {
    repositories {
        assert mavenCentral().url.toString().replaceAll('/+$', '') == System.getenv('EXPECTED_CENTRAL')
    }
}
allprojects {
    repositories {
        assert mavenCentral().url.toString().replaceAll('/+$', '') == System.getenv('EXPECTED_CENTRAL')
        def other = maven { url = 'https://example.invalid/repository' }
        assert other.url.host == 'example.invalid'
    }
}
tasks.register('verifyRepositories')
GRADLE
cat > "$work/plugin/build.gradle" <<'GRADLE'
repositories {
    assert mavenCentral().url.toString().replaceAll('/+$', '') == System.getenv('EXPECTED_CENTRAL')
}
GRADLE

check() {
  GALACTRIX_MAVEN_CENTRAL_MIRROR="$1" EXPECTED_CENTRAL="$2" \
    bash "$root/src-tauri/gen/android/gradlew" --project-dir "$work" \
    --offline --init-script "$script_dir/maven-central-mirror.init.gradle" \
    verifyRepositories
}
check 0 https://repo.maven.apache.org/maven2
check 1 https://maven-central.storage-download.googleapis.com/maven2
