#!/usr/bin/env node

// Builds catuscio-mode/ from pstack/ with custom/ laid over it, one plugin tree per harness.
// pstack/ is a copy of that folder in cursor/plugins and stays as upstream ships it. custom/ is the only folder edited by hand.

import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const SELF = fileURLToPath(import.meta.url);
const ROOT = join(dirname(SELF), "..");
const PSTACK = join(ROOT, "pstack");
const CUSTOM = join(ROOT, "custom");
const OUT = join(ROOT, "catuscio-mode");
const GENERATOR = join(ROOT, "scripts", "generate-catuscio-trees.mjs");
const OVERRIDES = "overrides.json";
const APPENDIX = "appendix";
const APPENDIX_INDEX = "appendix.json";
const MARKETPLACE = "catuscio";
const REPOSITORY = "catuscio/catuscio-mode";
const COMMAND = "node scripts/build-catuscio-mode.mjs";
const CHECK = process.argv.includes("--check");
// The plugin name is the prefix of every command, as in `/catuscio-mode:go`. `--name pstack` builds without the rename, to tell a rename problem from a merge problem.
const NAME = process.argv.includes("--name") ? process.argv[process.argv.indexOf("--name") + 1] : "catuscio-mode";
const TREES = { "claude-code": ".claude-plugin/plugin.json", codex: ".codex-plugin/plugin.json" };
// `pstack:` as a plugin prefix, as in `pstack:poteto-agent`, `/pstack:<name>`, and a bare \`pstack:\` in prose.
const PREFIX = /(?<![\w-])pstack:(?=[a-z<`])/g;
// Claude Code registers each agent file as an agent type and cannot run a Cursor model slug, so the agent falls back to another model (cursor/plugins#1270). The Claude Code adapter maps the slug to its family alias, and this does the same in the file.
const AGENT_MODEL = /^(---\n(?:(?!---\n)[^\n]*\n)*?)model: claude-(opus|sonnet|haiku|fable)-[^\n]*\n/;
const SHIPPED_LINK = /github\.com\/cursor\/plugins\/(?:blob|tree)\/main\/pstack\/([^)#?\s]+)/g;

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    if (name === ".DS_Store" || name === "node_modules") return [];
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });
}

function stop(problems) {
  for (const problem of problems) console.log(`FAIL ${problem}`);
  process.exit(1);
}

const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");
const json = (value) => JSON.stringify(value, null, 2) + "\n";

// A custom file that shares a path with a pstack file replaces it in the build. Each such override is recorded with the hash of the pstack file it replaced, so an upstream change to that file stops the build instead of being lost.
const upstream = JSON.parse(readFileSync(join(PSTACK, "plugin.json"), "utf8"));
const overrides = existsSync(join(CUSTOM, OVERRIDES)) ? JSON.parse(readFileSync(join(CUSTOM, OVERRIDES), "utf8")) : {};
const custom = walk(CUSTOM).map((path) => relative(CUSTOM, path))
  .filter((path) => path !== OVERRIDES && path !== APPENDIX_INDEX && !path.startsWith(`${APPENDIX}/`)).sort();
const problems = [];
// A file under custom/appendix/ is added to the end of the pstack file at the same path, so upstream can keep changing that file without stopping the build.
// custom/appendix.json names, for each appended file, the text the pstack file must still contain for the addition to make sense. When upstream drops that text, the build stops.
const appendix = existsSync(join(CUSTOM, APPENDIX_INDEX)) ? JSON.parse(readFileSync(join(CUSTOM, APPENDIX_INDEX), "utf8")) : {};
const appended = existsSync(join(CUSTOM, APPENDIX)) ? walk(join(CUSTOM, APPENDIX)).map((path) => relative(join(CUSTOM, APPENDIX), path)).sort() : [];
for (const path of appended) {
  if (!existsSync(join(PSTACK, path))) problems.push(`custom/${APPENDIX}/${path} adds to pstack/${path}, which does not exist`);
  else if (!appendix[path]) problems.push(`custom/${APPENDIX}/${path} has no entry in custom/${APPENDIX_INDEX}. Record the text of pstack/${path} that it depends on`);
  else for (const anchor of appendix[path]) {
    if (!readFileSync(join(PSTACK, path), "utf8").includes(anchor)) problems.push(`pstack/${path} no longer contains "${anchor}", which custom/${APPENDIX}/${path} depends on. Check the addition against the upstream change, then update custom/${APPENDIX_INDEX}`);
  }
}
for (const path of Object.keys(appendix)) {
  if (!appended.includes(path)) problems.push(`custom/${APPENDIX_INDEX} lists ${path}, but custom/${APPENDIX}/${path} does not exist`);
}
for (const path of custom) {
  if (!existsSync(join(PSTACK, path))) continue;
  const current = sha256(readFileSync(join(PSTACK, path)));
  if (!overrides[path]) {
    problems.push(`custom/${path} has the same path as pstack/${path}. Rename it, or record the override in custom/${OVERRIDES} as "${path}": "${current}"`);
  } else if (overrides[path] !== current) {
    problems.push(`pstack/${path} changed upstream after custom/${path} replaced it. Carry the upstream change into the custom file, then record "${path}": "${current}" in custom/${OVERRIDES}`);
  }
}
for (const path of Object.keys(overrides)) {
  if (!custom.includes(path)) problems.push(`custom/${OVERRIDES} lists ${path}, but custom/${path} does not exist`);
  else if (!existsSync(join(PSTACK, path))) problems.push(`custom/${OVERRIDES} lists ${path}, but pstack/${path} does not exist, so it replaces nothing`);
}
if (problems.length > 0) stop(problems);

const work = mkdtempSync(join(tmpdir(), "catuscio-mode-"));
process.on("exit", () => rmSync(work, { recursive: true, force: true }));
const source = join(work, "source");
const built = join(work, "built");
cpSync(PSTACK, source, { recursive: true });
for (const path of custom) {
  mkdirSync(dirname(join(source, path)), { recursive: true });
  cpSync(join(CUSTOM, path), join(source, path));
}
for (const path of appended) {
  const base = readFileSync(join(source, path), "utf8");
  writeFileSync(join(source, path), `${base.replace(/\n*$/, "\n")}\n${readFileSync(join(CUSTOM, APPENDIX, path), "utf8")}`);
}
// A host updates a plugin only when its version changes. Upstream can change a skill without a new version, so the version here carries a hash of everything the build reads: the merged source and the two build scripts.
const digest = createHash("sha256");
for (const path of walk(source).sort()) digest.update(relative(source, path)).update("\0").update(readFileSync(path)).update("\0");
for (const script of [SELF, GENERATOR]) digest.update(readFileSync(script));
const version = `${upstream.version}-build.h${digest.digest("hex").slice(0, 8)}`;
const generated = spawnSync(process.execPath, [GENERATOR, "--src", source, "--out", built], { stdio: ["ignore", "inherit", "inherit"] });
if (generated.status !== 0) process.exit(generated.status ?? 1);
// The generator's README describes harness/pstack. This build writes its own below.
rmSync(join(built, "README.md"));

for (const [tree, manifest] of Object.entries(TREES)) {
  const root = join(built, tree);
  if (!existsSync(root)) stop([`the generator did not render ${tree}. Its adapter is missing from the merged source`]);
  for (const path of ["plugin.json", manifest]) {
    const plugin = JSON.parse(readFileSync(join(root, path), "utf8"));
    writeFileSync(join(root, path), json({
      ...plugin,
      name: NAME,
      version,
      description: `pstack ${upstream.version} by ${upstream.author.name}, with custom skills. ${plugin.description}`,
      author: { name: MARKETPLACE },
      homepage: `https://github.com/${REPOSITORY}`,
      repository: `https://github.com/${REPOSITORY}`,
    }));
  }
  for (const path of walk(root).filter((path) => path.endsWith(".md"))) {
    const text = readFileSync(path, "utf8");
    let next = NAME === "pstack" ? text : text.replace(PREFIX, `${NAME}:`);
    if (tree === "claude-code" && relative(root, path).startsWith("agents/")) next = next.replace(AGENT_MODEL, "$1model: $2\n");
    if (next !== text) writeFileSync(path, next);
    const at = `${tree}/${relative(root, path)}`;
    if (NAME !== "pstack" && /pstack:\S/.test(next)) problems.push(`${at} still names the plugin as pstack: after the rename to ${NAME}`);
    for (const [, target] of next.matchAll(SHIPPED_LINK)) {
      if (existsSync(join(CUSTOM, target))) problems.push(`${at} links to custom/${target}, which the trees do not ship. Move it under a skill folder or link to a shipped file`);
    }
  }
}
if (problems.length > 0) stop(problems);

