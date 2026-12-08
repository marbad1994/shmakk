/**
 * Atrium: sage surfaces, open air.
 *
 * `RADII_SOFT` and `SHADOWS_SOFT` are the whole gesture: nothing in this look has
 * a hard edge, and nothing sits flat either, so a card reads as a card of paper
 * resting on a surface. `leading-relaxed` at 1.7 gives body copy room to breathe,
 * which is the point of a template built for calm reading. Public Sans keeps the
 * voice plain; the green paper does the character work.
 */

import { defineTheme } from '../template-theme';

export const TEMPLATE_ID = 'atrium' as const;

export const theme = defineTheme(TEMPLATE_ID);

/** Mode independent overrides: soft radii, soft shadows, generous leading. */
export const tokens = theme.tokens;

/** Sage paper and deep leaf ink in light, forest black at night. */
export const palette = theme.palette;

/** Gallery card colours. */
export const swatch = theme.swatch;

/** `--ds-*` variables this template writes in one mode. */
export const variables = theme.variables;

/** The token names this template changes. */
export const overrides = theme.overrides;
