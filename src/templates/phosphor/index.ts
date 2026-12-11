/**
 * Phosphor: design tokens plus the pages built from them.
 *
 * Import this folder to get the theme handle (`theme`, `tokens`, `swatch`) and
 * the pages. The aggregate catalog (../catalog.ts) is what a gallery should read.
 */

import type { TemplateDesign } from '../page-types';
import { pages } from './pages';
import { theme } from './theme';

export * from './theme';
export { blog, dashboard, landing, pages } from './pages';

/** This template as one bundle: identity from the registry, pages from ./pages. */
export const design: TemplateDesign = {
  templateId: theme.id,
  name: theme.name,
  tagline: theme.tagline,
  category: theme.category,
  pages,
};
