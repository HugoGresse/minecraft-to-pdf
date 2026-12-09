import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { matchMarkers, titleMarkers } from "./pagemap.ts";
import type { ContentNode } from "./types.ts";
import { chooseCuts, groupByLayout, retargetLinks, selfWeights, splitTree, volumeOfAnchor } from "./volumes.ts";

const node = (anchor: string, children: ContentNode[] = []): ContentNode => ({
  slug: anchor,
  title: anchor,
  anchor,
  sourceUrl: "",
  revId: 0,
  depth: 0,
  sections: [{ level: 2, title: "", anchor: `${anchor}--intro`, html: "" }],
  images: [],
  indexTerms: [anchor],
  children,
});

const weightsOf = (entries: Record<string, number>) => new Map(Object.entries(entries));

describe("chooseCuts", () => {
  it("cuts at a chapter boundary when it is close enough to the middle", () => {
    const tree = [node("a", [node("a1"), node("a2")]), node("b", [node("b1"), node("b2")])];
    const w = weightsOf({ a: 1, a1: 20, a2: 25, b: 1, b1: 30, b2: 23 });
    assert.deepEqual(chooseCuts(tree, 2, w), [{ chapter: 1 }]);
  });

  it("cuts inside a chapter that dominates the book", () => {
    const tree = [node("a", [node("a1")]), node("big", [node("x"), node("y"), node("z")]), node("c")];
    const w = weightsOf({ a: 1, a1: 9, big: 1, x: 30, y: 30, z: 20, c: 9 });
    assert.deepEqual(chooseCuts(tree, 2, w), [{ chapter: 1, child: 1 }]);
  });
});

describe("chooseCuts in an alphabetical chapter", () => {
  it("moves the cut to the nearest change of initial letter", () => {
    const tree = [node("big", [node("Chat"), node("Chauve-souris"), node("Cheval"), node("Dauphin"), node("Écureuil")])];
    tree[0].children.forEach((c) => (c.title = c.anchor));
    const w = weightsOf({ big: 0, Chat: 20, "Chauve-souris": 29, Cheval: 3, Dauphin: 28, "Écureuil": 20 });
    assert.deepEqual(chooseCuts(tree, 2, w), [{ chapter: 0, child: 3 }]);
  });
});

describe("splitTree", () => {
  it("continues a split chapter in the next volume under a distinct anchor", () => {
    const tree = [node("a"), node("big", [node("x"), node("y"), node("z")])];
    const [v1, v2] = splitTree(tree, [{ chapter: 1, child: 2 }]);
    assert.deepEqual(v1.chapters.map((c) => c.anchor), ["a", "big"]);
    assert.deepEqual(v1.chapters[1].children.map((c) => c.anchor), ["x", "y"]);
    assert.equal(v2.chapters[0].anchor, "big--suite");
    assert.equal(v2.chapters[0].title, "big (suite)");
    assert.deepEqual(v2.chapters[0].children.map((c) => c.anchor), ["z"]);
    assert.deepEqual(v2.chapters[0].sections, []);
  });
});

describe("groupByLayout", () => {
  const tree = [node("Commerce"), node("Créature"), node("Bloc")];

  it("puts named chapters alone and the rest of the book, in order, under *", () => {
    const volumes = groupByLayout(tree, [["*"], ["Créature"]]);
    assert.deepEqual(volumes.map((v) => v.chapters.map((c) => c.title)), [["Commerce", "Bloc"], ["Créature"]]);
  });

  it("rejects unknown chapters and chapters left out", () => {
    assert.throws(() => groupByLayout(tree, [["*"], ["Créatures"]]), /unknown chapters: Créatures/);
    assert.throws(() => groupByLayout(tree, [["Commerce"], ["Créature"]]), /every chapter/);
  });
});

describe("retargetLinks", () => {
  it("swaps the href of links into another volume for a volume number", () => {
    const volumes = splitTree([node("a"), node("b")], [{ chapter: 1 }]);
    const owner = volumeOfAnchor(volumes);
    const html = '<a href="#a" class="xref">A</a> <a href="#b" class="xref">B</a> <a href="#ext">?</a>';
    assert.equal(
      retargetLinks(html, 1, owner),
      '<a href="#a" class="xref">A</a> <a data-tome="2" class="xref">B</a> <a href="#ext">?</a>',
    );
  });
});

describe("selfWeights", () => {
  it("uses page spans between measured starts", () => {
    const tree = [node("a", [node("a1")]), node("b")];
    const w = selfWeights(tree, { a: 10, a1: 12, b: 20 });
    assert.deepEqual([...w.entries()], [["a", 2], ["a1", 8], ["b", 1]]);
  });

  it("ignores a page map measured on another chapter order", () => {
    const tree = [node("a"), node("b")];
    tree[0].sections[0].html = "x".repeat(5);
    assert.equal(selfWeights(tree, { a: 30, b: 10 }).get("a"), 5);
  });

  it("falls back to HTML size without a page map", () => {
    const tree = [node("a")];
    tree[0].sections[0].html = "x".repeat(42);
    assert.equal(selfWeights(tree).get("a"), 42);
  });
});

describe("page map from PDF text", () => {
  it("matches title markers in order, including wrapped and accented titles", () => {
    const text = "Commerce\nCommerce ↗\nbody\fCommerce\nVillageois ↗\fx\ndes villageois ↗\n";
    const expected = [
      { anchor: "commerce", title: "Commerce" },
      { anchor: "villageois", title: "Villageois" },
      { anchor: "maison", title: "Maison des villageois" },
    ];
    assert.deepEqual(matchMarkers(expected, titleMarkers(text)), { commerce: 1, villageois: 2, maison: 3 });
  });
});
