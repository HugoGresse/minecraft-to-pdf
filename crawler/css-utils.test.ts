import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  absolutizeCssUrls,
  extractFontFace,
  filterRules,
  frImagePaths,
  pinFontFamilies,
  printSafeCss,
  rehostImages,
  splitRules,
} from "./css-utils.ts";

describe("splitRules", () => {
  it("splits flat css into selector/body pairs and skips empty bodies", () => {
    const rules = splitRules(".a{color:red}.b{} .c , .d { x : 1 }");
    assert.deepEqual(rules, [
      { selector: ".a", body: "color:red" },
      { selector: ".c , .d", body: "x : 1" },
    ]);
  });
});

describe("absolutizeCssUrls", () => {
  it("uses a custom origin when given", () => {
    assert.equal(absolutizeCssUrls("a{x:url(/i.png)}", "https://h"), "a{x:url(https://h/i.png)}");
  });
  it("rewrites root-relative image urls, leaves absolute and protocol-relative ones", () => {
    const css = "a{background:url(/images/x.png?1)}b{background:url('/images/y.png')}c{background:url(https://h/z.png)}d{x:url(//h/w.png)}";
    assert.equal(
      absolutizeCssUrls(css),
      "a{background:url(https://fr.minecraft.wiki/images/x.png?1)}b{background:url('https://fr.minecraft.wiki/images/y.png')}c{background:url(https://h/z.png)}d{x:url(//h/w.png)}",
    );
  });
});

describe("printSafeCss", () => {
  it("strips wiki scoping prefixes, dark-theme and hover rules, flex and vendor prefixes", () => {
    const css = [
      ".mw-parser-output .t{display:flex;-webkit-border-image:url(/images/a.png) 4;border-image:url(/images/a.png) 4}",
      "body.wgl-theme-dark .mw-parser-output .t{color:#fff}",
      ".mw-body-content .x:hover{color:red}",
      ".mw-body-content span.animated{display:inline-flex;cursor:help}",
    ].join("");
    assert.equal(
      printSafeCss(css),
      ".t{display:block;border-image:url(https://fr.minecraft.wiki/images/a.png) 4}\nspan.animated{display:inline-block;}",
    );
  });
});

describe("filterRules", () => {
  it("keeps only rules whose selector matches", () => {
    assert.equal(filterRules(".mcui{a:1}.other{b:2}.invslot img{c:3}", /mcui|invslot/), ".mcui{a:1}\n.invslot img{c:3}");
  });
});

describe("extractFontFace", () => {
  it("returns the family's font-face with woff/ttf sources only, urls absolutized", () => {
    const css = "@font-face{font-family:Other;src:url(o.woff) format('woff')}@font-face{font-family:Minecraft;src:url(https://h/m.woff2) format('woff2'),url(https://h/m.woff) format('woff'),url(/images/m.ttf) format('truetype')}";
    assert.equal(
      extractFontFace(css, "Minecraft"),
      "@font-face{font-family:Minecraft;src:url(https://h/m.woff) format('woff'),url(https://fr.minecraft.wiki/images/m.ttf) format('truetype')}",
    );
  });
  it("returns null when the family is missing", () => {
    assert.equal(extractFontFace("a{b:c}", "Minecraft"), null);
  });
});

describe("rehostImages", () => {
  it("moves shared wiki images to minecraft.wiki and keeps French uploads on fr", () => {
    const css =
      ".fire{background:url(https://fr.minecraft.wiki/images/Grid_layout_Fire.png?4e250)}" +
      ".sch{background:url('https://fr.minecraft.wiki/images/Sch%C3%A9maSprite.png?2a438')}";
    assert.deepEqual(frImagePaths(css), ["Grid_layout_Fire.png?4e250", "Sch%C3%A9maSprite.png?2a438"]);
    assert.equal(
      rehostImages(css, new Set(["Sch%C3%A9maSprite.png?2a438"])),
      ".fire{background:url(https://minecraft.wiki/images/Grid_layout_Fire.png?4e250)}" +
        ".sch{background:url('https://fr.minecraft.wiki/images/Sch%C3%A9maSprite.png?2a438')}",
    );
  });
});

describe("pinFontFamilies", () => {
  it("maps generic families to the embedded outline fonts, safely inside HTML attributes", () => {
    assert.equal(pinFontFamilies("code{font-family:monospace, monospace}"), "code{font-family: Menlo, 'Apple Symbols'}");
    assert.equal(
      pinFontFamilies(`<span style="font-family: serif">`),
      `<span style="font-family: Georgia, 'STIX Two Text', 'Apple Symbols'">`,
    );
    assert.equal(
      pinFontFamilies(".tip{font-family:Minecraft,sans-serif !important}"),
      ".tip{font-family: Minecraft, Georgia, 'STIX Two Text', 'Apple Symbols' !important}",
    );
  });

  it("leaves @font-face declarations alone", () => {
    const face = "@font-face{font-family:Minecraft;src:url(https://x/Minecraft.ttf)}";
    assert.equal(pinFontFamilies(`${face}.t{font-family:Minecraft}`), `${face}.t{font-family: Minecraft, Georgia, 'STIX Two Text', 'Apple Symbols'}`);
  });
});