const summary = `pstack ${upstream.version} by ${upstream.author.name}, with custom skills, for Claude Code and Codex.`;
writeFileSync(join(built, "README.md"), `# catuscio-mode

This folder is generated from \`pstack/\` with \`custom/\` laid over it. Do not edit it by hand.

\`claude-code/\` is the plugin that Claude Code installs, and \`codex/\` is the plugin that Codex installs. Both come from the same merged source.

After editing \`custom/\` or updating \`pstack/\`, run \`${COMMAND}\` from the repository root. See [the README](../README.md).
`);
// The marketplace files sit at the repository root, where both hosts look when the source is a GitHub repository.
const root = new Map([
  [".claude-plugin/marketplace.json", json({
    name: MARKETPLACE,
    owner: { name: MARKETPLACE },
    metadata: { description: summary },
    plugins: [{ name: NAME, source: "./catuscio-mode/claude-code", description: summary }],
  })],
  [".agents/plugins/marketplace.json", json({
    name: MARKETPLACE,
    interface: { displayName: MARKETPLACE },
    plugins: [{
      name: NAME,
      source: { source: "local", path: "./catuscio-mode/codex" },
      policy: { installation: "AVAILABLE", authentication: "ON_INSTALL" },
      category: "Developer Tools",
    }],
  })],
]);
const stale = [...root].filter(([path, text]) => !existsSync(join(ROOT, path)) || readFileSync(join(ROOT, path), "utf8") !== text).map(([path]) => path);

