#!/usr/bin/env node

const { spawn } = require("node:child_process");
const path = require("node:path");

if (process.platform !== "darwin" || process.arch !== "arm64") {
  console.error("openravel currently supports macOS arm64 only.");
  process.exit(1);
}

const binary = path.join(
  __dirname,
  "..",
  "binaries",
  "openravel-darwin-arm64",
);

const child = spawn(binary, process.argv.slice(2), { stdio: "inherit" });

child.on("error", (error) => {
  console.error(error.message);
  process.exit(1);
});

child.on("exit", (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal);
    return;
  }

  process.exit(code ?? 1);
});
