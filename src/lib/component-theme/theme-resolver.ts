/**
 * Component theme: the active design system's colours, reduced to the nine
 * variables a component needs to look like it belongs in the design.
 *
 * A component is written once (markup plus `var(--component-*)`) and rendered
 * in many designs and in the preview. This module is the one place that answers
 * "what colour is the component surface here?" so every renderer agrees:
 *
 *   const theme = resolveComponentTheme(tokens);
 *   <div className={theme.className} style={theme.style as CSSProperties}>
 *
 * Rules, in order:
 *   1. A token the design system names (by token name or by role) wins.
 *   2. A token it does not name is derived from the ones it does, so a partial
 *      system still looks like itself instead of sprouting shmakk green.
 *   3. A design system with no colours at all falls back to the shmakk web GUI
 *      palette (web/src/index.css): neutral/off-white surfaces, the GUI's real
 *      accent, and its muted inks. Never the old beige defaults.
 *
 * Nothing here reads the DOM, mutates its input, or shares objects between
 * calls, so a resolver run for one renderer cannot leak values into another.
 */

export type ComponentThemeMode = 'light' | 'dark';

/** The nine variables a component may use. Keep this list the contract. */
export type ComponentTokenName =
  | 'surface'
  | 'surfaceMuted'
  | 'border'
  | 'text'
  | 'textMuted'
  | 'accent'
  | 'accentHover'
  | 'focusRing'
  | 'disabled';

/** Where a resolved value came from. Shown in the preview, useful in bugs. */
export type ComponentThemeSource = 'design-system' | 'derived' | 'gui';

export interface ResolveComponentThemeOptions {
  /**
   * Which pair of values to read out of the design system's tokens. Component
   * previews render light by default; pass 'dark' when the page around them is
   * dark, so a system that ships both values is read correctly.
   */
  mode?: ComponentThemeMode;
}

export interface ResolvedComponentTheme {
  mode: ComponentThemeMode;
  /** True when at least one value came from the design system or its colours. */
  fromDesignSystem: boolean;
  /** Per token: named by the system, derived from it, or the GUI palette. */
  sources: Record<ComponentTokenName, ComponentThemeSource>;
  /** `--component-*` custom properties. Safe to spread into a style object. */
  variables: Record<string, string>;
  /** A copy of `variables` for `style={...}`. Fresh, never shared. */
  style: Record<string, string>;
  /** Scope class the CSS below applies to. Put it on the component root. */
  className: string;
  /** The class rule, for renderers that inject a stylesheet. */
  cssText: string;
  /** The same declarations as one style-attribute string. */
  declarations: string;
}

/** Name of the class that carries the variables. Not a global `:root` scope. */
export const COMPONENT_THEME_CLASS = 'shmakk-component-theme';

/** Token name -> CSS custom property. Kebab-case on purpose: renderers read it. */
export const COMPONENT_THEME_VARS: Record<ComponentTokenName, string> = {
  surface: '--component-surface',
  surfaceMuted: '--component-surface-muted',
  border: '--component-border',
  text: '--component-text',
  textMuted: '--component-text-muted',
  accent: '--component-accent',
  accentHover: '--component-accent-hover',
  focusRing: '--component-focus-ring',
  disabled: '--component-disabled',
};

/** The nine token names, in resolution order. */
export const COMPONENT_THEME_TOKENS: ComponentTokenName[] = [
  'surface',
  'surfaceMuted',
  'border',
  'text',
  'textMuted',
  'accent',
  'accentHover',
  'focusRing',
  'disabled',
];

/**
 * The shmakk web GUI palette, light theme (web/src/index.css:38-54).
 *
 * These are the values the app itself renders with, not a new palette: a
 * component with no design-system colours should look native to shmakk, which
 * means the GUI's off-white surfaces and its green accent, not beige.
 */
export const GUI_LIGHT_PALETTE: Record<ComponentTokenName, string> = {
  surface: '#ffffff', // --raised
  surfaceMuted: '#f7f6f2', // --bg
  border: '#e2e0d8', // --line
  text: '#1a1e1b', // --fg
  textMuted: '#565e58', // --dim
  accent: '#0f8a3c', // --accent
  accentHover: '#0b7331', // --accent-strong
  focusRing: '#0f8a3c', // --accent
  disabled: '#868d87', // --faint
};

