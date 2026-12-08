/**
 * The template registry: every look the design system can wear.
 *
 * A template is data, not code. It answers two questions and nothing else:
 *
 *   1. What colours does this look use, in light and in dark?
 *   2. What typeface, rhythm, shape, elevation and motion does it use?
 *
 * It never names an atom, a component or a page. Atoms already read
 * `var(--ds-…)` (src/atoms/tokens.ts), so re-declaring those variables is the
 * whole mechanism: choose a template, every atom restyles in place, and the
 * markup stays byte for byte the same.
 *
 * Two token groups, on purpose:
 *
 *   - `palette` holds the semantic colours per mode. The provider writes the
 *     active mode's set onto :root as inline variables, which outranks both the
 *     `:root` light block and the `[data-theme='dark']` block in
 *     src/design-system/tokens.css. Flipping the page to dark therefore swaps
 *     the palette instead of fighting it.
 *   - `tokens` holds mode independent values: typeface, leading, tracking,
 *     radii, borders, shadows and motion.
 *
 * What a template may NOT change: the type scale (--ds-text-*) and the spacing
 * grid (--ds-space-*). Those are layout contracts. A template that moved them
 * would break every page built from atoms, and "pick a look" must never mean
 * "reflow the document". Colour, typeface, shape and elevation carry identity
 * without that risk.
 *
 * Contract rules, enforced by `assertRegistry` at module load:
 *   - Template ids are unique and all listed in TEMPLATE_IDS.
 *   - Every key in `tokens` is one of TEMPLATE_TOKEN_NAMES.
 *   - Every token value is a non-empty string.
 */

import { mixColors } from '../lib/component-theme/theme-resolver';

/** A colour mode a template must be able to render in. */
export type TemplateMode = 'light' | 'dark';

/** Ids, in gallery order. The type is derived from this list, so they cannot drift. */
export const TEMPLATE_IDS = [
  'phosphor',
  'blueprint',
  'ledger',
  'atrium',
  'granite',
  'nocturne',
  'signal',
  'coastal',
  'clay',
  'orchid',
] as const;

export type TemplateId = (typeof TEMPLATE_IDS)[number];

/**
 * Mode independent tokens a template may override, without the `--ds-` prefix.
 *
 * Keep in step with src/design-system/tokens.css. Anything outside this list is
 * a layout contract and is deliberately not templatable.
 */
export const TEMPLATE_TOKEN_NAMES = [
  'font-sans',
  'leading-none',
  'leading-tight',
  'leading-snug',
  'leading-normal',
  'leading-relaxed',
  'leading-loose',
  'tracking-tight',
  'tracking-snug',
  'tracking-normal',
  'tracking-wide',
  'tracking-wider',
  'weight-regular',
  'weight-medium',
  'weight-semibold',
  'weight-bold',
  'border-width',
  'border-width-strong',
  'focus-ring-width',
  'focus-ring-offset',
  'radius-none',
  'radius-xs',
  'radius-sm',
  'radius-md',
  'radius-lg',
  'radius-xl',
  'radius-full',
  'shadow-xs',
  'shadow-sm',
  'shadow-md',
  'shadow-lg',
  'shadow-pop',
  'duration-fast',
  'duration-base',
  'duration-slow',
  'ease-standard',
  'ease-out',
] as const;

export type TemplateTokenName = (typeof TEMPLATE_TOKEN_NAMES)[number];

/** A sparse token map. A missing key inherits tokens.css, never `undefined`. */
export type TemplateTokens = Partial<Record<TemplateTokenName, string>>;

/** The semantic colours one mode needs. Mirrors the tier 2 names in tokens.css. */
export interface TemplateColors {
  surface: string;
  surfaceRaised: string;
  surfaceMuted: string;
  surfaceSunken: string;
  surfaceInverse: string;
  text: string;
  textMuted: string;
  textFaint: string;
  textInverse: string;
  border: string;
  borderStrong: string;
  accent: string;
  accentHover: string;
  accentSoft: string;
  accentInk: string;
}

export interface TemplatePalette {
  light: TemplateColors;
  dark: TemplateColors;
}

