import assert from "node:assert/strict";
import { test } from "node:test";
import { inflateSync } from "node:zlib";
import { artRect, coverGeometry, dedicationLines, fromArtPixels, spineWidthIn } from "./cover-layout.ts";
import { chapterTitles, minecraftFontFace } from "./cover.ts";
import { encodeRgbPng, pngSize } from "./png.ts";
import { parseBox, safeArea, wordsOutside } from "./safe-area.ts";

const close = (a: number, b: number) => assert.ok(Math.abs(a - b) < 0.005, `${a} ≉ ${b}`);

test("spine width follows the printer's page-count ranges", () => {
  assert.equal(spineWidthIn(508), 1.4375);
  assert.equal(spineWidthIn(528), 1.4375);
  assert.equal(spineWidthIn(529), 1.5);
  assert.equal(spineWidthIn(570), 1.5625);
  assert.equal(spineWidthIn(900), 2.125);
  assert.throws(() => spineWidthIn(10));
});

test("geometry of a 539-page volume matches the printer template", () => {
  const g = coverGeometry(539);
  close(g.width, 19.79);
  close(g.height, 13.44);
  close(g.spine.x, 0.625 + 8.52);
  close(g.front.x, 0.625 + 8.52 + 1.5);
  close(g.front.x + g.front.width + 0.625, g.width);
});

test("art sits centred inside its board", () => {
  const board = coverGeometry(539).front;
  const crop = { x: 0, y: 0, width: 600, height: 1000 };
  const art = artRect(board, crop, 0.1);
  close(art.y, board.y + 0.1);
  close(art.height, board.height - 0.2);
  close(art.x - board.x, board.x + board.width - (art.x + art.width));
  assert.ok(art.width < board.width);
});

test("source pixels map onto the placed art", () => {
  const crop = { x: 10, y: 20, width: 100, height: 200 };
  const art = { x: 1, y: 2, width: 5, height: 10 };
  assert.deepEqual(fromArtPixels(art, { x: 10, y: 20, width: 100, height: 200 }, crop), art);
  assert.deepEqual(fromArtPixels(art, { x: 60, y: 120, width: 20, height: 40 }, crop), { x: 3.5, y: 7, width: 1, height: 2 });
});

test("PNG encoder drops the alpha channel", () => {
  const rgba = new Uint8Array([255, 0, 0, 255, 0, 0, 255, 128]);
  const png = encodeRgbPng(rgba, 2, 1);
  assert.deepEqual(pngSize(png), { width: 2, height: 1 });
  assert.equal(png[25], 2);
  const idat = png.indexOf("IDAT");
  const length = png.readUInt32BE(idat - 4);
  assert.deepEqual([...inflateSync(png.subarray(idat + 4, idat + 4 + length))], [0, 255, 0, 0, 0, 0, 255]);
});

test("chapter titles come from the volume HTML, decoded and without continuations", () => {
  const html = `<h1 class="chapter-title" id="a-h"><span class="htitle">Bloc</span></h1>
    <h1 class="chapter-title" id="b-h"><span class="htitle">Circuit &amp; redstone</span></h1>
    <h2 class="article-title"><span class="htitle">Pierre</span></h2>
    <h1 class="chapter-title" id="c-h"><span class="htitle">Bloc (suite)</span></h1>`;
  assert.deepEqual(chapterTitles(html), ["Bloc", "Circuit & redstone"]);
});

test("the Minecraft @font-face is lifted from the book stylesheet", () => {
  const css = "a{}@font-face{font-family:Minecraft;src:url(x.woff)}@font-face{font-family:Other;src:url(y)}";
  assert.equal(minecraftFontFace(css), "@font-face{font-family:Minecraft;src:url(x.woff)}");
});

test("dedication splits on real or escaped line breaks", () => {
  assert.deepEqual(dedicationLines("Pour Léon\nde Hugo"), ["Pour Léon", "de Hugo"]);
  assert.deepEqual(dedicationLines("Pour Léon\\n de Hugo"), ["Pour Léon", "de Hugo"]);
  assert.deepEqual(dedicationLines("Une ligne"), ["Une ligne"]);
});

test("safe area is the trim box less the margin, in pdftotext space", () => {
  const media = { x0: -9, y0: -9, x1: 604.28, y1: 850.89 };
  const trim = { x0: 0, y0: 0, x1: 595.28, y1: 841.89 };
  assert.deepEqual(safeArea(media, trim, 36), { x0: 45, x1: 568.28, y0: 45, y1: 814.89 });
  assert.deepEqual(parseBox("Page    1 TrimBox:     0.00     0.00   595.28   841.89\n", "TrimBox"), trim);
});

test("words outside the safe area are counted per page", () => {
  const word = (x0: number, x1: number, text: string) => `<word xMin="${x0}" yMin="100" xMax="${x1}" yMax="110">${text}</word>`;
  const html = ["<page width=\"613\">", word(50, 60, "in"), word(560, 580, "out"), "<page width=\"613\">", word(100, 120, "ok")].join("\n");
  assert.deepEqual([...wordsOutside(html, { x0: 45, x1: 568, y0: 45, y1: 815 })], [[1, { count: 1, first: "out" }]]);
});
