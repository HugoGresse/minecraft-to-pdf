// Rendered PDF(s), in book order → data/pagemap.json, used by `assemble --volumes` to cut at the right page.
import { execFile } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import { promisify } from "node:util";
import { matchMarkers, titleMarkers } from "./pagemap.ts";
import type { ContentDoc } from "./types.ts";
import { VOLUME_LAYOUT } from "./config.ts";
import { groupByLayout, preorder } from "./volumes.ts";

const pdfFiles = process.argv.length > 2 ? process.argv.slice(2) : ["dist/minecraft-book.pdf"];
const CONTENT_FILE = "data/content.json";
const PAGEMAP_FILE = "data/pagemap.json";

async function main() {
  const doc: ContentDoc = JSON.parse(await readFile(CONTENT_FILE, "utf8"));
  const texts = await Promise.all(
    pdfFiles.map(async (pdf) => {
      const { stdout } = await promisify(execFile)("pdftotext", [pdf, "-"], { maxBuffer: 512 * 1024 * 1024 });
      return stdout.replace(/\f$/, "");
    }),
  );
  const chapters = pdfFiles.length > 1 ? groupByLayout(doc.tree, VOLUME_LAYOUT).flatMap((v) => v.chapters) : doc.tree;
  const expected = preorder(chapters);
  const pages = matchMarkers(expected, titleMarkers(texts.join("\f")));
  const found = Object.keys(pages).length;
  await writeFile(PAGEMAP_FILE, JSON.stringify(pages, null, 2));
  console.log(`Measured ${found}/${expected.length} articles from ${pdfFiles.join(" + ")} → ${PAGEMAP_FILE}`);
  if (found < expected.length * 0.9) console.warn("  low coverage: volume split falls back to HTML size");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
