// Parts of fr.minecraft.wiki are still untranslated: drop table rows and list
// items written in English, and tables left with nothing but headers.
import type { CheerioAPI } from "cheerio";

const ENGLISH_WORDS =
  /\b(the|by|and|of|when|from|with|which|their|this|is|are|can|that|killed|dropped|player|into|after|using)\b/gi;
const FRENCH_WORDS = /\b(le|la|les|des|par|et|de|du|en|est|sont|une|un|dans|sur|pour|qui|avec|au|aux|ou|à|peut|ne|pas)\b/gi;

const frenchWordCount = (text: string) => text.match(FRENCH_WORDS)?.length ?? 0;

export function isEnglish(text: string): boolean {
  const english = text.match(ENGLISH_WORDS)?.length ?? 0;
  return english >= 3 && frenchWordCount(text) <= 1;
}

/** In a table mostly written in English, short rows ("Grown on cacti") carry
 *  too few words to be caught one by one: any row without French goes too. */
const ENGLISH_TABLE_SHARE = 0.3;

function untranslatedRows($: CheerioAPI) {
  return $("table").toArray().flatMap((table) => {
    const rows = $(table)
      .find("tr")
      .filter((_, tr) => $(tr).find("tr").length === 0 && $(tr).children("td").length > 0)
      .toArray();
    const english = rows.filter((tr) => isEnglish($(tr).text()));
    if (english.length < 3 || english.length < rows.length * ENGLISH_TABLE_SHARE) return english;
    return rows.filter((tr) => !frenchWordCount($(tr).text()));
  });
}

export function dropUntranslated($: CheerioAPI): number {
  const rows = untranslatedRows($);
  const items = $("li").filter((_, el) => $(el).find("li").length === 0 && isEnglish($(el).text())).toArray();
  const leaves = [...new Set([...rows, ...items])];
  const count = leaves.length;
  $(leaves).remove();
  $("ul, ol")
    .filter((_, list) => $(list).children("li").length === 0)
    .remove();
  $("table")
    .filter((_, table) => count > 0 && $(table).find("td").length === 0)
    .remove();
  return count;
}
