/**
 * Blueprint: design tokens plus the pages built from them.
 *
 * Sharp corners, crisp printed shadows, IBM Plex Sans at tight leading and a
 * measured blue accent.
 */

import type { TemplateDesign } from '../page-types';
import { pages } from './pages';
import { theme } from './theme';

export * from './theme';
export { dashboard, landing, pages, pricing } from './pages';

/** This template as one bundle: identity from the registry, pages from ./pages. */
export const design: TemplateDesign = {
  templateId: theme.id,
  name: theme.name,
  tagline: theme.tagline,
  category: theme.category,
  pages,
};
