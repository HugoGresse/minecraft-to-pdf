// Print sizing for content images: figures and galleries get a physical width
// chosen from the original file size, and a source resolution matching it.
import type { CheerioAPI } from "cheerio";
import { PAGE_FORMAT, POSTER_IMAGES } from "./config.ts";

const MM_PER_CSS_PX = 25.4 / 96;
const { margin } = PAGE_FORMAT;
export const COLUMN_MM = PAGE_FORMAT.width - margin.inside - margin.outside;
const PAGE_BODY_MM = PAGE_FORMAT.height - margin.top - margin.bottom;
/** A poster is laid out landscape, then turned a quarter so the page stays
 *  portrait like the rest of the book: its width runs down the page. */
export const POSTER_MM = { width: Math.min(250, PAGE_BODY_MM - 5), height: COLUMN_MM - 6 };
const MAX_FIGURE_HEIGHT_MM = 200;
/** Three boxes (+ 2 mm gap) per line, inside the column less the 8px body margins. */
export const GALLERY_BOX_MM = Math.floor((COLUMN_MM - 4.3) / 3 - 2);
const GALLERY_IMG_HEIGHT_MM = 50;
const FLOAT_MAX_MM = 80;
const TARGET_DPI = 200;
const WEB_TO_PRINT_SCALE = 1.4;

export interface ImageSize {
  displayPx: number;
  fileWidth: number;
  fileHeight: number;
}

export type FigureLayout = "float" | "block" | "poster";

export interface FigurePlan {
  layout: FigureLayout;
  widthMm: number;
}

const round1 = (n: number) => Math.round(n * 10) / 10;

function fitHeight(widthMm: number, size: ImageSize, maxHeightMm: number): number {
  if (!size.fileWidth || !size.fileHeight) return widthMm;
  return Math.min(widthMm, (maxHeightMm * size.fileWidth) / size.fileHeight);
}

/** Never blow a small original up past twice its web size. */
function capUpscale(widthMm: number, size: ImageSize): number {
  if (!size.fileWidth) return widthMm;
  return Math.min(widthMm, size.fileWidth * MM_PER_CSS_PX * 2);
}

export function planFigure(size: ImageSize, wantsFloat: boolean, isPoster: boolean): FigurePlan {
  if (isPoster) {
    return { layout: "poster", widthMm: round1(fitHeight(POSTER_MM.width, size, POSTER_MM.height)) };
  }
  let width = size.displayPx * MM_PER_CSS_PX * WEB_TO_PRINT_SCALE;
  if (size.fileWidth >= 1000) width = Math.max(width, 120);
  if (size.fileWidth >= 1600 && size.displayPx >= 340) width = COLUMN_MM;
  width = capUpscale(Math.min(width, COLUMN_MM), size);
  width = fitHeight(width, size, MAX_FIGURE_HEIGHT_MM);
  const layout = wantsFloat && width <= FLOAT_MAX_MM ? "float" : "block";
  return { layout, widthMm: round1(width) };
}

export function planGalleryImage(size: ImageSize): number {
  const width = capUpscale(GALLERY_BOX_MM, size);
  return round1(fitHeight(width, size, GALLERY_IMG_HEIGHT_MM));
}

const THUMB_URL = /^(.*\/images)\/thumb\/(.+)\/(\d+)px-[^/?]+(\?.*)?$/;

/** Rewrite a MediaWiki thumb URL to the resolution a print width needs; the
 *  original file is used once the thumb would be close to its size. */
export function printSrc(src: string, widthMm: number, fileWidth: number): string {
  const m = src.match(THUMB_URL);
  if (!m) return src;
  const [, base, filePath, currentPx] = m;
  const neededPx = Math.ceil((widthMm / 25.4) * TARGET_DPI / 50) * 50;
  if (neededPx <= Number(currentPx)) return src;
  if (!fileWidth || neededPx >= fileWidth * 0.9) return `${base}/${filePath}`;
  const fileName = filePath.split("/").pop()!;
  const thumbName = /\.svg$/i.test(fileName) ? `${fileName}.png` : fileName;
  return `${base}/thumb/${filePath}/${neededPx}px-${thumbName}`;
}

