---
name: cross-seat
description: Turn on, turn off, or run a review seat on the other vendor's CLI. Use for /cross-seat, or when a pstack model role has the value cli:codex or cli:claude.
disable-model-invocation: true
---

# Cross seat

A panel of one model family shares that family's blind spots. This skill gives one seat of a panel to the other vendor's CLI. In Claude Code the seat runs on Codex, and in Codex the seat runs on Claude Code. It is off until the user turns it on.

It applies to two seats only:

- one reviewer of [interrogate](../interrogate/SKILL.md)
- the cross-judge of [arena](../arena/SKILL.md)

A panel gets at most one cross seat.

## Turn it on

1. Check that the other CLI runs. `codex --version` in Claude Code, `claude --version` in Codex.
2. Tell the user that each seat is a real call on the other CLI's plan, and get a yes.
3. In the model sheet that `setup-pstack` wrote, set the role's value to `cli:codex` or `cli:claude`. For interrogate reviewers, replace one entry of the panel and keep the others.
4. In Claude Code only, write `~/.claude/rules/pstack-cross-seat.md` with these two lines, with the absolute path of this file in place of `<this file>`:

   ```
   A pstack model role with the value `cli:codex` is a cross seat.
   Read <this file> and run that seat as it says.
   ```

Running `setup-pstack` again rewrites the model sheet and drops the `cli:` value. Set it again afterward.

## Turn it off

Put the role's earlier value back in the model sheet. In Claude Code, delete `~/.claude/rules/pstack-cross-seat.md`.

## Run a seat

1. Write the seat's brief to a file. Give it the same brief the other seats of the panel get, with every path absolute.
2. Give the seat its own directory. An interrogate reviewer has to run its own repro, so make it a git worktree. A judge only reads, so the directory that holds the outputs is enough.
3. Run the script. `<dir>` is the folder that holds this file.

   ```sh
   node <dir>/scripts/cross-seat.mjs --cli <codex|claude> --brief <brief file> --cwd <seat directory> --out <answer file>
   ```

   Add `--write` for an interrogate reviewer on Codex. Codex then lets the seat write inside its directory and nowhere else. A Claude Code seat only reads, so it cannot run a repro. Run its repro yourself before you accept a finding from it.
4. The script prints one JSON line. When `status` is `ok`, read the answer file and treat it as that seat's result.
5. On any other status, drop the seat and write `Skipped: cross seat. <reason>.` in your reply. Never fill the seat with the session's own model. For arena, follow its rule for a missing cross-judge.

When `status` is `needs-approval`, an API key is set and the call would bill it. Ask the user before you pass `--allow-api-key`.
