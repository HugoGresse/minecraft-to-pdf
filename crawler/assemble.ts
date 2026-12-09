// content.json → static book.html, or book-1.html … book-N.html with
// `--volumes N` (balanced split) or `--volumes layout` (VOLUME_LAYOUT) + print.css.
import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { escapeHtml, VOLUME_LAYOUT } from "./config.ts";
import { PRINT_CSS } from "./print-css.ts";
import { FR_ASSETS, VENDOR_CSS } from "./wiki-styles.ts";
import { pinFontFamilies, rehostImages } from "./css-utils.ts";
import { SVG_INDEX, useRasterizedSvgs } from "./assets.ts";
import type { ContentDoc, ContentNode } from "./types.ts";
import {
  chooseCuts,
  groupByLayout,
  pageMapFits,
  retargetLinks,
  selfWeights,
  splitTree,
  subtreeWeight,
  volumeOfAnchor,
  type PageMap,
  type Volume,
} from "./volumes.ts";

const CONTENT_FILE = "data/content.json";
const PAGEMAP_FILE = "data/pagemap.json";
const OUT_CSS = "site/print.css";
const outHtml = (volume?: number) => (volume ? `site/book-${volume}.html` : "site/book.html");

type LinkFix = (html: string) => string;
const keepLinks: LinkFix = (html) => html;

type VolumeMode = number | "layout";

function volumeMode(): VolumeMode {
  const i = process.argv.indexOf("--volumes");
  const raw = i >= 0 ? process.argv[i + 1] : process.env.BOOK_VOLUMES;
  if (raw === "layout") return raw;
  const n = Number(raw ?? 1);
  if (!Number.isInteger(n) || n < 1) throw new Error(`invalid --volumes: ${raw} (a number or "layout")`);
  return n;
}

const esc = escapeHtml;

const collator = new Intl.Collator("fr", { sensitivity: "base" });
const bucketOf = (s: string) => {
  const c = s.normalize("NFD").replace(/\p{Diacritic}/gu, "")[0]?.toUpperCase() ?? "#";
  return /[A-Z]/.test(c) ? c : "#";
};

// ---- TOC -------------------------------------------------------------------
function tocEntries(node: ContentNode, level: number): string {
  const cls = `toc-l${Math.min(level, 4)}`;
  const secCls = `toc-l${Math.min(level + 1, 4)}`;
  let out = `<li class="${cls}"><a href="#${node.anchor}">${esc(node.title)}</a></li>\n`;
  if (level <= 2) {
    for (const s of node.sections) {
      if (!s.title) continue;
      out += `<li class="${secCls}"><a href="#${s.anchor}">${esc(s.title)}</a></li>\n`;
    }
  }
  for (const c of node.children) out += tocEntries(c, level + 1);
  return out;
}

function renderTOC(tree: ContentNode[]): string {
  let items = "";
  for (const ch of tree) items += tocEntries(ch, 1);
  return `<section class="toc" id="toc">
  <h1 class="front-title">Table des matières</h1>
  <ol class="toc-list">\n${items}</ol>
</section>`;
}

