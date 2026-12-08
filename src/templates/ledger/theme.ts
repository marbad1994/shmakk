/**
 * Ledger: cream stock, oxblood ink, set by a humanist hand.
 *
 * The elevation is the statement. `SHADOWS_FLAT` removes the blur and leaves a
 * one pixel rule, so a card reads as a printed box on paper rather than a
 * floating panel; `RADII_SHARP` squares it off. Cabin with a long leading
 * (`leading-normal` 1.62) and a hair of positive tracking is what makes a 65
 * character measure comfortable over several paragraphs.
 */

import { defineTheme } from '../template-theme';

export const TEMPLATE_ID = 'ledger' as const;

export const theme = defineTheme(TEMPLATE_ID);

/** Mode independent overrides: flat elevation, square corners, humanist type. */
export const tokens = theme.tokens;

/** Cream paper and oxblood in light, brown black at night. */
export const palette = theme.palette;

/** Gallery card colours. */
export const swatch = theme.swatch;

/** `--ds-*` variables this template writes in one mode. */
export const variables = theme.variables;

/** The token names this template changes. */
export const overrides = theme.overrides;
