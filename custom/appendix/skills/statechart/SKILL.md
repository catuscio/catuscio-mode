## Render for review (catuscio-mode)

This section is added by catuscio-mode. It changes when and how you render, and nothing else.

Render each chart that you show with `scripts/catuscio-render.mjs`. It follows `references/render.md`: it reads the Pele version and the CSS from that file, so do not repeat those steps by hand.

```sh
node <skill dir>/scripts/catuscio-render.mjs OUT/chart.mmd [OUT/other.mmd ...] [--open preview|cmux|none]
```

- It writes `chart.svg`, `chart.pdf`, and `chart.png` beside each `.mmd` file. The SVG follows the viewer's light or dark theme. The PDF is one page and the PNG is twice the size, and both are always light, for documents and chat.
- On macOS it opens the PDFs in Preview unless you pass `--open`. Pass `--open cmux` to show the SVG in a cmux browser split, or `--open none` in an unattended run.
- It needs Chrome, Chromium, or Edge for the PDF and the PNG. Without one it writes only the SVG and says so. Set `CHROME` to use another Chromium binary.
- The first run installs Pele into `~/.cache/catuscio-mode` and needs the network.

In the hand-off, give the operator the paths of the PDF and the PNG next to the Mermaid text.
