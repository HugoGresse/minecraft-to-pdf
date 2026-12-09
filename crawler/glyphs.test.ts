import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { pngNameFor, svgUrls, useRasterizedSvgs } from "./assets.ts";
import { printableText } from "./glyphs.ts";

describe("printableText", () => {
  it("replaces characters no book font can draw", () => {
    assert.equal(printableText("\u{1F539} Artiste inconnu⸱e ⸻ fin。"), "◆ Artiste inconnu·e — fin.");
    assert.equal(printableText("ok️ \u{1F600}￼"), "ok ");
  });

  it("keeps arrows, symbols and accented text", () => {
    assert.equal(printableText("Créature ↗ ≥ 3 · ©"), "Créature ↗ ≥ 3 · ©");
  });
});

describe("rasterized SVGs", () => {
  const url = "https://fr.minecraft.wiki/images/Att%C3%A9nuation_des_armures.svg?09284";

  it("names the PNG after the file and its version", () => {
    assert.equal(pngNameFor(url), "attenuation-des-armures-09284.png");
  });

  it("finds SVG sources and points them at the rendered PNG", () => {
    const html = `<img src="${url}" style="width: 20px"><img src="https://x/images/Icon.png">`;
    assert.deepEqual(svgUrls(html), [url]);
    assert.equal(
      useRasterizedSvgs(html, { [url]: "attenuation-des-armures-09284.png" }),
      `<img src="../data/assets/svg/attenuation-des-armures-09284.png" style="width: 20px"><img src="https://x/images/Icon.png">`,
    );
  });
});
