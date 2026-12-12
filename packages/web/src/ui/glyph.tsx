import type { ReactNode } from 'react';
import { cn } from '../lib/cn';

/*
 * The state glyphs. Each state has its own shape, so that it can be read
 * without colour: a circle with a check, a triangle with a bar, an octagon
 * with a cross, an open ring, a disc with two bars, a dashed ring. They are
 * drawn on a 16px grid and stay legible at 12px.
 */
export type GlyphKind = 'ok' | 'warn' | 'fail' | 'run' | 'wait' | 'none';

/** The colour of what is drawn on top of a filled glyph. */
const ON = 'var(--glyph-on, var(--bg-surface))';

const SHAPES: Record<GlyphKind, ReactNode> = {
  ok: (
    <>
      <circle cx="8" cy="8" r="7" fill="currentColor" />
      <path
        d="M4.8 8.3l2.2 2.2 4.2-4.6"
        fill="none"
        stroke={ON}
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </>
  ),
  warn: (
    <>
      <path
        d="M8 1.2 15.4 14H.6z"
        fill="currentColor"
        stroke="currentColor"
        strokeWidth="1"
        strokeLinejoin="round"
      />
      <path d="M8 6v3.6" stroke={ON} strokeWidth="1.7" strokeLinecap="round" />
      <circle cx="8" cy="11.9" r="1" fill={ON} />
    </>
  ),
  fail: (
    <>
      <path d="M5.1 1h5.8L15 5.1v5.8L10.9 15H5.1L1 10.9V5.1z" fill="currentColor" />
      <path
        d="M5.6 5.6l4.8 4.8M10.4 5.6l-4.8 4.8"
        fill="none"
        stroke={ON}
        strokeWidth="1.7"
        strokeLinecap="round"
      />
    </>
  ),
  run: (
    <>
      <circle
        cx="8"
        cy="8"
        r="6"
        fill="none"
        stroke="currentColor"
        strokeOpacity=".28"
        strokeWidth="2"
      />
      <path
        d="M8 2a6 6 0 0 1 6 6"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </>
  ),
  wait: (
    <>
      <circle cx="8" cy="8" r="7" fill="currentColor" />
      <path d="M6.2 5.3v5.4M9.8 5.3v5.4" stroke={ON} strokeWidth="1.8" strokeLinecap="round" />
    </>
  ),
  none: (
    <circle
      cx="8"
      cy="8"
      r="6"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeDasharray="2.4 2.4"
    />
  ),
};

const COLOUR: Record<GlyphKind, string> = {
  ok: 'text-ok',
  warn: 'text-warn',
  fail: 'text-fail',
  // Work in flight is the only thing that moves.
  run: 'animate-spin text-run',
  wait: 'text-accent [--glyph-on:var(--on-accent)]',
  none: 'text-none',
};

export interface GlyphProps {
  kind: GlyphKind;
  size?: number;
  /** What the glyph says, when no text beside it says the same. */
  label?: string;
  className?: string;
}

export function Glyph({ kind, size = 16, label, className }: GlyphProps) {
  return (
    <svg
      className={cn(COLOUR[kind], className)}
      width={size}
      height={size}
      viewBox="0 0 16 16"
      {...(label === undefined ? { 'aria-hidden': true } : { role: 'img', 'aria-label': label })}
    >
      {SHAPES[kind]}
    </svg>
  );
}
