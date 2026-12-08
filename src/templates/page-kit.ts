/**
 * Page kit: the composition layer above atoms.
 *
 * Atoms (src/atoms/) are single elements. A page is what happens when you put
 * them in order: a nav, a hero, three feature cards, a footer. This module is
 * the small vocabulary that makes those pages short enough to read and still
 * produce real HTML.
 *
 * Rules it keeps, so a template page behaves like the rest of the design system:
 *
 *   - No literal colours, sizes or radii. Every value goes through
 *     `token`/`space`/`radius`/`text` from src/atoms/tokens, so choosing a
 *     template restyles the page in place.
 *   - No script, no event handlers. The output is inert markup, safe to drop on
 *     a canvas and safe to render with `innerHTML`.
 *   - Responsive without media queries. Inline styles cannot carry `@media`, so
 *     columns are `auto-fit` grids and `flex: 1 1 <basis>` rows, which wrap on
 *     their own when the container narrows.
 *
 * Everything returns an HTML string. Tags are chosen for meaning (h1 before
 * size, nav for nav, table for a table) so a page still makes sense to a screen
 * reader.
 */

import { radius, space, styleAttr, text, token } from '../atoms/tokens';
import type { PageKind, TemplatePage, TemplatePageSection } from './page-types';

const sans = token('font-sans');

/** Surface treatments a band or a card can wear. */
export type Tone = 'surface' | 'raised' | 'muted' | 'sunken' | 'inverse' | 'accent';

const TONES: Record<Tone, Record<string, string>> = {
  surface: { background: token('surface'), color: token('text') },
  raised: { background: token('surface-raised'), color: token('text') },
  muted: { background: token('surface-muted'), color: token('text') },
  sunken: { background: token('surface-sunken'), color: token('text') },
  inverse: { background: token('surface-inverse'), color: token('text-inverse') },
  accent: { background: token('accent'), color: token('accent-ink') },
};

const BAND_PAD = {
  none: '0',
  sm: `${space(8)} 0`,
  md: `${space(12)} 0`,
  lg: `${space(20)} 0`,
} as const;

const CONTAINER = {
  narrow: 'container-narrow',
  base: 'container-base',
  wide: 'container-wide',
} as const;

export type Width = keyof typeof CONTAINER;
export type BandPad = keyof typeof BAND_PAD;

/* ------------------------------------------------------------------ *
 * Primitives
 * ------------------------------------------------------------------ */

/** One element with a declaration map. The only tag writer in the kit. */
export function el(
  tag: string,
  decls: Record<string, string>,
  inner = '',
  attrs: Record<string, string> = {},
): string {
  const extra = Object.entries(attrs)
    .map(([name, value]) => ` ${name}="${value}"`)
    .join('');
  return `<${tag}${extra}${styleAttr(decls)}>${inner}</${tag}>`;
}

/** Centred content column. */
export function shell(inner: string, width: Width = 'wide'): string {
  return el(
    'div',
    {
      'box-sizing': 'border-box',
      width: '100%',
      'max-width': token(CONTAINER[width]),
      margin: '0 auto',
      'padding-left': space(6),
      'padding-right': space(6),
    },
    inner,
  );
}

export interface BandOptions {
  tone?: Tone;
  pad?: BandPad;
  /** Hairline rules, drawn with the border tokens so they follow the template. */
  rule?: 'none' | 'top' | 'bottom' | 'both';
  /** Skip the inner column and pass the content through untouched. */
  bare?: boolean;
  width?: Width;
}

/** A full bleed horizontal band. */
export function band(inner: string, options: BandOptions = {}): string {
  const { tone = 'surface', pad = 'md', rule = 'none', bare = false, width = 'wide' } = options;
  const decls: Record<string, string> = {
    'box-sizing': 'border-box',
    padding: BAND_PAD[pad],
    ...TONES[tone],
  };
  if (rule === 'top' || rule === 'both') {
    decls['border-top'] = `${token('border-width')} solid ${token('border')}`;
  }
  if (rule === 'bottom' || rule === 'both') {
    decls['border-bottom'] = `${token('border-width')} solid ${token('border')}`;
  }
  return el('div', decls, bare ? inner : shell(inner, width));
}

/** Vertical rhythm. `gap` is a space step, not a pixel value. */
export function stack(gap: number, inner: string, extra: Record<string, string> = {}): string {
  return el('div', { display: 'grid', gap: space(gap), ...extra }, inner);
}

