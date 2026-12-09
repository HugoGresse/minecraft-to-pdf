// BFS crawl from seeds → cached raw JSON + link graph (PRD §3, §4.1, M0/M1).
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { fetchPage } from "./mwapi.ts";
import {
  CRAWL_DEPTH,
  CRAWL_EXPAND,
  DENY_LIST,
  SEEDS,
  TEST_MAX_PAGES,
  TEST_MODE,
} from "./config.ts";
import type { RawPage } from "./types.ts";

const RAW_DIR = "data/raw";
const GRAPH_FILE = "data/graph.json";

const rawPath = (title: string) => `${RAW_DIR}/${encodeURIComponent(title)}.json`;

async function loadCached(title: string): Promise<RawPage | null> {
  const path = rawPath(title);
  if (!existsSync(path)) return null;
  try {
    return JSON.parse(await readFile(path, "utf8")) as RawPage;
  } catch {
    return null;
  }
}

async function getPage(title: string, depth: number): Promise<RawPage | null> {
  const cached = await loadCached(title);
  if (cached) {
    // Keep the shallowest depth at which we reached this page.
    cached.depth = Math.min(cached.depth, depth);
    return cached;
  }
  if (TEST_MODE) {
    // Test mode prefers cache, but will still fetch to populate it.
  }
  const page = await fetchPage(title, depth);
  if (page) await writeFile(rawPath(page.title), JSON.stringify(page, null, 2));
  return page;
}

async function main() {
  await mkdir(RAW_DIR, { recursive: true });
  const deny = new Set(DENY_LIST);
  const expand = new Set(CRAWL_EXPAND);
  const mayExpand = (title: string, depth: number) =>
    depth < CRAWL_DEPTH && (depth > 0 || expand.size === 0 || expand.has(title));

  const visited = new Map<string, RawPage>();
  const queue: { title: string; depth: number }[] = SEEDS.map((t) => ({
    title: t,
    depth: 0,
  }));
  const enqueued = new Set(SEEDS);

  console.log(
    `Crawl start — depth=${CRAWL_DEPTH}, ${SEEDS.length} seeds` +
      (expand.size ? `, expand only: ${[...expand].join(", ")}` : "") +
      (TEST_MODE ? `, TEST_MODE cap=${TEST_MAX_PAGES}` : ""),
  );

  while (queue.length > 0) {
    if (TEST_MODE && visited.size >= TEST_MAX_PAGES) {
      console.log(`Test cap reached (${TEST_MAX_PAGES}); stopping BFS.`);
      break;
    }
    const { title, depth } = queue.shift()!;
    if (deny.has(title) || visited.has(title)) continue;

    const page = await getPage(title, depth);
    if (!page) {
      console.warn(`  miss: ${title}`);
      continue;
    }
    if (visited.has(page.title)) continue; // redirect collapsed onto a visited page
    visited.set(page.title, page);
    process.stdout.write(
      `\r  [${visited.size}] d${depth} ${page.title.slice(0, 50).padEnd(50)}`,
    );

    if (mayExpand(page.title, depth)) {
      for (const link of page.links) {
        if (deny.has(link) || enqueued.has(link)) continue;
        if (TEST_MODE && enqueued.size >= TEST_MAX_PAGES) break;
        enqueued.add(link);
        queue.push({ title: link, depth: depth + 1 });
      }
    }
  }
  process.stdout.write("\n");

  const nodes = [...visited.values()].map((p) => ({
    title: p.title,
    depth: p.depth,
    revid: p.revid,
    sourceUrl: p.sourceUrl,
    links: p.links,
    file: rawPath(p.title),
  }));

  await writeFile(
    GRAPH_FILE,
    JSON.stringify(
      {
        meta: {
          testMode: TEST_MODE,
          depth: CRAWL_DEPTH,
          seeds: SEEDS,
          pageCount: nodes.length,
          generatedAt: new Date().toISOString(),
        },
        nodes,
      },
      null,
      2,
    ),
  );

  console.log(`\nCrawled ${nodes.length} pages → ${GRAPH_FILE}`);
  printEstimate(nodes);
}

/** M0 gate: print reconstructed-scope estimate so scope can be sanity-checked. */
function printEstimate(nodes: { title: string; depth: number }[]) {
  const byDepth = new Map<number, number>();
  for (const n of nodes) byDepth.set(n.depth, (byDepth.get(n.depth) ?? 0) + 1);
  console.log("\nScope estimate (pages by depth):");
  for (const [d, c] of [...byDepth.entries()].sort((a, b) => a[0] - b[0])) {
    console.log(`  depth ${d}: ${c} pages`);
  }
  // Rough page-count heuristic: ~1.8 printed A4 pages per article.
  const est = Math.round(nodes.length * 1.8);
  console.log(`Estimated printed pages: ~${est} (heuristic ×1.8)`);
  if (TEST_MODE) console.log("(test mode — curate allow/deny before a full crawl)");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
