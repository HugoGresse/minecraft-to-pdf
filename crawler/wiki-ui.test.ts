import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as cheerio from "cheerio";
import { collectTemplateStyles, flattenInlineLayout, freezeAnimations, hasHeavyLayout, parseMinetip, renderMinetips, sanitizeMcuiStyle } from "./wiki-ui.ts";

describe("parseMinetip", () => {
  it("strips colour codes and splits lines on slashes, keeping blank lines", () => {
    const tip = parseMinetip("&b&oÉpée mystique", "&7Butin III/&7Solidité VII//&9+9 points d'attaque");
    assert.deepEqual(tip, { title: "Épée mystique", lines: ["Butin III", "Solidité VII", "", "+9 points d'attaque"] });
  });
});

describe("sanitizeMcuiStyle", () => {
  it("drops transforms, vendor prefixes and calc margins but keeps positioning", () => {
    const out = sanitizeMcuiStyle(
      "position: absolute; top: 6px; -webkit-transform: scale(1); transform: scale(1); margin: calc(-1 * 2px) 0; width: 324px;",
    );
    assert.equal(out, "position: absolute; top: 6px; width: 324px");
  });
});

describe("hasHeavyLayout", () => {
  it("flags float, position and flex/grid displays only", () => {
    assert.equal(hasHeavyLayout("position:absolute;top:0"), true);
    assert.equal(hasHeavyLayout("float: right"), true);
    assert.equal(hasHeavyLayout("display: inline-flex"), true);
    assert.equal(hasHeavyLayout("background-position:-384px -320px"), false);
    assert.equal(hasHeavyLayout("display:block;width:10px"), false);
  });
});

describe("flattenInlineLayout", () => {
  it("removes positioned styles outside mcui and keeps them inside", () => {
    const $ = cheerio.load(
      '<div style="position:absolute;top:1px">a</div><span class="mcui"><span style="position:absolute;top:2px;transform:scale(1)">b</span></span>',
      null,
      false,
    );
    flattenInlineLayout($);
    assert.equal($("div").attr("style"), undefined);
    assert.equal($(".mcui span").attr("style"), "position:absolute; top:2px");
  });
  it("keeps sprite background-position styles", () => {
    const $ = cheerio.load('<span class="sprite" style="background-position:-64px 0"></span>', null, false);
    flattenInlineLayout($);
    assert.equal($("span").attr("style"), "background-position:-64px 0");
  });
});

describe("collectTemplateStyles", () => {
  it("collects deduplicated blocks once, print-safe, and removes them from the DOM", () => {
    const into = new Map<string, string>();
    const html = '<style data-mw-deduplicate="TemplateStyles:r1">.mw-parser-output .x{display:flex}</style><p>t</p>';
    collectTemplateStyles(cheerio.load(html, null, false), into);
    const $ = cheerio.load(html, null, false);
    collectTemplateStyles($, into);
    assert.deepEqual([...into.entries()], [["TemplateStyles:r1", ".x{display:block}"]]);
    assert.equal($("style").length, 0);
  });
});

describe("renderMinetips", () => {
  it("appends a static tooltip after an inventory widget", () => {
    const $ = cheerio.load(
      '<div><span class="mcui mcui-Inventory-border"><span class="invslot-item" data-minetip-title="&amp;eSword" data-minetip-text="&amp;7A//&amp;9B"></span></span></div>',
      null,
      false,
    );
    renderMinetips($);
    assert.equal(
      $(".minetip-list").html(),
      '<span class="minetip"><span class="minetip-title">Sword</span><span class="minetip-line">A</span><span class="minetip-gap"></span><span class="minetip-line">B</span></span>',
    );
  });
});

describe("freezeAnimations", () => {
  it("keeps the first frame of animated slots, including nested subframes", () => {
    const $ = cheerio.load(
      `<span class="invslot animated"><span class="animated-subframe animated-active"><span class="item">oak</span><span class="item animated-active">spruce</span><span class="item">birch</span></span></span>
       <span class="invslot animated"><span class="item">a</span><span class="item">b</span></span>`,
      null,
      false,
    );
    freezeAnimations($);
    assert.deepEqual($(".item").toArray().map((e) => $(e).text()), ["oak", "a"]);
  });
});
