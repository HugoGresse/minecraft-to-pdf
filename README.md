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
npm run assemble       # content.json → site/book.html + site/print.css
npm run export         # weasyprint site/book.html dist/minecraft-book.pdf
npm run preview        # open site/book.html in the browser

npm run build          # tree → normalize → assemble → export (no network if cached)
npm run all            # crawl → build
```

### Env knobs (PRD §4.5)

| Var | Default | Meaning |
|-----|---------|---------|
| `MINECRAFT_WIKI_UA` | — (required) | descriptive UA with contact |
| `TEST_MODE` / `--test` | off | cap retrieval, prefer cache |
| `TEST_MAX_PAGES` | 100 | retrieval cap in test mode |
| `CRAWL_DEPTH` | 1 | BFS depth (0 = seeds only) |
| `REQ_PER_SEC` | 1 | throttle |

Seeds, allow/deny lists, the section blocklist, and ordering overrides live in
[`crawler/config.ts`](crawler/config.ts).

## Producing the sample

```bash
TEST_MAX_PAGES=100 CRAWL_DEPTH=1 npm run crawl:test
npm run build
```

→ `dist/minecraft-book.pdf` (A4): cover → credits/licence → table des matières →
chapters → index.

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
- Images are referenced by absolute URL; WeasyPrint fetches them at export time. (Local
  download + Sharp downscaling is an M6 optimisation.)

## Licensing

fr.minecraft.wiki content is **CC BY-NC-SA**. This is a private, non-commercial gift —
a single printed copy. Do not sell or redistribute publicly. Per-article source URLs +
revision IDs are listed on the credits page.
