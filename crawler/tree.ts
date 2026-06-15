// Link graph → hierarchical page tree (PRD §3.1, M2).
import { readFile, writeFile } from "node:fs/promises";
import {
  ALLOW_LIST,
  ORDER_OVERRIDE,
  SEEDS,
  slugify,
} from "./config.ts";
import type { TreeNode } from "./types.ts";

const GRAPH_FILE = "data/graph.json";
const TREE_FILE = "data/tree.json";

interface GraphNode {
  title: string;
  depth: number;
  revid: number;
  sourceUrl: string;
  links: string[];
}

const collator = new Intl.Collator("fr", { sensitivity: "base" });

function makeNode(g: GraphNode, isSeed: boolean): TreeNode {
  return {
    slug: slugify(g.title),
    title: g.title,
    anchor: (isSeed ? "chap-" : "art-") + slugify(g.title),
    sourceUrl: g.sourceUrl,
    revId: g.revid,
    depth: g.depth,
    children: [],
  };
}

async function main() {
  const graph = JSON.parse(await readFile(GRAPH_FILE, "utf8"));
  const nodes: GraphNode[] = graph.nodes;
  const byTitle = new Map(nodes.map((n) => [n.title, n]));
  const seedSet = new Set(SEEDS);
  const seedRank = new Map(SEEDS.map((t, i) => [t, i]));
  const allowRank = new Map(ALLOW_LIST.map((t, i) => [t, i]));

  // Build candidate-parent sets from the link graph (target ← every source linking it).
  const parentsOf = new Map<string, string[]>();
  for (const src of nodes) {
    for (const tgt of src.links) {
      if (!byTitle.has(tgt) || tgt === src.title) continue;
      (parentsOf.get(tgt) ?? parentsOf.set(tgt, []).get(tgt)!).push(src.title);
    }
  }

  // Assign exactly one parent per non-seed node: lowest-depth linker,
  // ties broken by allow-list, then seed order, then collation.
  const childrenMap = new Map<string, string[]>();
  const rootTitles: string[] = [];

  for (const n of nodes) {
    if (n.depth === 0) {
      rootTitles.push(n.title);
      continue;
    }
    const candidates = (parentsOf.get(n.title) ?? []).filter(
      (p) => byTitle.get(p)!.depth < n.depth,
    );
    const chosen = pickParent(candidates, byTitle, seedRank, allowRank);
    if (chosen) {
      (childrenMap.get(chosen) ?? childrenMap.set(chosen, []).get(chosen)!).push(n.title);
    } else {
      // Orphan (parent not retained, e.g. test cap): attach to first seed.
      const fallback = SEEDS[0];
      (childrenMap.get(fallback) ?? childrenMap.set(fallback, []).get(fallback)!).push(n.title);
    }
  }

  // Recursively materialize, sorting children (override → French collation).
  const built = new Set<string>();
  function build(title: string): TreeNode {
    built.add(title);
    const g = byTitle.get(title)!;
    const node = makeNode(g, g.depth === 0);
    const kids = (childrenMap.get(title) ?? []).filter((c) => !built.has(c));
    const ordered = orderChildren(node.slug, kids, byTitle);
    node.children = ordered.map(build);
    return node;
  }

  // Roots = all depth-0 nodes, ordered by seed rank (redirect-renamed seeds last).
  const orderedRoots = rootTitles.sort(
    (a, b) =>
      (seedRank.get(a) ?? Infinity) - (seedRank.get(b) ?? Infinity) ||
      collator.compare(a, b),
  );
  const roots = orderedRoots.map(build);

  await writeFile(TREE_FILE, JSON.stringify(roots, null, 2));

  const total = countNodes(roots);
  console.log(`Tree built: ${roots.length} chapters, ${total} articles → ${TREE_FILE}`);
  for (const r of roots) {
    console.log(`  ${r.title} (${countNodes([r]) - 1} descendants)`);
  }
}

function pickParent(
  candidates: string[],
  byTitle: Map<string, GraphNode>,
  seedRank: Map<string, number>,
  allowRank: Map<string, number>,
): string | null {
  if (candidates.length === 0) return null;
  return [...new Set(candidates)].sort((a, b) => {
    const da = byTitle.get(a)!.depth;
    const db = byTitle.get(b)!.depth;
    if (da !== db) return da - db;
    const aa = allowRank.get(a) ?? Infinity;
    const ab = allowRank.get(b) ?? Infinity;
    if (aa !== ab) return aa - ab;
    const sa = seedRank.get(a) ?? Infinity;
    const sb = seedRank.get(b) ?? Infinity;
    if (sa !== sb) return sa - sb;
    return collator.compare(a, b);
  })[0];
}

function orderChildren(
  parentSlug: string,
  kids: string[],
  byTitle: Map<string, GraphNode>,
): string[] {
  void byTitle;
  const override = ORDER_OVERRIDE[parentSlug];
  if (override) {
    const rank = new Map(override.map((s, i) => [s, i]));
    return [...kids].sort(
      (a, b) =>
        (rank.get(slugify(a)) ?? Infinity) - (rank.get(slugify(b)) ?? Infinity) ||
        collator.compare(a, b),
    );
  }
  return [...kids].sort((a, b) => collator.compare(a, b));
}

function countNodes(nodes: TreeNode[]): number {
  return nodes.reduce((acc, n) => acc + 1 + countNodes(n.children), 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