/** A wrapping row for buttons, tags and small items. */
export function cluster(
  gap: number,
  inner: string,
  extra: Record<string, string> = {},
): string {
  return el(
    'div',
    { display: 'flex', 'flex-wrap': 'wrap', 'align-items': 'center', gap: space(gap), ...extra },
    inner,
  );
}

/**
 * Two columns that collapse to one when the container is narrow.
 *
 * Uses flex basis rather than grid fractions, because an inline style cannot
 * carry a media query and a fixed two column grid would overflow on a phone.
 */
export function split(
  start: string,
  end: string,
  options: { gap?: number; startBasis?: number; endBasis?: number; align?: string } = {},
): string {
  const { gap = 8, startBasis = 340, endBasis = 260, align = 'center' } = options;
  return el(
    'div',
    { display: 'flex', 'flex-wrap': 'wrap', gap: space(gap), 'align-items': align },
    el('div', { flex: `1 1 ${startBasis}px`, 'min-width': '0' }, start) +
      el('div', { flex: `1 1 ${endBasis}px`, 'min-width': '0' }, end),
  );
}

/** Even columns that reflow on their own. */
export function grid(
  minColumn: number,
  gap: number,
  cells: string[],
  extra: Record<string, string> = {},
): string {
  return el(
    'div',
    {
      display: 'grid',
      'grid-template-columns': `repeat(auto-fit, minmax(${minColumn}px, 1fr))`,
      gap: space(gap),
      'align-items': 'stretch',
      ...extra,
    },
    cells.join(''),
  );
}

/** A hairline. */
export function rule(marginBlock = 0): string {
  return el('hr', {
    margin: `${space(marginBlock)} 0`,
    border: '0',
    'border-top': `${token('border-width')} solid ${token('border')}`,
  });
}

/* ------------------------------------------------------------------ *
 * Type
 * ------------------------------------------------------------------ */

/** Small tracked out label above a title. */
export function eyebrow(label: string, tone: 'accent' | 'muted' = 'accent'): string {
  return el(
    'p',
    {
      margin: '0',
      'font-family': sans,
      'font-size': text('2xs'),
      'font-weight': token('weight-semibold'),
      'letter-spacing': token('tracking-wider'),
      'text-transform': 'uppercase',
      color: tone === 'accent' ? token('accent') : token('text-faint'),
    },
    label,
  );
}

/** The page title. One per page. */
export function display(label: string, options: { size?: '4xl' | '5xl' } = {}): string {
  return el(
    'h1',
    {
      margin: '0',
      'font-family': sans,
      'font-size': text(options.size ?? '5xl'),
      'font-weight': token('weight-bold'),
      'line-height': token('leading-tight'),
      'letter-spacing': token('tracking-tight'),
      color: token('text'),
      'max-width': token('measure-narrow'),
    },
    label,
  );
}

/** A section title. */
export function headline(label: string, size: '2xl' | '3xl' = '3xl'): string {
  return el(
    'h2',
    {
      margin: '0',
      'font-family': sans,
      'font-size': text(size),
      'font-weight': token('weight-semibold'),
      'line-height': token('leading-snug'),
      'letter-spacing': token('tracking-snug'),
      color: token('text'),
      'max-width': token('measure-narrow'),
    },
    label,
  );
}

/** A card or column title. */
export function subhead(label: string, size: 'md' | 'lg' | 'xl' = 'lg'): string {
  return el(
    'h3',
    {
      margin: '0',
      'font-family': sans,
      'font-size': text(size),
      'font-weight': token('weight-semibold'),
      'line-height': token('leading-snug'),
      'letter-spacing': token('tracking-snug'),
      color: token('text'),
    },
    label,
  );
}

/** The paragraph directly under a title. */
export function lead(label: string, tone: 'muted' | 'inverse' = 'muted'): string {
  return el(
    'p',
    {
      margin: '0',
      'font-family': sans,
      'font-size': text('lg'),
      'line-height': token('leading-relaxed'),
      color: tone === 'inverse' ? token('text-inverse') : token('text-muted'),
      'max-width': token('measure'),
    },
    label,
  );
}

/** Body copy. */
export function body(label: string, tone: 'text' | 'muted' = 'text'): string {
  return el(
    'p',
    {
      margin: '0',
      'font-family': sans,
      'font-size': text('md'),
      'line-height': token('leading-relaxed'),
      color: tone === 'muted' ? token('text-muted') : token('text'),
      'max-width': token('measure'),
    },
    label,
  );
}

