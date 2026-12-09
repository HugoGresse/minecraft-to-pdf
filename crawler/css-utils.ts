// Pure CSS text helpers shared by the wiki-style vendoring script and the
// TemplateStyles pass-through (WeasyPrint-safe subset of wiki CSS).

export interface CssRule {
  selector: string;
  body: string;
}

const DEFAULT_ORIGIN = "https://fr.minecraft.wiki";

/** Split flat CSS (no nested @-blocks) into selector/body pairs. */
export function splitRules(css: string): CssRule[] {
  const rules: CssRule[] = [];
  for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const selector = m[1].trim();
    const body = m[2].trim();
    if (selector && body) rules.push({ selector, body });
  }
  return rules;
}

export function serializeRules(rules: CssRule[]): string {
  return rules.map((r) => `${r.selector}{${r.body}}`).join("\n");
}

/** `url(/images/x.png)` → absolute URL on the origin that served the CSS; quoted or bare. */
export function absolutizeCssUrls(css: string, origin: string = DEFAULT_ORIGIN): string {
  return css.replace(/url\((['"]?)\/(?!\/)([^'")]*)\1\)/g, `url($1${origin}/$2$1)`);
}

/** Drop site scoping prefixes and dark-theme rules; neutralise flexbox. */
export function printSafeCss(css: string, origin?: string): string {
  const rules = splitRules(css)
    .filter((r) => !/wgl-theme-dark|:hover|cursor/.test(r.selector))
    .map((r) => ({
      selector: r.selector
        .replace(/\.mw-parser-output\s+/g, "")
        .replace(/\.mw-body-content\s+/g, "")
        .replace(/^body\s+/g, ""),
      body: r.body
        .replace(/display\s*:\s*inline-flex/g, "display:inline-block")
        .replace(/display\s*:\s*flex/g, "display:block")
        .replace(/\s*(?:-webkit-|-moz-|-o-)[a-z-]+\s*:[^;]*;?/g, "")
        .replace(/cursor\s*:[^;]*;?/g, ""),
    }))
    .filter((r) => r.body.trim());
  return absolutizeCssUrls(serializeRules(rules), origin);
}

export function filterRules(css: string, selectorTest: RegExp): string {
  return serializeRules(splitRules(css).filter((r) => selectorTest.test(r.selector)));
}

/** First @font-face declaring the given family, restricted to woff/ttf sources
 *  (WeasyPrint has no woff2 decoder without brotli). */
export function extractFontFace(css: string, family: string, origin?: string): string | null {
  const blocks = css.match(/@font-face\{[^}]*\}/g) ?? [];
  const block = blocks.find((b) => new RegExp(`font-family:\\s*${family}\\b`).test(b));
  if (!block) return null;
  const srcs = [...block.matchAll(/url\(([^)]*)\)\s*format\('([a-z0-9]+)'\)/g)]
    .filter((m) => m[2] === "woff" || m[2] === "truetype")
    .map((m) => `url(${m[1]}) format('${m[2]}')`);
  if (srcs.length === 0) return null;
  return absolutizeCssUrls(`@font-face{font-family:${family};src:${srcs.join(",")}}`, origin);
}

const FR_IMAGES = "https://fr.minecraft.wiki/images/";
const SHARED_IMAGES = "https://minecraft.wiki/images/";

export function frImagePaths(css: string): string[] {
  const paths = [...css.matchAll(/https:\/\/fr\.minecraft\.wiki\/images\/([^'")\s]+)/g)].map((m) => m[1]);
  return [...new Set(paths)];
}

/** fr.minecraft.wiki serves only its own uploads; shared files (most UI
 *  sprites) live on minecraft.wiki. Paths not known to exist on fr move there. */
export function rehostImages(css: string, onFr: Set<string>): string {
  return css.replace(/https:\/\/fr\.minecraft\.wiki\/images\/([^'")\s]+)/g, (url, path: string) =>
    onFr.has(path) ? url : SHARED_IMAGES + path,
  );
}

export const frImageUrl = (path: string) => FR_IMAGES + path;

/** Single quotes: the value is also written into HTML style="…" attributes. */
export const TEXT_FONTS = "Georgia, 'STIX Two Text', 'Apple Symbols'";
export const CODE_FONTS = "Menlo, 'Apple Symbols'";

/** Generic families (serif, sans-serif, monospace) resolve to whatever the
 *  system offers; pin every declaration to the outline fonts the book embeds,
 *  keeping the wiki's Minecraft pixel font where it is asked for. */
export function pinFontFamilies(text: string): string {
  return text
    .split(/(@font-face\s*\{[^}]*\})/i)
    .map((part) => (/^@font-face/i.test(part) ? part : pinFamiliesOutsideFontFace(part)))
    .join("");
}

function pinFamiliesOutsideFontFace(text: string): string {
  return text.replace(/font-family\s*:\s*([^;}"]*)/gi, (_, value: string) => {
    const important = /!important/i.test(value) ? " !important" : "";
    const family = /minecraft/i.test(value)
      ? `Minecraft, ${TEXT_FONTS}`
      : /mono|courier|consolas|menlo/i.test(value)
        ? CODE_FONTS
        : TEXT_FONTS;
    return `font-family: ${family}${important}`;
  });
}
