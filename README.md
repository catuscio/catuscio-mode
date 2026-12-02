# catuscio-mode

[pstack](https://github.com/cursor/plugins/tree/main/pstack) by Lauren Tan, packaged as one plugin for Claude Code and Codex, with custom skills added.

`pstack/` is a copy of that folder in [cursor/plugins](https://github.com/cursor/plugins), kept exactly as upstream ships it. Custom skills live in `custom/`. A build merges the two into `catuscio-mode/`, which is what the hosts install.

**Status.** The plugin installs on Claude Code and on Codex CLI 0.167.0, and the build checks and helper tests pass. No end-to-end playbook run has been recorded yet.

## Install

Claude Code:

```sh
claude plugin marketplace add catuscio/catuscio-mode
claude plugin install catuscio-mode@catuscio
```

Codex:

```sh
codex plugin marketplace add catuscio/catuscio-mode
codex plugin add catuscio-mode@catuscio
```

## Use

Run `setup-pstack` once to choose a model for each role. Then start each task with `go`.

| | Claude Code | Codex |
| --- | --- | --- |
| Set up models | `/catuscio-mode:setup-pstack` | `$catuscio-mode:setup-pstack` |
| Start a task | `/catuscio-mode:go <task>` | `$catuscio-mode:go <task>` |
| Any other skill | `/catuscio-mode:<skill>` | `$catuscio-mode:<skill>` |

`go` is a short name for pstack's `poteto-mode`, which also stays available under its own name. The [pstack guide](pstack/docs/guide/README.md) explains the skills. Where the guide says `/poteto-mode`, type `/catuscio-mode:go`.

## What differs from pstack

- **Codex support.** Upstream ships a Claude Code tree only. This build adds a Codex tree, with an adapter that maps pstack's Cursor names to Codex tools and a sidecar per skill that keeps manual skills out of Codex's automatic list.
- **One plugin name.** The plugin is `catuscio-mode` on both hosts, so every command takes that prefix.
- **Cursor-only steps are skipped.** Cursor Automations, Bugbot, and cloud agents have no equivalent. A step that needs one prints a one-line notice and the run continues.
- **Custom skills.** `go` starts a task. `cross-seat` gives one review seat to the other vendor's CLI and stays off until you turn it on.
- **Statechart renderer.** `statechart` gets `scripts/catuscio-render.mjs`, which renders each chart to an SVG, a one-page light PDF, and a light PNG, and opens it in Preview or a cmux browser split. A section added to the end of its `SKILL.md` tells the agent to use it.
- **One fix to the Claude Code tree.** The `poteto-agent` file names `model: opus` in place of a Cursor model slug that Claude Code cannot run ([cursor/plugins#1270](https://github.com/cursor/plugins/issues/1270)).

## Layout

| Path | What it is | Edit it? |
| --- | --- | --- |
| `pstack/` | A copy of upstream pstack. `upstream.json` names the commit it came from | No |
| `custom/` | Custom skills, the Codex adapter, overrides, and additions to pstack files | Yes |
| `catuscio-mode/` | The build output: `claude-code/` and `codex/` | No, it is generated |
| `scripts/build-catuscio-mode.mjs` | The build | |
| `scripts/generate-catuscio-trees.mjs` | A copy of upstream's tree generator that also renders Codex | |
| `scripts/sync-upstream.sh` | Copies `pstack/` from upstream and rebuilds | |

## Add a skill

1. Write `custom/skills/<name>/SKILL.md`. Put its scripts under `custom/skills/<name>/scripts/`.
2. For a skill that should run only from a command, set `disable-model-invocation: true` in the frontmatter. The build writes the Codex sidecar.
3. Commit and push. A workflow rebuilds `catuscio-mode/` and commits the result. To build locally first, run `node scripts/build-catuscio-mode.mjs`.

To add a file to a pstack skill, put it at the same path under `custom/`, as `custom/skills/statechart/scripts/catuscio-render.mjs`. A path that pstack does not have needs no record. If upstream later adds a file at that path, the build stops.

To add text to the end of a pstack file, put the text at the same path under `custom/appendix/`, and list in `custom/appendix.json` the text of the pstack file that your addition depends on. Upstream can keep changing the rest of the file. The build stops only when that text is gone, so you can check the addition against the change. Prefer this to an override for a file that upstream changes often.

To change a pstack file, put your version at the same path under `custom/` and record it in `custom/overrides.json` with the hash that the build prints. The build stops when upstream later changes that file, so the change is not lost.

## Updates

A [workflow](.github/workflows/sync-upstream.yml) copies `pstack/` from cursor/plugins once a day, rebuilds, runs the checks, and pushes. It stops without pushing when:

- upstream changed a file that `custom/` overrides,
- upstream removed text that a `custom/appendix/` file depends on,
- upstream changed its generator in a way the copy here lacks, or
- a pstack skill uses a Cursor name that the Codex adapter has no row for.

Fix the cause, then rerun the workflow or run `sh scripts/sync-upstream.sh` locally and push.

Each build has the version `<pstack version>-build.h<hash>`. The hash covers everything the build reads, so any change to pstack or to `custom/` gives a new version, and a host sees it as an update.

To receive a new build:

- **Claude Code.** Run `claude plugin update catuscio-mode@catuscio`. For automatic updates, set `"autoUpdate": true` on the `catuscio` entry under `extraKnownMarketplaces` in `~/.claude/settings.json`, or run `/plugin`, open the Marketplaces tab, select `catuscio`, and turn auto-update on. Claude Code then refreshes the marketplace shortly after a session starts, and the new version loads on the next launch.
- **Codex.** Run `codex plugin marketplace upgrade catuscio`. It refreshes the marketplace and the installed plugin.

## Develop

```sh
node scripts/build-catuscio-mode.mjs           # rebuild catuscio-mode/
node scripts/build-catuscio-mode.mjs --check   # verify the output is current and every override still holds
node --test scripts/test/                      # helper tests, Node 24.22+ or 26.10+
sh scripts/sync-upstream.sh                    # copy pstack from upstream, rebuild, check, and commit
```

## Credits and license

MIT. See [LICENSE](LICENSE).

- pstack is by Lauren Tan and lives in [cursor/plugins](https://github.com/cursor/plugins). `pstack/` here is an unmodified copy.
- `scripts/generate-catuscio-trees.mjs` is derived from `scripts/generate-pstack-harness-trees.mjs` in cursor/plugins.
- The Codex adapter, its session-history helpers, and their tests come from [cursor/plugins#1143](https://github.com/cursor/plugins/pull/1143) by alainkaiser.
