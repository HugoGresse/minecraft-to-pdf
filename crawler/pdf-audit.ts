// Pre-flight check of the volume PDFs, mirroring what the printer rejects:
// fonts outside the pinned outline set (bitmap emoji, "last resort" glyphs),
// graphics drawn with transparency (opacity < 1 or a soft mask), invalid
// coordinates, and text outside the safety margin of the trim box.
import { execFile } from "node:child_process";
import { readdir, readFile } from "node:fs/promises";
import { promisify } from "node:util";
import { inflateSync } from "node:zlib";
import { parseBox, safeArea, wordsOutside } from "./safe-area.ts";

const ALLOWED_FONT = /Georgia|STIX|Apple-Symbols|Menlo|Minecraft|Times-New-Roman/;

type Objects = Map<number, Buffer>;

function streamData(body: Buffer): Buffer {
  const start = body.indexOf("stream");
  if (start < 0) return Buffer.alloc(0);
  let from = start + 6;
  while (body[from] === 0x0d || body[from] === 0x0a) from++;
  const raw = body.subarray(from, body.lastIndexOf("endstream"));
  try {
    return inflateSync(raw);
  } catch {
    return raw;
  }
}

export function parseObjects(pdf: Buffer): Objects {
  const objects: Objects = new Map();
  const text = pdf.toString("latin1");
  for (const m of text.matchAll(/\n(\d+) 0 obj\s*([\s\S]*?)\nendobj/g)) {
    objects.set(Number(m[1]), Buffer.from(m[2], "latin1"));
  }
  for (const body of [...objects.values()]) {
    const head = body.subarray(0, 200).toString("latin1");
    if (!head.includes("/ObjStm")) continue;
    const data = streamData(body);
    const first = Number(head.match(/\/First\s+(\d+)/)![1]);
    const nums = data.subarray(0, first).toString("latin1").trim().split(/\s+/).map(Number);
    for (let k = 0; k < nums.length; k += 2) {
      const end = k + 3 < nums.length ? nums[k + 3] : data.length - first;
      objects.set(nums[k], data.subarray(first + nums[k + 1], first + end));
    }
  }
  return objects;
}

const str = (b: Buffer | undefined) => b?.toString("latin1") ?? "";
const ref = (body: string, key: string) => body.match(new RegExp(`/${key}\\s+(\\d+) 0 R`))?.[1];

function pageObjects(objects: Objects): string[] {
  const root = [...objects.values()].map(str).find((o) => /\/Type\s*\/Pages/.test(o) && !o.includes("/Parent"));
  if (!root) return [];
  const walk = (node: string): string[] => {
    const kids = node.match(/\/Kids\s*\[([^\]]*)\]/);
    if (!kids) return [node];
    return [...kids[1].matchAll(/(\d+) 0 R/g)].flatMap((m) => walk(str(objects.get(Number(m[1])))));
  };
  return walk(root);
}

/** Graphics-state names whose dictionary lowers opacity or adds a soft mask. */
export function transparentStates(resources: string): Set<string> {
  const states = resources.match(/\/ExtGState\s*<<([\s\S]*?)>>\s*>>/)?.[1] ?? "";
  const out = new Set<string>();
  for (const [, name, dict] of states.matchAll(/\/([\w.]+)\s*<<([^>]*)/g)) {
    const alphas = [...dict.matchAll(/\/(?:ca|CA)\s+([\d.]+)/g)].map((m) => Number(m[1]));
    if (alphas.some((a) => a < 1) || dict.includes("/SMask")) out.add(name);
  }
  return out;
}

export interface PageIssues {
  transparency: number[];
  fonts: Map<string, number[]>;
  invalid: number[];
}

export function auditPdf(pdf: Buffer): PageIssues {
  const objects = parseObjects(pdf);
  const issues: PageIssues = { transparency: [], fonts: new Map(), invalid: [] };
  pageObjects(objects).forEach((page, i) => {
    const resRef = ref(page, "Resources");
    const resources = resRef ? str(objects.get(Number(resRef))) : page;
    const contentRef = ref(page, "Contents");
    const content = contentRef ? streamData(objects.get(Number(contentRef))!).toString("latin1") : "";
    const transparent = transparentStates(resources);
    if ([...content.matchAll(/\/([\w.]+) gs/g)].some((m) => transparent.has(m[1]))) issues.transparency.push(i + 1);
    if (/(^|\s)-?nan(\s|$)/m.test(content)) issues.invalid.push(i + 1);
    const fontRef = ref(resources, "Font");
    const fontDict = fontRef ? str(objects.get(Number(fontRef))) : (resources.match(/\/Font\s*<<([\s\S]*?)>>/)?.[1] ?? "");
    const fonts = new Map([...fontDict.matchAll(/\/([^\s/<>]+)\s+(\d+) 0 R/g)].map((m) => [m[1], Number(m[2])]));
    for (const [, name] of content.matchAll(/\/([^\s/<>]+)\s+[\d.]+\s+Tf/g)) {
      const base = str(objects.get(fonts.get(name) ?? -1)).match(/\/BaseFont\s*\/([^\s/>]+)/)?.[1];
      const family = base?.split("+").pop();
      if (family && !ALLOWED_FONT.test(family)) {
        const pages = issues.fonts.get(family) ?? [];
        if (pages.at(-1) !== i + 1) pages.push(i + 1);
        issues.fonts.set(family, pages);
      }
    }
  });
  return issues;
}

const listPages = (pages: number[]) => pages.slice(0, 20).join(", ") + (pages.length > 20 ? ", …" : "");
const run = promisify(execFile);

async function unsafeText(file: string): Promise<Map<number, { count: number; first: string }>> {
  const { stdout: info } = await run("pdfinfo", ["-box", file]);
  const media = parseBox(info, "MediaBox");
  const trim = parseBox(info, "TrimBox");
  if (!media || !trim) return new Map();
  const { stdout } = await run("pdftotext", ["-q", "-bbox", file, "-"], { maxBuffer: 1024 * 1024 * 1024 });
  return wordsOutside(stdout, safeArea(media, trim));
}

async function main() {
  const files = process.argv.length > 2 ? process.argv.slice(2) : (await readdir("dist")).filter((f) => /^minecraft-book-\d+\.pdf$/.test(f)).map((f) => `dist/${f}`);
  let failed = false;
  for (const file of files.sort()) {
    const issues = auditPdf(await readFile(file));
    const unsafe = await unsafeText(file);
    const ok = issues.transparency.length === 0 && issues.fonts.size === 0 && issues.invalid.length === 0 && unsafe.size === 0;
    failed ||= !ok;
    console.log(`${ok ? "OK  " : "FAIL"} ${file}`);
    if (issues.transparency.length) console.log(`  transparency on pages ${listPages(issues.transparency)}`);
    for (const [font, pages] of issues.fonts) console.log(`  font ${font} on pages ${listPages(pages)}`);
    if (issues.invalid.length) console.log(`  invalid (NaN) coordinates on pages ${listPages(issues.invalid)}`);
    for (const [page, { count, first }] of [...unsafe].slice(0, 20)) {
      console.log(`  p. ${page}: ${count} word(s) outside the safety margin, e.g. "${first}"`);
    }
  }
  if (failed) process.exit(1);
}

if (process.argv[1]?.endsWith("pdf-audit.ts")) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
