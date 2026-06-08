#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TMP_PARENT="${OPENRAVEL_TEST_TMPDIR:-/private/tmp}"
TMPDIR="$(mktemp -d "$TMP_PARENT/openravel-smoke.XXXXXX")"
FAKE_BIN="$TMPDIR/bin"
FAKE_TMUX_LOG="$TMPDIR/tmux.log"

cleanup() {
  rm -rf "$TMPDIR"
}
trap cleanup EXIT

mkdir -p "$FAKE_BIN"

cat > "$FAKE_BIN/codex" <<'EOF'
#!/usr/bin/env bash
printf 'codex %s\n' "$*" >> "${OPENRAVEL_FAKE_CODEX_LOG:?}"
EOF
chmod +x "$FAKE_BIN/codex"

cat > "$FAKE_BIN/tmux" <<'EOF'
#!/usr/bin/env bash
printf 'tmux' >> "${OPENRAVEL_FAKE_TMUX_LOG:?}"
for arg in "$@"; do
  printf ' %q' "$arg" >> "${OPENRAVEL_FAKE_TMUX_LOG:?}"
done
printf '\n' >> "${OPENRAVEL_FAKE_TMUX_LOG:?}"

case "${1:-}" in
  has-session)
    exit 1
    ;;
  attach)
    echo "attach should not be called when --no-attach is set" >&2
    exit 2
    ;;
esac

if [ "${OPENRAVEL_FAKE_TMUX_EXEC:-}" = "1" ]; then
  command_arg="${*: -1}"
  case "$command_arg" in
    *CODEX_RAVEL_ROLE=*)
      bash -c "$command_arg"
      ;;
  esac
fi
EOF
chmod +x "$FAKE_BIN/tmux"

assert_file_contains() {
  local file="$1"
  local expected="$2"

  if ! grep -F -- "$expected" "$file" >/dev/null; then
    echo "expected $file to contain: $expected" >&2
    echo "--- $file ---" >&2
    sed -n '1,220p' "$file" >&2
    exit 1
  fi
}

assert_file_not_contains() {
  local file="$1"
  local unexpected="$2"

  if grep -F -- "$unexpected" "$file" >/dev/null; then
    echo "expected $file not to contain: $unexpected" >&2
    echo "--- $file ---" >&2
    sed -n '1,220p' "$file" >&2
    exit 1
  fi
}

assert_count() {
  local file="$1"
  local pattern="$2"
  local expected_count="$3"
  local actual_count

  actual_count="$(grep -F -- "$pattern" "$file" | wc -l | tr -d ' ')"
  if [ "$actual_count" != "$expected_count" ]; then
    echo "expected $pattern count in $file to be $expected_count, got $actual_count" >&2
    echo "--- $file ---" >&2
    sed -n '1,220p' "$file" >&2
    exit 1
  fi
}

run_openravel() {
  local workdir="$1"
  shift

  mkdir -p "$workdir"
  (
    cd "$workdir"
    PATH="$FAKE_BIN:$PATH" \
      OPENRAVEL_FAKE_TMUX_LOG="$FAKE_TMUX_LOG" \
      OPENRAVEL_FAKE_CODEX_LOG="$TMPDIR/codex.log" \
      "$ROOT/openravel" start --no-attach --run-id smoke "$@"
  )
}

run_openravel_execing_codex_panes() {
  local workdir="$1"
  shift

  mkdir -p "$workdir"
  (
    cd "$workdir"
    PATH="$FAKE_BIN:$PATH" \
      OPENRAVEL_FAKE_TMUX_LOG="$FAKE_TMUX_LOG" \
      OPENRAVEL_FAKE_TMUX_EXEC=1 \
      OPENRAVEL_FAKE_CODEX_LOG="$TMPDIR/codex.log" \
      "$ROOT/openravel" start --no-attach --run-id smoke "$@"
  )
}

run_openravel_expect_failure() {
  local workdir="$1"
  local output_file="$2"
  shift 2

  mkdir -p "$workdir"
  (
    cd "$workdir"
    PATH="$FAKE_BIN:$PATH" \
      OPENRAVEL_FAKE_TMUX_LOG="$FAKE_TMUX_LOG" \
      OPENRAVEL_FAKE_CODEX_LOG="$TMPDIR/codex.log" \
      "$ROOT/openravel" start --no-attach --run-id smoke "$@"
  ) >"$output_file" 2>&1
}

WORKDIR="$TMPDIR/work"
run_openravel "$WORKDIR" --workers "frontend,SECURITY,frontend" "Build auth and dashboard"

RUN_DIR="$WORKDIR/.codex/ravel/runs/smoke"
WORKERS_TSV="$RUN_DIR/workers.tsv"
WORKERS_JSON="$RUN_DIR/workers.json"
CONFIG_TOML="$WORKDIR/.codex/config.toml"
DASHBOARD="$RUN_DIR/dashboard.sh"
SPAWN_WORKER="$RUN_DIR/spawn-worker.sh"
AUTH_TOKEN="$RUN_DIR/auth.token"
REQUIRE_AUTH="$RUN_DIR/require-auth.sh"