/** Palette key to tokens.css variable name, minus the `--ds-` prefix. */
const COLOR_TOKEN_MAP: Record<keyof TemplateColors, string> = {
  surface: 'surface',
  surfaceRaised: 'surface-raised',
  surfaceMuted: 'surface-muted',
  surfaceSunken: 'surface-sunken',
  surfaceInverse: 'surface-inverse',
  text: 'text',
  textMuted: 'text-muted',
  textFaint: 'text-faint',
  textInverse: 'text-inverse',
  border: 'border',
  borderStrong: 'border-strong',
  accent: 'accent',
  accentHover: 'accent-hover',
  accentSoft: 'accent-soft',
  accentInk: 'accent-ink',
};

export type TemplateCategory = 'base' | 'editorial' | 'product' | 'studio' | 'campaign';

export interface TemplateDefinition {
  id: TemplateId;
  name: string;
  /** Two or three words, shown under the name on the gallery card. */
  tagline: string;
  /** One sentence for the card. Plain language, no adjectives doing the work. */
  description: string;
  category: TemplateCategory;
  /** Omitted means "use tokens.css untouched". Only the base template does that. */
  palette?: TemplatePalette;
  tokens: TemplateTokens;
}

/**
 * The six colours a gallery card needs to draw itself. Presentation only: these
 * are read straight out of the template's own palette, so a card cannot show a
 * colour the template would not actually apply.
 */
export interface TemplateSwatch {
  surface: string;
  raised: string;
  text: string;
  muted: string;
  accent: string;
  accentInk: string;
}

/** What a template is defined from: seven anchors, everything else is derived. */
interface TemplateSeed {
  /** Light mode page paper. */
  paper: string;
  /** Light mode primary ink. */
  ink: string;
  /** Light mode accent. */
  accent: string;
  /** Ink that sits on the accent, for filled buttons and badges. */
  accentInk: string;
  /** Dark mode page paper. */
  night: string;
  /** Dark mode primary ink. */
  starlight: string;
  /** Accent lifted for dark surfaces. Derived from `accent` when omitted. */
  accentNight?: string;
}

const WHITE = '#ffffff';
const BLACK = '#000000';

/**
 * Turn seven anchors into a complete, mode aware palette.
 *
 * Every value is derived by blending two anchors, so the surfaces stay on the
 * template's own hue (a warm paper gets warm borders, a blue night gets blue
 * raised panels) and no template has to hand-maintain fifty colour literals.
 * `mixColors` is the existing sRGB blend in the component theme resolver, used
 * here instead of a second implementation.
 */
function buildPalette(seed: TemplateSeed): TemplatePalette {
  const { paper, ink, accent, accentInk, night, starlight } = seed;
  const accentNight = seed.accentNight ?? mixColors(accent, WHITE, 0.34);

  return {
    light: {
      surface: paper,
      surfaceRaised: mixColors(paper, WHITE, 0.7),
      surfaceMuted: mixColors(paper, ink, 0.05),
      surfaceSunken: mixColors(paper, ink, 0.09),
      surfaceInverse: mixColors(night, starlight, 0.06),
      text: ink,
      textMuted: mixColors(ink, paper, 0.28),
      textFaint: mixColors(ink, paper, 0.48),
      textInverse: mixColors(paper, WHITE, 0.75),
      border: mixColors(paper, ink, 0.13),
      borderStrong: mixColors(paper, ink, 0.26),
      accent,
      accentHover: mixColors(accent, ink, 0.18),
      accentSoft: mixColors(paper, accent, 0.12),
      accentInk,
    },
    dark: {
      surface: night,
      surfaceRaised: mixColors(night, starlight, 0.09),
      surfaceMuted: mixColors(night, starlight, 0.05),
      surfaceSunken: mixColors(night, BLACK, 0.35),
      surfaceInverse: mixColors(paper, ink, 0.06),
      text: starlight,
      textMuted: mixColors(starlight, night, 0.36),
      textFaint: mixColors(starlight, night, 0.56),
      textInverse: night,
      border: mixColors(night, starlight, 0.12),
      borderStrong: mixColors(night, starlight, 0.2),
      accent: accentNight,
      accentHover: mixColors(accentNight, starlight, 0.22),
      accentSoft: mixColors(night, accentNight, 0.16),
      accentInk: mixColors(night, BLACK, 0.25),
    },
  };
}