/** A caption, date or count. */
export function meta(label: string): string {
  return el(
    'p',
    {
      margin: '0',
      'font-family': sans,
      'font-size': text('sm'),
      'line-height': token('leading-normal'),
      color: token('text-faint'),
    },
    label,
  );
}

/* ------------------------------------------------------------------ *
 * Controls
 * ------------------------------------------------------------------ */

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'quiet';

const BUTTON_VARIANTS: Record<ButtonVariant, Record<string, string>> = {
  primary: {
    background: token('accent'),
    color: token('accent-ink'),
    border: `${token('border-width')} solid ${token('accent')}`,
  },
  secondary: {
    background: token('surface-raised'),
    color: token('text'),
    border: `${token('border-width-strong')} solid ${token('border-strong')}`,
  },
  ghost: {
    background: 'transparent',
    color: token('text'),
    border: `${token('border-width')} solid ${token('border-strong')}`,
  },
  quiet: {
    background: 'transparent',
    color: token('accent'),
    border: `${token('border-width')} solid transparent`,
  },
};

const BUTTON_SIZE = {
  sm: `${space(2)} ${space(3)}`,
  md: `${space(3)} ${space(5)}`,
  lg: `${space(4)} ${space(6)}`,
} as const;

/** A link rendered as a button. `href` defaults to `#` so it is inert. */
export function cta(options: {
  label: string;
  variant?: ButtonVariant;
  size?: keyof typeof BUTTON_SIZE;
  href?: string;
  full?: boolean;
}): string {
  const { label, variant = 'primary', size = 'md', href = '#', full = false } = options;
  return el(
    'a',
    {
      'box-sizing': 'border-box',
      display: 'inline-flex',
      'align-items': 'center',
      'justify-content': 'center',
      gap: space(2),
      padding: BUTTON_SIZE[size],
      'border-radius': radius('md'),
      'font-family': sans,
      'font-size': text(size === 'lg' ? 'md' : 'sm'),
      'font-weight': token('weight-semibold'),
      'line-height': token('leading-none'),
      'text-decoration': 'none',
      'white-space': 'nowrap',
      width: full ? '100%' : 'auto',
      cursor: 'pointer',
      transition: `background ${token('duration-fast')} ${token('ease-standard')}, border-color ${token('duration-fast')} ${token('ease-standard')}`,
      ...BUTTON_VARIANTS[variant],
    },
    label,
    { href },
  );
}

/** A small status or category tag. */
export function chip(label: string, tone: 'accent' | 'neutral' = 'accent'): string {
  const decls =
    tone === 'accent'
      ? { background: token('accent-soft'), color: token('accent') }
      : { background: token('surface-muted'), color: token('text-muted') };
  return el(
    'span',
    {
      display: 'inline-flex',
      'align-items': 'center',
      gap: space(1),
      padding: `${space(1)} ${space(3)}`,
      'border-radius': radius('full'),
      'font-family': sans,
      'font-size': text('2xs'),
      'font-weight': token('weight-semibold'),
      'letter-spacing': token('tracking-wide'),
      'text-transform': 'uppercase',
      'white-space': 'nowrap',
      ...decls,
    },
    label,
  );
}

/* ------------------------------------------------------------------ *
 * Icons: a small Lucide subset, inlined so a page needs no network.
 * ------------------------------------------------------------------ */

