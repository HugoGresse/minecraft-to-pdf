// dist/minecraft-book-N.pdf → dist/minecraft-cover-N.pdf: the hardcover wrap
// (back, spine, front) sized for the printer from each volume's page count.
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { promisify } from "node:util";
import { Resvg } from "@resvg/resvg-js";
import { COVER_ART, COVER_DEDICATION } from "./config.ts";
import { backgroundSvg, coverBody, coverCss, coverGeometry, type CoverText } from "./cover-layout.ts";
import { auditPdf } from "./pdf-audit.ts";
import { encodeRgbPng, pngSize } from "./png.ts";
import type { ContentDoc } from "./types.ts";

const run = promisify(execFile);
const DPI = 300;
const BG_DIR = "data/assets/cover";
const BOOK_PDF = /^minecraft-book-(\d+)\.pdf$/;
const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'" };

export function chapterTitles(bookHtml: string): string[] {
  const titles = [...bookHtml.matchAll(/class="chapter-title"[^>]*><span class="htitle">([^<]*)/g)].map((m) =>
    m[1].replace(/&(amp|lt|gt|quot|#39);/g, (_, e: string) => ENTITIES[e]).replace(/ \(suite\)$/, ""),
  );
  return [...new Set(titles)];
}

export function minecraftFontFace(css: string): string {
  return css.match(/@font-face\s*\{\s*font-family:\s*Minecraft;[^}]*\}/)?.[0] ?? "";
}

async function pageCount(pdf: string): Promise<number> {
  const { stdout } = await run("pdfinfo", [pdf]);
  return Number(stdout.match(/^Pages:\s+(\d+)/m)![1]);
}

async function renderBackground(svg: string, file: string): Promise<void> {
  const image = new Resvg(svg, { fitTo: { mode: "original" } }).render();
  await writeFile(file, encodeRgbPng(image.pixels, image.width, image.height));
}

async function renderCover(tome: number, text: CoverText, art: Buffer, fontFace: string): Promise<void> {
  const pages = await pageCount(`dist/minecraft-book-${tome}.pdf`);
  const g = coverGeometry(pages);
  const background = `${BG_DIR}/wrap-${tome}.png`;
  const image = { href: `data:image/png;base64,${art.toString("base64")}`, ...pngSize(art) };
  await renderBackground(backgroundSvg(g, image, DPI), background);

  const html = `<!DOCTYPE html>
<html lang="fr"><head><meta charset="utf-8"><title>Minecraft — couverture du tome ${tome}</title>
<style>${coverCss(g, fontFace)}</style></head>
<body>${coverBody(g, text, `../${background}`)}</body></html>`;
  const htmlFile = `site/cover-${tome}.html`;
  const pdf = `dist/minecraft-cover-${tome}.pdf`;
  await writeFile(htmlFile, html);
  await run("weasyprint", [htmlFile, pdf], { maxBuffer: 64 * 1024 * 1024 });

  const issues = auditPdf(await readFile(pdf));
  const clean = issues.transparency.length === 0 && issues.fonts.size === 0;
  const size = `${g.width.toFixed(2)}" × ${g.height.toFixed(2)}"`;
  console.log(`Tome ${tome}: ${pdf} — ${pages} pages, spine ${g.spine.width}", ${size}${clean ? "" : " — FAILS print check"}`);
}

async function main() {
  await mkdir(BG_DIR, { recursive: true });
  const tomes = (await readdir("dist")).flatMap((f) => f.match(BOOK_PDF)?.[1] ?? []).map(Number).sort((a, b) => a - b);
  if (tomes.length === 0) throw new Error("no dist/minecraft-book-N.pdf: run `npm run export:volumes` first");
  const wanted = process.argv.slice(2).map(Number);
  const doc: ContentDoc = JSON.parse(await readFile("data/content.json", "utf8"));
  const art = await readFile(COVER_ART.file);
  const fontFace = existsSync("site/print.css") ? minecraftFontFace(await readFile("site/print.css", "utf8")) : "";

  for (const tome of tomes.filter((t) => wanted.length === 0 || wanted.includes(t))) {
    const text: CoverText = {
      tome,
      total: tomes.length,
      chapters: chapterTitles(await readFile(`site/book-${tome}.html`, "utf8")),
      source: doc.meta.source,
      license: doc.meta.license,
      year: doc.meta.generatedAt.slice(0, 4),
      dedication: COVER_DEDICATION.trim(),
    };
    await renderCover(tome, text, art, fontFace);
  }
}

if (process.argv[1]?.endsWith("cover.ts")) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
