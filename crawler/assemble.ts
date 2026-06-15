// content.json → single static book.html + print.css (PRD §4.3/4.4, M4/M5).
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { PRINT_CSS } from "./print-css.ts";
import type { ContentDoc, ContentNode } from "./types.ts";

const CONTENT_FILE = "data/content.json";
const OUT_HTML = "site/book.html";
const OUT_CSS = "site/print.css";

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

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

function renderNode(node: ContentNode, level: number): string {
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
    out += s.html + "\n";
  }
  for (const c of node.children) out += renderNode(c, level + 1);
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

function renderCover(doc: ContentDoc): string {
  return `<section class="cover" id="cover">
  <div class="cover-inner">
    <p class="cover-kicker">Le livre</p>
    <h1 class="cover-title">Minecraft</h1>
    <p class="cover-sub">Guide illustré — d'après ${esc(doc.meta.source)}</p>
    <p class="cover-foot">Édition personnelle · ${esc(doc.meta.generatedAt.slice(0, 4))}</p>
  </div>
</section>`;
}

async function main() {
  await mkdir("site", { recursive: true });
  const doc: ContentDoc = JSON.parse(await readFile(CONTENT_FILE, "utf8"));

  const chapters = doc.tree.map((ch) => renderNode(ch, 1)).join("\n");

  const html = `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="utf-8">
<title>Minecraft — Guide illustré</title>
<link rel="stylesheet" href="print.css">
</head>
<body>
${renderCover(doc)}
${renderCredits(doc)}
${renderTOC(doc.tree)}
<main class="book-body">
${chapters}
</main>
${renderIndex(doc.tree)}
</body>
</html>`;

  await writeFile(OUT_HTML, html);
  await writeFile(OUT_CSS, PRINT_CSS);
  console.log(`Assembled ${OUT_HTML} (${(html.length / 1024).toFixed(0)} KB) + ${OUT_CSS}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
