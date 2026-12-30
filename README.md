# Symbolens: annotate LaTeX equations

**A free online editor that adds colored labels and leader lines to any LaTeX equation.** Click a symbol, say what it means, and export an annotated equation as SVG, PDF or PNG.

**[Open Symbolens](https://goodluckjack.github.io/Symbolens/)**. No account and nothing to install.

![Demo: click each symbol in E = mc², type what it means, then export the figure](docs/demo.gif)

Use it to explain a formula in a paper, lecture, slide deck, poster or blog post. It runs in your browser, with no server and no tracking. To work offline, download the single HTML file from [Releases](https://github.com/GoodLuckJack/Symbolens/releases).

If Symbolens saves you time, a star helps other people find it.

## Example

![Annotated equation: Bayes' theorem with a plain-language label on each part](docs/bayes.png)

## What it does

- **Real LaTeX.** Fractions, roots, sums, integrals, matrices, cases and aligned equations.
- **Direct selection.** Click a symbol. Click again to select the larger part around it.
- **Automatic layout.** Labels stay apart, and leader lines do not cross outside the equation.
- **Labels that follow.** Edit the equation and each label stays with its symbol. If a symbol is gone, the label is kept so you can reconnect it.
- **Clean exports.** Editable SVG includes the full document by default. Clear the checkbox to export artwork without the project metadata and source description. Visible content remains.
- **Keyboard access.** Everything except free dragging works without a mouse, and labels can be nudged with the arrow keys.

## Use the PDF in LaTeX

```latex
\usepackage{graphicx}
\includegraphics[width=\linewidth]{symbolens-figure.pdf}
```

## Write a figure as data

A figure is a small JSON file, so scripts and AI agents can write one. See the [JSON Schema](schema/symbolens.schema.json).

```json
{
  "format": "symbolens",
  "version": 1,
  "latex": "E = mc^2",
  "annotations": [
    { "target": { "latex": "c^2" }, "label": "speed of light, squared" }
  ]
}
```

Use **Open** to load it.

## Known limits

- PDF exports outlines when available. System text, including Chinese labels, switches PDF to a lossless 4× raster image on white. The rendering device must have the requested glyphs. SVG fallback text uses the viewer’s fonts.
- Custom macros (`\newcommand`), links, HTML and the `color` package are not supported.
- Labels that you drag by hand can overlap. **Auto layout** resets them.
- Autosave keeps one figure per browser. If two tabs are open, the last change wins.
- Automatic tests run in Chromium, Firefox and WebKit. Safari and PowerPoint have not been tested by hand yet.

## Privacy

Your work is saved in your browser's local storage. A share link contains the whole figure, so anyone who has the link can read it. A hosting provider may keep its own access logs.

## Cite Symbolens

If Symbolens helped with a paper, talk, course or article, please cite it. GitHub also offers **Cite this repository** in the sidebar.

```bibtex
@software{symbolens,
  author  = {{GoodLuckJack}},
  title   = {Symbolens: annotated equations in the browser},
  year    = {2026},
  version = {0.3.3},
  url     = {https://github.com/GoodLuckJack/Symbolens}
}
```

For slides and posts, "Made with Symbolens" and a link is enough. Your figures are yours, and credit on them is optional.

## Credits

Symbolens builds on other people's work:

| Work | Role here | License |
|---|---|---|
| [MathJax](https://www.mathjax.org/) by the MathJax Consortium | Typesets the equations. Included in the app | Apache-2.0 |
| MathJax TeX font | Letter shapes. Included in the app | Apache-2.0, with OFL-1.1 notices kept |
| [esbuild](https://esbuild.github.io/), [TypeScript](https://www.typescriptlang.org/), [Playwright](https://playwright.dev/), [axe-core](https://github.com/dequelabs/axe-core) | Build and test tools. Not included in the app | MIT, Apache-2.0, Apache-2.0, MPL-2.0 |

[annotated_latex_equations](https://github.com/synercys/annotated_latex_equations) and [annotate-equations](https://github.com/st--/annotate-equations) explored annotated equations in LaTeX and TikZ earlier. Symbolens contains no code from either project. Try them if you prefer to work inside LaTeX.

Full license texts are in [THIRD_PARTY_NOTICES.txt](THIRD_PARTY_NOTICES.txt). [PROVENANCE.md](docs/PROVENANCE.md) records how each part was made.

## Development

You need Node.js 22.18 or later.

```sh
npm ci
npm run build
```

Then open `dist/index.html`. It is one file and works offline.

```sh
npm run check   # types, tests, browser tests and release checks
```

See [CONTRIBUTING.md](CONTRIBUTING.md) before you open a pull request.

## License

[MIT](LICENSE). Copyright 2026 GoodLuckJack. Developed with AI assistance. Symbolens is not affiliated with MathJax.