const ICON_PATHS: Record<string, string> = {
  'arrow-right': '<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>',
  'arrow-up-right': '<path d="M7 17 17 7"/><path d="M8 7h9v9"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  sparkles:
    '<path d="M12 3l1.9 4.6L18.5 9.5 13.9 11.4 12 16l-1.9-4.6L5.5 9.5l4.6-1.9z"/><path d="M18 16l.9 2.1 2.1.9-2.1.9L18 22l-.9-2.1-2.1-.9 2.1-.9z"/>',
  layers:
    '<path d="m12 3 9 5-9 5-9-5z"/><path d="m3 13 9 5 9-5"/><path d="m3 17 9 5 9-5"/>',
  shield: '<path d="M12 3l8 3v6c0 5-3.5 8.2-8 9-4.5-.8-8-4-8-9V6z"/><path d="m9 12 2 2 4-4"/>',
  zap: '<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3c2.5 3 2.5 15 0 18-2.5-3-2.5-15 0-18z"/>',
  chart: '<path d="M4 20V10"/><path d="M10 20V4"/><path d="M16 20v-7"/><path d="M22 20H2"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  users:
    '<path d="M16 20v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2"/><circle cx="9.5" cy="7" r="3.5"/><path d="M17 4.5a3.5 3.5 0 0 1 0 6.8"/><path d="M21 20v-2a4 4 0 0 0-3-3.8"/>',
  box: '<path d="M12 3 3 7.5v9L12 21l9-4.5v-9z"/><path d="m3 7.5 9 4.5 9-4.5"/><path d="M12 12v9"/>',
  code: '<path d="m9 17-5-5 5-5"/><path d="m15 7 5 5-5 5"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
  star: '<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>',
  play: '<circle cx="12" cy="12" r="9"/><path d="m10 8.5 6 3.5-6 3.5z"/>',
  book: '<path d="M4 5a2 2 0 0 1 2-2h13v18H6a2 2 0 0 1-2-2z"/><path d="M8 3v18"/>',
};

/** A 1em icon that inherits the current colour. Decorative, so hidden. */
export function icon(name: keyof typeof ICON_PATHS | string, size = 20): string {
  const paths = ICON_PATHS[name] ?? ICON_PATHS.check;
  return el(
    'svg',
    {},
    paths,
    {
      viewBox: '0 0 24 24',
      width: String(size),
      height: String(size),
      fill: 'none',
      stroke: 'currentColor',
      'stroke-width': '1.6',
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
      'aria-hidden': 'true',
      focusable: 'false',
    },
  );
}

/* ------------------------------------------------------------------ *
 * Cards and composites
 * ------------------------------------------------------------------ */

export interface CardOptions {
  tone?: Tone;
  pad?: number;
  radius?: 'sm' | 'md' | 'lg' | 'xl';
  shadow?: 'none' | 'xs' | 'sm' | 'md' | 'lg' | 'pop';
  border?: boolean;
  /** Draw the border in the accent, for the recommended option. */
  featured?: boolean;
  extra?: Record<string, string>;
}

/** The surface every card-like block sits on. */
export function card(inner: string, options: CardOptions = {}): string {
  const {
    tone = 'raised',
    pad = 6,
    radius: r = 'lg',
    shadow = 'sm',
    border = true,
    featured = false,
    extra = {},
  } = options;
  const decls: Record<string, string> = {
    'box-sizing': 'border-box',
    display: 'flex',
    'flex-direction': 'column',
    gap: space(3),
    padding: space(pad),
    'border-radius': radius(r),
    ...TONES[tone],
    ...extra,
  };
  if (border) {
    decls.border = `${token(featured ? 'border-width-strong' : 'border-width')} solid ${
      featured ? token('accent') : token('border')
    }`;
  }
  if (shadow !== 'none') decls['box-shadow'] = token(`shadow-${shadow}`);
  return el('div', decls, inner);
}

/** A numbered or icon led feature block. */
export function featureCard(options: {
  title: string;
  copy: string;
  glyph?: string;
  tone?: Tone;
}): string {
  const { title, copy, glyph = 'sparkles', tone = 'raised' } = options;
  return card(
    el(
      'div',
      {
        display: 'flex',
        'align-items': 'center',
        'justify-content': 'center',
        width: space(10),
        height: space(10),
        'border-radius': radius('md'),
        background: token('accent-soft'),
        color: token('accent'),
      },
      icon(glyph, 20),
    ) + stack(2, subhead(title) + body(copy, 'muted')),
    { tone, pad: 6 },
  );
}

/** A single number with a caption, for dashboards and stat rows. */
export function statTile(options: {
  label: string;
  value: string;
  note?: string;
  tone?: Tone;
}): string {
  const { label, value, note, tone = 'raised' } = options;
  const valueBlock = el(
    'p',
    {
      margin: '0',
      'font-family': sans,
      'font-size': text('2xl'),
      'font-weight': token('weight-bold'),
      'letter-spacing': token('tracking-tight'),
      color: token('text'),
      'font-variant-numeric': 'tabular-nums',
    },
    value,
  );
  return card(
    eyebrow(label, 'muted') +
      valueBlock +
      (note ? meta(note) : ''),
    { tone, pad: 5 },
  );
}

