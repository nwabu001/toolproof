// Text helpers used by the rules: finding hidden characters, decoding
// smuggled text and making evidence safe to display.

const ZERO_WIDTH = /[​-‏⁠-⁤﻿᠎]/g;
const BIDI = /[‪-‮⁦-⁩]/g;
// Unicode "tag" characters (U+E0000 to U+E007F) can carry invisible ASCII.
const TAG_CHARS = /[\u{E0000}-\u{E007F}]/gu;

export interface HiddenScan {
  zeroWidth: number;
  bidi: number;
  tagChars: number;
  decodedTagText: string;
}

export function scanHidden(text: string): HiddenScan {
  const zeroWidth = (text.match(ZERO_WIDTH) ?? []).length;
  const bidi = (text.match(BIDI) ?? []).length;
  const tags = text.match(TAG_CHARS) ?? [];
  const decodedTagText = tags
    .map((c) => {
      const cp = c.codePointAt(0)! - 0xe0000;
      return cp >= 0x20 && cp < 0x7f ? String.fromCharCode(cp) : "";
    })
    .join("");
  return { zeroWidth, bidi, tagChars: tags.length, decodedTagText };
}

/** Make a string safe and short enough to show as evidence. */
export function evidence(text: string, index = 0, length = 160): string {
  const start = Math.max(0, index - 40);
  let snippet = text.slice(start, start + length);
  snippet = snippet
    .replace(ZERO_WIDTH, "␣")
    .replace(BIDI, "␣")
    .replace(TAG_CHARS, "")
    .replace(/\s+/g, " ")
    .trim();
  return (start > 0 ? "…" : "") + snippet + (start + length < text.length ? "…" : "");
}

/** Find the first match of any pattern and return its index and text. */
export function firstMatch(text: string, patterns: RegExp[]): { index: number; match: string } | null {
  for (const p of patterns) {
    const m = p.exec(text);
    if (m) return { index: m.index, match: m[0] };
  }
  return null;
}

/** True when a string contains characters outside printable ASCII that look like Latin letters. */
export function hasConfusableLetters(name: string): boolean {
  // Cyrillic, Greek and fullwidth forms are the usual homoglyph sources.
  return /[Ͱ-ϿЀ-ӿ＀-￯]/.test(name);
}

export function normalizeName(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]/g, "");
}
