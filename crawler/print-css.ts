// CSS Paged Media for WeasyPrint (PRD §4.3). Note: target-counter(attr(href), page).
export const PRINT_CSS = String.raw`
/* ---- Page geometry & running furniture ---- */
@page {
  size: A4;
  margin: 13mm 12mm 15mm;
  @top-center {
    content: string(chaptitle);
    font: italic 9pt "Georgia", serif;
    color: #555;
  }
  @bottom-center {
    content: counter(page);
    font: 9pt "Georgia", serif;
    color: #555;
  }
}
@page :first { /* cover: no header/number */
  margin: 0;
  @top-center { content: none; }
  @bottom-center { content: none; }
}
@page cover { margin: 0; @top-center { content: none; } @bottom-center { content: none; } }

html { font-size: 11pt; }
body {
  font-family: "Georgia", "Times New Roman", serif;
  line-height: 1.42;
  color: #1a1a1a;
  hyphens: auto;
}

/* ---- Cover ---- */
.cover {
  page: cover;
  break-after: page;
  height: 100vh;
  background: #1d2b1f;
  color: #f4f1e8;
  display: flex;
  align-items: center;
  justify-content: center;
  text-align: center;
}
.cover-kicker { letter-spacing: .4em; text-transform: uppercase; font-size: 11pt; opacity: .7; }
.cover-title { font-size: 64pt; margin: .1em 0; letter-spacing: .02em; }
.cover-sub { font-size: 15pt; opacity: .85; }
.cover-foot { margin-top: 4em; font-size: 10pt; opacity: .6; }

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

/* tables */
table { border-collapse: collapse; max-width: 100%; font-size: 9pt; break-inside: auto; }
th, td { border: 1px solid #bbb; padding: 2px 5px; }
tr, caption { break-inside: avoid; }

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

/* ---- Index ---- */
.index-letter { font-size: 15pt; color: #2d4a2f; margin: .8em 0 .2em; border-bottom: 1px solid #ccc; }
.index-list { column-count: 3; column-gap: 1.2em; list-style: none; padding: 0; }
.index-list li { font-size: 8pt; margin: 0.5px 0; break-inside: avoid; }
.index-list a { text-decoration: none; color: #1a1a1a; }
.index-list a::after { content: " " target-counter(attr(href), page); color: #555; }

/* ---- Crafting / smelting recipe grids (mcui template, PRD §4.2) ----
   Built with inline-block, NOT flexbox: WeasyPrint's flex support is
   incomplete and skews the grid. inline-block lays out a true square 3×3. */
/* Recipe tables: normal block tables so they fit the page width and break
   across pages (NOT inline-table/break-inside:avoid — that overflowed wide
   list tables and left the preceding page empty). max-width clamps wide
   list tables so flexible text columns wrap; small 2-col cards stay compact. */
table[data-description] { width: auto; max-width: 100%; margin: .5em 0; vertical-align: top; font-size: 8.5pt; }
table[data-description] th { background: #eef0e9; padding: 3px 8px; }
table[data-description] td { vertical-align: middle; padding: 5px 7px; }
table[data-description] td:first-child { line-height: 1.4; }
table[data-description] thead { display: table-header-group; } /* repeat header per page */

.mcui {
  display: inline-block;
  vertical-align: middle;
  padding: 5px;
  background: #c6c6c6;
  border: 2px solid;
  border-color: #fff #555 #555 #fff; /* outset bevel */
  line-height: 0; /* kill inline whitespace between rows/slots */
  white-space: nowrap;
}
.mcui-input, .mcui-arrow, .mcui-output { display: inline-block; vertical-align: middle; }
.mcui-row { display: block; white-space: nowrap; }
.invslot {
  display: inline-block;
  vertical-align: top;
  box-sizing: border-box;
  width: 34px; height: 34px;
  background: #8b8b8b;
  border: 2px solid;
  border-color: #373737 #fff #fff #373737; /* inset slot bevel */
  text-align: center;
  line-height: 30px; /* 34 - 2*2 border → vertically center the sprite */
  overflow: hidden;
}
.invslot-item { display: inline-block; vertical-align: middle; }
.invslot img, .invslot-item img { width: 30px; height: 30px; vertical-align: middle; image-rendering: pixelated; }
.mcui-arrow { width: 30px; height: 34px; background: none !important; text-align: center; }
.mcui-arrow::before { content: "→"; font-size: 24px; line-height: 34px; color: #4a4a4a; }
.mcui-arrow img, .mcui-arrow span { display: none; } /* drop sprite-sheet arrow, use glyph */
.mcui-output .invslot { background: #8b8b8b; }
/* animated sprites: show only the first frame in print */
.animated { display: inline-block; }
.animated > *:not(:first-child) { display: none; }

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
`;
