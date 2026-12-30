// SPDX-FileCopyrightText: 2026 GoodLuckJack
// SPDX-License-Identifier: MIT

/** The Symbolens document: plain JSON, so people, scripts and agents can write it. */
export type Side = 'auto' | 'above' | 'below';
export type Background = 'white' | 'transparent' | 'dark';
export type TagStyle = 'soft' | 'outline' | 'plain';

export interface Annotation {
  id: string;
  /** The part of the equation, written as LaTeX, and which match to use (0 = first). */
  target: { latex: string; occurrence: number };
  label: string;
  color: number;
  side: Side;
  dx: number;
  dy: number;
}

export interface Style {
  background: Background;
  tag: TagStyle;
  equationSize: number;
  labelSize: number;
  lineWidth: number;
}

export interface Doc {
  format: 'symbolens';
  version: 1;
  latex: string;
  annotations: Annotation[];
  style: Style;
}

export const LIMITS = { latex: 2000, label: 120, annotations: 24, file: 200_000, offset: 2000 };
export const DEFAULT_STYLE: Style = {
  background: 'white', tag: 'soft', equationSize: 56, labelSize: 19, lineWidth: 1.6,
};

/** Each color has a version for light and for dark figures. Both meet WCAG AA for text. */
export const PALETTE = [
  { name: 'Violet', light: '#6041ce', dark: '#b7a6ff' },
  { name: 'Teal', light: '#00756a', dark: '#5fd6c6' },
  { name: 'Rust', light: '#b5431a', dark: '#ffa07a' },
  { name: 'Blue', light: '#1f5fb8', dark: '#8fc0ff' },
  { name: 'Berry', light: '#ab2c6c', dark: '#ff9fcb' },
  { name: 'Olive', light: '#5f6800', dark: '#d3dd6a' },
  { name: 'Graphite', light: '#454a5e', dark: '#c9cddc' },
] as const;

export class DocError extends Error {
  code: string;
  path: string;
  constructor(code: string, path: string, message: string) {
    super(message);
    this.code = code;
    this.path = path;
  }
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

function text(v: unknown, path: string, max: number): string {
  if (typeof v !== 'string') throw new DocError('type', path, `${path} must be text`);
  if (v.length > max) throw new DocError('too-long', path, `${path} is longer than ${max} characters`);
  return v;
}
function num(v: unknown, path: string, min: number, max: number, fallback: number): number {
  if (v === undefined) return fallback;
  if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max)
    throw new DocError('range', path, `${path} must be a number from ${min} to ${max}`);
  return v;
}
function oneOf<T extends string>(v: unknown, path: string, options: readonly T[], fallback: T): T {
  if (v === undefined) return fallback;
  if (!options.includes(v as T)) throw new DocError('option', path, `${path} must be one of: ${options.join(', ')}`);
  return v as T;
}

/** Validate untrusted JSON. Returns a clean copy that holds known fields only. */
export function parseDoc(input: unknown): Doc {
  if (!isRecord(input) || input.format !== 'symbolens') throw new DocError('format', 'format', 'This is not a Symbolens document');
  if (input.version !== 1) throw new DocError('version', 'version', 'This document needs a different version of Symbolens');
  const list = input.annotations ?? [];
  if (!Array.isArray(list)) throw new DocError('type', 'annotations', 'annotations must be a list');
  if (list.length > LIMITS.annotations) throw new DocError('too-many', 'annotations', `Use at most ${LIMITS.annotations} annotations`);
  const ids = new Set<string>();
  const annotations = list.map((a: unknown, i): Annotation => {
    const at = `annotations[${i}]`;
    if (!isRecord(a) || !isRecord(a.target)) throw new DocError('type', at, `${at} needs a target`);
    let id = a.id === undefined ? `a${i + 1}` : text(a.id, `${at}.id`, 40);
    while (!id || ids.has(id)) id = `${id || 'a'}x`.slice(-40);
    ids.add(id);
    return {
      id,
      target: {
        latex: text(a.target.latex, `${at}.target.latex`, LIMITS.latex),
        occurrence: Math.floor(num(a.target.occurrence, `${at}.target.occurrence`, 0, 999, 0)),
      },
      label: text(a.label, `${at}.label`, LIMITS.label),
      color: Math.floor(num(a.color, `${at}.color`, 0, PALETTE.length - 1, i % PALETTE.length)),
      side: oneOf(a.side, `${at}.side`, ['auto', 'above', 'below'], 'auto'),
      dx: num(a.dx, `${at}.dx`, -LIMITS.offset, LIMITS.offset, 0),
      dy: num(a.dy, `${at}.dy`, -LIMITS.offset, LIMITS.offset, 0),
    };
  });
  const s = isRecord(input.style) ? input.style : {};
  return {
    format: 'symbolens', version: 1,
    latex: text(input.latex, 'latex', LIMITS.latex),
    annotations,
    style: {
      background: oneOf(s.background, 'style.background', ['white', 'transparent', 'dark'], DEFAULT_STYLE.background),
      tag: oneOf(s.tag, 'style.tag', ['soft', 'outline', 'plain'], DEFAULT_STYLE.tag),
      equationSize: num(s.equationSize, 'style.equationSize', 24, 120, DEFAULT_STYLE.equationSize),
      labelSize: num(s.labelSize, 'style.labelSize', 10, 40, DEFAULT_STYLE.labelSize),
      lineWidth: num(s.lineWidth, 'style.lineWidth', 0.5, 5, DEFAULT_STYLE.lineWidth),
    },
  };
}

export function toHash(doc: Doc): string {
  const bytes = new TextEncoder().encode(JSON.stringify(doc));
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return '#d=' + btoa(s).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}
export function fromHash(hash: string): Doc | null {
  if (!hash.startsWith('#d=') || hash.length > LIMITS.file) return null;
  const s = atob(hash.slice(3).replaceAll('-', '+').replaceAll('_', '/'));
  return parseDoc(JSON.parse(new TextDecoder().decode(Uint8Array.from(s, (c) => c.charCodeAt(0)))));
}
