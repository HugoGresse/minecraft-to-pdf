import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as cheerio from "cheerio";
import { pinnedSizeStyle, sizeContentImages } from "./images.ts";
import { dropJunkColumns, stripTemplateLeftovers, widenDataTables } from "./tables.ts";

const load = (html: string) => cheerio.load(html, null, false);
const rowTexts = ($: cheerio.CheerioAPI) =>
  $("tr")
    .toArray()
    .map((tr) => $(tr).children().toArray().map((c) => $(c).text()).join("|"));

describe("dropJunkColumns", () => {
  it("removes a resource-location column under a spanning title row and a rowspan", () => {
    const $ = load(`<table>
      <tr><th colspan="4">Aventure</th></tr>
      <tr><th>Icône</th><th>Progrès</th><th>Emplacement de ressource</th><th>Récompense</th></tr>
      <tr><td rowspan="2">i</td><td>A</td><td>adventure/root</td><td>—</td></tr>
      <tr><td>B</td><td>adventure/b</td><td>100</td></tr>
    </table>`);
    dropJunkColumns($);
    assert.deepEqual(rowTexts($), ["Aventure", "Icône|Progrès|Récompense", "i|A|—", "B|100"]);
    assert.equal($("th").first().attr("colspan"), "3");
  });
});

describe("widenDataTables", () => {
  it("widens tables of three columns or more but not key/value or nested tables", () => {
    const $ = load(`<table id="wide" style="width: calc(100% - 305px - 1em)"><tr><td>a</td><td colspan="2">b</td></tr></table>
      <table id="kv"><tr><th>k</th><td>v<table id="nested"><tr><td>1</td><td>2</td><td>3</td></tr></table></td></tr></table>`);
    widenDataTables($);
    assert.ok($("#wide").hasClass("wide-table"));
    assert.equal($("#wide").attr("style"), undefined);
    assert.ok(!$("#kv").hasClass("wide-table"));
    assert.ok(!$("#nested").hasClass("wide-table"));
  });

  it("drops infobox-relative widths from narrow tables without widening them", () => {
    const $ = load(`<table style="width: calc(100% - 305px - 1em); color: red"><tr><td>/stop</td></tr></table>`);
    widenDataTables($);
    assert.equal($("table").attr("style"), "color: red");
    assert.ok(!$("table").hasClass("wide-table"));
  });

  it("shrinks tables of seven columns, and fixes those of nine at the column width", () => {
    const row = (n: number) => `<tr>${"<td>1</td>".repeat(n)}</tr>`;
    const $ = load(`<table id="six">${row(6)}</table><table id="seven">${row(7)}</table>
      <table id="nine" data-description="x" style="width: auto; color: red"><tr><th colspan="9" style="width:68px; color: blue">t</th></tr>${row(9)}</table>`);
    widenDataTables($);
    assert.ok(!$("#six").hasClass("dense-table"));
    assert.ok($("#seven").hasClass("dense-table") && !$("#seven").hasClass("fixed-table"));
    assert.ok($("#nine").hasClass("fixed-table"));
    assert.equal($("#nine").attr("style"), "color: red");
    assert.equal($("#nine th").attr("style"), "color: blue");
  });
});

describe("stripTemplateLeftovers", () => {
  it("drops unexpanded template names from text", () => {
    const $ = load("<li>Modèle:EffectSprite Gifted by villagers</li>");
    stripTemplateLeftovers($);
    assert.equal($("li").text(), "Gifted by villagers");
  });
});

describe("icon sizes", () => {
  it("pins the width only, keeping an existing inline width", () => {
    assert.equal(pinnedSizeStyle("", "32", "32"), "width: 32px");
    assert.equal(pinnedSizeStyle("vertical-align: top;", "16", "16"), "vertical-align: top; width: 16px");
    assert.equal(pinnedSizeStyle("width: 10px", "16", "16"), "width: 10px");
    assert.equal(pinnedSizeStyle("", undefined, "20"), "height: 20px");
  });

  it("drops missing-file placeholders and alt text", () => {
    const $ = load(`<li><span class="sprite-file"><img alt="Unknown" src="https://x/images/thumb/Grid_Unknown.png/16px-Grid_Unknown.png" width="16"></span> Arrow</li>
      <img alt="EntitySprite furnace-golem.png: Sprite image" src="https://x/images/EntitySprite_furnace-golem.png" width="16" height="16">`);
    sizeContentImages($);
    assert.equal($(".sprite-file").length, 0);
    assert.equal($("img").attr("alt"), undefined);
    assert.equal($("img").attr("style"), "width: 16px");
  });
});