/** A labelled progress bar. `percent` is clamped to 0..100. */
export function meter(label: string, percent: number): string {
  const width = Math.min(100, Math.max(0, Math.round(percent)));
  return el(
    'div',
    { display: 'grid', gap: space(2) },
    el(
      'div',
      { display: 'flex', 'justify-content': 'space-between', 'align-items': 'baseline', gap: space(3) },
      el(
        'span',
        { 'font-family': sans, 'font-size': text('sm'), color: token('text-muted') },
        label,
      ) +
        el(
          'span',
          {
            'font-family': sans,
            'font-size': text('sm'),
            'font-weight': token('weight-semibold'),
            color: token('text'),
            'font-variant-numeric': 'tabular-nums',
          },
          `${width}%`,
        ),
    ) +
      el(
        'div',
        {
          height: space(2),
          'border-radius': radius('full'),
          background: token('surface-sunken'),
          overflow: 'hidden',
        },
        el('div', {
          width: `${width}%`,
          height: '100%',
          'border-radius': radius('full'),
          background: token('accent'),
        }),
      ),
  );
}

/** A pricing column. `featured` is the recommended one. */
export function priceCard(options: {
  name: string;
  price: string;
  cadence: string;
  blurb: string;
  features: string[];
  action: string;
  featured?: boolean;
  badge?: string;
}): string {
  const { name, price, cadence, blurb, features, action, featured = false, badge } = options;
  const priceRow = el(
    'div',
    { display: 'flex', 'align-items': 'baseline', gap: space(2) },
    el(
      'span',
      {
        'font-family': sans,
        'font-size': text('4xl'),
        'font-weight': token('weight-bold'),
        'letter-spacing': token('tracking-tight'),
        color: token('text'),
        'font-variant-numeric': 'tabular-nums',
      },
      price,
    ) +
      el('span', { 'font-family': sans, 'font-size': text('sm'), color: token('text-faint') }, cadence),
  );
  const list = el(
    'ul',
    {
      margin: '0',
      padding: '0',
      list: 'none',
      display: 'grid',
      gap: space(2),
      'font-family': sans,
      'font-size': text('sm'),
      color: token('text-muted'),
      'line-height': token('leading-normal'),
    },
    features
      .map((feature) =>
        el(
          'li',
          { display: 'flex', 'align-items': 'flex-start', gap: space(2) },
          el('span', { color: token('accent'), 'flex-shrink': '0', 'line-height': '0' }, icon('check', 16)) +
            el('span', {}, feature),
        ),
      )
      .join(''),
  );
  return card(
    (badge ? cluster(2, chip(badge)) : '') +
      stack(2, subhead(name) + meta(blurb)) +
      priceRow +
      rule(1) +
      list +
      el('div', { 'margin-top': 'auto', display: 'grid' }, cta({
        label: action,
        variant: featured ? 'primary' : 'secondary',
        full: true,
      })),
    { featured, pad: 6, tone: featured ? 'raised' : 'raised' },
  );
}

/** A blog entry. */
export function postCard(options: {
  kicker: string;
  title: string;
  excerpt: string;
  byline: string;
  tone?: Tone;
}): string {
  const { kicker, title, excerpt, byline, tone = 'raised' } = options;
  return card(
    eyebrow(kicker) + subhead(title, 'xl') + body(excerpt, 'muted') + meta(byline),
    { tone, pad: 6 },
  );
}

/**
 * A portfolio piece: a tinted plate standing in for the work, then the caption.
 * The plate uses surface tokens, so it reads as the template's paper rather than
 * a grey placeholder.
 */
export function workCard(options: {
  title: string;
  discipline: string;
  blurb: string;
  glyph?: string;
  tone?: Tone;
}): string {
  const { title, discipline, blurb, glyph = 'box', tone = 'raised' } = options;
  return card(
    el(
      'div',
      {
        display: 'flex',
        'align-items': 'center',
        'justify-content': 'center',
        'aspect-ratio': '4 / 3',
        'border-radius': radius('md'),
        background: token('surface-muted'),
        color: token('text-faint'),
      },
      icon(glyph, 40),
    ) +
      cluster(2, chip(discipline, 'neutral')) +
      stack(2, subhead(title, 'lg') + body(blurb, 'muted')),
    { tone, pad: 4 },
  );
}

