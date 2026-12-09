// Geometry and markup of the hardcover wrap: back board, spine, front board,
// all in inches. The artwork and decorations are one SVG rendered to a flat
// raster; the text is HTML laid over it so it stays vector in the PDF.
import { COVER_ART, COVER_FORMAT, escapeHtml as esc } from "./config.ts";

/** Lulu casewrap spine widths: [last page count of the range, inches]. */
const SPINE_WIDTHS: [number, number][] = [
  [84, 0.25], [140, 0.5], [168, 0.625], [194, 0.6875], [222, 0.75], [250, 0.8125],
  [278, 0.875], [306, 0.9375], [334, 1], [360, 1.0625], [388, 1.125], [416, 1.1875],
  [444, 1.25], [472, 1.3125], [500, 1.375], [528, 1.4375], [556, 1.5], [582, 1.5625],
  [610, 1.625], [638, 1.6875], [666, 1.75], [694, 1.8125], [722, 1.875], [750, 1.9375],
  [778, 2], [800, 2.0625],
];
const WIDEST_SPINE = 2.125;
const MIN_PAGES = 24;

export function spineWidthIn(pages: number): number {
  if (pages < MIN_PAGES) throw new Error(`a hardcover needs at least ${MIN_PAGES} pages, got ${pages}`);
  return SPINE_WIDTHS.find(([last]) => pages <= last)?.[1] ?? WIDEST_SPINE;
}

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface CoverGeometry {
  width: number;
  height: number;
  back: Rect;
  spine: Rect;
  front: Rect;
}

export function coverGeometry(pages: number, format = COVER_FORMAT): CoverGeometry {
  const { trim, wrap } = format;
  const spine = spineWidthIn(pages);
  const board = (x: number): Rect => ({ x, y: wrap, width: trim.width, height: trim.height });
  return {
    width: 2 * (wrap + trim.width) + spine,
    height: trim.height + 2 * wrap,
    back: board(wrap),
    spine: { x: wrap + trim.width, y: wrap, width: spine, height: trim.height },
    front: board(wrap + trim.width + spine),
  };
}

type Crop = Rect;

/** The cropped art, centred on a board and `inset` inside its top and bottom. */
export function artRect(board: Rect, crop: Crop = COVER_ART.crop, inset = COVER_ART.inset): Rect {
  const height = board.height - 2 * inset;
  const width = (height * crop.width) / crop.height;
  return { x: board.x + (board.width - width) / 2, y: board.y + inset, width, height };
}

/** A rectangle given in pixels of the source picture, placed with the art. */
export function fromArtPixels(art: Rect, px: Rect, crop: Crop = COVER_ART.crop): Rect {
  const scale = art.height / crop.height;
  return {
    x: art.x + (px.x - crop.x) * scale,
    y: art.y + (px.y - crop.y) * scale,
    width: px.width * scale,
    height: px.height * scale,
  };
}

const COLORS = { leather: "#212226", spine: "#1a1b1e", green: "#6fb52f", gold: "#d9a53c" };
const FEATHER_IN = 0.04;
const BAND = { fromEdge: 0.5, gold: 0.03, green: 0.16 };

const n = (v: number) => Number(v.toFixed(4));

export interface ArtImage {
  href: string;
  width: number;
  height: number;
}

function artLayer(id: string, board: Rect, image: ArtImage): string {
  const art = artRect(board);
  const c = COVER_ART.crop;
  const f = FEATHER_IN;
  return `<mask id="${id}" maskUnits="userSpaceOnUse" x="${n(art.x - 1)}" y="${n(art.y - 1)}" width="${n(art.width + 2)}" height="${n(art.height + 2)}">
    <rect x="${n(art.x + f)}" y="${n(art.y + f)}" width="${n(art.width - 2 * f)}" height="${n(art.height - 2 * f)}" fill="#fff" filter="url(#soft)"/>
  </mask>
  <g mask="url(#${id})">
    <svg x="${n(art.x)}" y="${n(art.y)}" width="${n(art.width)}" height="${n(art.height)}" viewBox="${c.x} ${c.y} ${c.width} ${c.height}" preserveAspectRatio="none">
      <image width="${image.width}" height="${image.height}" href="${image.href}"/>
    </svg>
  </g>`;
}

function spineBands(spine: Rect): string {
  const band = (y: number) => `
    <rect x="${n(spine.x)}" y="${n(y)}" width="${n(spine.width)}" height="${BAND.gold}" fill="${COLORS.gold}"/>
    <rect x="${n(spine.x)}" y="${n(y + BAND.gold)}" width="${n(spine.width)}" height="${BAND.green}" fill="${COLORS.green}"/>
    <rect x="${n(spine.x)}" y="${n(y + BAND.gold + BAND.green)}" width="${n(spine.width)}" height="${BAND.gold}" fill="${COLORS.gold}"/>`;
  const height = 2 * BAND.gold + BAND.green;
  return band(spine.y + BAND.fromEdge) + band(spine.y + spine.height - BAND.fromEdge - height);
}