/** The shmakk web GUI palette, dark theme (web/src/index.css:16-32). */
export const GUI_DARK_PALETTE: Record<ComponentTokenName, string> = {
  surface: '#171a18', // --raised
  surfaceMuted: '#121413', // --panel
  border: '#363d38', // --line-strong
  text: '#e7ebe8', // --fg
  textMuted: '#a2aba5', // --dim
  accent: '#4af073', // --accent
  accentHover: '#6ff78f', // --accent-strong
  focusRing: '#4af073', // --accent
  disabled: '#6c756f', // --faint
};

export const GUI_PALETTE: Record<ComponentThemeMode, Record<ComponentTokenName, string>> = {
  light: GUI_LIGHT_PALETTE,
  dark: GUI_DARK_PALETTE,
};

// ── token matching ──────────────────────────────────────────────────────────

interface ColorSpec {
  /** Token names to look for, most specific first. */
  names: string[];
  /** Roles to look for, most specific first. */
  roles: string[];
  /** Names that must not satisfy this token (e.g. `brand-ink` is not `accent`). */
  exclude?: RegExp;
}

const SPECS: Record<ComponentTokenName, ColorSpec> = {
  surface: {
    names: ['surface', 'background', 'bg', 'canvas', 'page', 'base'],
    roles: ['background', 'surface', 'canvas', 'page', 'base'],
    // A muted/raised surface is a card, not the page a component sits on.
    exclude: /muted|raised|subtle|alt|overlay|hover|sunken|inverse/,
  },
  surfaceMuted: {
    names: [
      'surface-muted',
      'surface-raised',
      'surface-subtle',
      'surface-alt',
      'raised',
      'panel',
      'card',
      'muted-surface',
    ],
    roles: ['card', 'raised', 'surface raised', 'muted', 'subtle', 'panel'],
  },
  border: {
    names: ['border', 'line', 'divider', 'stroke', 'outline', 'hairline'],
    roles: ['border', 'borders', 'divider', 'divider line', 'stroke', 'outline'],
  },
  text: {
    names: ['text', 'ink', 'fg', 'foreground', 'content', 'body-text', 'body'],
    roles: ['text', 'foreground', 'body', 'content'],
    exclude: /muted|dim|subtle|faint|secondary|inverse/,
  },
  textMuted: {
    names: [
      'text-muted',
      'text-dim',
      'text-subtle',
      'text-secondary',
      'ink-dim',
      'ink-muted',
      'ink-subtle',
      'secondary-text',
      'muted-text',
      'dim',
      'subtle',
    ],
    roles: ['secondary text', 'muted text', 'subtle text', 'secondary', 'muted'],
  },
  accent: {
    names: ['accent', 'brand', 'primary', 'action', 'interactive', 'link', 'cta'],
    roles: ['primary', 'accent', 'brand', 'action', 'interactive', 'link'],
    // `brand-ink` is the text ON the accent, not the accent.
    exclude: /ink|contrast|foreground|hover|strong|active|pressed/,
  },
  accentHover: {
    names: [
      'accent-hover',
      'accent-strong',
      'accent-active',
      'brand-hover',
      'brand-strong',
      'primary-hover',
      'primary-strong',
      'hover-accent',
    ],
    roles: ['accent hover', 'primary hover', 'accent active', 'hover'],
  },
  focusRing: {
    names: ['focus-ring', 'focus', 'ring', 'focus-color', 'focus-outline', 'outline-focus'],
    roles: ['focus', 'focus ring', 'ring'],
  },
  disabled: {
    names: ['disabled', 'disabled-text', 'disabled-ink', 'disabled-fg', 'disabled-color', 'inactive'],
    roles: ['disabled', 'inactive'],
    exclude: /background|bg|surface/,
  },
};

interface NormalizedColor {
  name: string;
  role: string;
  light: string;
  dark: string;
}

