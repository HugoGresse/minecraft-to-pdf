import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as cheerio from "cheerio";
import { COLUMN_MM, isPoster, planFigure, POSTER_MM, planGalleryImage, printSrc, sizeContentImages } from "./images.ts";

describe("planFigure", () => {
  it("prints a large screenshot at least two thirds of the column wide", () => {
    const plan = planFigure({ displayPx: 300, fileWidth: 1920, fileHeight: 1017 }, true, false);
    assert.equal(plan.layout, "block");
    assert.equal(plan.widthMm, 120);
  });

  it("gives a big image the author displayed large the full column", () => {
    const plan = planFigure({ displayPx: 400, fileWidth: 3840, fileHeight: 2160 }, false, false);
    assert.equal(plan.widthMm, Math.round(COLUMN_MM * 10) / 10);
  });

  it("keeps a small render floating beside the text", () => {
    const plan = planFigure({ displayPx: 120, fileWidth: 410, fileHeight: 825 }, true, false);
    assert.equal(plan.layout, "float");
    assert.equal(plan.widthMm, 44.4);
  });

  it("limits tall images by height", () => {
    const plan = planFigure({ displayPx: 400, fileWidth: 2225, fileHeight: 4303 }, false, false);
    assert.equal(plan.widthMm, 103.4);
  });

  it("fits a poster to a page turned a quarter", () => {
    const plan = planFigure({ displayPx: 350, fileWidth: 2526, fileHeight: 1190 }, false, true);
    assert.deepEqual(plan, { layout: "poster", widthMm: POSTER_MM.width });
  });

  it("does not blow a tiny original up past twice its size", () => {
    assert.equal(planGalleryImage({ displayPx: 120, fileWidth: 64, fileHeight: 64 }), 33.9);
  });
});

describe("printSrc", () => {
  const thumb = "https://minecraft.wiki/images/thumb/Plains_Armorer.png/120px-Plains_Armorer.png?0dee1";

  it("requests a thumbnail sized for 200 dpi", () => {
    assert.equal(
      printSrc(thumb, 40, 4000),
      "https://minecraft.wiki/images/thumb/Plains_Armorer.png/350px-Plains_Armorer.png",
    );
  });

  it("switches to the original file when the thumb would be nearly as big", () => {
    assert.equal(printSrc(thumb, 44.5, 410), "https://minecraft.wiki/images/Plains_Armorer.png");
  });

  it("rasterises SVG thumbnails as PNG", () => {
    const svg = "https://minecraft.wiki/images/thumb/Map.svg/200px-Map.svg.png";
    assert.equal(printSrc(svg, 100, 5000), "https://minecraft.wiki/images/thumb/Map.svg/800px-Map.svg.png");
  });

  it("leaves non-thumbnail URLs alone", () => {
    assert.equal(printSrc("https://minecraft.wiki/images/Icon.png", 100, 5000), "https://minecraft.wiki/images/Icon.png");
  });
});

describe("sizeContentImages", () => {
  it("sizes figures but leaves images inside tables and quote templates alone", () => {
    const $ = cheerio.load(
      `<figure typeof="mw:File/Thumb"><img class="mw-file-element" src="https://x/images/thumb/A.png/120px-A.png" width="120" height="241" data-file-width="410" data-file-height="825"></figure>
       <div class="t-quote-image"><figure class="mw-halign-left"><img class="mw-file-element" src="https://x/images/thumb/Q.png/90px-Q.png" width="90" data-file-width="330"></figure></div>
       <table><tr><td><figure><img class="mw-file-element" src="https://x/images/thumb/B.png/50px-B.png" width="50" data-file-width="400"></figure></td></tr></table>`,
      null,
      false,
    );
    sizeContentImages($);
    const fig = $("figure").first();
    assert.equal(fig.attr("class"), "fig-float");
    assert.equal(fig.attr("style"), "width: 44.4mm");
    assert.equal(fig.find("img").attr("width"), undefined);
    assert.equal($("table img").attr("style"), "width: 50px");
    assert.equal($(".t-quote figure").attr("style"), undefined);
  });

  it("keeps figures in the flow on pages that float an infobox", () => {
    const $ = cheerio.load(
      `<figure class="mw-halign-right" typeof="mw:File/Thumb"><img class="mw-file-element" src="https://x/images/thumb/A.png/120px-A.png" width="120" data-file-width="410" data-file-height="825"></figure>`,
      null,
      false,
    );
    sizeContentImages($, { floats: false });
    assert.equal($("figure").attr("class"), "mw-halign-right fig-block");
  });

  it("recognises configured posters through URL encoding", () => {
    assert.ok(
      isPoster(
        "https://minecraft.wiki/images/thumb/Trading_and_Bartering_Guide_for_Minecraft_Java_Edition_1.17%2B.png/350px-x.png",
      ),
    );
  });
});