/** A framed panel with a header, for dashboards. */
export function panel(options: {
  title: string;
  action?: string;
  inner: string;
  tone?: Tone;
}): string {
  const { title, action, inner, tone = 'raised' } = options;
  const header = el(
    'div',
    {
      display: 'flex',
      'flex-wrap': 'wrap',
      gap: space(3),
      'align-items': 'center',
      'justify-content': 'space-between',
      'padding-bottom': space(3),
      'border-bottom': `${token('border-width')} solid ${token('border')}`,
    },
    subhead(title, 'md') + (action ? cta({ label: action, variant: 'quiet', size: 'sm' }) : ''),
  );
  return card(header + inner, { tone, pad: 5, radius: 'md' });
}

/** A tabular report. Rows are plain strings; the first column carries weight. */
export function table(headers: string[], rows: string[][]): string {
  const head = el(
    'thead',
    {},
    el(
      'tr',
      {},
      headers
        .map((header) =>
          el(
            'th',
            {
              'text-align': 'left',
              'font-family': sans,
              'font-size': text('2xs'),
              'font-weight': token('weight-semibold'),
              'letter-spacing': token('tracking-wider'),
              'text-transform': 'uppercase',
              color: token('text-faint'),
              padding: `${space(2)} ${space(3)}`,
              'border-bottom': `${token('border-width')} solid ${token('border')}`,
            },
            header,
          ),
        )
        .join(''),
    ),
  );
  const bodyRows = el(
    'tbody',
    {},
    rows
      .map((row) =>
        el(
          'tr',
          {},
          row
            .map((cell, index) =>
              el(
                'td',
                {
                  'font-family': sans,
                  'font-size': text('sm'),
                  padding: `${space(3)} ${space(3)}`,
                  color: index === 0 ? token('text') : token('text-muted'),
                  'font-weight': index === 0 ? token('weight-medium') : token('weight-regular'),
                  'font-variant-numeric': 'tabular-nums',
                  'border-bottom': `${token('border-width')} solid ${token('border')}`,
                },
                cell,
              ),
            )
            .join(''),
        ),
      )
      .join(''),
  );
  return el(
    'table',
    { width: '100%', 'border-collapse': 'collapse', 'text-align': 'left' },
    head + bodyRows,
  );
}

/** A pull quote with the accent rule doing the emphasis. */
export function quote(options: { text: string; name: string; role: string }): string {
  const { text: copy, name, role } = options;
  return el(
    'blockquote',
    {
      margin: '0',
      display: 'grid',
      gap: space(3),
      padding: `0 0 0 ${space(5)}`,
      'border-left': `${token('border-width-strong')} solid ${token('accent')}`,
    },
    el(
      'p',
      {
        margin: '0',
        'font-family': sans,
        'font-size': text('xl'),
        'line-height': token('leading-snug'),
        'letter-spacing': token('tracking-snug'),
        color: token('text'),
        'max-width': token('measure'),
      },
      copy,
    ) +
      el(
        'footer',
        { 'font-family': sans, 'font-size': text('sm'), color: token('text-muted') },
        el('strong', { 'font-weight': token('weight-semibold'), color: token('text') }, name) +
          ` · ${role}`,
      ),
  );
}

/**
 * A read only code sample.
 *
 * Mono here is a functional choice, not a look, which is why `--ds-font-mono` is
 * a fixed token and not one of the templatable ones. The name is written as a
 * literal because src/atoms/tokens.ts keeps `TokenName` to the templatable
 * surface, and a code block is not part of a template's identity.
 */
export function codeBlock(lines: string[]): string {
  return el(
    'pre',
    {
      margin: '0',
      padding: space(4),
      'border-radius': radius('md'),
      background: token('surface-sunken'),
      color: token('text-muted'),
      border: `${token('border-width')} solid ${token('border')}`,
      'font-family': 'var(--ds-font-mono)',
      'font-size': text('sm'),
      'line-height': token('leading-normal'),
      overflow: 'auto',
      'white-space': 'pre',
    },
    lines.join('\n'),
  );
}

/** Wordmark strip standing in for customer logos. */
export function logoRow(names: string[]): string {
  return cluster(
    8,
    names
      .map((name) =>
        el(
          'span',
          {
            'font-family': sans,
            'font-size': text('md'),
            'font-weight': token('weight-semibold'),
            'letter-spacing': token('tracking-wide'),
            color: token('text-faint'),
          },
          name,
        ),
      )
      .join(''),
    { 'justify-content': 'space-between', 'align-items': 'center' },
  );
}

