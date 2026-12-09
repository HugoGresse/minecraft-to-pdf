// Table clean-up for print: drop technical columns, let data tables use the
// full text width so their columns stop wrapping word by word.
import type { CheerioAPI } from "cheerio";
import type { Element } from "domhandler";

const JUNK_COLUMN = /^(emplacement|identifiant|id) de ressource$/i;
const NOT_DATA_TABLE = ".mcui, .mob-icon, .infobox, table[data-description], td table, th table";
const WIDE_MIN_COLUMNS = 3;
/** From this many columns the text shrinks; from FIXED_MIN_COLUMNS the table
 *  is laid out at the column width, its cells wrapping anywhere. */
const DENSE_MIN_COLUMNS = 7;
const FIXED_MIN_COLUMNS = 9;
const NOT_DENSE = ".mcui, .mob-icon, .infobox, .infobox-panel, td table, th table";

interface Placed {
  cell: Element;
  column: number;
  span: number;
}

const span = (el: Element, attr: string) => Math.max(1, Number(el.attribs?.[attr]) || 1);

/** Column position of every cell, honouring rowspan and colspan. */
export function layoutCells($: CheerioAPI, table: Element): Placed[][] {
  const rows = $(table).children("thead, tbody, tfoot").children("tr").add($(table).children("tr")).toArray();
  const taken: Set<number>[] = rows.map(() => new Set());
  return rows.map((tr, r) => {
    let column = 0;
    return $(tr)
      .children("th, td")
      .toArray()
      .map((cell) => {
        while (taken[r].has(column)) column++;
        const colspan = span(cell, "colspan");
        for (let dr = 0; dr < span(cell, "rowspan") && r + dr < rows.length; dr++) {
          for (let dc = 0; dc < colspan; dc++) taken[r + dr].add(column + dc);
        }
        const placed = { cell, column, span: colspan };
        column += colspan;
        return placed;
      });
  });
}

export function columnCount(grid: Placed[][]): number {
  return Math.max(0, ...grid.map((row) => row.reduce((a, p) => Math.max(a, p.column + p.span), 0)));
}

function removeColumn($: CheerioAPI, grid: Placed[][], column: number): void {
  for (const row of grid) {
    for (const p of row) {
      if (column < p.column || column >= p.column + p.span) continue;
      if (p.span > 1) $(p.cell).attr("colspan", String(p.span - 1));
      else $(p.cell).remove();
    }
  }
}

export function dropJunkColumns($: CheerioAPI): void {
  $("table").each((_, table) => {
    const grid = layoutCells($, table);
    const junk = grid
      .flat()
      .filter((p) => p.span === 1 && p.cell.tagName === "th" && JUNK_COLUMN.test($(p.cell).text().trim()))
      .map((p) => p.column);
    for (const column of [...new Set(junk)].sort((a, b) => b - a)) removeColumn($, layoutCells($, table), column);
  });
}

export const withoutWidth = (style: string) =>
  style
    .split(";")
    .filter((d) => d.trim() && !/^\s*(min-|max-)?width\s*:/i.test(d))
    .map((d) => d.trim())
    .join("; ");

/** Widths computed around the wiki's floating infobox ("calc(100% - 305px …)")
 *  make no sense once the infobox is a print side panel. */
const INFOBOX_RELATIVE_WIDTH = /width\s*:\s*calc\(/i;

export function widenDataTables($: CheerioAPI): void {
  $("table").each((_, table) => {
    if ($(table).is(NOT_DENSE) || $(table).closest(".mcui, .mob-icon").length) return;
    const columns = columnCount(layoutCells($, table));
    if (columns >= DENSE_MIN_COLUMNS) $(table).addClass("dense-table");
    if (columns >= FIXED_MIN_COLUMNS) {
      $(table).addClass("fixed-table");
      for (const el of [table, ...$(table).find("> tbody > tr > *, > thead > tr > *, > tr > *").toArray()]) {
        const style = withoutWidth($(el).attr("style") ?? "");
        $(el).removeAttr("width");
        if (style) $(el).attr("style", style);
        else $(el).removeAttr("style");
      }
    }
    if ($(table).is(NOT_DATA_TABLE)) return;
    const wide = columns >= WIDE_MIN_COLUMNS;
    if (!wide && !INFOBOX_RELATIVE_WIDTH.test($(table).attr("style") ?? "")) return;
    const style = withoutWidth($(table).attr("style") ?? "");
    if (wide) $(table).addClass("wide-table");
    $(table).removeAttr("width");
    if (style) $(table).attr("style", style);
    else $(table).removeAttr("style");
  });
}

/** Unexpanded template links the wiki renders as plain "Modèle:Name" text. */
export function stripTemplateLeftovers($: CheerioAPI): void {
  $("*")
    .contents()
    .filter((_, n) => n.type === "text" && /Modèle:/.test((n as unknown as { data: string }).data))
    .each((_, n) => {
      const text = n as unknown as { data: string };
      text.data = text.data.replace(/Modèle:[\p{L}\d_-]+\s?/gu, "");
    });
}
