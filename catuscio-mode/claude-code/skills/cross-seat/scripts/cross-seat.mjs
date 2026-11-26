#!/usr/bin/env node

// Runs one review or judge seat on the other vendor's CLI and writes its answer to a file.
// Prints one JSON line. Exit 0 means the seat answered. Any other exit means skip the seat and say why.

import { spawn } from "node:child_process";
import { existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { isAbsolute } from "node:path";
import { parseArgs } from "node:util";

const KEYS = { codex: ["OPENAI_API_KEY", "CODEX_API_KEY"], claude: ["ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN"] };

function command(cli, { cwd, out, write }) {
  if (cli === "codex") {
    // Codex confines model-run commands to the sandbox, so a seat that must run its own repro can write inside cwd.
    return ["exec", "--cd", cwd, "--sandbox", write ? "workspace-write" : "read-only", "--skip-git-repo-check", "--ephemeral", "--output-last-message", out, "-"];
  }
  // A headless Claude Code run has no filesystem sandbox, so this seat only reads.
  return ["-p", "--permission-mode", "dontAsk", "--allowedTools", "Read", "Grep", "Glob", "--disallowedTools", "Bash", "Edit", "Write", "NotebookEdit", "--no-session-persistence", "--output-format", "text"];
}

function finish(status, detail, code, started) {
  console.log(JSON.stringify({ status, ...detail, seconds: Math.round((Date.now() - started) / 1000) }));
  process.exit(code);
}

const started = Date.now();
let values;
try {
  ({ values } = parseArgs({ options: {
    cli: { type: "string" }, brief: { type: "string" }, cwd: { type: "string" }, out: { type: "string" },
    write: { type: "boolean" }, timeout: { type: "string", default: "900" }, bin: { type: "string" },
    "allow-api-key": { type: "boolean" },
  } }));
  if (!["codex", "claude"].includes(values.cli)) throw new Error("--cli must be codex or claude");
  for (const name of ["brief", "cwd", "out"]) {
    if (!values[name] || !isAbsolute(values[name])) throw new Error(`--${name} requires an absolute path`);
  }
  if (!existsSync(values.brief)) throw new Error(`brief not found: ${values.brief}`);
  if (!existsSync(values.cwd) || !statSync(values.cwd).isDirectory()) throw new Error(`cwd is not a directory: ${values.cwd}`);
  if (!(Number(values.timeout) > 0)) throw new Error("--timeout requires a number of seconds");
  if (values.write && values.cli === "claude") throw new Error("--write works only with --cli codex. A headless Claude Code run has no filesystem sandbox");
} catch (error) {
  finish("usage", { reason: error.message }, 2, started);
}

const { cli, brief, cwd, out } = values;
const key = KEYS[cli].find((name) => process.env[name]);
if (key && !values["allow-api-key"]) {
  finish("needs-approval", { reason: `${key} is set, so this call bills an API key and not a subscription. Ask the user, then pass --allow-api-key` }, 3, started);
}

const child = spawn(values.bin ?? cli, command(cli, { cwd, out, write: values.write }), { cwd, stdio: ["pipe", "pipe", "pipe"], detached: true });
let stdout = "";
let stderr = "";
child.stdout.on("data", (chunk) => { stdout += chunk; });
child.stderr.on("data", (chunk) => { stderr = (stderr + chunk).slice(-2000); });
child.stdin.on("error", () => {});
child.stdin.end(readFileSync(brief));

const timer = setTimeout(() => {
  try { process.kill(-child.pid, "SIGKILL"); } catch {}
  finish("timeout", { reason: `${cli} gave no answer in ${values.timeout} seconds` }, 124, started);
}, Number(values.timeout) * 1000);

child.on("error", (error) => {
  clearTimeout(timer);
  if (error.code === "ENOENT") finish("not-installed", { reason: `${values.bin ?? cli} is not on PATH` }, 127, started);
  finish("failed", { reason: error.message }, 1, started);
});

child.on("close", (code) => {
  clearTimeout(timer);
  if (code !== 0) finish("failed", { reason: `${cli} exited ${code}`, stderr: stderr.trim().slice(-600) }, 1, started);
  // Codex writes its last message to the file itself. Claude Code prints it.
  if (cli === "claude") writeFileSync(out, stdout);
  if (!existsSync(out) || statSync(out).size === 0) finish("failed", { reason: `${cli} exited 0 but wrote no answer` }, 1, started);
  finish("ok", { out, sandbox: cli === "codex" ? (values.write ? "workspace-write" : "read-only") : "read-only" }, 0, started);
});