/** The site header. */
export function nav(options: {
  brand: string;
  links: string[];
  action?: string;
  tone?: Tone;
}): string {
  const { brand, links, action, tone = 'surface' } = options;
  const inner = el(
    'div',
    {
      display: 'flex',
      'flex-wrap': 'wrap',
      gap: space(4),
      'align-items': 'center',
      'justify-content': 'space-between',
    },
    el(
      'span',
      {
        display: 'inline-flex',
        'align-items': 'center',
        gap: space(2),
        'font-family': sans,
        'font-size': text('md'),
        'font-weight': token('weight-bold'),
        'letter-spacing': token('tracking-tight'),
        color: token('text'),
      },
      el('span', { color: token('accent'), 'line-height': '0' }, icon('layers', 18)) + brand,
    ) +
      el(
        'nav',
        {},
        el(
          'ul',
          {
            display: 'flex',
            'flex-wrap': 'wrap',
            'align-items': 'center',
            gap: space(5),
            margin: '0',
            padding: '0',
            list: 'none',
            'font-family': sans,
            'font-size': text('sm'),
          },
          links
            .map((link) =>
              el(
                'li',
                {},
                el(
                  'a',
                  {
                    color: token('text-muted'),
                    'text-decoration': 'none',
                    'font-weight': token('weight-medium'),
                  },
                  link,
                  { href: '#' },
                ),
              ),
            )
            .join(''),
        ),
      ) +
      (action ? cta({ label: action, variant: 'primary', size: 'sm' }) : ''),
  );
  return el(
    'header',
    {
      'box-sizing': 'border-box',
      padding: `${space(4)} ${space(6)}`,
      ...TONES[tone],
      'border-bottom': `${token('border-width')} solid ${token('border')}`,
    },
    el('div', { 'max-width': token(CONTAINER.wide), margin: '0 auto' }, inner),
  );
}

/** The site footer. */
export function footer(options: {
  brand: string;
  note: string;
  columns?: { title: string; links: string[] }[];
  tone?: Tone;
}): string {
  const { brand, note, columns = [], tone = 'muted' } = options;
  const columnMarkup = columns
    .map((column) =>
      stack(
        2,
        eyebrow(column.title, 'muted') +
          el(
            'ul',
            {
              margin: '0',
              padding: '0',
              list: 'none',
              display: 'grid',
              gap: space(2),
              'font-family': sans,
              'font-size': text('sm'),
            },
            column.links
              .map((link) =>
                el(
                  'li',
                  {},
                  el('a', { color: token('text-muted'), 'text-decoration': 'none' }, link, { href: '#' }),
                ),
              )
              .join(''),
          ),
      ),
    )
    .join('');

  return el(
    'footer',
    {
      'box-sizing': 'border-box',
      padding: `${space(12)} ${space(6)} ${space(8)}`,
      ...TONES[tone],
      'border-top': `${token('border-width')} solid ${token('border')}`,
      'font-family': sans,
    },
    el(
      'div',
      { 'max-width': token(CONTAINER.wide), margin: '0 auto', display: 'grid', gap: space(8) },
      el(
        'div',
        {
          display: 'flex',
          'flex-wrap': 'wrap',
          gap: space(8),
          'justify-content': 'space-between',
          'align-items': 'flex-start',
        },
        stack(
          2,
          el(
            'span',
            {
              'font-size': text('md'),
              'font-weight': token('weight-bold'),
              'letter-spacing': token('tracking-tight'),
              color: token('text'),
            },
            brand,
          ) + meta(note),
          { 'max-width': '34ch' },
        ) + columnMarkup,
      ) +
        el(
          'p',
          {
            margin: '0',
            'font-size': text('2xs'),
            color: token('text-faint'),
            'letter-spacing': token('tracking-wide'),
          },
          `© ${new Date().getFullYear()} ${brand}. Built with design tokens.`,
        ),
    ),
  );
}

/** A heading block with an optional action, used to open a section. */
export function sectionHead(options: {
  kicker?: string;
  title: string;
  copy?: string;
  action?: string;
  align?: 'start' | 'center';
}): string {
  const { kicker, title, copy, action, align = 'start' } = options;
  const block = stack(
    2,
    (kicker ? eyebrow(kicker) : '') + headline(title) + (copy ? lead(copy) : ''),
    align === 'center' ? { 'justify-items': 'center', 'text-align': 'center' } : {},
  );
  if (!action) return block;
  return el(
    'div',
    {
      display: 'flex',
      'flex-wrap': 'wrap',
      gap: space(4),
      'align-items': 'flex-end',
      'justify-content': 'space-between',
    },
    block + el('div', {}, cta({ label: action, variant: 'secondary' })),
  );
}