/** The whole wrap as SVG in inches; render it at `dpi` pixels per inch. */
export function backgroundSvg(g: CoverGeometry, image: ArtImage, dpi: number): string {
  const spineBleed = { ...g.spine, y: 0, height: g.height };
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${Math.round(g.width * dpi)}" height="${Math.round(g.height * dpi)}" viewBox="0 0 ${n(g.width)} ${n(g.height)}">
  <filter id="soft" filterUnits="userSpaceOnUse" x="0" y="0" width="${n(g.width)}" height="${n(g.height)}">
    <feGaussianBlur stdDeviation="${FEATHER_IN / 2}"/>
  </filter>
  <rect width="${n(g.width)}" height="${n(g.height)}" fill="${COLORS.leather}"/>
  <rect x="${n(spineBleed.x)}" y="0" width="${n(spineBleed.width)}" height="${n(g.height)}" fill="${COLORS.spine}"/>
  ${spineBands(g.spine)}
  ${artLayer("art-back", g.back, image)}
  ${artLayer("art-front", g.front, image)}
</svg>`;
}

export interface CoverText {
  tome: number;
  total: number;
  chapters: string[];
  source: string;
  license: string;
  year: string;
  dedication: string;
}

const box = (r: Rect) => `left:${n(r.x)}in;top:${n(r.y)}in;width:${n(r.width)}in;height:${n(r.height)}in`;

export const dedicationLines = (dedication: string): string[] =>
  dedication.split(/\n|\\n/).map((line) => line.trim()).filter(Boolean);

function chapterSpan(chapters: string[]): string {
  const [first, last] = [chapters[0] ?? "", chapters.at(-1) ?? ""];
  return first === last ? first : `${first} → ${last}`;
}

function spineBox(spine: Rect): string {
  const inner = spine.height - 2 * (BAND.fromEdge + 2 * BAND.gold + BAND.green + 0.25);
  const left = spine.x;
  const top = spine.y + spine.height / 2 + inner / 2;
  return `left:${n(left)}in;top:${n(top)}in;width:${n(inner)}in;height:${n(spine.width)}in`;
}

export function coverCss(g: CoverGeometry, fontFace: string): string {
  return `${fontFace}
@page { size: ${n(g.width)}in ${n(g.height)}in; margin: 0; }
html, body { margin: 0; padding: 0; }
body { position: relative; width: ${n(g.width)}in; height: ${n(g.height)}in; background: ${COLORS.leather};
  color: #ecebe0; font-family: Georgia, 'Apple Symbols'; }
.bg { position: absolute; left: 0; top: 0; width: ${n(g.width)}in; height: ${n(g.height)}in; }
.panel { position: absolute; display: flex; flex-direction: column; justify-content: center; align-items: center; text-align: center; }
.mc { font-family: Minecraft, Georgia, 'Apple Symbols'; }
p, h1, h2, ul { margin: 0; }
.kicker { font-size: 14pt; letter-spacing: 0.3em; text-transform: uppercase; color: #b9b8ad; }
.title { font-size: 50pt; font-weight: normal; color: #f4f2e6; margin: 0.12in 0 0.18in; }
.rule { width: 2.2in; height: 0.04in; background: ${COLORS.green}; margin: 0.08in 0 0.22in; }
.tome { font-size: 26pt; color: #8fd14f; }
.span { font-size: 17pt; font-style: italic; color: #d4d3ca; margin-top: 0.18in; }
.sub { font-size: 13pt; color: #b9b8ad; margin-top: 1.1in; }
.dedication { font-size: 16pt; font-style: italic; line-height: 1.4; color: #e2b04a; margin-top: 0.3in; }
.back h2 { font-size: 24pt; font-weight: normal; color: #8fd14f; margin-bottom: 0.2in; }
.chapters { list-style: none; padding: 0; font-size: 18pt; line-height: 1.6; color: #ecebe0; }
.chapters.two { width: 5in; columns: 2; column-gap: 0.3in; font-size: 16pt; }
.chapters li { break-inside: avoid; white-space: nowrap; }
.blurb { width: 5in; font-size: 12.5pt; line-height: 1.5; color: #c9c8bd; }
.spine { position: absolute; transform-origin: 0 0; transform: rotate(-90deg); text-align: center;
  white-space: nowrap; line-height: ${n(g.spine.width)}in; }
.spine span { vertical-align: middle; }
.spine .s-title { font-size: 30pt; color: #f4f2e6; }
.spine .s-tome { font-size: 20pt; color: #8fd14f; margin-left: 0.45in; }`;
}

export function coverBody(g: CoverGeometry, text: CoverText, background: string): string {
  const front = fromArtPixels(artRect(g.front), COVER_ART.textBox);
  const back = fromArtPixels(artRect(g.back), COVER_ART.textBox);
  const list = text.chapters.map((c) => `<li>${esc(c)}</li>`).join("");
  return `<img class="bg" src="${esc(background)}" alt="">
<div class="panel back" style="${box(back)}">
  <p class="kicker">Tome ${text.tome} / ${text.total}</p>
  <h2 class="mc">Dans ce tome</h2>
  <ul class="chapters${text.chapters.length > 6 ? " two" : ""}">${list}</ul>
  <div class="rule" style="margin-top:0.3in"></div>
  <p class="blurb">Articles de ${esc(text.source)} réunis et mis en page pour l'impression.
  Contenu publié sous licence ${esc(text.license)} ; édition personnelle et non commerciale, ${esc(text.year)}.</p>
</div>
<div class="spine" style="${spineBox(g.spine)}">
  <span class="mc s-title">MINECRAFT</span><span class="mc s-tome">TOME ${text.tome}</span>
</div>
<div class="panel front" style="${box(front)}">
  <p class="kicker">Le livre</p>
  <h1 class="mc title">MINECRAFT</h1>
  <div class="rule"></div>
  <p class="mc tome">TOME ${text.tome}</p>
  <p class="span">${esc(chapterSpan(text.chapters))}</p>
  <p class="sub">Guide illustré d'après ${esc(text.source)}</p>
  ${text.dedication ? `<p class="dedication">${dedicationLines(text.dedication).map(esc).join("<br>")}</p>` : ""}
</div>`;
}
