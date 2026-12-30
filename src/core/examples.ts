// SPDX-FileCopyrightText: 2026 GoodLuckJack
// SPDX-License-Identifier: MIT

import { DEFAULT_STYLE, type Doc } from './document.ts';

/** Standard textbook formulas. All explanations were written for this project. */
type Note = [latex: string, label: string, occurrence?: number];
const make = (latex: string, notes: Note[]): Doc => ({
  format: 'symbolens', version: 1, latex, style: { ...DEFAULT_STYLE },
  annotations: notes.map(([t, label, occurrence = 0], i) => ({
    id: `a${i + 1}`, target: { latex: t, occurrence }, label, color: i, side: 'auto', dx: 0, dy: 0,
  })),
});
export const EXAMPLES: { name: string; group: string; doc: Doc }[] = [
  { group: 'Probability', name: 'Bayes’ theorem', doc: make('P(H \\mid E) = \\frac{P(E \\mid H)\\, P(H)}{P(E)}', [['P(H\\mid E)', 'belief after the evidence'], ['P(E\\mid H)', 'how well the idea predicts it'], ['P(H)', 'belief before'], ['P(E)', 'how likely the evidence is']]) },
  { group: 'Probability', name: 'Normal distribution', doc: make('f(x) = \\frac{1}{\\sigma\\sqrt{2\\pi}}\\, e^{-\\frac{(x-\\mu)^2}{2\\sigma^2}}', [['\\frac{1}{\\sigma\\sqrt{2\\pi}}', 'makes the total area 1'], ['(x-\\mu)^2', 'squared distance from the mean'], ['2\\sigma^2', 'spread of the curve']]) },
  { group: 'Machine learning', name: 'Attention', doc: make('\\operatorname{Attention}(Q,K,V) = \\operatorname{softmax}\\!\\left(\\frac{QK^{T}}{\\sqrt{d_k}}\\right)V', [['QK^{T}', 'match queries with keys'], ['\\sqrt{d_k}', 'keeps scores in a stable range'], ['\\operatorname{softmax}', 'turns scores into weights'], ['V', 'values to blend', 1]]) },
  { group: 'Machine learning', name: 'Softmax', doc: make('p_i = \\frac{e^{z_i}}{\\sum_{j=1}^{K} e^{z_j}}', [['p_i', 'probability of class $i$'], ['e^{z_i}', 'makes every score positive'], ['\\sum_{j=1}^{K} e^{z_j}', 'total over all $K$ classes']]) },
  { group: 'Machine learning', name: 'Gradient descent', doc: make('\\theta_{t+1} = \\theta_t - \\eta\\, \\nabla L(\\theta_t)', [['\\theta_{t+1}', 'updated parameters'], ['\\theta_t', 'current parameters'], ['\\eta', 'step size'], ['\\nabla L(\\theta_t)', 'steepest uphill direction']]) },
  { group: 'Machine learning', name: 'Cross-entropy loss', doc: make('L = -\\sum_{i=1}^{N} y_i \\log \\hat{y}_i', [['\\sum_{i=1}^{N}', 'add up every class'], ['y_i', 'true answer'], ['\\hat{y}_i', 'predicted probability']]) },
  { group: 'Algebra and analysis', name: 'Quadratic formula', doc: make('x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}', [['\\pm', 'two solutions'], ['b^2-4ac', 'discriminant: decides how many are real'], ['2a', 'scales by the leading term']]) },
  { group: 'Algebra and analysis', name: 'Euler’s identity', doc: make('e^{i\\pi} + 1 = 0', [['e^{i\\pi}', 'half a turn around the unit circle'], ['1', 'back to the start'], ['0', 'they cancel exactly']]) },
  { group: 'Algebra and analysis', name: 'Fourier transform', doc: make('\\hat{f}(\\xi) = \\int_{-\\infty}^{\\infty} f(x)\\, e^{-2\\pi i x \\xi}\\, dx', [['\\hat{f}(\\xi)', 'amount of frequency $\\xi$'], ['f(x)', 'original signal'], ['e^{-2\\pi i x\\xi}', 'wave that probes the signal']]) },
  { group: 'Algebra and analysis', name: 'Least squares', doc: make('\\hat{\\beta} = (X^{T}X)^{-1} X^{T} y', [['\\hat{\\beta}', 'best-fit coefficients'], ['(X^{T}X)^{-1}', 'corrects for related inputs'], ['X^{T}y', 'how inputs line up with the target']]) },
  { group: 'Physics', name: 'Mass–energy equivalence', doc: make('E = mc^2', [['E', 'energy'], ['m', 'mass'], ['c^2', 'speed of light, squared']]) },
  { group: 'Physics', name: 'Schrödinger equation', doc: make('i\\hbar \\frac{\\partial}{\\partial t}\\Psi = \\hat{H}\\Psi', [['\\frac{\\partial}{\\partial t}', 'change over time'], ['\\Psi', 'state of the system'], ['\\hat{H}', 'total energy operator']]) },
];
export const blank = (): Doc => make('', []);
