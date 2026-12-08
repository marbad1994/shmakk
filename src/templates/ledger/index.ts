/**
 * Ledger: design tokens plus the pages built from them.
 *
 * Cream stock, oxblood ink, flat printed elevation and long measure humanist
 * type. An editorial template, not a product template with warm colours.
 */

import type { TemplateDesign } from '../page-types';
import { pages } from './pages';
import { theme } from './theme';

export * from './theme';
export { blog, pages, portfolio, pricing } from './pages';

/** This template as one bundle: identity from the registry, pages from ./pages. */
export const design: TemplateDesign = {
  templateId: theme.id,
  name: theme.name,
  tagline: theme.tagline,
  category: theme.category,
  pages,
};
