// Characters none of the book fonts (Georgia, STIX Two Text, Apple Symbols)
// can draw fall back to colour-emoji or "last resort" system fonts, which
// printers reject as non-embedded. They are replaced by drawable equivalents.
import type { CheerioAPI } from "cheerio";

const REPLACEMENTS: [RegExp, string][] = [
  [/[\u{1F538}\u{1F539}]/gu, "◆"],
  [/⸱/g, "·"],
  [/⸻/g, "—"],
  [/。/g, "."],
  [/[￼︎️‍]/g, ""],
  [/[\u{1F000}-\u{1FAFF}]/gu, ""],
];

export function printableText(text: string): string {
  return REPLACEMENTS.reduce((out, [pattern, to]) => out.replace(pattern, to), text);
}

export function replaceUnprintableGlyphs($: CheerioAPI): void {
  $("*")
    .contents()
    .filter((_, n) => n.type === "text")
    .each((_, n) => {
      const node = n as unknown as { data: string };
      const fixed = printableText(node.data);
      if (fixed !== node.data) node.data = fixed;
    });
}