// ---- Article / chapter content -------------------------------------------
function renderInfobox(node: ContentNode): string {
  if (!node.infobox) return "";
  const rows = node.infobox.rows
    .map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`)
    .join("");
  if (!rows) return "";
  const cap = node.infobox.name ? `<caption>${esc(node.infobox.name)}</caption>` : "";
  return `<table class="infobox-panel">${cap}${rows}</table>`;
}

function renderNode(node: ContentNode, level: number, fix: LinkFix): string {
  const hTag = `h${Math.min(level, 5)}`;
  const isChapter = level === 1;
  const cls = isChapter ? "chapter" : "article";
  let out = `<section class="${cls}" id="${node.anchor}">\n`;
  const srcLink = `<a class="source-link" href="${esc(node.sourceUrl)}" title="Source : ${esc(node.sourceUrl)}">↗</a>`;
  out += `<${hTag} class="${isChapter ? "chapter-title" : "article-title"}" id="${node.anchor}-h"><span class="htitle">${esc(node.title)}</span>${srcLink}</${hTag}>\n`;
  out += renderInfobox(node);

  for (const s of node.sections) {
    if (s.title) {
      const sh = `h${Math.min(level + 1, 6)}`;
      out += `<${sh} class="section-title" id="${s.anchor}">${esc(s.title)}</${sh}>\n`;
    }
    out += fix(s.html) + "\n";
  }
  for (const c of node.children) out += renderNode(c, level + 1, fix);
  out += `</section>\n`;
  return out;
}

// ---- Index -----------------------------------------------------------------
function renderIndex(tree: ContentNode[]): string {
  const terms = new Map<string, string>(); // term → anchor (first wins)
  const walk = (n: ContentNode) => {
    for (const t of n.indexTerms) if (!terms.has(t)) terms.set(t, n.anchor);
    n.children.forEach(walk);
  };
  tree.forEach(walk);

  const sorted = [...terms.entries()].sort((a, b) => collator.compare(a[0], b[0]));
  const buckets = new Map<string, [string, string][]>();
  for (const [term, anchor] of sorted) {
    const b = bucketOf(term);
    (buckets.get(b) ?? buckets.set(b, []).get(b)!).push([term, anchor]);
  }

  let out = `<section class="index" id="index">\n<h1 class="front-title">Index</h1>\n`;
  for (const [letter, entries] of buckets) {
    out += `<h2 class="index-letter">${letter}</h2>\n<ul class="index-list">\n`;
    for (const [term, anchor] of entries) {
      out += `<li><a href="#${anchor}">${esc(term)}</a></li>\n`;
    }
    out += `</ul>\n`;
  }
  out += `</section>`;
  return out;
}

// ---- Credits / appendix ----------------------------------------------------
function renderCredits(doc: ContentDoc): string {
  return `<section class="credits" id="credits">
  <h1 class="front-title">Crédits &amp; licence</h1>
  <p>Ce livre est une compilation privée et non commerciale d'articles issus de
  <strong>${esc(doc.meta.source)}</strong>, publiés sous licence <strong>${esc(doc.meta.license)}</strong>.</p>
  <p>Réalisé comme cadeau personnel — un exemplaire imprimé unique, compatible avec la clause
  non-commerciale (NC). Ne pas vendre ni redistribuer publiquement.</p>
  <p>La source de chaque article est accessible via l'icône ↗ placée à côté de son titre.</p>
  <p class="credits-meta">Généré le ${esc(doc.meta.generatedAt.slice(0, 10))} —
  ${doc.meta.pageCount} articles${doc.meta.testMode ? " (mode test)" : ""}.</p>
</section>`;
}

/** Wiki UI CSS first, then per-template styles, then our print rules so they win. */
async function composeCss(doc: ContentDoc): Promise<string> {
  const vendored = await readFile(VENDOR_CSS, "utf8");
  const wikiCss = pinFontFamilies([vendored, "/* ---- Wiki TemplateStyles (print-safe) ---- */", ...doc.meta.templateStyles].join("\n"));
  const css = [wikiCss, PRINT_CSS].join("\n");
  if (!existsSync(FR_ASSETS)) return css;
  return rehostImages(css, new Set(JSON.parse(await readFile(FR_ASSETS, "utf8"))));
}

function renderBook(doc: ContentDoc, chapters: ContentNode[], fix: LinkFix, volume?: Volume): string {
  const title = volume ? `Minecraft — Tome ${volume.number}` : "Minecraft — Guide illustré";
  return `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="utf-8">
<title>${title}</title>
<link rel="stylesheet" href="print.css">
</head>
<body>
${renderCredits(doc)}
${renderTOC(chapters)}
<main class="book-body">
${chapters.map((ch) => renderNode(ch, 1, fix)).join("\n")}
</main>
${renderIndex(chapters)}
</body>
</html>`;
}

async function loadSvgIndex(): Promise<Record<string, string>> {
  if (!existsSync(SVG_INDEX)) return {};
  return JSON.parse(await readFile(SVG_INDEX, "utf8"));
}

async function loadPageMap(): Promise<PageMap | undefined> {
  if (!existsSync(PAGEMAP_FILE)) return undefined;
  return JSON.parse(await readFile(PAGEMAP_FILE, "utf8"));
}

function splitVolumes(doc: ContentDoc, mode: VolumeMode, pages?: PageMap): Volume[] {
  const volumes =
    mode === "layout"
      ? groupByLayout(doc.tree, VOLUME_LAYOUT)
      : splitTree(doc.tree, chooseCuts(doc.tree, mode, selfWeights(doc.tree, pages)));
  const inPrintOrder = volumes.flatMap((v) => v.chapters);
  const weights = selfWeights(inPrintOrder, pages);
  const measured = pageMapFits(inPrintOrder, pages);
  const unit = measured ? "pages" : "KB of HTML (run `npm run measure` for page-accurate sizes)";
  const scale = measured ? 1 : 1 / 1024;
  for (const v of volumes) {
    const size = v.chapters.reduce((a, c) => a + subtreeWeight(c, weights), 0);
    const names = v.chapters.map((c) => c.title).join(", ");
    console.log(`  Tome ${v.number}: ~${Math.round(size * scale)} ${unit} — ${names}`);
  }
  return volumes;
}

async function removeStaleVolumes(count: number): Promise<void> {
  for (const f of await readdir("site")) {
    const n = Number(f.match(/^book-(\d+)\.html$/)?.[1]);
    if (n > count) await rm(`site/${f}`);
  }
}

async function main() {
  await mkdir("site", { recursive: true });
  const doc: ContentDoc = JSON.parse(await readFile(CONTENT_FILE, "utf8"));
  const mode = volumeMode();
  const svgIndex = await loadSvgIndex();
  const withPngs = (html: string) => pinFontFamilies(useRasterizedSvgs(html, svgIndex));

  if (mode === 1) {
    const html = withPngs(renderBook(doc, doc.tree, keepLinks));
    await writeFile(outHtml(), html);
    console.log(`Assembled ${outHtml()} (${(html.length / 1024).toFixed(0)} KB)`);
  } else {
    const volumes = splitVolumes(doc, mode, await loadPageMap());
    const owner = volumeOfAnchor(volumes);
    await removeStaleVolumes(volumes.length);
    for (const v of volumes) {
      const html = withPngs(renderBook(doc, v.chapters, (h) => retargetLinks(h, v.number, owner), v));
      await writeFile(outHtml(v.number), html);
      console.log(`Assembled ${outHtml(v.number)} (${(html.length / 1024).toFixed(0)} KB)`);
    }
  }
  await writeFile(OUT_CSS, await composeCss(doc));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
