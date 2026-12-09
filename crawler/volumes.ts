// Split the book into N volumes at the most balanced boundary, preferring a
// chapter boundary over a cut between two articles of the same chapter.
import type { ContentNode } from "./types.ts";

export type PageMap = Record<string, number>;

/** A cut before `tree[chapter]`, or before `tree[chapter].children[child]`. */
export interface Cut {
  chapter: number;
  child?: number;
}

export interface Volume {
  number: number;
  chapters: ContentNode[];
}

/** Extra cost of a cut, as a share of the whole book: a chapter boundary is
 *  free, a new initial letter in an alphabetical chapter is cheap. */
const PENALTY = { chapter: 0, letter: 0.015, article: 0.04 } as const;
type Boundary = keyof typeof PENALTY;

const initial = (title: string) =>
  title.normalize("NFD").replace(/\p{Diacritic}/gu, "").charAt(0).toUpperCase();

export const preorder = (nodes: ContentNode[]): ContentNode[] =>
  nodes.flatMap((n) => [n, ...preorder(n.children)]);

const htmlSize = (n: ContentNode) => n.sections.reduce((a, s) => a + s.html.length, 0);

/** Weight of each node's own content: page span from a measured PDF when
 *  available, otherwise its HTML size. */
/** A page map is usable when it covers the book and follows its current order. */
export function pageMapFits(tree: ContentNode[], pages?: PageMap): pages is PageMap {
  if (!pages) return false;
  const nodes = preorder(tree);
  const measured = nodes.filter((n) => pages[n.anchor] !== undefined);
  const inOrder = measured.every((n, i) => i === 0 || pages[n.anchor] >= pages[measured[i - 1].anchor]);
  return inOrder && measured.length >= nodes.length * 0.9;
}

export function selfWeights(tree: ContentNode[], pages?: PageMap): Map<string, number> {
  const nodes = preorder(tree);
  const weights = new Map<string, number>();
  if (!pageMapFits(tree, pages)) {
    for (const n of nodes) weights.set(n.anchor, htmlSize(n));
    return weights;
  }
  const measured = nodes.filter((n) => pages[n.anchor] !== undefined);
  const lastPage = Math.max(...measured.map((n) => pages[n.anchor])) + 1;
  for (const n of nodes) weights.set(n.anchor, 0);
  measured.forEach((n, i) => {
    const next = measured[i + 1] ? pages[measured[i + 1].anchor] : lastPage;
    weights.set(n.anchor, Math.max(0, next - pages[n.anchor]));
  });
  return weights;
}

export const subtreeWeight = (n: ContentNode, w: Map<string, number>): number =>
  (w.get(n.anchor) ?? 0) + n.children.reduce((a, c) => a + subtreeWeight(c, w), 0);

interface Candidate {
  cut: Cut;
  before: number;
  boundary: Boundary;
}

function candidates(tree: ContentNode[], w: Map<string, number>): Candidate[] {
  const out: Candidate[] = [];
  let before = 0;
  tree.forEach((chapter, i) => {
    if (i > 0) out.push({ cut: { chapter: i }, before, boundary: "chapter" });
    let inside = before + (w.get(chapter.anchor) ?? 0);
    chapter.children.forEach((child, j) => {
      if (j > 0) {
        const newLetter = initial(child.title) !== initial(chapter.children[j - 1].title);
        out.push({ cut: { chapter: i, child: j }, before: inside, boundary: newLetter ? "letter" : "article" });
      }
      inside += subtreeWeight(child, w);
    });
    before += subtreeWeight(chapter, w);
  });
  return out;
}

export function chooseCuts(tree: ContentNode[], volumes: number, w: Map<string, number>): Cut[] {
  const total = tree.reduce((a, c) => a + subtreeWeight(c, w), 0);
  const all = candidates(tree, w);
  const cuts: Cut[] = [];
  let from = 0;
  for (let k = 1; k < volumes; k++) {
    const target = (total * k) / volumes;
    const cost = (c: Candidate) =>
      Math.abs(c.before - target) + total * PENALTY[c.boundary];
    const pool = all.slice(from, all.length - (volumes - 1 - k));
    if (pool.length === 0) break;
    const best = pool.reduce((a, b) => (cost(b) < cost(a) ? b : a));
    cuts.push(best.cut);
    from = all.indexOf(best) + 1;
  }
  return cuts;
}

const continued = (chapter: ContentNode, children: ContentNode[]): ContentNode => ({
  ...chapter,
  title: `${chapter.title} (suite)`,
  anchor: `${chapter.anchor}--suite`,
  infobox: undefined,
  sections: [],
  indexTerms: [],
  children,
});

export function splitTree(tree: ContentNode[], cuts: Cut[]): Volume[] {
  const volumes: ContentNode[][] = [[]];
  tree.forEach((chapter, i) => {
    const here = cuts.filter((c) => c.chapter === i);
    if (here.some((c) => c.child === undefined)) volumes.push([]);
    const inner = here.flatMap((c) => (c.child === undefined ? [] : [c.child])).sort((a, b) => a - b);
    if (inner.length === 0) {
      volumes.at(-1)!.push(chapter);
      return;
    }
    const bounds = [0, ...inner, chapter.children.length];
    bounds.slice(0, -1).forEach((start, p) => {
      const children = chapter.children.slice(start, bounds[p + 1]);
      if (p === 0) volumes.at(-1)!.push({ ...chapter, children });
      else volumes.push([continued(chapter, children)]);
    });
  });
  return volumes.map((chapters, i) => ({ number: i + 1, chapters }));
}

export const REST_OF_BOOK = "*";

/** Volumes from an explicit chapter list per volume (see VOLUME_LAYOUT). */
export function groupByLayout(tree: ContentNode[], layout: string[][]): Volume[] {
  const named = new Set(layout.flat().filter((t) => t !== REST_OF_BOOK));
  const unknown = [...named].filter((t) => !tree.some((c) => c.title === t));
  if (unknown.length) throw new Error(`VOLUME_LAYOUT names unknown chapters: ${unknown.join(", ")}`);
  const volumes = layout.map((titles, i) => ({
    number: i + 1,
    chapters: tree.filter((c) => (named.has(c.title) ? titles.includes(c.title) : titles.includes(REST_OF_BOOK))),
  }));
  const placed = volumes.reduce((a, v) => a + v.chapters.length, 0);
  if (placed !== tree.length) throw new Error("VOLUME_LAYOUT must place every chapter exactly once");
  return volumes;
}

export function volumeOfAnchor(volumes: Volume[]): Map<string, number> {
  const owner = new Map<string, number>();
  for (const v of volumes) {
    for (const n of preorder(v.chapters)) {
      owner.set(n.anchor, v.number);
      for (const s of n.sections) owner.set(s.anchor, v.number);
    }
  }
  return owner;
}

/** In-book links to another volume lose their page target and name the volume instead. */
export function retargetLinks(html: string, current: number, owner: Map<string, number>): string {
  return html.replace(/href="#([^"]+)"/g, (whole, anchor: string) => {
    const vol = owner.get(anchor);
    return vol === undefined || vol === current ? whole : `data-tome="${vol}"`;
  });
}
