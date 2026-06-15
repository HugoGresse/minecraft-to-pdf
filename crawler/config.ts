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

/** kebab/ascii slug from a wiki title. */
export function slugify(title: string): string {
  return title
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}
