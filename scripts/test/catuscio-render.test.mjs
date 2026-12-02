import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { OPTIONS, printPage, readGuide, styled } from "../../catuscio-mode/claude-code/skills/statechart/scripts/catuscio-render.mjs";

// The renderer reads upstream's render guide at run time. These tests run against the built tree, so a daily sync stops when upstream changes the guide in a way the renderer cannot follow.
const guide = readFileSync(new URL("../../catuscio-mode/claude-code/skills/statechart/references/render.md", import.meta.url), "utf8");

test("the render guide still names a Pele version and a css block", () => {
  const { css, pele } = readGuide(guide);
  assert.match(pele, /^\d+\.\d+\.\d+$/);
  assert.match(css, /\.pele\s*\{/);
  assert.match(css, /prefers-color-scheme:\s*dark/);
});

test("the render guide still asks for the options the renderer passes", () => {
  const asked = Object.entries(OPTIONS).map(([key, value]) => `${key}: ${value.toLocaleString("en-US").replaceAll(",", "_")}`).join(", ");
  assert.ok(guide.includes(`{ ${asked} }`), `render.md no longer asks for { ${asked} }`);
});

test("the style block goes first inside the root svg", () => {
  assert.equal(styled('<svg width="10" height="5"><g/></svg>', "a{}"), '<svg width="10" height="5"><style>a{}</style><g/></svg>');
});

test("the print page fits the svg on one light page", () => {
  const { html, width, height } = printPage('<svg width="100.4" height="50"><style>@media (prefers-color-scheme: dark){a{}}</style></svg>');
  assert.equal(width, 103);
  assert.equal(height, 52);
  assert.match(html, /@page\{size:103px 52px;margin:0\}/);
  assert.match(html, /svg\{display:block/);
  assert.doesNotMatch(html, /prefers-color-scheme:\s*dark/);
});

test("the built statechart skill tells the agent to use the renderer", () => {
  const skill = readFileSync(new URL("../../catuscio-mode/claude-code/skills/statechart/SKILL.md", import.meta.url), "utf8");
  assert.match(skill, /## Render for review \(catuscio-mode\)/);
  assert.match(skill, /scripts\/catuscio-render\.mjs/);
});
