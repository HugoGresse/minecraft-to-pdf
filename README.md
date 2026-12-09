# minecraft-to-pdf

Scrape a curated subset of **fr.minecraft.wiki** via the MediaWiki API, strip all
site chrome, reconstruct a hierarchical page tree, and render a print-ready **A4 PDF
book** with **WeasyPrint** (CSS Paged Media: running headers, page numbers, TOC/index
page numbers, "voir p. N" cross-refs). See [PRD.md](PRD.md) for the full spec.

## Requirements

- Node.js LTS (tested on v22) + npm
- [WeasyPrint](https://weasyprint.org/) CLI (`pip install weasyprint` / `uv tool install weasyprint`)
- A descriptive **User-Agent** with contact info — Weird Gloop blocks blank/default UAs.

## Setup

```bash
npm install
```

The crawler **fails fast** if `MINECRAFT_WIKI_UA` is unset. It is read from `.env`:

```bash
MINECRAFT_WIKI_UA="MinecraftGiftBook/1.0 (personal non-commercial print project; contact: hugo.gresse@gmail.com)"
```

## Commands

```bash
npm run crawl          # BFS crawl from seeds → data/raw/*.json + data/graph.json
npm run crawl:test     # TEST_MODE: cap at 100 pages, print tree + page estimate (M0 gate)
npm run tree           # link graph → data/tree.json (hierarchical page tree)
npm run normalize      # Cheerio clean + 2-pass link rewrite → data/content.json
npm run assets         # SVG images of the book → PNG in data/assets/svg (printers flag SVG transparency)
npm run assemble       # content.json → site/book.html + site/print.css
npm run styles         # refresh crawler/vendor/wiki-mcui.css (wiki Minecraft-UI CSS: grids, furnace, anvil, inventory…)
                       # + crawler/vendor/fr-assets.json (`-- --assets-only` to refresh only the latter)
npm run test           # unit tests (tsx --test)
npm run export         # weasyprint site/book.html dist/minecraft-book.pdf
npm run measure        # dist/minecraft-book.pdf → data/pagemap.json (start page of each article)
npm run assemble:volumes  # content.json → site/book-N.html, one per volume of VOLUME_LAYOUT
npm run export:volumes    # site/book-N.html → dist/minecraft-book-N.pdf, all volumes in parallel
                          # (`-- 1` for tome 1 only); lists images that failed to load
npm run preview        # open site/book.html in the browser

npm run build          # tree → normalize → assemble → export (no network if cached)
npm run build:volumes  # tree → normalize → assets → assemble:volumes → export:volumes → cover
npm run cover          # dist/minecraft-book-N.pdf → dist/minecraft-cover-N.pdf (hardcover wrap)
npm run check:print    # pre-flight the volume PDFs: fonts outside the embedded set, transparency
npm run all            # crawl → build
```

### Env knobs (PRD §4.5)

| Var | Default | Meaning |
|-----|---------|---------|
| `MINECRAFT_WIKI_UA` | — (required) | descriptive UA with contact |
| `TEST_MODE` / `--test` | off | cap retrieval, prefer cache |
| `TEST_MAX_PAGES` | 100 | retrieval cap in test mode |
| `CRAWL_DEPTH` | 1 | BFS depth (0 = seeds only) |
| `CRAWL_EXPAND` | (all) | comma-separated seed titles whose links are expanded, e.g. `Créature` — dev builds of one chapter |
| `REQ_PER_SEC` | 1 | throttle |

Seeds, allow/deny lists, the section blocklist, and ordering overrides live in
[`crawler/config.ts`](crawler/config.ts).

## Producing the sample

```bash
TEST_MAX_PAGES=100 CRAWL_DEPTH=1 npm run crawl:test
npm run build
```

→ `dist/minecraft-book.pdf` (A4): credits/licence → table des matières →
chapters → index.

## Two volumes

`npm run build:volumes` renders the book as the volumes listed in `VOLUME_LAYOUT`
(`config.ts`), by default three of similar size:

| Tome | Chapitres | Pages |
|---|---|---|
| 1 | Commerce, Alchimie, Enchantement | ~550 |
| 2 | every other chapter (`"*"`): Bloc, Objet, Biome, Effet, Structure… | ~580 |
| 3 | Créature | ~500 |

`"*"` means "every chapter not named elsewhere", in book order. Each volume opens on the
credits page (the printed cover is a separate file, see [Covers](#covers)) and has its own
table of contents and index; links to another volume
read "(voir tome N)" instead of a page.

The Créature chapter holds every page whose wiki categories mark it as a creature
(`CHAPTER_CATEGORIES` in `config.ts`), wherever the crawl first reached it; pages that are
not creatures leave it for another chapter that links them.

`assemble.ts --volumes N` (or `BOOK_VOLUMES=N`) instead cuts automatically where the N
parts have the closest page count, using `data/pagemap.json` (`npm run measure`, start page
of every article read back from a rendered PDF via the `↗` title markers and `pdftotext`;
`npm run measure:volumes` reads both volume PDFs). A chapter boundary is preferred; a cut
inside a chapter costs a few percent of balance, less on a new initial letter of an
alphabetical chapter, and the next volume opens on "Chapitre (suite)". Without a page map
the cut falls back to HTML size.

## Page format

`PAGE_FORMAT` (`config.ts`) follows Lulu's interior rules for an A4 hardcover:

- **Bleed**: 0.125" (3.175 mm) around the A4 trim, so the PDF pages are 8.52" × 11.94"
  (TrimBox = A4).
- **Safety margin**: text, running header and page number stay at least 0.5" (12.7 mm) from
  the trim edge (top and bottom margins 22 mm, outside 14 mm).
- **Gutter**: 1.25" (31.75 mm) on the binding side, mirrored on left and right pages, as
  Lulu recommends for books over 600 pages (1.125" for 400–600).

The text column is 164 mm wide. Image sizes, gallery boxes and the rotated poster are
derived from it. Tables of 7 columns or more use a smaller font and may break words; from 9
columns they are laid out at exactly the column width (`table-layout: fixed`). Figures on
pages with an infobox panel are not floated: WeasyPrint loses the position of a float
cleared below a panel that breaks across pages.

## Images in print

`crawler/images.ts` gives every content figure a physical width from its original file
size instead of its web thumbnail width: web size × 1.4, at least 120 mm for originals
≥ 1000 px, the full text column when a ≥ 1600 px original was displayed large, never more
than 200 mm tall nor more than twice a small original's size. Figures ≤ 80 mm float right
beside the text; galleries are 3 per row. All of these follow the column width of `PAGE_FORMAT`. The source URL is rewritten to a wiki
thumbnail sized for ~200 dpi (or the original file). Dense infographics listed in
`POSTER_IMAGES` (`config.ts`) get a page of their own, laid out landscape and turned a
quarter so the page itself stays portrait like the rest of the book. (`weasyprint -D` is
not used: it shrinks a rotated image to a single pixel.)

Icons keep the size the wiki gives them (`width` attributes become inline CSS, since
WeasyPrint ignores them), animated slots keep their first frame, missing-file placeholders
and alt text are dropped, tables of three columns or more use the full width, and
"Emplacement de ressource" columns are removed. Table rows and list items the French wiki
left in English are dropped (`crawler/language.ts`). UI images referenced by the wiki CSS
load from minecraft.wiki unless listed in `crawler/vendor/fr-assets.json` — fr.minecraft.wiki
only serves its own uploads.

## Covers

`npm run cover` writes one hardcover wrap per volume, `dist/minecraft-cover-N.pdf`
(back board, spine, front board in one page, for Lulu's A4 casewrap: template in
[`cover/lulu-template-539p.pdf`](cover/lulu-template-539p.pdf)). It needs the volume PDFs,
since the spine width comes from each page count (Lulu's casewrap table: 508 pages →
1.4375", 539 → 1.5", 570 → 1.5625"), so run it again whenever a volume changes length.

- Board size and wrap are `COVER_FORMAT` in `config.ts`; the artwork is `cover/art.png`
  and `COVER_ART` gives its board area (pixels, without the drawn spine and rounded edges)
  and the empty middle of its frame where the text goes.
- The art is centred on each board, 0.1" inside its top and bottom edges; the rest, wrap
  included, is plain leather colour, faded into the art at its edges.
- Artwork, spine bands and background are one SVG rendered by resvg at 300 dpi and written
  as an RGB PNG without alpha (`crawler/png.ts`), so the PDF has no soft mask. Titles,
  chapter list and spine text are real text on top of it.
- Front: "MINECRAFT", "TOME N", chapter span, and a personal line (`COVER_DEDICATION` in
  `config.ts`, or the `COVER_DEDICATION` environment variable; `\n` between lines, empty for none). Back: chapter list and licence. Spine: title
  and volume number, reading bottom to top. No barcode (Lulu's barcode area is optional).

## Printer pre-flight

Printers reject fonts they cannot use and any transparency. `npm run check:print` reads
every `dist/minecraft-book-N.pdf` (or the files given, e.g.
`npm run check:print -- dist/minecraft-cover-*.pdf`) and fails on:

- **fonts** other than the pinned set — Georgia, STIX Two Text, Apple Symbols (text),
  Menlo (code), Minecraft (tooltips). Every `font-family` of the wiki CSS and inline styles
  is rewritten to this set, hyphenation uses an ASCII `-`, and characters none of them can
  draw (emoji, `⸱`, `⸻`, `。`) are replaced, so nothing falls back to bitmap emoji or
  macOS's "last resort" font;
- **text outside the safety margin** — any word closer than 0.5" to the trim edge
  (`pdftotext -bbox` against the TrimBox, `crawler/safe-area.ts`);
- **invalid coordinates** — `nan` in a page's drawing operators;
- **transparency** — any graphics state with opacity < 1 or a soft mask. The cover uses
  solid colours, transparent borders are white, and SVG images (which draw with group
  opacity) are rendered to PNG by `npm run assets`.

## Milestone status (M0–M5 ✅)

- **M0** — test-mode dry run: 100-page cap, reconstructed tree + page-count estimate to stdout.
- **M1** — crawler: MW API client (`action=parse`), redirects, `maxlag`, throttle + backoff, raw cache pinned by `revid`.
- **M2** — page tree: BFS link graph → one-parent-per-node hierarchy (lowest depth, seed-order tie-break), dedupe, ordering.
- **M3** — normalizer: Cheerio cleaning, section pruning, 2-pass in-book link rewrite, `content.json`.
- **M4** — HTML + print CSS: `book.html` / `print.css`, A4, running headers (`string-set`), page numbers, tables, flattened infoboxes.
- **M5** — TOC + index + cross-refs: `target-counter` for TOC page numbers, French-collated index buckets, "voir p. N".

Remaining: **M6** (depth-limited full crawl + size/volume split), **M7** (CI from cached raw).

## Notes

- Test mode is BFS-ordered: with a 100-page cap, the earliest seeds' neighbourhoods fill
  the budget first, so chapters are unevenly populated. This is expected — curate
  `ALLOW_LIST` / `DENY_LIST` / `ORDER_OVERRIDE` in `config.ts` before a full build.
- Images are referenced by absolute URL; WeasyPrint fetches them at export time.
- Minecraft UI widgets (crafting grids, furnace, anvil, brewing stand, player inventory…)
  reuse the wiki's own gadget CSS, vendored in `crawler/vendor/wiki-mcui.css` with image
  URLs absolutized and flex/dark-theme rules stripped (`npm run styles` refreshes it).
  Inline TemplateStyles blocks found in the parsed pages are kept and emitted into
  `print.css`. Hover-only item tooltips (`data-minetip-*`) inside inventory mock-ups are
  rendered as a static tooltip under the widget.
- Also vendored from the wiki CSS: sprites (`schematic`, `nbt`, `comment`, XP orbs), hearts
  (`mc-hearts`/`iconbar`), `hlist`, `treeview`, `tc-*` cell colours, `explain`. Galleries are
  laid out as an inline-block grid. Dropped as web-only: `msgbox` banners, JS calculators
  (`mcw-calc`), JS-loaded stubs (`load-page`), embedded videos.

## Licensing

fr.minecraft.wiki content is **CC BY-NC-SA**. This is a private, non-commercial gift —
a single printed copy. Do not sell or redistribute publicly. Per-article source URLs +
revision IDs are listed on the credits page.
