export type DocDefinitionItem = {
  term: string;
  text: string;
  config?: string;
  example?: string;
};

/**
 * A reference table.
 *
 * Added for the cross-cutting pages — limits, error codes, glossary — where the
 * content is genuinely tabular. Forcing those into definition items made them
 * unscannable, which defeats the point of a reference.
 */
export type DocDetailTable = {
  columns: string[];
  rows: string[][];
};

export type DocDetailSection = {
  id: string;
  title: string;
  paragraphs?: string[];
  items?: DocDefinitionItem[];
  steps?: string[];
  table?: DocDetailTable;
  code?: string;
  note?: string;
};

export type DocDetail = {
  slug: string;
  overviewSectionId: string;
  title: string;
  description: string;
  intro: string[];
  sections: DocDetailSection[];
};
