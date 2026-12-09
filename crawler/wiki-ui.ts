// Wiki UI templates in print: TemplateStyles pass-through, Minecraft-UI (mcui)
// inline styles kept intact, hover tooltips (minetip) rendered statically.
import type { CheerioAPI } from "cheerio";
import { printSafeCss } from "./css-utils.ts";

const TEMPLATE_STYLE_SELECTOR = 'style[data-mw-deduplicate^="TemplateStyles:"]';
const DROPPED_INLINE_DECLARATIONS = /^\s*(transform|margin|-webkit-[a-z-]+|-moz-[a-z-]+|-o-[a-z-]+)\s*:.*calc|^\s*(transform|-webkit-[a-z-]+|-moz-[a-z-]+|-o-[a-z-]+)\s*:/;

/** Pull inline TemplateStyles blocks out of the page (keyed by revision) and remove them. */
export function collectTemplateStyles($: CheerioAPI, into: Map<string, string>): void {
  $(TEMPLATE_STYLE_SELECTOR).each((_, el) => {
    const key = $(el).attr("data-mw-deduplicate") ?? "";
    const css = $(el).text();
    if (key && css && !into.has(key)) into.set(key, printSafeCss(css));
    $(el).remove();
  });
}

/** Keep WeasyPrint in simple flow except inside mcui widgets, which rely on
 *  absolute positioning; there only unsupported declarations are dropped. */
export function flattenInlineLayout($: CheerioAPI): void {
  $("[style]").each((_, el) => {
    const style = $(el).attr("style") ?? "";
    if ($(el).closest(".mcui").length > 0) {
      const kept = sanitizeMcuiStyle(style);
      if (kept) $(el).attr("style", kept);
      else $(el).removeAttr("style");
    } else if (hasHeavyLayout(style)) {
      $(el).removeAttr("style");
    }
  });
}

const declarations = (style: string) =>
  style
    .split(";")
    .map((d) => d.split(":").map((x) => x.trim().toLowerCase()))
    .filter((d): d is [string, string] => d.length === 2 && d[0] !== "");

/** flex/grid/float/position break WeasyPrint's flow; `background-position` does not. */
export function hasHeavyLayout(style: string): boolean {
  return declarations(style).some(
    ([prop, value]) =>
      prop === "float" || prop === "position" || (prop === "display" && /^(inline-)?(flex|grid)$/.test(value)),
  );
}

export function sanitizeMcuiStyle(style: string): string {
  return style
    .split(";")
    .map((d) => d.trim())
    .filter((d) => d && !DROPPED_INLINE_DECLARATIONS.test(d))
    .join("; ");
}

export interface Minetip {
  title: string;
  lines: string[];
}

const FORMAT_CODE = /&[0-9a-fk-or]/gi;
const stripCodes = (s: string) => s.replace(FORMAT_CODE, "").replace(/ /g, " ").trim();

/** `&b&oÉpée mystique` + `&7Butin III/&7Solidité VII//&9+9 dégâts` → plain title + lines. */
export function parseMinetip(title: string, text: string): Minetip {
  return {
    title: stripCodes(title),
    lines: text.split("/").map(stripCodes),
  };
}

/** Inventory mock-ups show their item tooltip only on hover on the wiki; in
 *  print, append it as a static Minecraft-style tooltip after the widget. */
export function renderMinetips($: CheerioAPI): void {
  $(".mcui-Inventory-border").each((_, widget) => {
    const tips: string[] = [];
    $(widget)
      .find("[data-minetip-title][data-minetip-text]")
      .each((_, item) => {
        const tip = parseMinetip($(item).attr("data-minetip-title") ?? "", $(item).attr("data-minetip-text") ?? "");
        if (!tip.title || tip.lines.every((l) => !l)) return;
        const lines = tip.lines
          .map((l) => (l ? `<span class="minetip-line">${escapeHtml(l)}</span>` : `<span class="minetip-gap"></span>`))
          .join("");
        tips.push(`<span class="minetip"><span class="minetip-title">${escapeHtml(tip.title)}</span>${lines}</span>`);
      });
    if (tips.length) $(widget).after(`<div class="minetip-list">${tips.join("")}</div>`);
  });
}

/** Animated slots cycle through frames on the web, sometimes nested in
 *  subframes; print keeps the first frame of each level. */
export function freezeAnimations($: CheerioAPI): void {
  $(".animated, .animated-subframe").each((_, el) => {
    $(el).children().slice(1).remove();
  });
}

const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