test -x "$DASHBOARD"
test -x "$SPAWN_WORKER"
test -s "$AUTH_TOKEN"
test -x "$REQUIRE_AUTH"

assert_file_contains "$WORKERS_TSV" $'frontend\tready\tfrontend\t.codex/agents/frontend.toml'
assert_file_contains "$WORKERS_TSV" $'security\tready\tsecurity\t.codex/agents/security.toml'
assert_count "$WORKERS_TSV" $'security\tready' 1
assert_count "$WORKERS_TSV" $'frontend\tready' 1

assert_file_contains "$WORKERS_JSON" '"role":"frontend"'
assert_file_contains "$WORKERS_JSON" '"role":"security"'
assert_file_contains "$CONFIG_TOML" '[agents.frontend]'
assert_file_contains "$CONFIG_TOML" '[agents.security]'
assert_file_contains "$DASHBOARD" 'OpenRavel Team - talk in conductor only'
assert_file_contains "$DASHBOARD" 'source "$CODEX_RAVEL_RUN_DIR/require-auth.sh"'
assert_file_contains "$DASHBOARD" 'auth:    protected'
assert_file_contains "$DASHBOARD" 'tail -n +2 "$CODEX_RAVEL_RUN_DIR/workers.tsv"'
assert_file_contains "$DASHBOARD" 'spawn-worker.sh security'
assert_file_contains "$FAKE_TMUX_LOG" 'OPENRAVEL_AUTH_TOKEN_FILE='
assert_file_contains "$FAKE_TMUX_LOG" 'new-session'
assert_file_contains "$FAKE_TMUX_LOG" 'new-window'
assert_file_contains "$FAKE_TMUX_LOG" 'select-window'
assert_file_not_contains "$FAKE_TMUX_LOG" ' attach '

OPENRAVEL_AUTH_TOKEN=wrong "$REQUIRE_AUTH" >/dev/null 2>&1 && {
  echo "expected require-auth.sh to reject an invalid token" >&2
  exit 1
}
OPENRAVEL_AUTH_TOKEN_FILE="$AUTH_TOKEN" "$REQUIRE_AUTH"

"$SPAWN_WORKER" qa >/dev/null 2>&1 && {
  echo "expected spawn-worker.sh to require auth" >&2
  exit 1
}
PATH="$FAKE_BIN:$PATH" \
  OPENRAVEL_FAKE_TMUX_LOG="$FAKE_TMUX_LOG" \
  OPENRAVEL_AUTH_TOKEN_FILE="$AUTH_TOKEN" \
  "$SPAWN_WORKER" qa
assert_file_contains "$WORKERS_TSV" $'qa\tready\tqa\t.codex/agents/qa.toml'
assert_file_contains "$WORKERS_JSON" '"role":"qa"'

NO_AUTH_WORKDIR="$TMPDIR/no-auth-work"
run_openravel "$NO_AUTH_WORKDIR" --workers "frontend" "Build dashboard"
assert_file_not_contains "$NO_AUTH_WORKDIR/.codex/ravel/runs/smoke/workers.tsv" $'security\tready'

INVALID_OUTPUT="$TMPDIR/invalid.out"
run_openravel_expect_failure "$TMPDIR/invalid-work" "$INVALID_OUTPUT" --workers "../config" "Build dashboard" && {
  echo "expected invalid worker role to fail" >&2
  exit 1
}
assert_file_contains "$INVALID_OUTPUT" "role can only contain"
test ! -f "$TMPDIR/invalid-work/.codex/config.toml"

PWNED="$TMPDIR/pwned"
MALICIOUS_PROMPT="Build auth\"; touch $(printf '%q' "$PWNED"); echo \""
run_openravel_execing_codex_panes "$TMPDIR/injection-work" "$MALICIOUS_PROMPT"
if [ -e "$PWNED" ]; then
  echo "prompt text escaped the codex command and executed shell syntax" >&2
  exit 1
fi

PATH_INJECTION_WORKDIR="$TMPDIR/path-\$(touch $PWNED)"
run_openravel "$PATH_INJECTION_WORKDIR" "Build auth and dashboard"
RUN_DIR="$PATH_INJECTION_WORKDIR/.codex/ravel/runs/smoke"
OPENRAVEL_AUTH_TOKEN_FILE="$RUN_DIR/auth.token" "$RUN_DIR/require-auth.sh"
PATH="$FAKE_BIN:$PATH" \
  OPENRAVEL_FAKE_TMUX_LOG="$FAKE_TMUX_LOG" \
  OPENRAVEL_AUTH_TOKEN_FILE="$RUN_DIR/auth.token" \
  "$RUN_DIR/spawn-worker.sh" docs
if [ -e "$PWNED" ]; then
  echo "workspace path escaped generated scripts and executed shell syntax" >&2
  exit 1
fi

echo "openravel smoke tests passed"
