# Provenance

This record states where the project came from. Keep it factual. Add an entry for each major change.

| Part | Date | Source of the idea | Written by | Third-party code |
|---|---|---|---|---|
| Interface direction, logo and most icons | 2026-12-29 | "Symbolens Studio" prototype, directed by the project owner | OpenAI ChatGPT, then revised by Anthropic Claude | None known |
| Selection of equation parts (`src/core/targets.ts`) | 2026-12-29 | MathJax's documented `data-latex` output attributes | Anthropic Claude | None |
| Label layout (`src/core/layout.ts`) | 2026-12-29 | Isotonic regression by pool adjacent violators, a standard published method, plus a bend-ranking rule designed for this project | Anthropic Claude | None |
| PDF writer (`src/core/pdf.ts`) | 2026-12-29 | Public PDF 1.4 and SVG path specifications | Anthropic Claude | None |
| Interface, export and tests | 2026-12-29 | Project specification | Anthropic Claude | None |
| Examples | 2026-12-29 | Standard textbook formulas. Explanations written for this project | Anthropic Claude | None |
| Math typesetting | 2026-12-29 | MathJax 4 | The MathJax Consortium | Used as unmodified packages. See `THIRD_PARTY_NOTICES.txt` |

## Method

- No source code of other equation annotation tools was opened or copied for the 0.3.0 code.
- No source files were copied from other projects. Third-party code comes only from npm packages.
- AI tools can produce text that resembles existing code. No automated similarity search has been run.

## Font decision

MathJax's default font set, New Computer Modern, ships on npm without a license file. The build leaves it out and uses the original MathJax TeX font. The reasons and both license texts are in `licenses/`.

## 0.3.1 and 0.3.2

OpenAI Codex refined the 0.3.0 editor: quick styles, export preview, source removal, image PDF, saving and tests. The image PDF writer extends this project's own PDF structure and uses the browser's compression. Anthropic Claude reviewed 0.3.1 and prepared 0.3.2. No packages were added and no code was copied from other projects.

## 0.3.3

Anthropic Claude recorded `demo.gif` from the app itself and made `social.png` from the app's own export and logo. No packages were added.

## Human review

The project owner directed the design and approved the release. No line-by-line human code review has been recorded.
