// site/book-N.html → dist/minecraft-book-N.pdf for every assembled volume (or
// only the numbers given as arguments), in parallel; PDFs of volumes that no
// longer exist are removed. Images WeasyPrint could not fetch are listed.
import { execFile } from "node:child_process";
import { mkdir, readdir, rm } from "node:fs/promises";
import { promisify } from "node:util";

const VOLUME_HTML = /^book-(\d+)\.html$/;
const VOLUME_PDF = /^minecraft-book-(\d+)\.pdf$/;
const pdfOf = (n: string) => `dist/minecraft-book-${n}.pdf`;

async function volumeNumbers(): Promise<string[]> {
  return (await readdir("site")).flatMap((f) => f.match(VOLUME_HTML)?.[1] ?? []).sort((a, b) => +a - +b);
}

export function failedImages(log: string): string[] {
  return [...new Set([...log.matchAll(/Failed to load image at '([^']+)'/g)].map((m) => m[1]))];
}

async function render(n: string): Promise<void> {
  const started = Date.now();
  console.log(`Tome ${n}: rendering…`);
  const { stderr } = await promisify(execFile)("weasyprint", [`site/book-${n}.html`, pdfOf(n)], {
    maxBuffer: 256 * 1024 * 1024,
  });
  const failed = failedImages(stderr);
  console.log(`Tome ${n}: ${pdfOf(n)} (${Math.round((Date.now() - started) / 1000)} s, ${failed.length} images not loaded)`);
  for (const url of failed) console.log(`  missing: ${decodeURIComponent(url)}`);
}

async function main() {
  await mkdir("dist", { recursive: true });
  const volumes = await volumeNumbers();
  if (volumes.length === 0) throw new Error("no site/book-N.html: run `npm run assemble:volumes` first");
  for (const f of await readdir("dist")) {
    const n = f.match(VOLUME_PDF)?.[1];
    if (n && !volumes.includes(n)) await rm(`dist/${f}`);
  }
  const wanted = process.argv.slice(2);
  await Promise.all(volumes.filter((n) => wanted.length === 0 || wanted.includes(n)).map(render));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
