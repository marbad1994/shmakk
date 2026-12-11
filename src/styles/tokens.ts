/**
 * Drawer chrome tokens.
 *
 * The component library drawer must look like it belongs to the design that is
 * open, not like the shmakk GUI with a warm off-white panel. Its own chrome
 * (panel, header, search field, rows, hover, focus) therefore reads these
 * `--library-*` variables, and this module is the only place that decides what
 * they are.
 *
 * The values come from the design system through
 * `resolveComponentTheme` (src/lib/component-theme/theme-resolver.ts), which
 * already reduces a design's palette to the nine `--component-*` variables and
 * derives anything the design leaves unnamed. Nothing here names a colour: a
 * missing token is filled from another resolved token, never from a hardcoded
 * beige or cream. That is what keeps the drawer following each design's palette
 * and keeps stale literals from leaking back in.
 */

import {
  COMPONENT_THEME_TOKENS,
  COMPONENT_THEME_VARS,
  GUI_PALETTE,
  mixColors,
  type ComponentThemeMode,
  type ResolvedComponentTheme,
} from '../lib/component-theme/theme-resolver';

/**
 * CSS custom property per piece of drawer chrome. Class names use these
 * verbatim, e.g. `bg-[var(--library-surface-muted)]`.
 */
export const DRAWER_TOKENS = {
  /** The drawer panel itself. */
  surface: '--library-surface',
  /** Panel, header strip, sticky group header. */
  surfaceMuted: '--library-surface-muted',
  /** Cards and the count pill sitting on the panel. */
  raised: '--library-raised',
  border: '--library-border',
  text: '--library-text',
  textMuted: '--library-text-muted',
  accent: '--library-accent',
  /** A faint accent wash for the active toggle and hover states. */
  accentSoft: '--library-accent-soft',
  hover: '--library-hover',
  focusRing: '--library-focus-ring',
} as const;

export type DrawerTokenName = keyof typeof DRAWER_TOKENS;

/** How far the panel and rows are nudged from the design's surface toward its ink. */
const PANEL_TINT = 0.035;
const HOVER_TINT = 0.07;
const ACCENT_WASH = 0.14;

/**
 * The `--library-*` values for one resolved design theme.
 *
 * Every entry is derived from resolved tokens. If the resolver somehow returns
 * nothing for a slot, the fallback is another token in the same set, which keeps
 * the drawer on the design's colours instead of reintroducing a default.
 */
export function drawerThemeVars(theme: ResolvedComponentTheme): Record<string, string> {
  return drawerVarsFrom(theme.variables);
}

/**
 * `--library-*` values for the app's own palette in one mode.
 *
 * The drawer is app chrome, not part of the page being designed, so its panel,
 * header, rows and inputs must follow the GUI's light or dark theme. Deriving
 * them from the open design (as `drawerThemeVars` does) made a dark app show a
 * cream sidebar whenever the design had no dark colours, or whenever the design
 * palette happened to be light.
 */
export function appDrawerThemeVars(mode: ComponentThemeMode = 'light'): Record<string, string> {
  const palette = GUI_PALETTE[mode === 'dark' ? 'dark' : 'light'];
  const vars: Record<string, string> = {};
  for (const token of COMPONENT_THEME_TOKENS) {
    const value = palette[token];
    if (value) vars[COMPONENT_THEME_VARS[token]] = value;
  }
  return drawerVarsFrom(vars);
}

/** The app palette's drawer chrome, ready for `style={...}`. */
export function appDrawerThemeStyle(mode: ComponentThemeMode = 'light'): Record<string, string> {
  return appDrawerThemeVars(mode);
}

/**
 * The shared body of both generators: one `--component-*` map in, one
 * `--library-*` map out. Nothing here names a colour, so a caller cannot
 * reintroduce a literal by passing a palette that has one.
 */
function drawerVarsFrom(vars: Record<string, string>): Record<string, string> {
  const surface = vars[COMPONENT_THEME_VARS.surface] || vars[COMPONENT_THEME_VARS.surfaceMuted];
  const text = vars[COMPONENT_THEME_VARS.text] || vars[COMPONENT_THEME_VARS.textMuted];
  const border = vars[COMPONENT_THEME_VARS.border] || text;
  const accent = vars[COMPONENT_THEME_VARS.accent] || text;

  return {
    [DRAWER_TOKENS.surface]: surface,
    // The panel is the surface nudged toward the ink, so it stays in the
    // palette's hue family whether that palette is warm, cool or monochrome.
    [DRAWER_TOKENS.surfaceMuted]: mixColors(surface, text, PANEL_TINT),
    [DRAWER_TOKENS.raised]: surface,
    [DRAWER_TOKENS.border]: border,
    [DRAWER_TOKENS.text]: text,
    [DRAWER_TOKENS.textMuted]: vars[COMPONENT_THEME_VARS.textMuted] || text,
    [DRAWER_TOKENS.accent]: accent,
    [DRAWER_TOKENS.accentSoft]: mixColors(surface, accent, ACCENT_WASH),
    [DRAWER_TOKENS.hover]: mixColors(surface, text, HOVER_TINT),
    [DRAWER_TOKENS.focusRing]: vars[COMPONENT_THEME_VARS.focusRing] || accent,
  };
}

/**
 * The same values, ready for `style={...}` on the drawer root. Kept separate so
 * callers do not have to know the shape and a future scope change is one edit.
 */
export function drawerThemeStyle(theme: ResolvedComponentTheme): Record<string, string> {
  return drawerThemeVars(theme);
}
