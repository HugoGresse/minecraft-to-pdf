// SVG images of the book → PNG files in data/assets/svg/. SVGs often draw with
// group opacity, which printers flag as transparency; resvg renders them flat
// and assemble.ts points the pages at the PNGs.
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { Resvg } from "@resvg/resvg-js";
import { requireUserAgent, slugify } from "./config.ts";
import type { ContentDoc, ContentNode } from "./types.ts";

const CONTENT_FILE = "data/content.json";
export const SVG_DIR = "data/assets/svg";
export const SVG_INDEX = `${SVG_DIR}/index.json`;
const RENDER_WIDTH_PX = 1600;

const SVG_SRC = /src="(https:\/\/[^"]+\.svg(?:\?[^"]*)?)"/gi;

export function svgUrls(html: string): string[] {
  return [...new Set([...html.matchAll(SVG_SRC)].map((m) => m[1]))];
}

export function pngNameFor(url: string): string {
  const file = decodeURIComponent(new URL(url).pathname.split("/").pop()!).replace(/\.svg$/i, "");
  const version = new URL(url).search.replace(/\W/g, "");
  return `${slugify(file) || "image"}${version ? `-${version}` : ""}.png`;
}

/** Rewrites SVG sources to their PNG rendering, relative to site/. */
export function useRasterizedSvgs(html: string, index: Record<string, string>): string {
  return html.replace(SVG_SRC, (whole, url: string) =>
    index[url] ? `src="../${SVG_DIR}/${index[url]}"` : whole,
  );
}

const allHtml = (nodes: ContentNode[]): string =>
  nodes.map((n) => n.sections.map((s) => s.html).join("\n") + allHtml(n.children)).join("\n");

async function rasterize(url: string, ua: string): Promise<Buffer> {
  const res = await fetch(url, { headers: { "User-Agent": ua } });
  if (!res.ok) throw new Error(`${res.status} for ${url}`);
  const svg = await res.text();
  return new Resvg(svg, { fitTo: { mode: "width", value: RENDER_WIDTH_PX } }).render().asPng();
}

async function main() {
  const ua = requireUserAgent();
  const doc: ContentDoc = JSON.parse(await readFile(CONTENT_FILE, "utf8"));
  await mkdir(SVG_DIR, { recursive: true });
  const index: Record<string, string> = {};
  for (const url of svgUrls(allHtml(doc.tree))) {
    const name = pngNameFor(url);
    try {
      if (!existsSync(`${SVG_DIR}/${name}`)) await writeFile(`${SVG_DIR}/${name}`, await rasterize(url, ua));
      index[url] = name;
    } catch (e) {
      console.warn(`  kept as SVG: ${decodeURIComponent(url)} (${(e as Error).message})`);
    }
  }
  await writeFile(SVG_INDEX, JSON.stringify(index, null, 2) + "\n");
  console.log(`${Object.keys(index).length} SVG images rendered to PNG → ${SVG_DIR}`);
}

if (process.argv[1]?.endsWith("assets.ts")) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
