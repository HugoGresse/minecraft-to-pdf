// Clean parsed HTML for print + 2-pass link rewrite → content.json (PRD §4.2, M3).
import { readFile, writeFile } from "node:fs/promises";
import { existsSync, readFileSync } from "node:fs";
import * as cheerio from "cheerio";
import type { CheerioAPI } from "cheerio";
import { LICENSE, SECTION_BLOCKLIST, WIKI_HOST, slugify } from "./config.ts";
import { sizeContentImages } from "./images.ts";
import { dropUntranslated } from "./language.ts";
import { printableText, replaceUnprintableGlyphs } from "./glyphs.ts";
import { dropJunkColumns, stripTemplateLeftovers, widenDataTables } from "./tables.ts";
import { collectTemplateStyles, flattenInlineLayout, freezeAnimations, renderMinetips } from "./wiki-ui.ts";
import type {
  ContentDoc,
  ContentImage,
  ContentNode,
  ContentSection,
  Infobox,
  RawPage,
  TreeNode,
} from "./types.ts";

const TREE_FILE = "data/tree.json";
const CONTENT_FILE = "data/content.json";
const rawPath = (title: string) => `data/raw/${encodeURIComponent(title)}.json`;

const STRIP_SELECTORS = [
  ".mw-editsection",
  ".navbox",
  ".ambox",
  ".toc",
  "#toc",
  ".mw-jump-link",
  ".hatnote",
  ".dablink",
  ".metadata",
  ".noprint",
  ".mw-empty-elt",
  ".mw-collapsible-toggle",
  ".collapseButton",
  "audio",
  "video",
  "style",
  "script",
  "sup.reference",
  ".reference",
  ".mw-references-wrap",
  ".reflist",
  ".external.text",
  ".mw-file-description > .mw-file-element + *", // stray overlays
  "pre.achievements-json",
  "pre.chest-json",
  ".noexcerpt",
  ".navigation-not-searchable",
  "link", // TemplateStyles dedup markers (mw-deduplicated-inline-style)
  ".msgbox", // wiki maintenance / edition banners
  ".mcw-calc", // JS calculators ("Un widget interactif est en cours de chargement")
  ".load-page", // JS-loaded transclusion stubs
  ".embedvideo",
  "iframe",
];

/** Strip standalone namespaced-ID / translation-key codes (minecraft:x, item.minecraft.x). */
function stripIdCodes($: CheerioAPI): void {
  $("code, tt, .nbt").each((_, el) => {
    if (/\bminecraft[:.]|\.minecraft\./.test($(el).text())) $(el).remove();
  });
}

function loadRaw(title: string): RawPage | null {
  const p = rawPath(title);
  if (!existsSync(p)) return null;
  return JSON.parse(readFileSync(p, "utf8")) as RawPage;
}

function absolutize(url: string): string {
  if (!url) return url;
  if (url.startsWith("//")) return "https:" + url;
  if (url.startsWith("/")) return `https://${WIKI_HOST}${url}`;
  return url;
}

