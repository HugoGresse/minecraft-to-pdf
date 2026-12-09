// PDF text → start page of every article, found through the "↗" source marker
// that ends each article title.
import type { PageMap } from "./volumes.ts";

const LOOKAHEAD = 5;

const squash = (s: string) =>
  s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().replace(/[^a-z0-9]/g, "");

/** Title markers per page, in reading order. A wrapped title keeps only its
 *  last line before the marker, hence the suffix match below. */
export function titleMarkers(text: string): { page: number; title: string }[] {
  return text.split("\f").flatMap((pageText, i) =>
    pageText
      .split("\n")
      .map((line) => line.match(/^\s*(.*?)\s*↗\s*$/)?.[1])
      .filter((t): t is string => !!t && squash(t).length > 0)
      .map((title) => ({ page: i + 1, title })),
  );
}

export interface Titled {
  anchor: string;
  title: string;
}

export function matchMarkers(expected: Titled[], markers: { page: number; title: string }[]): PageMap {
  const pages: PageMap = {};
  let next = 0;
  for (const marker of markers) {
    const seen = squash(marker.title);
    const hit = expected
      .slice(next, next + LOOKAHEAD)
      .findIndex((e) => squash(e.title) === seen || squash(e.title).endsWith(seen));
    if (hit < 0) continue;
    pages[expected[next + hit].anchor] = marker.page;
    next += hit + 1;
  }
  return pages;
}
