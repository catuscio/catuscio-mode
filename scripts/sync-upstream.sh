#!/bin/sh
# Copies pstack/ from cursor/plugins, rebuilds catuscio-mode, checks it, and commits the result.
# It does not push. The workflow pushes after this succeeds.
# NODE picks the Node binary. The helper tests need Node 24.22 or a later 24.x, or Node 26.10 or newer.
set -eu

cd "$(dirname "$0")/.."
NODE="${NODE:-node}"
UPSTREAM="https://github.com/cursor/plugins.git"

"$NODE" -e '
const [major, minor] = process.versions.node.split(".").map(Number);
if (!((major === 24 && minor >= 22) || (major === 26 && minor >= 10) || major > 26)) {
  console.error(`The helper tests need Node 24.22+ (24.x) or 26.10+. Found ${process.versions.node}. Set NODE to a newer binary.`);
  process.exit(1);
}'

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
git clone --quiet --depth 1 --filter=blob:none --sparse "$UPSTREAM" "$work/upstream"
git -C "$work/upstream" sparse-checkout set pstack harness/pstack
commit="$(git -C "$work/upstream" rev-parse HEAD)"

# The generator here is a copy of upstream's. Given upstream's pstack/, it has to render what upstream's own generator wrote into harness/pstack.
if ! "$NODE" scripts/generate-catuscio-trees.mjs --src "$work/upstream/pstack" --out "$work/upstream/harness/pstack" --check; then
  echo "FAIL scripts/generate-catuscio-trees.mjs no longer renders pstack as upstream's generator does. Carry the change in cursor/plugins scripts/generate-pstack-harness-trees.mjs into the copy."
  exit 1
fi

rm -rf pstack
cp -Rp "$work/upstream/pstack" pstack
git add -A pstack
# upstream.json names the upstream commit that pstack/ was copied from. It moves only when pstack/ changed.
if ! git diff --cached --quiet -- pstack; then
  printf '{\n  "repository": "cursor/plugins",\n  "path": "pstack",\n  "commit": "%s"\n}\n' "$commit" > upstream.json
fi

"$NODE" scripts/build-catuscio-mode.mjs
"$NODE" scripts/build-catuscio-mode.mjs --check
"$NODE" --test scripts/test/

git add -A pstack upstream.json catuscio-mode .claude-plugin .agents
if git diff --cached --quiet; then
  echo "Nothing changed."
else
  git commit -m "chore: sync pstack $("$NODE" -p 'require("./pstack/plugin.json").version') and rebuild"
fi
