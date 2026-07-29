export type DocDefinitionItem = {
  term: string;
  text: string;
  config?: string;
  example?: string;
};

export type DocDetailSection = {
  id: string;
  title: string;
  paragraphs?: string[];
  items?: DocDefinitionItem[];
  steps?: string[];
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
