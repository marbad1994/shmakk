/**
 * The per-template theme handle.
 *
 * Every template folder exports its design tokens. Those tokens are not written
 * twice: the registry (./_registry.ts) already owns them, and this module turns
 * one registry entry into the handle a folder re-exports. One source of truth,
 * so a palette edit in the registry reaches the folder, the gallery card and the
 * live page at the same moment.
 *
 * What a theme adds over the raw registry entry is the mechanical part a page
 * renderer keeps asking for: the list of tokens this template actually
 * overrides, the six-colour swatch that draws its card, and the resolved
 * `--ds-*` variables for a given mode.
 */

import {
  templateById,
  templateSwatch,
  themeVariables,
  type TemplateCategory,
  type TemplateId,
  type TemplateMode,
  type TemplatePalette,
  type TemplateSwatch,
  type TemplateTokenName,
  type TemplateTokens,
} from './_registry';

export interface TemplateTheme {
  id: TemplateId;
  name: string;
  tagline: string;
  description: string;
  category: TemplateCategory;
  /** Mode independent overrides: typeface, leading, tracking, radii, elevation, motion. */
  tokens: TemplateTokens;
  /** Light and dark colours, or `undefined` for the base look that inherits tokens.css. */
  palette: TemplatePalette | undefined;
  /** Six colours a gallery card draws with, resolved for the base look too. */
  swatch: Record<TemplateMode, TemplateSwatch>;
  /**
   * The token names this template changes. Read it to explain the design:
   * "sharp corners, crisp shadows, no tracking" is this list, not a comment.
   */
  overrides: TemplateTokenName[];
  /** Every `--ds-*` variable this template writes, for one mode. */
  variables: (mode: TemplateMode) => Record<string, string>;
}

/** Build the theme handle for one registered template. Throws on an unknown id. */
export function defineTheme(id: TemplateId): TemplateTheme {
  const template = templateById(id);
  if (!template) {
    throw new Error(`Template theme: "${id}" is not registered in src/templates/_registry.ts`);
  }

  return {
    id: template.id,
    name: template.name,
    tagline: template.tagline,
    description: template.description,
    category: template.category,
    tokens: template.tokens,
    palette: template.palette,
    swatch: {
      light: templateSwatch(id, 'light'),
      dark: templateSwatch(id, 'dark'),
    },
    overrides: Object.keys(template.tokens) as TemplateTokenName[],
    variables: (mode: TemplateMode) => themeVariables(id, mode),
  };
}
