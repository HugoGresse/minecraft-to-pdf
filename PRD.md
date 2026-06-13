# PRD — Minecraft Wiki → A4 PDF Book

**Status:** Final (v1)
**Owner:** Hugo Gresse
**Date:** 2026-06-13

## 1. Summary

Build a pipeline that scrapes a curated subset of **fr.minecraft.wiki** via the MediaWiki API, strips all site chrome (nav, ads, edit links, sidebars), normalizes the content, reconstructs a **hierarchical page tree**, and renders a print-ready **A4 book** as PDF. The book includes a generated **Table des matières** (from the page tree) and an **Index**. Rendering is done by **WeasyPrint**, which natively handles CSS Paged Media: running headers, page numbers, and cross-references (TOC/index page numbers, "voir page N") via `target-counter`. No headless browser, no JS pagination layer.

Inspired by [open-formation-civique](https://github.com/HugoGresse/open-formation-civique): TypeScript content crawler, JSON intermediate data, GitHub Actions automation.

## 2. Goals / Non-Goals

### Goals
- Reproducible scrape of a defined page set from fr.minecraft.wiki via the **MediaWiki API**.
- Clean, design-free content suitable for print (no wiki UI, no interactive widgets).
- **Reconstructed page tree** → auto-generated hierarchical **Table des matières** with page numbers.
- Auto-generated **Index** (alphabetical, French collation, key terms → page numbers).
- One-command **A4 PDF export** via WeasyPrint.
- A **test mode** that caps retrieval to 100 pages for fast iteration.
- Simple licensing/attribution page (CC BY-NC-SA, personal/non-commercial gift).

### Non-Goals (v1)
- Full-wiki coverage. Scope is the curated seed list + reconstructed descendants.
- Editing / round-tripping content back to the wiki.
- Translations or multi-language output (French only).
- Live/always-fresh content. Builds are on-demand snapshots.
- Interactive elements (only static representations survive).

## 3. Scope — Content Selection

### Seed pages (chapter roots)
```
https://fr.minecraft.wiki/w/Commerce
https://fr.minecraft.wiki/w/Alchimie
https://fr.minecraft.wiki/w/Enchantement
https://fr.minecraft.wiki/w/Créature
https://fr.minecraft.wiki/w/Bloc
https://fr.minecraft.wiki/w/Objet
https://fr.minecraft.wiki/w/Biome
https://fr.minecraft.wiki/w/Effet
https://fr.minecraft.wiki/w/Fabrication
https://fr.minecraft.wiki/w/Cuisson
https://fr.minecraft.wiki/w/Forgeage
https://fr.minecraft.wiki/w/Structure
https://fr.minecraft.wiki/w/Circuits_de_redstone
https://fr.minecraft.wiki/w/Archéologie
```

### Crawl strategy
- **BFS from each seed**, following only **main-namespace** links (`gplnamespace=0`). Exclude `Discussion:`, `Utilisateur:`, `Modèle:`, `Catégorie:`, `Fichier:`, `Aide:`, etc. Use continuation tokens (don't assume one request returns all links).
- **Depth limit:** configurable, default `1`. `depth=0` = seeds only. Tune after the first test-mode dry run.
- **Domain lock:** `fr.minecraft.wiki` only. No external links.
- **Dedupe** by canonical page title; resolve redirects to canonical (`redirects=1`).
- **Allow/deny list:** manual overrides to force-include or exclude specific titles. This is the primary lever for controlling book size and quality.
- **Section pruning:** drop boilerplate sections via configurable blocklist: `Voir aussi`, `Références`, `Historique`, `Galerie`, `Sons`, `Valeurs de données`, `Progrès`, `Versions`, `Notes`.

> **Scope note:** depth=1 across 14 hubs can balloon to hundreds of articles. The intended workflow is: run **test mode** (§3.2) first, inspect the reconstructed tree and page estimate, then curate the allow/deny list and section blocklist before a full build.

### 3.1 Page tree reconstruction (for the TOC)

Rather than a flat *seed → children* list, build a real hierarchy from the link graph so the TOC reflects parent/child structure.

- **Graph:** record every ns=0 link discovered during BFS as a directed edge `source → target` plus the depth at which each node was first reached.
- **Roots:** the 14 seeds are chapter roots, ordered as listed above.
- **Parent assignment:** each non-seed article is attached to **exactly one** parent — the lowest-depth node that links to it; ties broken by seed order, then allow-list overrides. This prevents an article appearing in multiple chapters (e.g. *Pierre* under *Bloc*, not also under *Fabrication*).
- **Within-article hierarchy:** the article's own `H2`/`H3` heading structure (from `prop=sections`) becomes the leaf levels of the tree.
- **Result tree:** `Chapter (seed) → Article → (sub-article if depth>1) → H2/H3 sections`. This tree drives both the **TOC** and the document's heading levels / running headers.
- **Manual reordering:** the tree is serialized into `content.json`; allow/deny + an optional `order` override in `config.ts` let you hand-tune placement.

### 3.2 Test mode

A fast-iteration mode to develop layout/CSS without fetching the whole wiki.

- Enabled via `--test` flag **or** `TEST_MODE=1` env var.
- **Hard cap of 100 pages retrieved** (`TEST_MAX_PAGES`, default `100`). BFS stops enqueuing once the cap is hit; partial tree is still reconstructed and rendered.
- Prefers cached `data/raw/*.json` so re-runs make zero network calls.
- Emits a **page-count estimate** and the reconstructed tree to stdout so you can sanity-check scope before a full run.
- All downstream steps (normalize → HTML → WeasyPrint) run identically on the capped set, so the PDF is representative.

### Book ordering
Top-level chapters follow seed order. Within a chapter, child articles sorted alphabetically (French collation, configurable). One seed = one chapter.

## 4. Architecture

```
┌─────────────┐   ┌──────────────┐   ┌────────────────┐   ┌──────────────┐
│  Crawler    │ → │  Normalizer  │ → │  HTML assembler│ → │  PDF export  │
│ (MW API)    │   │ (clean +     │   │  book.html +   │   │ (WeasyPrint  │
│             │   │  page tree)  │   │  print.css     │   │  CLI)        │
└─────────────┘   └──────────────┘   └────────────────┘   └──────────────┘
      │                  │                   │                    │
   raw JSON         content.json        single static       minecraft-book.pdf
                    + assets/           HTML + CSS           (A4)
```

No Astro, no Playwright, no Paged.js. Preview = open `book.html` directly in a browser; the final PDF comes from the WeasyPrint CLI on the same file.

### 4.1 Crawler — MediaWiki API
- `action=parse` (`prop=text|sections|displaytitle|images|categories`) for clean rendered HTML per page; `action=query&generator=links&gplnamespace=0` (with continuation) for the BFS link graph.
- **User-Agent from env** (see §4.5). Throttle ≤1 req/s, concurrency ≤2. Send `maxlag=5`; back off on `maxlag`/429/503 with exponential retry. Always `redirects=1`.
- Persist raw API responses to `data/raw/<title>.json` (cache → cheap, polite re-runs). Pin by revision ID for reproducibility.
- Download referenced images to `assets/`; downscale with Sharp to ~200–300 DPI at print size.

### 4.2 Normalizer — clean for print
Transform parsed HTML into print-safe content with Cheerio. Steps:
- **Strip:** `.mw-editsection`, `.navbox`, `.ambox`, `.toc` (we rebuild our own), `[modifier]` links, collapsible toggles, audio/video players, external-link icons, maintenance/hatnote boxes. Strip **Flexbox/Grid and heavy inline styles** so content stays in simple block/inline flow (WeasyPrint handles those, but simpler flow = fewer surprises).
- **Keep:** headings, paragraphs, lists, simplified tables, images with captions, crafting grids (as static tables/images), infoboxes (flattened to a clean panel).
- **Cross-refs (two-pass):**
  1. First finalize the included-article set and assign each article/heading a **stable anchor ID**.
  2. *Then* rewrite internal wiki links: if the target is **in the book**, emit `<a class="xref" href="#anchor">Label</a>`; otherwise **de-link to plain text**. (Links to absent targets would otherwise resolve to "voir p. 0".)
- Resolve relative URLs, lazy-load `data-src` images.
- **Index terms:** collect from page titles + redirect aliases (+ optionally MediaWiki categories for groupings). Skip noisy bold-word extraction.
- Output `content.json` (the reconstructed tree + per-article sections/metadata) **and** assemble the single `book.html` + `print.css`.

### 4.3 HTML assembler + print CSS
- Concatenate the tree into one **`book.html`**: cover → license/credits page → TOC → chapters (each `break-before: page`) → index.
- **`print.css`** uses CSS Paged Media (WeasyPrint-native):
  - `@page { size: A4; margin: …; }`
  - Running headers via `string-set` + `@top-center { content: string(chapter-title); }`
  - Page numbers via `@bottom-center { content: counter(page); }`
  - **TOC page numbers:** `.toc a::after { content: target-counter(attr(href), page); }`
  - **Cross-refs:** `a.xref[href^="#"]::after { content: " (voir p. " target-counter(attr(href), page) ")"; }`
  - Table/image scaling, `break-inside` rules for captions/rows, small font for wide tables.

> **WeasyPrint syntax note:** WeasyPrint uses `target-counter(attr(href), page)` — **not** Paged.js's `attr(href url)` form. Keep this in `print.css`.

### 4.4 TOC + Index generation
- **TOC:** built directly from the reconstructed **page tree** (§3.1): Chapter → Article → H2/H3. Page numbers filled by WeasyPrint via `target-counter`.
- **Index:** index terms sorted with **`Intl.Collator('fr', { sensitivity: 'base' })`**; bucket headers ("A, B, C…") via `normalize('NFD').replace(/\p{Diacritic}/gu, '')` so *Émeraude* files under *E*. Merge redirect aliases under the canonical term with "voir" cross-refs. Page numbers resolved by WeasyPrint.

### 4.5 Configuration & environment
All runtime tunables live in `crawler/config.ts`; secrets/identity via env:

```bash
# Required: descriptive User-Agent (Weird Gloop blocks blank/default UAs)
MINECRAFT_WIKI_UA="MinecraftGiftBook/1.0 (personal print project; contact: you@example.com)"

# Optional
TEST_MODE=1            # enable test mode
TEST_MAX_PAGES=100     # retrieval cap in test mode (default 100)
CRAWL_DEPTH=1          # BFS depth
REQ_PER_SEC=1          # throttle
```

`config.ts` holds: seeds, depth, allow/deny lists, section blocklist, ordering overrides. The crawler **fails fast** if `MINECRAFT_WIKI_UA` is unset.

### 4.6 PDF export
- Shell out to the **WeasyPrint CLI**: `weasyprint site/book.html dist/minecraft-book.pdf`.
- No browser, no JS wait conditions, no double-pagination. Deterministic and fast.
- Optional per-volume split if the book is large (split `book.html` by chapter range).

## 5. Tech Stack

| Layer        | Choice                                              |
|--------------|-----------------------------------------------------|
| Language     | TypeScript (crawl/normalize/assemble)               |
| Runtime      | Node.js (LTS)                                        |
| Package mgr  | npm                                                 |
| Crawler      | MediaWiki API + custom fetch                        |
| HTML surgery | Cheerio                                             |
| Page tree    | Custom BFS graph → tree builder                     |
| Output       | Single static `book.html` + `print.css`             |
| PDF render   | **WeasyPrint** (CLI, Python)                         |
| Images       | Sharp (optimize/resize for print DPI)               |
| CI/CD        | GitHub Actions (optional; builds from cached raw)   |

> WeasyPrint is a Python package; CI installs it via `pip` (or `uv`). The TS pipeline only **invokes the CLI**, so no Python code lives in the repo.

## 6. Data Model (`content.json`)

```jsonc
{
  "meta": { "source": "fr.minecraft.wiki", "license": "CC BY-NC-SA 3.0",
            "generatedAt": "ISO", "testMode": false, "pageCount": 0 },
  "tree": [
    {
      "slug": "bloc",
      "title": "Bloc",
      "anchor": "chap-bloc",
      "sourceUrl": "https://fr.minecraft.wiki/w/Bloc",
      "revId": 123456,
      "children": [
        {
          "slug": "pierre",
          "title": "Pierre",
          "anchor": "art-pierre",
          "sourceUrl": "…",
          "revId": 234567,
          "infobox": { "name": "Pierre", "rows": [["Renouvelable","Oui"]] },
          "sections": [ { "level": 2, "title": "Obtention", "anchor": "…",
                          "html": "…sanitized; in-book links as <a class=xref>…" } ],
          "images": [ { "src": "assets/pierre.png", "caption": "…" } ],
          "indexTerms": ["Pierre", "Stone", "Roche"],
          "xrefs": [ { "targetAnchor": "art-enchantement", "label": "Enchantement" } ],
          "children": []   // sub-articles when depth > 1
        }
      ]
    }
  ]
}
```

The recursive `tree` directly mirrors §3.1 and feeds both the TOC and heading levels.

## 7. Repo Structure

```
minecraft-to-pdf/
├── crawler/
│   ├── crawl.ts        # MW API fetch + BFS + cache (honors TEST_MODE)
│   ├── tree.ts         # link graph → page tree reconstruction
│   ├── normalize.ts    # Cheerio cleaning, 2-pass link rewrite, index terms
│   ├── assemble.ts     # tree → book.html + print.css
│   └── config.ts       # seeds, depth, allow/deny, section blocklist, order
├── data/
│   ├── raw/            # cached API responses (pinned by revId)
│   ├── assets/         # downloaded + optimized images
│   └── content.json    # normalized tree + metadata
├── site/
│   ├── book.html       # single static file for WeasyPrint
│   └── print.css       # CSS Paged Media (WeasyPrint dialect)
├── dist/               # minecraft-book.pdf
└── .github/workflows/  # optional: build PDF from cached raw
```

## 8. Workflow / Commands

```bash
npm run crawl                # fetch seeds + descendants → data/raw + content.json
npm run crawl -- --test      # TEST_MODE: cap at 100 pages, prefer cache, print tree + estimate
npm run normalize            # clean + 2-pass link rewrite + assemble book.html/print.css
npm run preview              # open site/book.html in default browser
npm run export               # weasyprint site/book.html dist/minecraft-book.pdf
npm run all                  # crawl → normalize → export
```

CI (optional): GitHub Action runs `normalize → export` from **cached** `data/raw` (never crawls live on every run), uploads the PDF as an artifact.

## 9. Milestones

1. **M0 — Test-mode dry run:** crawler skeleton + `MINECRAFT_WIKI_UA` + 100-page cap; print reconstructed tree + page estimate. *Gate: confirm scope is sane before full crawl.*
2. **M1 — Crawler:** full MW API client, fetch seeds, cache raw JSON, redirects/maxlag/throttle.
3. **M2 — Page tree:** BFS link graph → hierarchical tree; dedupe; allow/deny + ordering.
4. **M3 — Normalizer:** Cheerio cleaning + 2-pass link rewrite; `content.json` shape locked.
5. **M4 — HTML + print CSS:** assemble `book.html`/`print.css`; render one chapter print-perfect in WeasyPrint (typography, tables, images, running headers, page numbers).
6. **M5 — TOC + Index + cross-refs:** `target-counter` resolving correctly for TOC (from tree), index (French collation), and "voir p. N".
7. **M6 — Full book:** depth-limited full crawl, size/volume check, optional split.
8. **M7 — CI (optional):** Action building the PDF from cached raw, artifact upload.

## 10. Risks / Open Questions

- **Book size:** depth=1 across 14 hubs may be hundreds of pages. Mitigated by **test mode + allow/deny curation + section pruning** before full build.
- **Tables / crafting grids:** wide tables need print-fit strategy (scale, small font, or simplify). WeasyPrint handles standard tables well; avoid exotic CSS.
- **Infoboxes/templates:** heavy markup; flattening rules need iteration.
- **Index quality:** title/redirect-driven keeps it clean; curate a stop-list if needed.
- **Parent assignment ambiguity:** an article linked from several chapters lands in one place by rule — verify placements look sensible; override via allow-list/order.
- **fr wiki completeness:** French articles can be thinner than English — spot-check curated topics in M0.
- **Politeness / blocking:** strict throttle + env UA + caching; never crawl live in CI.

## 11. Licensing

fr.minecraft.wiki content is **CC BY-NC-SA**. This is a **private, non-commercial gift** — a single printed copy is fully compatible with the NC clause. The book includes one simple **attribution/credits page**: a statement that content comes from fr.minecraft.wiki under CC BY-NC-SA, with source URLs listed per chapter (an appendix of article URLs + revision IDs serves both attribution and reproducibility). Do not sell or publicly distribute.