/**
 * Build a UI font stack. Only the UI face is templatable; code surfaces keep
 * the mono stack in tokens.css, because that is a functional choice and not a
 * look.
 */
function sans(...families: string[]): string {
  return [
    ...families.map((family) => `'${family}'`),
    'ui-sans-serif',
    'system-ui',
    '-apple-system',
    "'Segoe UI'",
    'Roboto',
    "'Helvetica Neue'",
    'Arial',
    'sans-serif',
  ].join(', ');
}

/* Shape presets. Values are radii, smallest first. */

const RADII_BALANCED: TemplateTokens = {
  'radius-none': '0px',
  'radius-xs': '3px',
  'radius-sm': '6px',
  'radius-md': '8px',
  'radius-lg': '12px',
  'radius-xl': '16px',
};

const RADII_SHARP: TemplateTokens = {
  'radius-none': '0px',
  'radius-xs': '1px',
  'radius-sm': '2px',
  'radius-md': '4px',
  'radius-lg': '6px',
  'radius-xl': '9px',
};

const RADII_ROUND: TemplateTokens = {
  'radius-none': '0px',
  'radius-xs': '4px',
  'radius-sm': '8px',
  'radius-md': '12px',
  'radius-lg': '16px',
  'radius-xl': '24px',
};

const RADII_SOFT: TemplateTokens = {
  'radius-none': '0px',
  'radius-xs': '5px',
  'radius-sm': '9px',
  'radius-md': '14px',
  'radius-lg': '20px',
  'radius-xl': '28px',
};

const RADII_PILL: TemplateTokens = {
  'radius-none': '0px',
  'radius-xs': '8px',
  'radius-sm': '14px',
  'radius-md': '20px',
  'radius-lg': '28px',
  'radius-xl': '36px',
};

/* Elevation presets. Black alpha reads on light and dark surfaces alike. */

const SHADOWS_SOFT: TemplateTokens = {
  'shadow-xs': '0 1px 2px rgb(0 0 0 / 0.05)',
  'shadow-sm': '0 2px 6px rgb(0 0 0 / 0.07), 0 1px 2px rgb(0 0 0 / 0.04)',
  'shadow-md': '0 10px 24px rgb(0 0 0 / 0.09), 0 2px 6px rgb(0 0 0 / 0.05)',
  'shadow-lg': '0 20px 44px rgb(0 0 0 / 0.11), 0 4px 10px rgb(0 0 0 / 0.05)',
  'shadow-pop': '0 28px 64px rgb(0 0 0 / 0.14), 0 4px 12px rgb(0 0 0 / 0.06)',
};

const SHADOWS_CRISP: TemplateTokens = {
  'shadow-xs': '0 1px 1px rgb(0 0 0 / 0.08)',
  'shadow-sm': '0 1px 2px rgb(0 0 0 / 0.12)',
  'shadow-md': '0 2px 4px rgb(0 0 0 / 0.14)',
  'shadow-lg': '0 4px 8px rgb(0 0 0 / 0.16)',
  'shadow-pop': '0 8px 16px rgb(0 0 0 / 0.18)',
};

const SHADOWS_FLAT: TemplateTokens = {
  'shadow-xs': '0 0 0 1px rgb(0 0 0 / 0.04)',
  'shadow-sm': '0 1px 0 rgb(0 0 0 / 0.06)',
  'shadow-md': '0 1px 0 rgb(0 0 0 / 0.08)',
  'shadow-lg': '0 2px 0 rgb(0 0 0 / 0.1)',
  'shadow-pop': '0 3px 0 rgb(0 0 0 / 0.12)',
};

/**
 * The ten looks, in gallery order. Phosphor is first and carries no palette, so
 * the base look stays exactly what src/design-system/tokens.css says: there is
 * one source of truth for the default and no second copy to drift.
 */
