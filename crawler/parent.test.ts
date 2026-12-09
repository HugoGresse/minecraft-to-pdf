import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { pickParent, type ParentContext } from "./parent.ts";

const ctx: ParentContext = {
  depthOf: (t) => (["Commerce", "Enchantement", "Créature"].includes(t) ? 0 : 1),
  seedRank: new Map([
    ["Commerce", 0],
    ["Enchantement", 1],
    ["Créature", 2],
  ]),
  allowRank: new Map(),
  chapterCategories: { Créature: /^Monstres$/ },
  roots: new Set(["Commerce", "Enchantement", "Créature"]),
};

describe("pickParent", () => {
  it("sends a page to the chapter its categories belong to, even if it was linked first elsewhere", () => {
    assert.equal(pickParent(["Enchantement"], ["Entité", "Monstres"], ctx), "Créature");
  });

  it("takes a non-matching page out of a claimed chapter when another chapter links it", () => {
    assert.equal(pickParent(["Créature", "Enchantement"], ["Objets"], ctx), "Enchantement");
  });

  it("keeps a non-matching page in a claimed chapter when nothing else links it", () => {
    assert.equal(pickParent(["Créature"], ["Physique"], ctx), "Créature");
  });

  it("otherwise prefers the lowest depth, then seed order", () => {
    assert.equal(pickParent(["Enchantement", "Commerce", "Arc"], [], ctx), "Commerce");
  });

  it("ignores a claiming chapter that is not in the book", () => {
    const noCreature = { ...ctx, roots: new Set(["Commerce", "Enchantement"]) };
    assert.equal(pickParent(["Enchantement"], ["Monstres"], noCreature), "Enchantement");
  });
});