/** Parse "/w/Title#frag" or "/wiki/Title" → canonical title, or null if external. */
function hrefToTitle(href: string): string | null {
  if (!href || href.startsWith("#")) return null;
  let path = href;
  if (/^https?:\/\//.test(href)) {
    try {
      const u = new URL(href);
      if (u.hostname !== WIKI_HOST) return null;
      path = u.pathname;
    } catch {
      return null;
    }
  }
  const m = path.match(/^\/(?:w|wiki)\/([^#?]+)/);
  if (!m) return null;
  const title = decodeURIComponent(m[1]).replace(/_/g, " ");
  if (title.includes(":")) return null; // namespaced (Modèle:, Fichier:, …)
  return title;
}

// Technical "data values / ID" noise: drop these rows and any table headed by them.
const JUNK_LABEL = /clé de traduction|identifiant|id numérique|id de l'objet|^id$|valeur de donnée|tags? de (bloc|l'objet)|tags? d'objet|nom de ressource|namespaced/i;

/** Remove whole data-value / ID tables (headed by a junk label). */
function stripDataTables($: CheerioAPI): void {
  $("table").each((_, t) => {
    const heads = $(t)
      .find("th")
      .map((_, th) => $(th).text().trim())
      .get();
    if (heads.some((h) => JUNK_LABEL.test(h))) $(t).remove();
  });
}

function extractInfobox($: CheerioAPI): Infobox | undefined {
  const box = $(".infobox, .infobox-rows, .notaninfobox").first();
  if (box.length === 0) return undefined;
  const rows: [string, string][] = [];
  let name = "";
  box.find("tr").each((_, tr) => {
    const th = $(tr).find("th").first();
    const td = $(tr).find("td").first();
    const label = printableText(th.text().trim().replace(/\s+/g, " "));
    const value = printableText(td.text().trim().replace(/\s+/g, " "));
    if (JUNK_LABEL.test(label)) return;
    if (th.length && !td.length && !name) name = label;
    else if (label && value) rows.push([label, value]);
  });
  box.remove();
  if (!name && rows.length === 0) return undefined;
  return { name, rows };
}

function collectImages($: CheerioAPI): ContentImage[] {
  const images: ContentImage[] = [];
  $("figure, .thumb, .mw-default-size").each((_, el) => {
    const img = $(el).find("img").first();
    if (!img.length) return;
    const src = absolutize(img.attr("src") || img.attr("data-src") || "");
    if (!src) return;
    const caption = $(el).find("figcaption, .thumbcaption").first().text().trim();
    images.push({ src, caption });
  });
  return images;
}

/** Pass-2 link rewrite using the finalized in-book anchor map. */
function rewriteLinks($: CheerioAPI, titleToAnchor: Map<string, string>): void {
  $("a").each((_, a) => {
    const $a = $(a);
    const title = hrefToTitle($a.attr("href") || "");
    const anchor = title ? titleToAnchor.get(title) : undefined;
    if (anchor) {
      $a.attr("href", "#" + anchor);
      // Icon-only links keep the jump but skip the "(voir p. N)" suffix.
      const iconOnly = $a.find("img").length > 0 && $a.text().trim() === "";
      $a.attr("class", iconOnly ? "xref xref-icon" : "xref");
      $a.removeAttr("title");
    } else {
      // De-link to plain content, but keep inner nodes (images/formatting) —
      // .text() alone would erase icon-only links (e.g. crafting-grid sprites).
      $a.replaceWith($a.contents());
    }
  });
}

const normLabel = (s: string) =>
  s.replace(/\[.*?\]/g, "").replace(/[’‘`]/g, "'").trim().toLowerCase();

/** Drop boilerplate sections by heading text (PRD §3 blocklist). */
function pruneSections($: CheerioAPI): void {
  const block = new Set(SECTION_BLOCKLIST.map(normLabel));
  $("h2, h3, h4").each((_, h) => {
    const text = normLabel($(h).text());
    if (!block.has(text)) return;
    const level = Number(h.tagName[1]);
    const wrapper = $(h).parent().hasClass("mw-heading") ? $(h).parent() : $(h);
    let node = wrapper.next();
    wrapper.remove();
    while (node.length) {
      const tag = node[0].type === "tag" ? (node[0] as any).tagName : "";
      const isHeading = /^h[1-6]$/.test(tag) || node.hasClass("mw-heading");
      if (isHeading) {
        const hl = node.find("h1,h2,h3,h4").addBack("h1,h2,h3,h4").first();
        const lvl = hl.length ? Number((hl[0] as any).tagName[1]) : 99;
        if (lvl <= level) break;
      }
      const nxt = node.next();
      node.remove();
      node = nxt;
    }
  });
}

/** Remove headings whose section body is empty (e.g. an "ID" left blank after
 *  stripping technical codes/tables). Runs bottom-up so nested empties clear. */
function removeEmptyHeadings($: CheerioAPI): void {
  const heads = $("h2, h3, h4, h5").toArray().reverse();
  for (const h of heads) {
    const level = Number((h as any).tagName[1]);
    const wrapper = $(h).parent().hasClass("mw-heading") ? $(h).parent() : $(h);
    let hasContent = false;
    let node = wrapper.next();
    while (node.length) {
      const tag = node[0].type === "tag" ? (node[0] as any).tagName : "";
      const isHeading = /^h[1-6]$/.test(tag) || node.hasClass("mw-heading");
      if (isHeading) {
        const hl = node.find("h1,h2,h3,h4,h5").addBack("h1,h2,h3,h4,h5").first();
        const lvl = hl.length ? Number((hl[0] as any).tagName[1]) : 99;
        if (lvl <= level) break;
      }
      if (node.text().trim() || node.find("img, table").length) {
        hasContent = true;
        break;
      }
      node = node.next();
    }
    if (!hasContent) wrapper.remove();
  }
}

/** Clean body, then split into sections by H2. */
interface NormalizeContext {
  titleToAnchor: Map<string, string>;
  templateStyles: Map<string, string>;
  untranslated: number;
}

function buildSections(html: string, artSlug: string, ctx: NormalizeContext): {
  sections: ContentSection[];
  images: ContentImage[];
  infobox?: Infobox;
} {
  const $ = cheerio.load(html, null, false);
  collectTemplateStyles($, ctx.templateStyles);
  $(STRIP_SELECTORS.join(",")).remove();

  flattenInlineLayout($);
  freezeAnimations($);
  renderMinetips($);
  // Mob icon grid (Créature → "Liste des créatures"): drop per-card inline widths
  // so print.css can lay the cards out as a uniform inline-block grid.
  $(".mob-icon, .mob-face").removeAttr("style");
  // Wiki spacer paragraphs (<p><br></p>) waste vertical space in print.
  $("p")
    .filter((_, p) => !$(p).text().trim() && $(p).find("img, table").length === 0)
    .remove();

  const infobox = extractInfobox($);
  dropJunkColumns($);
  stripDataTables($);
  stripIdCodes($);
  stripTemplateLeftovers($);
  replaceUnprintableGlyphs($);
  const images = collectImages($);
  pruneSections($);
  ctx.untranslated += dropUntranslated($);
  removeEmptyHeadings($);
  rewriteLinks($, ctx.titleToAnchor);

  // Absolutize any remaining inline image srcs.
  $("img").each((_, img) => {
    const src = $(img).attr("src") || $(img).attr("data-src");
    if (src) $(img).attr("src", absolutize(src));
    $(img).removeAttr("srcset").removeAttr("data-src");
  });
  sizeContentImages($, { floats: !infobox });
  widenDataTables($);

  // Split top-level content into H2 sections; lead text → intro section.
  const firstChild = $.root().children().first();
  const root: any = firstChild.is("div") ? firstChild : $.root();
  const sections: ContentSection[] = [];
  let current: ContentSection = { level: 2, title: "", anchor: `${artSlug}--intro`, html: "" };
  const flush = () => {
    if (current.html.trim()) sections.push(current);
  };

  $(root).contents().each((_, node) => {
    const $n = $(node);
    const isH2wrap = $n.hasClass("mw-heading2") || (node.type === "tag" && (node as any).tagName === "h2");
    if (isH2wrap) {
      const title = $n.text().replace(/\[.*?\]/g, "").trim();
      flush();
      current = { level: 2, title, anchor: `${artSlug}--${slugify(title) || sections.length}`, html: "" };
    } else {
      current.html += $.html($n);
    }
  });
  flush();

  return { sections, images, infobox };
}

function normalizeNode(node: TreeNode, ctx: NormalizeContext): ContentNode | null {
  const raw = loadRaw(node.title);
  if (!raw) {
    console.warn(`  no raw for ${node.title}`);
    return null;
  }
  const { sections, images, infobox } = buildSections(raw.html, slugify(node.title), ctx);
  const children = node.children
    .map((c) => normalizeNode(c, ctx))
    .filter((c): c is ContentNode => c !== null);

  return {
    slug: node.slug,
    title: node.title,
    anchor: node.anchor,
    sourceUrl: node.sourceUrl,
    revId: node.revId,
    depth: node.depth,
    infobox,
    sections,
    images,
    indexTerms: [node.title],
    children,
  };
}

function collectTitles(nodes: TreeNode[], map: Map<string, string>): void {
  for (const n of nodes) {
    map.set(n.title, n.anchor);
    collectTitles(n.children, map);
  }
}

function countContent(nodes: ContentNode[]): number {
  return nodes.reduce((a, n) => a + 1 + countContent(n.children), 0);
}

async function main() {
  const tree: TreeNode[] = JSON.parse(await readFile(TREE_FILE, "utf8"));

  // Pass 1: finalize the in-book set and stable anchors.
  const titleToAnchor = new Map<string, string>();
  collectTitles(tree, titleToAnchor);

  // Pass 2: clean + rewrite each article.
  const ctx: NormalizeContext = { titleToAnchor, templateStyles: new Map(), untranslated: 0 };
  const contentTree = tree
    .map((n) => normalizeNode(n, ctx))
    .filter((n): n is ContentNode => n !== null);

  const doc: ContentDoc = {
    meta: {
      source: WIKI_HOST,
      license: LICENSE,
      generatedAt: new Date().toISOString(),
      testMode: false,
      pageCount: countContent(contentTree),
      templateStyles: [...ctx.templateStyles.values()],
    },
    tree: contentTree,
  };

  await writeFile(CONTENT_FILE, JSON.stringify(doc, null, 2));
  console.log(`Normalized ${doc.meta.pageCount} articles → ${CONTENT_FILE}`);
  console.log(`  dropped ${ctx.untranslated} untranslated (English) table rows / list items`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