export const TEMPLATES: readonly TemplateDefinition[] = [
  {
    id: 'phosphor',
    name: 'Phosphor',
    tagline: 'Warm graphite, terminal green',
    description: 'The house look. Warm paper, near black ink and one green accent, built for long reading and dense screens.',
    category: 'base',
    tokens: {},
  },
  {
    id: 'blueprint',
    name: 'Blueprint',
    tagline: 'Cool slate, technical blue',
    description: 'Engineering drawings and spec sheets: cool paper, tight corners, hard shadows and a measured blue accent.',
    category: 'product',
    palette: buildPalette({
      paper: '#f3f7fb',
      ink: '#14202b',
      accent: '#1f5f9e',
      accentInk: '#ffffff',
      night: '#0b1218',
      starlight: '#dbe6ef',
      accentNight: '#5aa9e6',
    }),
    tokens: {
      ...RADII_SHARP,
      ...SHADOWS_CRISP,
      'font-sans': sans('IBM Plex Sans', 'Inter'),
      'leading-tight': '1.08',
      'leading-snug': '1.22',
      'tracking-tight': '-0.015em',
      'weight-semibold': '600',
    },
  },
  {
    id: 'ledger',
    name: 'Ledger',
    tagline: 'Cream paper, oxblood ink',
    description: 'Editorial and financial: cream stock, humanist type, square corners and no decorative elevation.',
    category: 'editorial',
    palette: buildPalette({
      paper: '#fbf7ee',
      ink: '#26201a',
      accent: '#8a3324',
      accentInk: '#fff8f2',
      night: '#14100c',
      starlight: '#ece3d4',
      accentNight: '#d98b6a',
    }),
    tokens: {
      ...RADII_SHARP,
      ...SHADOWS_FLAT,
      'font-sans': sans('Cabin', 'Gill Sans', 'Optima'),
      'leading-normal': '1.62',
      'leading-relaxed': '1.72',
      'tracking-normal': '0.005em',
      'tracking-wide': '0.03em',
      'weight-bold': '700',
    },
  },
  {
    id: 'atrium',
    name: 'Atrium',
    tagline: 'Sage surfaces, open air',
    description: 'Calm and plant filled: green tinted surfaces, soft corners, generous leading and gentle elevation.',
    category: 'studio',
    palette: buildPalette({
      paper: '#f5f7f1',
      ink: '#1f2a1e',
      accent: '#3f7d46',
      accentInk: '#ffffff',
      night: '#11170f',
      starlight: '#e2e9dc',
      accentNight: '#7fc98a',
    }),
    tokens: {
      ...RADII_SOFT,
      ...SHADOWS_SOFT,
      'font-sans': sans('Public Sans', 'Inter'),
      'leading-relaxed': '1.7',
      'tracking-tight': '-0.01em',
    },
  },
  {
    id: 'granite',
    name: 'Granite',
    tagline: 'Neutral grey, indigo',
    description: 'A quiet product default: cool neutral surfaces, indigo accent, moderate corners and restrained shadows.',
    category: 'product',
    palette: buildPalette({
      paper: '#f2f3f4',
      ink: '#1b1f24',
      accent: '#4a5bd6',
      accentInk: '#ffffff',
      night: '#0f1116',
      starlight: '#e3e5ea',
      accentNight: '#8f9bff',
    }),
    tokens: {
      ...RADII_BALANCED,
      ...SHADOWS_SOFT,
      'font-sans': sans('Inter', 'Inter Tight'),
      'tracking-tight': '-0.012em',
    },
  },
  {
    id: 'nocturne',
    name: 'Nocturne',
    tagline: 'Plum ink, violet light',
    description: 'Evening reading and product launches: plum tinted paper, violet accent, round corners and lifted cards.',
    category: 'campaign',
    palette: buildPalette({
      paper: '#f6f1f6',
      ink: '#241a2b',
      accent: '#7b3fa0',
      accentInk: '#ffffff',
      night: '#120e17',
      starlight: '#e9e0ef',
      accentNight: '#c08ae0',
    }),
    tokens: {
      ...RADII_ROUND,
      ...SHADOWS_SOFT,
      'font-sans': sans('Manrope', 'Inter'),
      'tracking-wide': '0.02em',
      'tracking-wider': '0.045em',
    },
  },
  {
    id: 'signal',
    name: 'Signal',
    tagline: 'Warm white, amber rule',
    description: 'Posters and call to action pages: warm white stock, amber accent, hairline corners and hard edged shadows.',
    category: 'campaign',
    palette: buildPalette({
      paper: '#fdf8ec',
      ink: '#211a10',
      accent: '#a9720a',
      accentInk: '#1a140a',
      night: '#16120b',
      starlight: '#f0e7d4',
      accentNight: '#f0be4b',
    }),
    tokens: {
      ...RADII_SHARP,
      ...SHADOWS_CRISP,
      'font-sans': sans('Archivo', 'Inter'),
      'border-width-strong': '2px',
      'tracking-wider': '0.06em',
      'weight-bold': '800',
    },
  },
  {
    id: 'coastal',
    name: 'Coastal',
    tagline: 'Sea glass, teal',
    description: 'Travel and hospitality: pale sea glass paper, teal accent, soft corners and diffused light.',
    category: 'studio',
    palette: buildPalette({
      paper: '#f2f8f7',
      ink: '#12262a',
      accent: '#147d76',
      accentInk: '#ffffff',
      night: '#0a1416',
      starlight: '#dcebea',
      accentNight: '#5fd0c6',
    }),
    tokens: {
      ...RADII_SOFT,
      ...SHADOWS_SOFT,
      'font-sans': sans('Rubik', 'Public Sans'),
      'leading-relaxed': '1.68',
    },
  },
  {
    id: 'clay',
    name: 'Clay',
    tagline: 'Terracotta, sand',
    description: 'Craft and commerce: sand paper, terracotta accent, round corners and a warm, low contrast palette.',
    category: 'editorial',
    palette: buildPalette({
      paper: '#faf4ef',
      ink: '#2a1e18',
      accent: '#b4522f',
      accentInk: '#fff7f2',
      night: '#16100d',
      starlight: '#efe1d8',
      accentNight: '#e58b64',
    }),
    tokens: {
      ...RADII_ROUND,
      ...SHADOWS_SOFT,
      'font-sans': sans('Nunito Sans', 'Cabin'),
      'leading-normal': '1.56',
      'tracking-wide': '0.015em',
    },
  },
  {
    id: 'orchid',
    name: 'Orchid',
    tagline: 'Lilac paper, magenta',
    description: 'Fashion and beauty: lilac tinted paper, magenta accent, pill corners and a soft focus type setting.',
    category: 'campaign',
    palette: buildPalette({
      paper: '#fbf4f8',
      ink: '#2a1826',
      accent: '#b02a6b',
      accentInk: '#ffffff',
      night: '#170d14',
      starlight: '#f0dfe8',
      accentNight: '#f27cb2',
    }),
    tokens: {
      ...RADII_PILL,
      ...SHADOWS_SOFT,
      'font-sans': sans('Plus Jakarta Sans', 'Manrope'),
      'tracking-tight': '-0.025em',
      'tracking-normal': '0.01em',
    },
  },
];