const posterKey = (src: string) => decodeURIComponent(src).replace(/ /g, "_");

export function isPoster(src: string): boolean {
  const key = posterKey(src);
  return POSTER_IMAGES.some((name) => key.includes(`/${name.replace(/ /g, "_")}`));
}

function readSize($img: ReturnType<CheerioAPI>): ImageSize {
  const num = (attr: string) => Number($img.attr(attr)) || 0;
  return { displayPx: num("width"), fileWidth: num("data-file-width"), fileHeight: num("data-file-height") };
}

const NOT_CONTENT = "table, .mcui, .mob-icon, .infobox, .invslot, .sprite-file, [class*=\"t-quote\"]";

/** MediaWiki floats thumbnails right unless told otherwise. */
function wantsFloat(classes: string, typeOf: string): boolean {
  if (/mw-halign-(right|left)/.test(classes)) return true;
  if (/mw-halign-(center|none)/.test(classes)) return false;
  return typeOf.includes("Thumb");
}

function sizeFigures($: CheerioAPI, floats: boolean): void {
  $("figure").each((_, el) => {
    const $fig = $(el);
    if ($fig.closest(NOT_CONTENT).length) return;
    const $img = $fig.find("img.mw-file-element").first();
    const src = $img.attr("src");
    if (!src) return;
    const size = readSize($img);
    if (!size.displayPx) return;
    const float = floats && wantsFloat($fig.attr("class") ?? "", $fig.attr("typeof") ?? "");
    const plan = planFigure(size, float, isPoster(src));
    $img.attr("src", printSrc(src, plan.widthMm, size.fileWidth));
    $img.removeAttr("width").removeAttr("height");
    $fig.addClass(`fig-${plan.layout}`).attr("style", `width: ${plan.widthMm}mm`);
  });
}

function sizeGalleries($: CheerioAPI): void {
  $("li.gallerybox").each((_, el) => {
    const $box = $(el).removeAttr("style");
    $box.find(".thumb").removeAttr("style");
    const $img = $box.find("img.mw-file-element").first();
    const src = $img.attr("src");
    if (!src) return;
    const size = readSize($img);
    const widthMm = planGalleryImage(size);
    $img.attr("src", printSrc(src, widthMm, size.fileWidth));
    $img.removeAttr("width").removeAttr("height").attr("style", `width: ${widthMm}mm`);
  });
}

const PLACEHOLDER_IMAGE = /\/Grid_Unknown\.png/;

/** Icons keep their wiki size: WeasyPrint ignores width/height attributes.
 *  Only one dimension is pinned so `max-width: 100%` keeps the aspect ratio. */
export function pinnedSizeStyle(style: string, width?: string, height?: string): string {
  const dimension = width ? "width" : height ? "height" : undefined;
  if (!dimension || new RegExp(`(^|;)\\s*${dimension}\\s*:`).test(style)) return style;
  const rule = `${dimension}: ${width ?? height}px`;
  return [style.replace(/;?\s*$/, ""), rule].filter(Boolean).join("; ");
}

function pinIconSizes($: CheerioAPI): void {
  $("img[width], img[height]").each((_, el) => {
    const $img = $(el);
    const style = pinnedSizeStyle($img.attr("style") ?? "", $img.attr("width"), $img.attr("height"));
    if (style) $img.attr("style", style);
    $img.removeAttr("width").removeAttr("height");
  });
}

/** Missing-file placeholders and alt text (printed when a file is gone) add nothing on paper. */
function dropPlaceholders($: CheerioAPI): void {
  $("img")
    .filter((_, el) => PLACEHOLDER_IMAGE.test($(el).attr("src") ?? ""))
    .each((_, el) => {
      const wrapper = $(el).closest(".sprite-file, .invslot-item");
      (wrapper.length ? wrapper : $(el)).remove();
    });
  $("img").removeAttr("alt");
}

/** `floats: false` for pages with an infobox panel: WeasyPrint loses the
 *  position of a float cleared below a panel that breaks across pages. */
export function sizeContentImages($: CheerioAPI, { floats = true } = {}): void {
  dropPlaceholders($);
  sizeFigures($, floats);
  sizeGalleries($);
  pinIconSizes($);
}