const HEX_COLOR = /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const FUNCTIONAL_COLOR = /^(?:rgb|rgba|hsl|hsla|hwb|lab|lch|oklab|oklch|color|color-mix|var)\(/i;
const NAMED_COLOR = /^[a-z]+$/i;
const UNSAFE_CSS = /[;{}<>"'\\]/;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const asText = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

/**
 * Accept only values that are a colour and cannot break out of a declaration.
 * Named colours (including `transparent` and `currentColor`) pass, so a hand
 * written design system is not rejected for spelling `rebeccapurple`.
 */
export function asCssColor(value: unknown): string | null {
  const raw = asText(value);
  if (!raw || raw.length > 120) return null;
  if (UNSAFE_CSS.test(raw)) return null;
  if (HEX_COLOR.test(raw) || FUNCTIONAL_COLOR.test(raw) || NAMED_COLOR.test(raw)) return raw;
  return null;
}

const isStrictColor = (value: unknown): boolean => {
  const raw = asText(value);
  return !!raw && !UNSAFE_CSS.test(raw) && (HEX_COLOR.test(raw) || FUNCTIONAL_COLOR.test(raw));
};

function normalizeName(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/^--/, '')
    .replace(/^color-/, '')
    .replace(/[\s_]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

// ── reading a design system ─────────────────────────────────────────────────

const COLOR_KEYS = ['colors', 'colours', 'palette', 'colorPalette', 'color-palette'];
const CONTAINER_KEYS = [
  'tokens',
  'designTokens',
  'design_tokens',
  'designSystem',
  'design_system',
  'system',
  'theme',
  'studio',
  'design',
  'brand',
];

/**
 * Find every plausible colour list in an unknown shape. Callers hand us the
 * tokens response, a bare token object, or the whole design document, and the
 * field moved around between versions, so look rather than assume.
 */
function collectColorSources(input: unknown, out: unknown[], depth = 0): void {
  if (depth > 4 || input == null) return;
  if (Array.isArray(input)) {
    out.push(input);
    return;
  }
  if (!isRecord(input)) return;

  let found = false;
  for (const key of COLOR_KEYS) {
    if (key in input && input[key] != null) {
      out.push(input[key]);
      found = true;
    }
  }
  for (const key of CONTAINER_KEYS) {
    if (key in input) collectColorSources(input[key], out, depth + 1);
  }

  // A bare map, `{ brand: '#7c5cff', surface: '#ffffff' }`. Only trust it when
  // the values really are colours, so a design document is not mistaken for one.
  if (!found && depth === 0) {
    const values = Object.values(input);
    const looksLikeColors =
      values.length > 0 &&
      values.every((value) =>
        typeof value === 'string'
          ? isStrictColor(value)
          : isRecord(value) &&
            (isStrictColor(value.light) ||
              isStrictColor(value.dark) ||
              isStrictColor(value.value) ||
              isStrictColor(value.$value)),
      );
    if (looksLikeColors) out.push(input);
  }
}

function colorFromEntry(entry: Record<string, unknown>, mode: ComponentThemeMode): string | null {
  const specific =
    mode === 'dark'
      ? ['dark', 'darkValue', 'valueDark']
      : ['light', 'lightValue', 'valueLight'];
  for (const key of specific) {
    const value = asCssColor(entry[key]);
    if (value) return value;
  }
  if (mode === 'dark') {
    const extensions = entry.$extensions;
    if (isRecord(extensions)) {
      const direct = asCssColor(extensions['shmakk.dark']);
      if (direct) return direct;
      const shmakk = extensions.shmakk;
      if (isRecord(shmakk)) {
        const nested = asCssColor(shmakk.dark);
        if (nested) return nested;
      }
    }
  }
  // Single-value shapes: DTCG `$value`, or a plain `value` / `hex` / `color`.
  return (
    asCssColor(entry.value) ??
    asCssColor(entry.$value) ??
    asCssColor(entry.hex) ??
    asCssColor(entry.color)
  );
}

function normalizeSource(source: unknown, add: (color: NormalizedColor) => void): void {
  if (Array.isArray(source)) {
    source.forEach((entry, index) => {
      if (!isRecord(entry)) return;
      const name = normalizeName(
        asText(entry.name) || asText(entry.key) || asText(entry.id) || asText(entry.token) || `color-${index + 1}`,
      );
      if (!name) return;
      const role = asText(entry.role).toLowerCase() || asText(entry.description).toLowerCase();
      const light = colorFromEntry(entry, 'light');
      const dark = colorFromEntry(entry, 'dark');
      if (!light && !dark) return;
      add({ name, role, light: light ?? dark!, dark: dark ?? light! });
    });
    return;
  }
  if (!isRecord(source)) return;
  for (const [key, value] of Object.entries(source)) {
    const name = normalizeName(key);
    if (!name) continue;
    if (typeof value === 'string') {
      const color = asCssColor(value);
      if (color) add({ name, role: '', light: color, dark: color });
      continue;
    }
    if (!isRecord(value)) continue;
    const light = colorFromEntry(value, 'light');
    const dark = colorFromEntry(value, 'dark');
    if (!light && !dark) continue;
    add({
      name,
      role: asText(value.role).toLowerCase(),
      light: light ?? dark!,
      dark: dark ?? light!,
    });
  }
}

/** Every colour the design system defines, named and role-tagged, deduped. */
export function readDesignColors(designSystem: unknown): NormalizedColor[] {
  const sources: unknown[] = [];
  collectColorSources(designSystem, sources);
  const colors: NormalizedColor[] = [];
  const seen = new Set<string>();
  const add = (color: NormalizedColor) => {
    if (seen.has(color.name)) return;
    seen.add(color.name);
    colors.push(color);
  };
  for (const source of sources) normalizeSource(source, add);
  return colors;
}

function pickFromDesign(
  colors: NormalizedColor[],
  spec: ColorSpec,
  mode: ComponentThemeMode,
): string | null {
  const usable = spec.exclude ? colors.filter((color) => !spec.exclude!.test(color.name)) : colors;
  if (!usable.length) return null;

  const value = (color: NormalizedColor) => (mode === 'dark' ? color.dark : color.light);

  // 1. exact token name
  for (const alias of spec.names) {
    const hit = usable.find((color) => color.name === alias);
    if (hit) return value(hit);
  }
  // 2. token name with a suffix, e.g. `brand` matching `brand-500`
  for (const alias of spec.names) {
    const hit = usable.find((color) => color.name.startsWith(`${alias}-`));
    if (hit) return value(hit);
  }
  // 3. role, exact then prefixed. `on primary` is text on the accent, not the accent.
  const roleUsable = usable.filter((color) => !/^on\b/.test(color.role));
  for (const alias of spec.roles) {
    const hit = roleUsable.find((color) => color.role === alias);
    if (hit) return value(hit);
  }
  for (const alias of spec.roles) {
    const hit = roleUsable.find((color) => color.role.startsWith(`${alias} `));
    if (hit) return value(hit);
  }
  return null;
}

// ── colour maths ────────────────────────────────────────────────────────────

function parseHex(value: string): [number, number, number] | null {
  const match = /^#([0-9a-f]{3,8})$/i.exec(value.trim());
  if (!match) return null;
  let hex = match[1];
  if (hex.length === 3 || hex.length === 4) {
    hex = hex
      .split('')
      .map((part) => part + part)
      .join('');
  }
  if (hex.length !== 6 && hex.length !== 8) return null;
  hex = hex.slice(0, 6);
  return [
    parseInt(hex.slice(0, 2), 16),
    parseInt(hex.slice(2, 4), 16),
    parseInt(hex.slice(4, 6), 16),
  ];
}

const toHex = (rgb: [number, number, number]): string =>
  `#${rgb
    .map((channel) => Math.round(Math.min(255, Math.max(0, channel))).toString(16).padStart(2, '0'))
    .join('')}`;

/**
 * Blend `b` into `a`: t=0 is all `a`, t=1 is all `b`.
 *
 * Hex pairs produce a hex value, which is what the GUI's own tokens are. Any
 * other colour (`rgb()`, `oklch()`, a named colour) is left to CSS, so nothing
 * is lost converting it through sRGB.
 */
export function mixColors(a: string, b: string, t: number): string {
  const amount = Math.min(1, Math.max(0, Number.isFinite(t) ? t : 0));
  const first = parseHex(a);
  const second = parseHex(b);
  if (!first || !second) {
    return `color-mix(in srgb, ${a} ${Math.round((1 - amount) * 100)}%, ${b})`;
  }
  return toHex([
    first[0] * (1 - amount) + second[0] * amount,
    first[1] * (1 - amount) + second[1] * amount,
    first[2] * (1 - amount) + second[2] * amount,
  ]);
}

function relativeLuminance(color: string): number | null {
  const rgb = parseHex(color);
  if (!rgb) return null;
  const [r, g, b] = rgb.map((channel) => {
    const c = channel / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio, or null when either colour is not a hex value. */
export function contrastRatio(a: string, b: string): number | null {
  const first = relativeLuminance(a);
  const second = relativeLuminance(b);
  if (first == null || second == null) return null;
  const light = Math.max(first, second);
  const dark = Math.min(first, second);
  return (light + 0.05) / (dark + 0.05);
}

/** A hover that is visibly the accent, one step darker (light) or lighter (dark). */
function deriveHover(accent: string, mode: ComponentThemeMode): string {
  return mixColors(accent, mode === 'dark' ? '#ffffff' : '#000000', 0.12);
}

/**
 * A page colour for a design system that names an ink but no surface.
 *
 * The ink says which way the design faces: dark ink means a light page, light
 * ink means a dark page. Anything unreadable (a non-hex ink) keeps the GUI
 * surface for the mode rather than guessing.
 */
function deriveSurface(text: string, mode: ComponentThemeMode): string {
  const luminance = relativeLuminance(text);
  if (luminance == null) return GUI_PALETTE[mode].surface;
  return luminance > 0.5 ? mixColors(text, '#000000', 0.9) : mixColors(text, '#ffffff', 0.96);
}

/** The same idea the other way: ink that reads on a known surface. */
function deriveInk(surface: string, mode: ComponentThemeMode): string {
  const luminance = relativeLuminance(surface);
  if (luminance == null) return GUI_PALETTE[mode].text;
  return luminance > 0.5 ? mixColors(surface, '#000000', 0.9) : mixColors(surface, '#ffffff', 0.92);
}

/**
 * The focus ring must read against the surface (WCAG 3:1 for UI). Use the
 * accent; fall back to the text colour only when the accent is too close to
 * the surface to be seen.
 */
function deriveFocusRing(accent: string, surface: string, text: string): string {
  const ratio = contrastRatio(accent, surface);
  if (ratio != null && ratio < 3) return text;
  return accent;
}

// ── the resolver ────────────────────────────────────────────────────────────

/**
 * Map a design system's colours to the nine component variables.
 *
 * Tolerates anything: `undefined`, `{}`, `{ colors: {} }`, arrays without
 * names, values that are not colours. It never throws and always returns all
 * nine values, because a component that renders in the wrong colour is a bug
 * report while a component that renders in no colour is a blank screen.
 */
export function resolveComponentTheme(
  designSystem?: unknown,
  options: ResolveComponentThemeOptions = {},
): ResolvedComponentTheme {
  const mode: ComponentThemeMode = options.mode === 'dark' ? 'dark' : 'light';
  const colors = readDesignColors(designSystem);
  const hasDesignColors = colors.length > 0;
  const gui = GUI_PALETTE[mode];
  const sources = {} as Record<ComponentTokenName, ComponentThemeSource>;
  const values = {} as Record<ComponentTokenName, string>;

  const assign = (token: ComponentTokenName, value: string, source: ComponentThemeSource) => {
    values[token] = value;
    sources[token] = source;
  };

  // Text and surface anchor everything: every derived neutral is mixed between
  // the two, so a dark design derives dark borders and a warm one warm borders.
  const designSurface = pickFromDesign(colors, SPECS.surface, mode);
  const designText = pickFromDesign(colors, SPECS.text, mode);

  if (designSurface) {
    assign('surface', designSurface, 'design-system');
  } else if (designText) {
    assign('surface', deriveSurface(designText, mode), 'derived');
  } else {
    assign('surface', gui.surface, 'gui');
  }

  if (designText) {
    assign('text', designText, 'design-system');
  } else if (designSurface) {
    assign('text', deriveInk(designSurface, mode), 'derived');
  } else {
    assign('text', gui.text, 'gui');
  }

  // Once the design system supplies an anchor, the rest of its neutrals are
  // mixed from it. Without one there is nothing to be faithful to, so the GUI
  // palette is used as-is rather than a near-miss of it.
  const neutralAnchors = !!(designSurface || designText);
  const surface = values.surface;
  const text = values.text;

  const neutral = (token: ComponentTokenName, derive: () => string): void => {
    const fromDesign = pickFromDesign(colors, SPECS[token], mode);
    if (fromDesign) assign(token, fromDesign, 'design-system');
    else if (neutralAnchors) assign(token, derive(), 'derived');
    else assign(token, gui[token], 'gui');
  };

  // A system with colours but no muted surface gets a 5% tint of its own ink.
  // A system without colours gets the GUI's off-white, never beige.
  neutral('surfaceMuted', () => mixColors(surface, text, 0.05));
  neutral('border', () => mixColors(surface, text, 0.16));
  neutral('textMuted', () => mixColors(text, surface, 0.35));

  // A system that names surfaces and ink but no accent: the ink is the accent.
  // That reads as a deliberate monochrome design instead of a foreign green.
  const designAccent = pickFromDesign(colors, SPECS.accent, mode);
  if (designAccent) assign('accent', designAccent, 'design-system');
  else if (hasDesignColors) assign('accent', text, 'derived');
  else assign('accent', gui.accent, 'gui');

  const accent = values.accent;

  // Hover and focus belong to the accent, not to the neutral family: a pink
  // accent needs a pink hover even when the system names no surfaces.
  const accentHover = pickFromDesign(colors, SPECS.accentHover, mode);
  if (accentHover) assign('accentHover', accentHover, 'design-system');
  else if (hasDesignColors) assign('accentHover', deriveHover(accent, mode), 'derived');
  else assign('accentHover', gui.accentHover, 'gui');

  const focusRing = pickFromDesign(colors, SPECS.focusRing, mode);
  if (focusRing) assign('focusRing', focusRing, 'design-system');
  else if (hasDesignColors) assign('focusRing', deriveFocusRing(accent, surface, text), 'derived');
  else assign('focusRing', gui.focusRing, 'gui');

  neutral('disabled', () => mixColors(values.textMuted, surface, 0.5));

  // Last line of defence: a derived value that is not a colour at all (a named
  // colour mixed through CSS math, say) is replaced rather than emitted.
  for (const token of COMPONENT_THEME_TOKENS) {
    if (!asCssColor(values[token])) assign(token, gui[token], 'gui');
  }

  const variables: Record<string, string> = {};
  for (const token of COMPONENT_THEME_TOKENS) {
    variables[COMPONENT_THEME_VARS[token]] = values[token] ?? gui[token];
  }

  return {
    mode,
    fromDesignSystem: hasDesignColors,
    sources,
    variables,
    style: { ...variables },
    className: COMPONENT_THEME_CLASS,
    cssText: componentThemeCss(variables),
    declarations: Object.entries(variables)
      .map(([name, value]) => `${name}: ${value};`)
      .join(' '),
  };
}

/**
 * The class rule for a set of variables, for renderers that inject a
 * stylesheet instead of setting the style attribute.
 *
 * The selector is the component root, never `:root`, so two components from
 * two designs cannot overwrite each other. Values are re-validated here: this
 * function is exported, so it cannot assume they came from the resolver.
 */
export function componentThemeCss(
  variables: Record<string, string>,
  selector: string = `.${COMPONENT_THEME_CLASS}`,
): string {
  const lines: string[] = [];
  for (const token of COMPONENT_THEME_TOKENS) {
    const name = COMPONENT_THEME_VARS[token];
    const value = asCssColor(variables?.[name]) ?? asCssColor(variables?.[token]);
    if (value) lines.push(`  ${name}: ${value};`);
  }
  return `${selector} {\n${lines.join('\n')}\n}`;
}

/** Markup-level helper: the attributes a renderer puts on the component root. */
export function componentThemeAttributes(
  theme: ResolvedComponentTheme,
): { class: string; style: Record<string, string> } {
  return { class: theme.className, style: { ...theme.variables } };
}