export const DEFAULT_TEMPLATE_ID: TemplateId = 'phosphor';

/**
 * Swatches for the base template, which deliberately carries no palette.
 *
 * These six values mirror the light and dark tier 2 block in tokens.css and
 * exist for one reason: the gallery still has to draw a card for the base look.
 * They are never injected. If tokens.css changes, change these six too; the
 * alternative, giving phosphor a full palette, would create a second copy of
 * every colour and defeat the point of having one source of truth.
 */
const BASE_SWATCH: Record<TemplateMode, TemplateSwatch> = {
  light: {
    surface: '#f7f6f2',
    raised: '#ffffff',
    text: '#1e2220',
    muted: '#565e58',
    accent: '#0f8a3c',
    accentInk: '#ffffff',
  },
  dark: {
    surface: '#0e100f',
    raised: '#171a18',
    text: '#e7ebe8',
    muted: '#a2aba5',
    accent: '#4af073',
    accentInk: '#052310',
  },
};

const TOKEN_NAME_SET: ReadonlySet<string> = new Set(TEMPLATE_TOKEN_NAMES);

/** Fail fast on a bad registry entry instead of rendering a half themed page. */
function assertRegistry(templates: readonly TemplateDefinition[]): void {
  const seen = new Set<string>();

  for (const template of templates) {
    if (seen.has(template.id)) throw new Error(`Template registry: duplicate id "${template.id}"`);
    seen.add(template.id);

    if (!template.name.trim()) throw new Error(`Template registry: "${template.id}" has no name`);
    if (!template.description.trim()) throw new Error(`Template registry: "${template.id}" has no description`);

    for (const [name, value] of Object.entries(template.tokens)) {
      if (!TOKEN_NAME_SET.has(name)) {
        throw new Error(`Template registry: "${template.id}" sets unknown token "${name}"`);
      }
      if (typeof value !== 'string' || !value.trim()) {
        throw new Error(`Template registry: "${template.id}" sets "${name}" to an empty value`);
      }
    }

    if (!template.palette) continue;
    for (const mode of ['light', 'dark'] as const) {
      const colors = template.palette[mode];
      for (const key of Object.keys(COLOR_TOKEN_MAP) as (keyof TemplateColors)[]) {
        if (!colors[key] || !colors[key].trim()) {
          throw new Error(`Template registry: "${template.id}" is missing ${mode} colour "${key}"`);
        }
      }
    }
  }

  for (const id of TEMPLATE_IDS) {
    if (!seen.has(id)) throw new Error(`Template registry: "${id}" is listed in TEMPLATE_IDS but not defined`);
  }
  if (seen.size !== TEMPLATE_IDS.length) {
    throw new Error('Template registry: TEMPLATES and TEMPLATE_IDS disagree');
  }
}

