/**
 * Blueprint: cool slate paper, technical blue ink, drawn by hand.
 *
 * The overrides are the design: `RADII_SHARP` squares every corner, so panels
 * read as drawing frames rather than cards; `SHADOWS_CRISP` replaces soft blur
 * with a printed edge; the typeface drops to IBM Plex Sans with tight leading
 * and negative tracking, which is what makes a dense spec table legible. The
 * palette does the rest: paper is a cool #f3f7fb so blue rules sit on it without
 * looking tinted, and the dark mode blue is lifted to #5aa9e6 so it survives on
 * a night surface.
 */

import { defineTheme } from '../template-theme';

export const TEMPLATE_ID = 'blueprint' as const;

export const theme = defineTheme(TEMPLATE_ID);

/** Mode independent overrides: sharp radii, crisp shadows, Plex, tight leading. */
export const tokens = theme.tokens;

/** Cool paper in light, blue black at night. */
export const palette = theme.palette;

/** Gallery card colours. */
export const swatch = theme.swatch;

/** `--ds-*` variables this template writes in one mode. */
export const variables = theme.variables;

/** The token names this template changes. */
export const overrides = theme.overrides;
