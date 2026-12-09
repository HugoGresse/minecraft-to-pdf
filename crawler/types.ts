// Shared types across the pipeline.

/** A parsed page as cached from the MediaWiki `action=parse` API. */
export interface RawPage {
  title: string;
  pageid: number;
  revid: number;
  displaytitle: string;
  html: string; // rendered article HTML (the `text` field)
  sections: ApiSection[];
  images: string[];
  categories: string[];
  /** ns=0 links discovered on this page (canonical titles). */
  links: string[];
  /** Depth at which this page was first reached (0 = seed). */
  depth: number;
  sourceUrl: string;
  fetchedAt: string;
}

export interface ApiSection {
  level: number; // 1..6 (MediaWiki `toclevel` is different; we store the heading level)
  line: string; // heading text
  anchor: string; // MediaWiki anchor
}

/** Node of the reconstructed page tree (mirrors PRD §6). */
export interface TreeNode {
  slug: string;
  title: string;
  anchor: string;
  sourceUrl: string;
  revId: number;
  depth: number;
  children: TreeNode[];
}

export interface ContentSection {
  level: number;
  title: string;
  anchor: string;
  html: string;
}

export interface ContentImage {
  src: string;
  caption: string;
}

export interface Infobox {
  name: string;
  rows: [string, string][];
}

/** A fully normalized article ready for assembly. */
export interface ContentNode {
  slug: string;
  title: string;
  anchor: string;
  sourceUrl: string;
  revId: number;
  depth: number;
  infobox?: Infobox;
  sections: ContentSection[];
  images: ContentImage[];
  indexTerms: string[];
  children: ContentNode[];
}

export interface ContentDoc {
  meta: {
    source: string;
    license: string;
    generatedAt: string;
    testMode: boolean;
    pageCount: number;
    /** Print-safe CSS of the wiki TemplateStyles blocks used by the retained pages. */
    templateStyles: string[];
  };
  tree: ContentNode[];
}
