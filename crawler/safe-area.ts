// Words printed outside the safety margin, read from `pdftotext -bbox` output
// (points, origin at the top left of the media box).
export const SAFETY_PT = 36;

export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** Media and trim boxes in PDF space (origin bottom left) → the safe area in
 *  pdftotext space: the trim box less the safety margin. */
export function safeArea(media: Box, trim: Box, margin = SAFETY_PT): Box {
  return {
    x0: trim.x0 - media.x0 + margin,
    x1: trim.x1 - media.x0 - margin,
    y0: media.y1 - trim.y1 + margin,
    y1: media.y1 - trim.y0 - margin,
  };
}

const TOLERANCE_PT = 0.5;

/** Page number → first word outside `safe`, with how many words are. */
export function wordsOutside(bboxHtml: string, safe: Box): Map<number, { count: number; first: string }> {
  const out = new Map<number, { count: number; first: string }>();
  let page = 0;
  for (const line of bboxHtml.split("\n")) {
    if (line.includes("<page ")) {
      page++;
      continue;
    }
    const m = line.match(/xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">([^<]*)/);
    if (!m) continue;
    const [x0, y0, x1, y1] = m.slice(1, 5).map(Number);
    const outside =
      x0 < safe.x0 - TOLERANCE_PT || x1 > safe.x1 + TOLERANCE_PT || y0 < safe.y0 - TOLERANCE_PT || y1 > safe.y1 + TOLERANCE_PT;
    if (!outside) continue;
    const seen = out.get(page);
    out.set(page, { count: (seen?.count ?? 0) + 1, first: seen?.first ?? m[5] });
  }
  return out;
}

export function parseBox(pdfinfo: string, name: "MediaBox" | "TrimBox"): Box | undefined {
  const m = pdfinfo.match(new RegExp(`${name}:\\s+(-?[\\d.]+)\\s+(-?[\\d.]+)\\s+(-?[\\d.]+)\\s+(-?[\\d.]+)`));
  if (!m) return undefined;
  const [x0, y0, x1, y1] = m.slice(1).map(Number);
  return { x0, y0, x1, y1 };
}
