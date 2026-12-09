// One parent per page: the lowest-depth linker, unless a chapter claims the page
// through its wiki categories (CHAPTER_CATEGORIES).

export interface ParentContext {
  depthOf: (title: string) => number;
  seedRank: Map<string, number>;
  allowRank: Map<string, number>;
  /** Chapter → category pattern; such a chapter only holds pages it claims. */
  chapterCategories: Record<string, RegExp>;
  roots: Set<string>;
}

const collator = new Intl.Collator("fr", { sensitivity: "base" });

export function homeChapter(categories: string[], ctx: ParentContext): string | undefined {
  return Object.entries(ctx.chapterCategories).find(
    ([chapter, pattern]) => ctx.roots.has(chapter) && categories.some((c) => pattern.test(c)),
  )?.[0];
}

function byLinkRank(ctx: ParentContext) {
  const rank = (m: Map<string, number>, t: string) => m.get(t) ?? Infinity;
  return (a: string, b: string) =>
    ctx.depthOf(a) - ctx.depthOf(b) ||
    rank(ctx.allowRank, a) - rank(ctx.allowRank, b) ||
    rank(ctx.seedRank, a) - rank(ctx.seedRank, b) ||
    collator.compare(a, b);
}

export function pickParent(candidates: string[], categories: string[], ctx: ParentContext): string | null {
  const home = homeChapter(categories, ctx);
  if (home) return home;
  const unique = [...new Set(candidates)];
  const unclaimed = unique.filter((c) => !(c in ctx.chapterCategories));
  const pool = unclaimed.length > 0 ? unclaimed : unique;
  return pool.sort(byLinkRank(ctx))[0] ?? null;
}