/** The hero, in three shapes so templates do not open identically. */
export function hero(options: {
  kicker?: string;
  title: string;
  copy: string;
  primary: string;
  secondary?: string;
  aside?: string;
  note?: string;
  align?: 'start' | 'center';
  layout?: 'split' | 'centered' | 'stacked';
}): string {
  const { kicker, title, copy, primary, secondary, aside, note, align = 'start', layout = 'split' } = options;

  const copyBlock = stack(
    4,
    (kicker ? eyebrow(kicker) : '') +
      display(title) +
      lead(copy) +
      cluster(
        3,
        cta({ label: primary, variant: 'primary', size: 'lg' }) +
          (secondary ? cta({ label: secondary, variant: 'secondary', size: 'lg' }) : ''),
        { 'margin-top': space(2) },
      ) +
      (note ? meta(note) : ''),
    align === 'center' ? { justify_items: 'center', 'text-align': 'center' } : {},
  );

  if (layout === 'centered') {
    return el(
      'div',
      { display: 'grid', gap: space(6), 'justify-items': 'center' },
      el('div', { 'max-width': token('measure') }, copyBlock) + (aside ?? ''),
    );
  }
  if (layout === 'stacked') {
    return stack(8, copyBlock + (aside ?? ''));
  }
  return split(copyBlock, aside ?? '', { gap: 10, startBasis: 380, endBasis: 300, align: 'center' });
}

/** A closing call to action band. */
export function ctaBand(options: {
  title: string;
  copy: string;
  primary: string;
  secondary?: string;
  tone?: Tone;
}): string {
  const { title, copy, primary, secondary, tone = 'inverse' } = options;
  return el(
    'div',
    {
      display: 'flex',
      'flex-wrap': 'wrap',
      gap: space(6),
      'align-items': 'center',
      'justify-content': 'space-between',
    },
    stack(
      2,
      el(
        'h2',
        {
          margin: '0',
          'font-family': sans,
          'font-size': text('3xl'),
          'font-weight': token('weight-bold'),
          'line-height': token('leading-tight'),
          'letter-spacing': token('tracking-tight'),
          color: tone === 'inverse' ? token('text-inverse') : token('text'),
        },
        title,
      ) +
        el(
          'p',
          {
            margin: '0',
            'font-family': sans,
            'font-size': text('md'),
            'line-height': token('leading-relaxed'),
            color: tone === 'inverse' ? token('text-inverse') : token('text-muted'),
            'max-width': token('measure-narrow'),
          },
          copy,
        ),
      { 'max-width': token('measure') },
    ) +
      cluster(
        3,
        cta({ label: primary, variant: 'primary', size: 'lg' }) +
          (secondary ? cta({ label: secondary, variant: 'ghost', size: 'lg' }) : ''),
      ),
  );
}

/* ------------------------------------------------------------------ *
 * Pages
 * ------------------------------------------------------------------ */

/** Wrap the section markup in the page root every template page shares. */
export function pageRoot(inner: string): string {
  return el(
    'div',
    {
      'box-sizing': 'border-box',
      background: token('surface'),
      color: token('text'),
      'font-family': sans,
      'font-size': text('base'),
      'line-height': token('leading-normal'),
      'min-height': '100%',
    },
    inner,
  );
}

/**
 * Turn sections into a page: ids namespaced by template and kind, markup
 * composed from the sections in order.
 */
export function definePage(spec: {
  templateId: TemplatePage['templateId'];
  kind: PageKind;
  name: string;
  summary: string;
  sections: TemplatePageSection[];
}): TemplatePage {
  return {
    id: `${spec.templateId}/${spec.kind}`,
    templateId: spec.templateId,
    kind: spec.kind,
    name: spec.name,
    summary: spec.summary,
    sections: spec.sections,
    markup: pageRoot(spec.sections.map((section) => section.markup).join('')),
  };
}

/** A labelled section literal, so a page reads as a list of bands. */
export function section(id: string, label: string, markup: string): TemplatePageSection {
  return { id, label, markup };
}
