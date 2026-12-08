/**
 * Phosphor: the house look.
 *
 * Phosphor is the one template with no palette of its own, on purpose. It is
 * whatever src/design-system/tokens.css says: warm graphite paper, near black
 * ink, one terminal green accent. Every other template is a departure from it,
 * so it has to stay the untouched reference rather than a copy that drifts.
 *
 * Its token overrides are empty for the same reason. `overrides` is exported as
 * an empty list, and that is information: "this template changes nothing".
 */

import { defineTheme } from '../template-theme';

export const TEMPLATE_ID = 'phosphor' as const;

export const theme = defineTheme(TEMPLATE_ID);

/** Mode independent overrides. Empty by design: tokens.css is the design. */
export const tokens = theme.tokens;

/** `undefined` by design. The base look inherits both modes from tokens.css. */
export const palette = theme.palette;

/** Gallery card colours, resolved from the base block in the registry. */
export const swatch = theme.swatch;

/** `--ds-*` variables this template writes in one mode. Empty by design. */
export const variables = theme.variables;

/** The token names this template changes. None. */
export const overrides = theme.overrides;