assertRegistry(TEMPLATES);

/** True for a string that names a registered template. Narrows the type. */
export function isTemplateId(value: unknown): value is TemplateId {
  return typeof value === 'string' && TEMPLATES.some((template) => template.id === value);
}

/** Look a template up, or undefined. Never throws on user supplied input. */
export function templateById(id: string): TemplateDefinition | undefined {
  return TEMPLATES.find((template) => template.id === id);
}

/** The default template. Always defined, because the registry asserts its own ids. */
export function defaultTemplate(): TemplateDefinition {
  return templateById(DEFAULT_TEMPLATE_ID) as TemplateDefinition;
}

/**
 * Resolve one template in one mode to `--ds-*` variable names and values.
 *
 * Pure and DOM free, so it can be tested in Node and reused by any renderer.
 * A template without a palette contributes only its mode independent tokens,
 * which is how the base look inherits tokens.css instead of restating it.
 */
export function themeVariables(id: string, mode: TemplateMode): Record<string, string> {
  const template = templateById(id) ?? defaultTemplate();
  const variables: Record<string, string> = {};

  if (template.palette) {
    const colors = template.palette[mode];
    for (const key of Object.keys(COLOR_TOKEN_MAP) as (keyof TemplateColors)[]) {
      variables[`--ds-${COLOR_TOKEN_MAP[key]}`] = colors[key];
    }
  }

  for (const [name, value] of Object.entries(template.tokens)) {
    if (typeof value === 'string' && value.trim()) variables[`--ds-${name}`] = value;
  }

  return variables;
}

/** The six colours a gallery card draws with. Falls back to the base swatch. */
export function templateSwatch(id: string, mode: TemplateMode): TemplateSwatch {
  const template = templateById(id);
  const palette = template?.palette?.[mode];
  if (!palette) return BASE_SWATCH[mode];
  return {
    surface: palette.surface,
    raised: palette.surfaceRaised,
    text: palette.text,
    muted: palette.textMuted,
    accent: palette.accent,
    accentInk: palette.accentInk,
  };
}

/** The CSS variable name for a template token, e.g. `radius-md` -> `--ds-radius-md`. */
export function templateVariableName(name: TemplateTokenName): string {
  return `--ds-${name}`;
}
