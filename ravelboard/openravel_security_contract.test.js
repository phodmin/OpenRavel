import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");
const launcher = path.join(repoRoot, "openravel");

function makeExecutable(file, body) {
  fs.writeFileSync(file, body, { mode: 0o755 });
}

function makeHarness() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "openravel-security-"));
  const bin = path.join(root, "bin");
  fs.mkdirSync(bin);

  makeExecutable(
    path.join(bin, "codex"),
    `#!/usr/bin/env bash
printf '%s\\n' "$*" >> "$OPENRAVEL_FAKE_CODEX_LOG"
`,
  );

  makeExecutable(
    path.join(bin, "tmux"),
    `#!/usr/bin/env bash
printf '%s\\n' "$*" >> "$OPENRAVEL_FAKE_TMUX_LOG"
case "$1" in
  has-session)
    exit 1
    ;;
  new-session|new-window|select-window)
    exit 0
    ;;
  *)
    exit 0
    ;;
esac
`,
  );

  return { root, bin };
}

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

function mode(file) {
  return fs.statSync(file).mode & 0o777;
}

test("auth prompts create a security worker and dashboard run artifacts", (t) => {
  const harness = makeHarness();
  t.after(() => fs.rmSync(harness.root, { recursive: true, force: true }));

  const runId = "security-contract";
  const result = spawnSync(
    launcher,
    [
      "start",
      "--run-id",
      runId,
      "--session",
      "openravel-security-contract",
      "--no-attach",
      "Build auth and dashboard",
    ],
    {
      cwd: harness.root,
      env: {
        ...process.env,
        PATH: `${harness.bin}${path.delimiter}${process.env.PATH}`,
        OPENRAVEL_FAKE_CODEX_LOG: path.join(harness.root, "codex.log"),
        OPENRAVEL_FAKE_TMUX_LOG: path.join(harness.root, "tmux.log"),
      },
      encoding: "utf8",
    },
  );

  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.match(result.stdout, /OpenRavel ready\./);

  const root = fs.realpathSync(harness.root);
  const runDir = path.join(root, ".codex", "ravel", "runs", runId);
  const workers = fs
    .readFileSync(path.join(runDir, "workers.tsv"), "utf8")
    .trim()
    .split("\n")
    .slice(1)
    .map((line) => line.split("\t")[0]);

  assert.deepEqual(workers, [
    "backend",
    "frontend",
    "tester",
    "reviewer",
    "security",
  ]);
  assert.ok(fs.existsSync(path.join(runDir, "dashboard.sh")));
  assert.ok(fs.existsSync(path.join(runDir, "spawn-worker.sh")));
  assert.ok(fs.existsSync(path.join(harness.root, ".codex", "agents", "security.toml")));

  const state = readJson(path.join(runDir, "state.json"));
  assert.equal(state.session, "openravel-security-contract");
  assert.equal(state.layout, "tmux");
  assert.equal(state.cwd, root);
  assert.deepEqual(state.auth, { configured: true });
  assert.equal(state.spawn_worker_command, `${runDir}/spawn-worker.sh <role>`);

  const authToken = path.join(runDir, "auth.token");
  const requireAuth = path.join(runDir, "require-auth.sh");
  const spawnWorker = path.join(runDir, "spawn-worker.sh");
  assert.equal(mode(runDir), 0o700);
  assert.equal(mode(authToken), 0o600);
  assert.equal(mode(requireAuth), 0o700);
  assert.equal(mode(spawnWorker), 0o700);

  const config = fs.readFileSync(path.join(harness.root, ".codex", "config.toml"), "utf8");
  assert.match(config, /\[agents\.security\]/);
  assert.doesNotMatch(config, /token|secret|password|api[_-]?key/i);

  const dashboard = fs.readFileSync(path.join(runDir, "dashboard.sh"), "utf8");
  assert.match(dashboard, /OpenRavel Team - talk in conductor only/);
  assert.match(dashboard, /workers\.tsv/);
  assert.doesNotMatch(dashboard, /auth\.json|OPENAI_API_KEY|CODEX_ACCESS_TOKEN/);

  const unauthenticatedSpawn = spawnSync(spawnWorker, ["docs"], {
    cwd: harness.root,
    env: {
      ...process.env,
      PATH: `${harness.bin}${path.delimiter}${process.env.PATH}`,
      OPENRAVEL_FAKE_TMUX_LOG: path.join(harness.root, "tmux.log"),
    },
    encoding: "utf8",
  });
  assert.equal(unauthenticatedSpawn.status, 13);
  assert.match(unauthenticatedSpawn.stderr, /OpenRavel auth failed/);

  const invalidRole = spawnSync(spawnWorker, ["../bad"], {
    cwd: harness.root,
    env: {
      ...process.env,
      PATH: `${harness.bin}${path.delimiter}${process.env.PATH}`,
      OPENRAVEL_AUTH_TOKEN_FILE: authToken,
      OPENRAVEL_FAKE_TMUX_LOG: path.join(harness.root, "tmux.log"),
    },
    encoding: "utf8",
  });
  assert.equal(invalidRole.status, 1);
  assert.match(invalidRole.stderr, /role can only contain/);

  const authenticatedSpawn = spawnSync(spawnWorker, ["docs"], {
    cwd: harness.root,
    env: {
      ...process.env,
      PATH: `${harness.bin}${path.delimiter}${process.env.PATH}`,
      OPENRAVEL_AUTH_TOKEN_FILE: authToken,
      OPENRAVEL_FAKE_TMUX_LOG: path.join(harness.root, "tmux.log"),
    },
    encoding: "utf8",
  });
  assert.equal(authenticatedSpawn.status, 0, authenticatedSpawn.stderr);
  assert.ok(fs.existsSync(path.join(harness.root, ".codex", "agents", "docs.toml")));

  const tmuxLog = fs.readFileSync(path.join(harness.root, "tmux.log"), "utf8");
  assert.match(tmuxLog, /new-session .* -n conductor /);
  assert.match(tmuxLog, /new-window .* -n security /);
  assert.match(tmuxLog, /new-window .* -n dashboard /);
  assert.doesNotMatch(tmuxLog, /dangerously-bypass-approvals-and-sandbox/);
  assert.doesNotMatch(tmuxLog, /dangerously-bypass-hook-trust/);
});

test("npm shim exposes both aliases and targets the bundled darwin arm64 launcher", () => {
  const packageJson = readJson(path.join(repoRoot, "npm", "openravel", "package.json"));
  assert.deepEqual(packageJson.bin, {
    openravel: "bin/openravel.js",
    ravel: "bin/openravel.js",
  });
  assert.deepEqual(packageJson.files, ["bin", "binaries", "README.md"]);

  const shim = fs.readFileSync(
    path.join(repoRoot, "npm", "openravel", "bin", "openravel.js"),
    "utf8",
  );
  assert.match(shim, /process\.platform !== "darwin"/);
  assert.match(shim, /process\.arch !== "arm64"/);
  assert.match(shim, /openravel-darwin-arm64/);
  assert.match(shim, /stdio: "inherit"/);
});
