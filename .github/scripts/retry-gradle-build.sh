#!/usr/bin/env bash
set -euo pipefail

if (( $# == 0 )); then
  echo 'Usage: retry-gradle-build.sh command [args...]' >&2
  exit 2
fi

log=$(mktemp)
trap 'rm -f -- "$log"' EXIT

mirror=0
for attempt in 1 2 3; do
  if GALACTRIX_MAVEN_CENTRAL_MIRROR="$mirror" "$@" 2>&1 | tee "$log"; then
    exit 0
  else
    statuses=("${PIPESTATUS[@]}")
  fi

  status=${statuses[0]}
  if (( statuses[1] != 0 )); then
    exit "${statuses[1]}"
  fi
  if (( attempt == 3 || status >= 128 )) ||
    ! grep -Eq 'Could not (GET|HEAD) .*Received status code 429 from server' "$log"; then
    exit "$status"
  fi

  # Gradle stops resolving against a repository after a transport failure.
  # Retry with a different endpoint instead of adding it after Maven Central.
  if grep -Eq "Could not (GET|HEAD) 'https://repo\.maven\.apache\.org/maven2/.*Received status code 429 from server" "$log"; then
    mirror=1
    echo '::notice::Switching Maven Central to its Google Cloud mirror for the next attempt.'
  elif grep -Eq "Could not (GET|HEAD) 'https://maven-central\.storage-download\.googleapis\.com/maven2/.*Received status code 429 from server" "$log"; then
    mirror=0
    echo '::notice::Switching back to Maven Central for the next attempt.'
  fi

  delay=$((attempt * 60))
  echo "::warning::Gradle repository rate limited (HTTP 429); retrying build in ${delay}s (attempt $((attempt + 1))/3)."
  sleep "$delay"
done
