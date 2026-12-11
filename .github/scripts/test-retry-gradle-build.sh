#!/usr/bin/env bash
set -euo pipefail

script_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
retry="$script_dir/retry-gradle-build.sh"
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
export ATTEMPTS="$work/attempts" DELAYS="$work/delays" MIRRORS="$work/mirrors"
export PATH="$work:$PATH"

cat > "$work/sleep" <<'MOCK'
#!/usr/bin/env bash
printf '%s\n' "$1" >> "$DELAYS"
MOCK
cat > "$work/build" <<'MOCK'
#!/usr/bin/env bash
set -eu
count=$(cat "$ATTEMPTS")
printf '%s' "$((count + 1))" > "$ATTEMPTS"
[[ "$1" == 'argument with spaces' ]]
printf '%s\n' "$GALACTRIX_MAVEN_CENTRAL_MIRROR" >> "$MIRRORS"
case "$SCENARIO" in
  success) exit 0 ;;
  compile) echo 'error: compilation failed' >&2; exit 42 ;;
  unrelated) echo 'HTTP 429' >&2; exit 7 ;;
  recover) if (( count >= 2 )); then exit 0; fi ;;
  then_compile) if (( count >= 1 )); then echo 'error: compilation failed' >&2; exit 42; fi ;;
  head|persistent|signal|other_repository) ;;
  mirror_recover) if (( count >= 1 )); then exit 0; fi ;;
  mirror_rate_limited) if (( count >= 2 )); then exit 0; fi ;;
  *) exit 99 ;;
esac
method=GET
if [[ "$SCENARIO" == head ]]; then
  method=HEAD
  if (( count >= 1 )); then exit 0; fi
fi
repo=https://repo.maven.apache.org/maven2
if [[ "$SCENARIO" == other_repository ]]; then
  repo=https://dl.google.com/dl/android/maven2
elif [[ "$GALACTRIX_MAVEN_CENTRAL_MIRROR" == 1 ]]; then
  repo=https://maven-central.storage-download.googleapis.com/maven2
fi
printf "Could not %s '%s/example.pom'. Received status code 429 from server: Too Many Requests\n" "$method" "$repo" >&2
if [[ "$SCENARIO" == signal ]]; then exit 130; fi
exit 17
MOCK
chmod +x "$work/sleep" "$work/build"

check() {
  local scenario=$1 expected_status=$2 expected_attempts=$3 expected_delays=$4 expected_mirrors=$5 status=0
  printf '0' > "$ATTEMPTS"
  : > "$DELAYS"
  : > "$MIRRORS"
  SCENARIO="$scenario" bash "$retry" "$work/build" 'argument with spaces' > "$work/output" 2>&1 || status=$?
  if [[ "$status" != "$expected_status" || "$(cat "$ATTEMPTS")" != "$expected_attempts" || "$(cat "$DELAYS")" != "$expected_delays" || "$(cat "$MIRRORS")" != "$expected_mirrors" ]]; then
    cat "$work/output" >&2
    echo "Unexpected retry behavior: $scenario" >&2
    exit 1
  fi
  printf 'PASS: %s\n' "$scenario"
}

check success 0 1 '' '0'
check compile 42 1 '' '0'
check unrelated 7 1 '' '0'
check then_compile 42 2 '60' $'0\n1'
check recover 0 3 $'60\n120' $'0\n1\n0'
check head 0 2 '60' $'0\n1'
check persistent 17 3 $'60\n120' $'0\n1\n0'
check signal 130 1 '' '0'
check mirror_recover 0 2 '60' $'0\n1'
check mirror_rate_limited 0 3 $'60\n120' $'0\n1\n0'
check other_repository 17 3 $'60\n120' $'0\n0\n0'
status=0
bash "$retry" > "$work/output" 2>&1 || status=$?
[[ "$status" == 2 ]]
echo 'PASS: no command'