const snapshot = (dir) => new Map(!existsSync(dir) ? [] : walk(dir).map((path) =>
  [relative(dir, path), { bytes: readFileSync(path), executable: (statSync(path).mode & 0o111) !== 0 }]));
const [want, have] = [snapshot(built), snapshot(OUT)];
const drifted = [...new Set([...want.keys(), ...have.keys()])].sort().filter((path) => {
  const [a, b] = [want.get(path), have.get(path)];
  return !a || !b || !a.bytes.equals(b.bytes) || a.executable !== b.executable;
});
const skills = readdirSync(join(built, "codex", "skills")).length;
const added = new Set(custom.filter((path) => path.startsWith("skills/") && !existsSync(join(PSTACK, "skills", path.split("/")[1]))).map((path) => path.split("/")[1])).size;
if (CHECK) {
  for (const path of [...stale, ...drifted.slice(0, 20).map((path) => `catuscio-mode/${path}`)]) console.log(path);
  if (stale.length + drifted.length > 0) {
    console.log(`catuscio-mode is out of date. Run \`${COMMAND}\`.`);
    process.exit(1);
  }
  console.log(`catuscio-mode is up to date. ${NAME} ${version}`);
} else {
  rmSync(OUT, { recursive: true, force: true });
  cpSync(built, OUT, { recursive: true });
  for (const [path, text] of root) {
    mkdirSync(dirname(join(ROOT, path)), { recursive: true });
    writeFileSync(join(ROOT, path), text);
  }
  console.log(`${NAME} ${version}: ${skills} skills, ${added} of them custom, ${Object.keys(overrides).length} overrides, ${stale.length + drifted.length} files changed`);
}
