#!/usr/bin/env bash
set -euo pipefail

script_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
retry="$script_dir/retry-gradle-build.sh"
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
export ATTEMPTS="$work/attempts" DELAYS="$work/delays"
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
case "$SCENARIO" in
  success) exit 0 ;;
  compile) echo 'error: compilation failed' >&2; exit 42 ;;
  unrelated) echo 'HTTP 429' >&2; exit 7 ;;
  recover) if (( count >= 2 )); then exit 0; fi ;;
  then_compile) if (( count >= 1 )); then echo 'error: compilation failed' >&2; exit 42; fi ;;
  head|persistent|signal) ;;
  *) exit 99 ;;
esac
method=GET
if [[ "$SCENARIO" == head ]]; then
  method=HEAD
  if (( count >= 1 )); then exit 0; fi
fi
printf "Could not %s 'https://repo.maven.apache.org/maven2/example.pom'. Received status code 429 from server: Too Many Requests\n" "$method" >&2
if [[ "$SCENARIO" == signal ]]; then exit 130; fi
exit 17
MOCK
chmod +x "$work/sleep" "$work/build"

check() {
  local scenario=$1 expected_status=$2 expected_attempts=$3 expected_delays=$4 status=0
  printf '0' > "$ATTEMPTS"
  : > "$DELAYS"
  SCENARIO="$scenario" bash "$retry" "$work/build" 'argument with spaces' > "$work/output" 2>&1 || status=$?
  if [[ "$status" != "$expected_status" || "$(cat "$ATTEMPTS")" != "$expected_attempts" || "$(cat "$DELAYS")" != "$expected_delays" ]]; then
    cat "$work/output" >&2
    echo "Unexpected retry behavior: $scenario" >&2
    exit 1
  fi
  printf 'PASS: %s\n' "$scenario"
}

check success 0 1 ''
check compile 42 1 ''
check unrelated 7 1 ''
check then_compile 42 2 '60'
check recover 0 3 $'60\n120'
check head 0 2 '60'
check persistent 17 3 $'60\n120'
check signal 130 1 ''
status=0
bash "$retry" > "$work/output" 2>&1 || status=$?
[[ "$status" == 2 ]]
echo 'PASS: no command'
