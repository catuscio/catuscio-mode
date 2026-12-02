#!/usr/bin/env node

// Renders each statechart .mmd file to an SVG, a one-page PDF, and a PNG beside it, then opens the result.
// It follows ../references/render.md, which upstream owns: the Pele version and the CSS come from that file at run time, so an upstream change to them reaches this script without an edit here.
// Usage: node catuscio-render.mjs CHART.mmd... [--open preview|cmux|none]

import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { homedir, platform, tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const GUIDE = join(dirname(fileURLToPath(import.meta.url)), "..", "references", "render.md");
// render.md asks for these options because Pele's defaults are too small for a 500-state chart. scripts/test/catuscio-render.test.mjs stops the sync when render.md asks for others.
export const OPTIONS = { limit: 1_000_000, outputLimit: 8_000_000, maxEdges: 10_000 };
const DARK = /prefers-color-scheme:\s*dark/g;

export function readGuide(text) {
  const css = text.match(/```css\n([\s\S]*?)\n```/)?.[1];
  const pele = text.match(/`pele@(\d+\.\d+\.\d+)`/)?.[1];
  if (!css || !pele) throw new Error(`${GUIDE} no longer has a \`pele@x.y.z\` version and a css block. Update catuscio-render.mjs to match it.`);
  return { css, pele };
}

// The SVG keeps the guide's light and dark rules, so it follows the viewer. The PDF and the PNG are for documents and chat, where a dark chart reads badly, so they are always light.
export function styled(svg, css) {
  return svg.replace(/(<svg\b[^>]*>)/, `$1<style>${css}</style>`);
}

export function printPage(svg) {
  const width = Math.ceil(Number(svg.match(/<svg\b[^>]*\bwidth="([\d.]+)"/)?.[1])) + 2;
  const height = Math.ceil(Number(svg.match(/<svg\b[^>]*\bheight="([\d.]+)"/)?.[1])) + 2;
  if (!width || !height) throw new Error("the SVG has no width and height");
  // An inline SVG leaves a line-height gap under it that spills onto a second, empty PDF page. A block SVG in a body of the page's exact size does not.
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>@page{size:${width}px ${height}px;margin:0}html,body{margin:0;width:${width}px;height:${height}px;overflow:hidden}svg{display:block;max-width:none!important}</style></head><body>${svg.replace(DARK, "prefers-color-scheme: never")}</body></html>`;
  return { html, width, height };
}

async function loadPele(version) {
  const prefix = join(process.env.XDG_CACHE_HOME ?? join(homedir(), ".cache"), "catuscio-mode", `pele-${version}`);
  if (!existsSync(join(prefix, "node_modules", "pele", "package.json"))) {
    mkdirSync(prefix, { recursive: true });
    const npm = spawnSync("npm", ["install", "--prefix", prefix, "--no-save", "--silent", `pele@${version}`], { stdio: "inherit" });
    if (npm.status !== 0) throw new Error(`npm could not install pele@${version} into ${prefix}`);
  }
  return import(pathToFileURL(createRequire(join(prefix, "noop.js")).resolve("pele")).href);
}

function findChrome() {
  const candidates = [
    process.env.CHROME,
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Chromium.app/Contents/MacOS/Chromium",
    "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
  ];
  for (const path of candidates) if (path && existsSync(path)) return path;
  for (const name of ["google-chrome", "chromium", "chromium-browser"]) {
    const which = spawnSync("which", [name], { encoding: "utf8" });
    if (which.status === 0) return which.stdout.trim();
  }
  return null;
}

function chrome(binary, args) {
  const profile = mkdtempSync(join(tmpdir(), "catuscio-render-profile-"));
  try {
    const run = spawnSync(binary, ["--headless=new", "--disable-gpu", `--user-data-dir=${profile}`, ...args], { encoding: "utf8" });
    if (run.status !== 0) throw new Error(`Chrome failed: ${run.stderr.trim()}`);
  } finally {
    rmSync(profile, { recursive: true, force: true });
  }
}

async function main(argv) {
  const at = argv.indexOf("--open");
  const open = at === -1 ? (platform() === "darwin" ? "preview" : "none") : argv[at + 1];
  const files = argv.filter((_, i) => at === -1 || (i !== at && i !== at + 1));
  if (files.length === 0 || !["preview", "cmux", "none"].includes(open)) {
    console.error("Usage: node catuscio-render.mjs CHART.mmd... [--open preview|cmux|none]");
    return 2;
  }
  const { css, pele } = readGuide(readFileSync(GUIDE, "utf8"));
  const { render } = await loadPele(pele);
  const browser = findChrome();
  const opened = [];
  for (const file of files.map((file) => resolve(file))) {
    const base = file.replace(/\.mmd$/, "");
    let svg;
    try {
      svg = styled(render(readFileSync(file, "utf8"), OPTIONS).svg, css);
    } catch (error) {
      console.error(`Pele could not render ${file}: ${error.message}`);
      return 1;
    }
    writeFileSync(`${base}.svg`, svg);
    console.log(`${base}.svg`);
    if (!browser) {
      console.log("No Chrome, Chromium, or Edge found, so there is no PDF or PNG. Set CHROME to a Chromium binary to make them.");
      opened.push(`${base}.svg`);
      continue;
    }
    const { html, width, height } = printPage(svg);
    const page = join(mkdtempSync(join(tmpdir(), "catuscio-render-")), "page.html");
    writeFileSync(page, html);
    try {
      chrome(browser, ["--no-pdf-header-footer", `--print-to-pdf=${base}.pdf`, pathToFileURL(page).href]);
      chrome(browser, ["--hide-scrollbars", "--force-device-scale-factor=2", `--window-size=${width},${height}`, `--screenshot=${base}.png`, pathToFileURL(page).href]);
    } finally {
      rmSync(dirname(page), { recursive: true, force: true });
    }
    console.log(`${base}.pdf`);
    console.log(`${base}.png`);
    opened.push(existsSync(`${base}.pdf`) ? `${base}.pdf` : `${base}.svg`);
  }
  if (open === "preview" && platform() === "darwin") spawnSync("open", ["-a", "Preview", ...opened], { stdio: "inherit" });
  if (open === "cmux") for (const file of files) spawnSync("cmux", ["browser", "open-split", pathToFileURL(resolve(file).replace(/\.mmd$/, ".svg")).href], { stdio: "inherit" });
  return 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).then((code) => process.exit(code), (error) => {
    console.error(error.message);
    process.exit(1);
  });
}
