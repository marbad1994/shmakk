/**
 * Shapes shared by every template's page layouts.
 *
 * A template answers "what does this look like" (see ./_registry.ts). A page
 * answers "what is on it". They are deliberately separate files: the palette
 * lives in the registry, and a page only ever composes markup that reads
 * `var(--ds-…)`, so swapping the template restyles the page without editing a
 * single string here.
 *
 * A page is a list of sections plus the composed document. Sections exist so a
 * gallery can drop one band of a page onto a canvas instead of the whole thing;
 * `markup` is what a renderer needs to show the page as designed.
 */

import type { TemplateCategory, TemplateId } from './_registry';

/** The page archetypes a template ships. */
export type PageKind = 'landing' | 'pricing' | 'dashboard' | 'blog' | 'portfolio' | 'saas';

/** Every archetype, in the order a gallery should list them. */
export const PAGE_KINDS: readonly PageKind[] = [
  'landing',
  'pricing',
  'dashboard',
  'blog',
  'portfolio',
  'saas',
];

/** Display names for the archetypes. */
export const PAGE_KIND_LABELS: Record<PageKind, string> = {
  landing: 'Landing',
  pricing: 'Pricing',
  dashboard: 'Dashboard',
  blog: 'Blog',
  portfolio: 'Portfolio',
  saas: 'SaaS overview',
};

/** One horizontal band of a page: a hero, a feature row, a footer. */
export interface TemplatePageSection {
  /** Unique within the page, e.g. `hero`. */
  id: string;
  /** Shown when a section is listed on its own. */
  label: string;
  /** Single-root HTML, token styled. */
  markup: string;
}

/** A complete page, ready to render. */
export interface TemplatePage {
  /** `<templateId>/<kind>`, unique across the catalog. */
  id: string;
  templateId: TemplateId;
  kind: PageKind;
  /** Short title, e.g. "Meridian landing". */
  name: string;
  /** One sentence: what this page demonstrates. */
  summary: string;
  sections: TemplatePageSection[];
  /** The sections in order, inside the page root element. */
  markup: string;
}

/** What a template folder exports from its index: identity plus its pages. */
export interface TemplateDesign {
  templateId: TemplateId;
  name: string;
  tagline: string;
  category: TemplateCategory;
  pages: TemplatePage[];
}
