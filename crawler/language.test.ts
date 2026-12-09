import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as cheerio from "cheerio";
import { dropUntranslated, isEnglish } from "./language.ts";

describe("isEnglish", () => {
  it("flags untranslated wiki sentences but not French ones or bare names", () => {
    assert.ok(isEnglish("Rarely dropped by zombies when killed by a player or a tamed wolf."));
    assert.ok(!isEnglish("Formé lorsque la lave s'écoule sur de la terre des âmes à côté de glace bleue."));
    assert.ok(!isEnglish("Hot Stuff | Chaud devant ! | C'est trop hot!"));
    assert.ok(!isEnglish("JE BE JE BE JE BE"));
  });
});

describe("dropUntranslated in an English table", () => {
  it("also drops short rows without any French word, keeping translated ones", () => {
    const $ = cheerio.load(
      `<table><tr><th>Ressource</th><th>Source</th></tr>
        <tr><td>Bone</td><td>Dropped by the skeletons when killed by a player.</td></tr>
        <tr><td>Coal</td><td>Dropped by the wither skeletons and found in chests.</td></tr>
        <tr><td>Feather</td><td>Dropped by the chickens when they are killed.</td></tr>
        <tr><td>Cactus Flower</td><td>Grown on cacti.</td></tr>
        <tr><td>Basalte</td><td>Formé lorsque la lave coule sur de la terre des âmes.</td></tr></table>`,
      null,
      false,
    );
    assert.equal(dropUntranslated($), 4);
    assert.deepEqual($("td:first-child").toArray().map((td) => $(td).text()), ["Basalte"]);
  });
});

describe("dropUntranslated", () => {
  it("removes English rows and items, then lists and tables left empty", () => {
    const $ = cheerio.load(
      `<table><tr><th>Ressource</th></tr><tr><td>Dropped by the respective mob when killed by a charged creeper.</td></tr></table>
       <table><tr><th>Ressource</th></tr><tr><td>Basalte : formé lorsque la lave coule sur de la terre des âmes</td></tr></table>
       <ul><li>Crafting from feathers, sticks and flint, which is dropped by the chicken.</li></ul>`,
      null,
      false,
    );
    assert.equal(dropUntranslated($), 2);
    assert.equal($("table").length, 1);
    assert.equal($("ul").length, 0);
  });
});
