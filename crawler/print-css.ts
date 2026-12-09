// CSS Paged Media for WeasyPrint (PRD §4.3). Note: target-counter(attr(href), page).
import { PAGE_FORMAT as P } from "./config.ts";
import { GALLERY_BOX_MM } from "./images.ts";

export const PRINT_CSS = String.raw`
/* ---- Page geometry & running furniture ---- */
@page {
  size: ${P.size};
  bleed: ${P.bleed}mm;
  margin: ${P.margin.top}mm ${P.margin.outside}mm ${P.margin.bottom}mm ${P.margin.inside}mm;
  @top-center {
    content: string(chaptitle);
    font: italic 9pt "Georgia", serif;
    color: #555;
    vertical-align: bottom;
    padding-bottom: ${P.furnitureGap}mm;
  }
  @bottom-center {
    content: counter(page);
    font: 9pt "Georgia", serif;
    color: #555;
    vertical-align: top;
    padding-top: ${P.furnitureGap}mm;
  }
}
@page :left { margin-left: ${P.margin.outside}mm; margin-right: ${P.margin.inside}mm; }
@page :right { margin-left: ${P.margin.inside}mm; margin-right: ${P.margin.outside}mm; }
@page :first { /* credits: the printed cover is a separate file (cover.ts) */
  @top-center { content: none; }
  @bottom-center { content: none; }
}

/* Print fonts are pinned to outline fonts that cover every character of the
   book: Georgia, then STIX Two Text (IPA, U+2010), then Apple Symbols (arrows,
   blocks). Anything else would fall back to bitmap or "last resort" system
   fonts, which printers reject as non-embedded. */
html { font-size: 11pt; }
body {
  font-family: "Georgia", "STIX Two Text", "Apple Symbols";
  line-height: 1.42;
  color: #1a1a1a;
  hyphens: auto;
  hyphenate-character: "-";
}
code, tt, kbd, pre, samp, .nbt { font-family: "Menlo", "Apple Symbols"; }

/* ---- Front matter ---- */
.front-title { font-size: 26pt; border-bottom: 2px solid #2d4a2f; padding-bottom: .2em; margin-bottom: 1em; }
.credits, .toc, .index { break-before: page; }
.credits-meta { color: #555; font-style: italic; }
.credits-table { width: 100%; border-collapse: collapse; font-size: 8.5pt; margin-top: .6em; }
.credits-table th, .credits-table td { border: 1px solid #ccc; padding: 3px 5px; text-align: left; vertical-align: top; }
.credits-table a { color: #2d4a2f; word-break: break-all; }

/* ---- TOC ---- */
.toc-list {
  list-style: none;
  padding: 0;
  column-count: 2;
  column-gap: 2.2em;
  font-size: 9.5pt;
}
.toc-list li { margin-top: 1px; margin-bottom: 1px; break-inside: avoid; }
.toc-list a { text-decoration: none; color: #1a1a1a; }
.toc-list a::after {
  content: leader('.') target-counter(attr(href), page);
  color: #555;
}
/* Indentation steps mimic the page tree: chapter → article → section.
   Use rem (root-relative) so steps stay even regardless of per-level font. */
.toc-l1 {
  font-weight: bold;
  font-size: 11.5pt;
  margin-top: .7em;
  break-after: avoid;
}
.toc-l2 { margin-left: 1.6rem; font-size: 9.5pt; }
.toc-l3 { margin-left: 3.4rem; font-size: 9pt; color: #333; }
.toc-l4 { margin-left: 5.2rem; font-size: 8.5pt; color: #444; }

/* ---- Chapters & articles ---- */
.chapter { break-before: page; }
.chapter-title .htitle { string-set: chaptitle content(); }
.chapter-title {
  font-size: 28pt;
  color: #2d4a2f;
  border-bottom: 3px double #2d4a2f;
  padding-bottom: .15em;
  margin-bottom: .6em;
}
.article-title { font-size: 18pt; color: #2d4a2f; margin-top: 1.2em; break-after: avoid; }
a.source-link {
  font-family: "Apple Symbols";
  font-size: .5em;
  vertical-align: super;
  margin-left: .35em;
  text-decoration: none;
  color: #6a8a6c;
  font-weight: normal;
}
.section-title { font-size: 13pt; color: #3a5a3c; margin-top: .9em; break-after: avoid; }
h4, h5, h6 { color: #3a5a3c; break-after: avoid; }

p { margin: .35em 0; orphans: 2; widows: 2; }
ul, ol { margin: .3em 0 .3em 1.2em; }
img { max-width: 100%; height: auto; }
figure { margin: .6em 0; break-inside: avoid; text-align: center; }
figcaption, .thumbcaption { font-size: 8.5pt; color: #555; font-style: italic; }

/* Content figures: width in mm set inline by crawler/images.ts. */
figure.fig-block, figure.fig-float { max-width: 100%; }
figure.fig-block { margin: .8em auto; }
figure.fig-float { float: right; clear: right; margin: .2em 0 .6em 4mm; }
figure[class*="fig-"] img { width: 100%; height: auto; }
/* Turned a quarter anticlockwise: read by rotating the book clockwise. */
figure.fig-poster {
  break-before: page;
  break-after: page;
  margin: 0 0 0 4mm;
  transform-origin: top left;
  transform: rotate(-90deg) translateX(-100%);
}
.article-title, .chapter-title { clear: both; }

/* tables */
table { border-collapse: collapse; max-width: 100%; font-size: 9pt; break-inside: auto; }
th, td { border: 1px solid #bbb; padding: 2px 5px; }
tr, caption { break-inside: avoid; }
table.wide-table { width: 100%; }
table.dense-table { font-size: 7.5pt; }
table.dense-table th, table.dense-table td { padding: 1px 2px; hyphens: auto; overflow-wrap: anywhere; }
/* !important: wiki table styles are more specific and would restore auto layout. */
table.fixed-table { width: 100% !important; table-layout: fixed !important; font-size: 7pt; }
table.fixed-table img { max-width: 100% !important; height: auto; }
pre { white-space: pre-wrap; overflow-wrap: anywhere; }
td code, th code { overflow-wrap: anywhere; white-space: normal; }

/* infobox flattened to a side panel */
.infobox-panel {
  float: right;
  width: 42%;
  margin: 0 0 .6em .8em;
  font-size: 8.5pt;
  border: 1px solid #2d4a2f;
  break-inside: avoid;
}
.infobox-panel caption { background: #2d4a2f; color: #fff; font-weight: bold; padding: 3px; }
.infobox-panel th { text-align: left; background: #eef0e9; width: 45%; }

/* ---- Cross-references: "voir p. N" ---- */
a.xref { color: #2d4a2f; text-decoration: none; }
a.xref[href^="#"]::after {
  content: " (voir p. " target-counter(attr(href), page) ")";
  font-size: .85em;
  color: #555;
}
a.xref-icon[href^="#"]::after { content: none; }
a.xref[data-tome]::after {
  content: " (voir tome " attr(data-tome) ")";
  font-size: .85em;
  color: #555;
}
a.xref-icon[data-tome]::after { content: none; }

/* ---- Index ---- */
.index-letter { font-size: 15pt; color: #2d4a2f; margin: .8em 0 .2em; border-bottom: 1px solid #ccc; }
.index-list { column-count: 3; column-gap: 1.2em; list-style: none; padding: 0; }
.index-list li { font-size: 8pt; margin: 0.5px 0; break-inside: avoid; }
.index-list a { text-decoration: none; color: #1a1a1a; }
.index-list a::after { content: " " target-counter(attr(href), page); color: #555; }

/* ---- Minecraft UI widgets (vendored wiki CSS in crawler/vendor, loaded first) ----
   Print-only overrides: crisp pixel art, first frame of animated sprites, and
   recipe tables that break across pages. */
table[data-description] { width: auto; max-width: 100%; margin: .5em 0; vertical-align: top; font-size: 8.5pt; }
table[data-description] th { background: #eef0e9; padding: 3px 8px; }
table[data-description] td { vertical-align: middle; padding: 5px 7px; }
table[data-description] td:first-child { line-height: 1.4; }
table[data-description] thead { display: table-header-group; }
.mcui, .mcui * { box-sizing: content-box; }
.mcui img, .invslot img, .sprite-file img { image-rendering: pixelated; }
.mcui { margin: 2px 0; line-height: 1; }
.animated > *:not(:first-child) { display: none; }
.mcui-Inventory-border { display: inline-block; border: 8px solid #c6c6c6; }

/* Static tooltip standing in for the wiki's hover minetip. */
.minetip-list { margin: 4px 0 .6em; }
.minetip {
  display: inline-block;
  vertical-align: top;
  margin: 0 6px 4px 0;
  padding: 4px 6px;
  background: #100010;
  border: 2px solid #25005b;
  color: #fff;
  font-family: Minecraft, Georgia, "Apple Symbols";
  font-size: 12px;
  line-height: 1.25;
  white-space: nowrap;
}
.minetip-title { display: block; color: #55ffff; }
.minetip-line { display: block; color: #aaa; }
.minetip-gap { display: block; height: .6em; }

/* ---- Image galleries (<ul class="gallery">): grid of captioned thumbs ---- */
ul.gallery { list-style: none; margin: .5em 0; padding: 0; font-size: 0; text-align: left; }
li.gallerybox {
  display: inline-block;
  vertical-align: top;
  width: ${GALLERY_BOX_MM}mm;
  margin: 0 2mm 3mm 0;
  font-size: 8pt;
  text-align: center;
  break-inside: avoid;
}
.gallerybox .thumb { margin: 0 auto; }
.gallerybox .thumb img { max-width: 100%; height: auto; }
.gallerytext { color: #555; font-style: italic; line-height: 1.25; padding: 1mm 1mm 0; }

/* ---- Wiki sprites / schematics / NBT trees: print tweaks on the vendored CSS ---- */
.sprite, .schematic-sprite { image-rendering: pixelated; }
table.schematic { display: inline-table; margin: .4em 0; break-inside: avoid; }
.treeview ul, .treeview li { list-style: none; }
.treeview li li:last-child:not(.treeview-continue) { border-color: #fff; }

/* ---- Schematic / block-layout tables (e.g. "Placement des bibliothèques") ----
   These are nested pixel-grid tables inside cells; strip our default table
   chrome so the 16px schematic renders tight, and restore valid/invalid colors. */
td table { border-collapse: collapse; line-height: 0; }
td table, td table tr, td table td, td table th {
  border: none !important;
  padding: 0 !important;
}
td table img { image-rendering: pixelated; vertical-align: top; }
.tc-yes { background: #d7f0d7 !important; }
.tc-no { background: #f6d6d6 !important; }

/* ---- Mob icon grid (Créature → "Liste des créatures") ----
   inline-block grid (no flex/grid: WeasyPrint support incomplete). several cards
   per line instead of one stacked block per creature. Each in-book name
   links to its article and shows its page number under the name. */
/* font-size:0 kills inter-card whitespace; cards are 21.5mm + .8mm margin, as
   many per line as the column holds (7 with the gutter). */
.mob-icon-list { margin: .4em 0 .8em; line-height: 1.15; text-align: left; font-size: 0; }
.mob-icon {
  display: inline-block;
  vertical-align: top;
  box-sizing: border-box;
  width: 21.5mm;
  margin: 0 .4mm 2.2mm;
  padding: .6mm .4mm;
  text-align: center;
  font-size: 7.5pt;
  break-inside: avoid;
}
.mob-face { height: 12mm; min-height: 0; line-height: 12mm; }
.mob-face img {
  width: auto;
  height: auto;
  max-width: 11mm;
  max-height: 11mm;
  vertical-align: middle;
  image-rendering: pixelated;
}
.mob-name { margin-top: .6mm; hyphens: manual; }
.mob-name a.xref { color: #1a1a1a; }
.mob-name a.xref[href^="#"]::after {
  content: "p. " target-counter(attr(href), page);
  display: block;
  font-size: 6.5pt;
  color: #6a8a6c;
}
.mob-name a.xref[data-tome]::after {
  content: "tome " attr(data-tome);
  display: block;
  font-size: 6.5pt;
  color: #6a8a6c;
}
/* Annotation links ("[à venir]" etc.) keep the jump but no page number. */
.mob-name sup a.xref::after { content: none; }
`;
