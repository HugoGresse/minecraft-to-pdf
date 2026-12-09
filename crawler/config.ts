// Runtime tunables. Secrets/identity come from env (see .env / PRD §4.5).

export const WIKI_HOST = "fr.minecraft.wiki";
export const API_URL = `https://${WIKI_HOST}/api.php`;
export const PAGE_BASE = `https://${WIKI_HOST}/w/`;

/** Seed pages = chapter roots, in book order (PRD §3). */
export const SEEDS = [
  "Commerce",
  "Alchimie",
  "Enchantement",
  "Créature",
  "Bloc",
  "Objet",
  "Biome",
  "Effet",
  "Fabrication",
  "Cuisson",
  "Forgeage",
  "Structure",
  "Circuit de redstone",
  "Archéologie",
];

/** BFS depth. 0 = seeds only. Default 1 (overridable via CRAWL_DEPTH). */
export const CRAWL_DEPTH = Number(process.env.CRAWL_DEPTH ?? 1);

/** Restrict link expansion to these seed titles (comma-separated CRAWL_EXPAND).
 *  Empty = expand every seed. Lets a dev build pull one chapter's neighbourhood
 *  (e.g. CRAWL_EXPAND=Créature) without the full multi-thousand-page crawl. */
export const CRAWL_EXPAND = (process.env.CRAWL_EXPAND ?? "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

/** Throttle: requests per second (overridable via REQ_PER_SEC). */
export const REQ_PER_SEC = Number(process.env.REQ_PER_SEC ?? 1);
export const CONCURRENCY = 2;

/** Test mode: cap retrieval, prefer cache (PRD §3.2). */
export const TEST_MODE =
  process.argv.includes("--test") || process.env.TEST_MODE === "1";
export const TEST_MAX_PAGES = Number(process.env.TEST_MAX_PAGES ?? 100);

/** Sections dropped during normalization (PRD §3 boilerplate blocklist). */
export const SECTION_BLOCKLIST = [
  "Voir aussi",
  "Références",
  "Historique",
  "Galerie",
  "Sons",
  "Valeurs de données",
  "Progrès",
  "Versions",
  "Notes",
  "Liens externes",
  "Navigation",
  "Valeurs",
  "ID",
  "Données d'objet",
  "Données de bloc",
  "Données d'entité",
];

/** Manual overrides: force-include / force-exclude canonical titles. */
export const ALLOW_LIST: string[] = [];
export const DENY_LIST: string[] = [];

/** Chapters that hold exactly the pages whose wiki categories match: such a
 *  page moves there from whichever chapter linked it first, and a page that
 *  does not match goes to its next linking chapter when it has one. */
export const CHAPTER_CATEGORIES: Record<string, RegExp> = {
  Créature: /^(Créatures?_|Monstres$|Animaux$|Morts-vivants$|Illageois$|Arthropodes$)/,
};

/** Chapters per volume for `assemble --volumes layout`; "*" stands for every
 *  chapter not named elsewhere, in book order. */
export const VOLUME_LAYOUT: string[][] = [["Commerce", "Alchimie", "Enchantement"], ["*"], ["Créature"]];

/** Dense infographics printed alone on a landscape page (wiki file names). */
export const POSTER_IMAGES: string[] = [
  "Trading_and_Bartering_Guide_for_Minecraft_Java_Edition_1.17+.png",
];

/** Interior page for the printer (Lulu, A4), in mm: bleed around the trim, and
 *  margins keeping text 0.5" (12.7 mm) from the trim edge, with the gutter Lulu
 *  recommends on the binding side of books over 600 pages (1.25"). Running
 *  header and page number sit `furnitureGap` away from the text block. */
export const PAGE_FORMAT = {
  size: "A4",
  width: 210,
  height: 297,
  bleed: 3.175,
  margin: { top: 22, bottom: 22, inside: 31.75, outside: 14 },
  furnitureGap: 4,
};

/** Hardcover casewrap of the printer (Lulu, A4 interior), in inches: board
 *  ("book trim") size and the wrap folded around the boards. */
export const COVER_FORMAT = { trim: { width: 8.52, height: 12.19 }, wrap: 0.625 };

/** Personal lines printed on the front cover, under the subtitle ("" for none,
 *  "\n" between lines); COVER_DEDICATION in the environment overrides it. */
export const COVER_DEDICATION = process.env.COVER_DEDICATION ?? "Pour les 10 ans de Léon\nde Hugo";

/** Cover artwork: the board area of the picture (pixels, without the drawn
 *  spine and rounded edges), the empty middle of its frame where text goes,
 *  and how far the art stays inside the top and bottom board edges (inches). */
export const COVER_ART = {
  file: "cover/art.png",
  crop: { x: 136, y: 22, width: 1916, height: 2979 },
  textBox: { x: 300, y: 600, width: 1480, height: 1660 },
  inset: 0.1,
};

/** Optional per-chapter child ordering override (slug arrays). */
export const ORDER_OVERRIDE: Record<string, string[]> = {};

/** Returns the required User-Agent, failing fast if unset (PRD §4.5). */
export function requireUserAgent(): string {
  const ua = process.env.MINECRAFT_WIKI_UA;
  if (!ua || !ua.trim()) {
    console.error(
      "FATAL: MINECRAFT_WIKI_UA is unset. Set a descriptive User-Agent " +
        "with contact info (Weird Gloop blocks blank/default UAs).\n" +
        'Example: MINECRAFT_WIKI_UA="MinecraftGiftBook/1.0 (contact: you@example.com)"',
    );
    process.exit(1);
  }
  return ua;
}

export const LICENSE = "CC BY-NC-SA 3.0";

export const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** kebab/ascii slug from a wiki title. */
export function slugify(title: string): string {
  return title
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}
