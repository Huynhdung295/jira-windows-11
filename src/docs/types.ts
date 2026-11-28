export interface BiText {
  vi: string;
  en: string;
}

export type DocContentType =
  | "Conceptual"
  | "How-to"
  | "Reference"
  | "Tutorial"
  | "Troubleshooting";

export type DocIconId =
  | "book"
  | "rocket"
  | "puzzle"
  | "dashboard"
  | "git-branch"
  | "git-compare"
  | "network"
  | "paperclip"
  | "notebook"
  | "history"
  | "bot"
  | "archive"
  | "keyboard"
  | "life-buoy"
  | "sparkles"
  | "flag"
  | "layers";

export interface DocCalloutBlock {
  type: "callout";
  variant: "info" | "tip" | "warning" | "important";
  title?: BiText;
  body: BiText;
}

export interface DocParagraphBlock {
  type: "paragraph";
  text: BiText;
}

export interface DocListBlock {
  type: "list";
  ordered?: boolean;
  lead?: BiText;
  items: { term?: BiText; desc: BiText }[];
}

export interface DocStepsBlock {
  type: "steps";
  steps: {
    title: BiText;
    body: BiText;
    code?: { lang: string; value: string };
  }[];
}

export interface DocCodeBlock {
  type: "code";
  title?: BiText;
  lang: string;
  code: string;
  caption?: BiText;
}

export interface DocCodeTabsBlock {
  type: "codeTabs";
  caption?: BiText;
  tabs: {
    id: string;
    label: string;
    lang?: string;
    code: string;
  }[];
}

export interface DocAccordionBlock {
  type: "accordion";
  heading?: BiText;
  items: {
    id: string;
    summary: BiText;
    body: BiText;
    code?: { lang: string; value: string };
    nested?: {
      summary: BiText;
      body: BiText;
      code?: { lang: string; value: string };
    }[];
  }[];
}

export interface DocTableBlock {
  type: "table";
  headers: BiText[];
  rows: { cells: (BiText | string)[]; monoFirst?: boolean }[];
}

export interface DocShortcutGridBlock {
  type: "shortcuts";
  items: { keys: string[]; action: BiText; scope: BiText }[];
}

export interface DocCardGridBlock {
  type: "cardGrid";
  cards: {
    title: BiText;
    desc: BiText;
    slug: string;
    anchor?: string;
    badge?: string;
    icon: DocIconId;
  }[];
}

export type DocBlock =
  | DocParagraphBlock
  | DocCalloutBlock
  | DocListBlock
  | DocStepsBlock
  | DocCodeBlock
  | DocCodeTabsBlock
  | DocAccordionBlock
  | DocTableBlock
  | DocShortcutGridBlock
  | DocCardGridBlock;

export interface DocSubsection {
  id: string;
  title: BiText;
  blocks: DocBlock[];
}

export interface DocSection {
  id: string;
  title: BiText;
  summary?: BiText;
  blocks: DocBlock[];
  subsections?: DocSubsection[];
}

export interface DocPage {
  slug: string;
  category: BiText;
  contentType: DocContentType;
  title: BiText;
  navLabel: BiText;
  tldr: BiText;
  badge?: string;
  icon: DocIconId;
  keywords: string[];
  sections: DocSection[];
}

export interface DocNavNode {
  id: string;
  label: BiText;
  slug?: string;
  anchor?: string;
  badge?: string;
  icon?: DocIconId;
  defaultExpanded?: boolean;
  children?: DocNavNode[];
}
