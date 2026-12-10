/**
 * The app's typographic signs on the static pages (docs/design/design-concept.md, 4.4–4.6;
 * wireframe 4.7), as HTML: the ring sign of a state (the shapes of
 * src/components/status/StatusGlyph.tsx), the note (an aside between two hairlines with a lead
 * word) and the outline tag. Inline SVG with presentation attributes and classes, coloured by
 * landing.css: the pages' Content-Security-Policy allows no inline styles.
 */
import { escapeHtml } from './html.ts';

export type SignKind = 'done' | 'info' | 'warning' | 'failed';

/** The marks inside the 16 × 16 box, as in StatusGlyph. */
const MARKS: Record<SignKind, string> = {
  done: '<circle cx="8" cy="8" r="6.4"/><path d="m5.2 8.2 1.9 1.9 3.8-4.1" stroke-width="1.5"/>',
  info: '<circle cx="8" cy="8" r="6.4"/><path d="M8 7.3v3.7" stroke-width="1.4"/><circle cx="8" cy="5" r="0.85" fill="currentColor" stroke="none"/>',
  warning:
    '<path d="M8 2.2 14.3 13.2H1.7z"/><path d="M8 6.4v3.1" stroke-width="1.4"/><circle cx="8" cy="11.3" r="0.8" fill="currentColor" stroke="none"/>',
  failed:
    '<circle cx="8" cy="8" r="6.4"/><path d="M8 4.7v3.9" stroke-width="1.5"/><circle cx="8" cy="11" r="0.9" fill="currentColor" stroke="none"/>',
};

/**
 * The sign of a state: a fine ring with a mark, 16 px, always next to a word that says the
 * state, so it is hidden from screen readers. `extraClass` names it for the place it stands in.
 */
export function sign(kind: SignKind, extraClass = ''): string {
  const cls = extraClass ? `sign ${extraClass}` : 'sign';
  return `<svg class="${cls}" data-kind="${kind}" viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${MARKS[kind]}</svg>`;
}

/**
 * A note: the sign, a lead word in the display face ("Tip.") and one or two sentences (HTML) in
 * secondary text, between two hairlines; at most one link in it. `failed` is for real errors
 * only (its line and lead turn red).
 */
export function note(
  lead: string,
  html: string,
  { kind = 'info', extraClass = '' }: { kind?: SignKind; extraClass?: string } = {}
): string {
  const cls = extraClass ? `note-aside ${extraClass}` : 'note-aside';
  return `<p class="${cls}" data-kind="${kind}">${sign(kind)}<span class="note-text"><strong class="note-lead">${escapeHtml(lead)}</strong> ${html}</span></p>`;
}

/** An outline tag, for a category, a label or a role: "Getting started", "Recommended". */
export function tag(text: string): string {
  return `<span class="tag">${escapeHtml(text)}</span>`;
}

/** A list of what a plan includes: each line after the sign of "done". */
export function includedList(itemsHtml: string[]): string {
  return `<ul class="checks included">${itemsHtml
    .map((item) => `<li>${sign('done')}<span>${item}</span></li>`)
    .join('')}</ul>`;
}
