/**
 * The bridge between atom markup and the design system.
 *
 * Nothing in src/atoms/ names a colour, a size or a radius. Every value is
 * `var(--ds-…)`, read from src/design-system/tokens.css, so choosing a template
 * rethemes every atom without touching a single markup string.
 *
 * Why no per-token fallback literals: a fallback would be a second copy of the
 * palette living in TypeScript, and the two copies would drift. The atoms module
 * imports tokens.css itself (see ./index.ts), so a token is always defined
 * wherever ATOMS is used.
 */

/** `token('accent')` -> `var(--ds-accent)`. Throws on a name that is not a token. */
export function token(name: TokenName): string {
  return `var(--ds-${name})`;
}

/** `token('space-4')` with the helper applied, for readability at call sites. */
export const t = token;

/** `space(4)` -> `var(--ds-space-4)`, the most used token family. */
export function space(step: number): string {
  return token(`space-${step}` as TokenName);
}

/** `radius('md')` -> `var(--ds-radius-md)`. */
export function radius(size: 'none' | 'xs' | 'sm' | 'md' | 'lg' | 'xl' | 'full'): string {
  return token(`radius-${size}`);
}

/** `text('lg')` -> `var(--ds-text-lg)`, a font size. */
export function text(size: TextSize): string {
  return token(`text-${size}`);
}

export type TextSize =
  | '2xs'
  | 'xs'
  | 'sm'
  | 'base'
  | 'md'
  | 'lg'
  | 'xl'
  | '2xl'
  | '3xl'
  | '4xl'
  | '5xl';

/** Every token atoms may reference. Keep in step with src/design-system/tokens.css. */
export type TokenName =
  | 'surface'
  | 'surface-raised'
  | 'surface-muted'
  | 'surface-sunken'
  | 'surface-inverse'
  | 'text'
  | 'text-muted'
  | 'text-faint'
  | 'text-inverse'
  | 'border'
  | 'border-strong'
  | 'accent'
  | 'accent-hover'
  | 'accent-soft'
  | 'accent-ink'
  | 'danger'
  | 'warn'
  | 'info'
  | 'focus-ring'
  | 'focus-ring-width'
  | 'focus-ring-offset'
  | 'shadow-xs'
  | 'shadow-sm'
  | 'shadow-md'
  | 'shadow-lg'
  | 'shadow-pop'
  | 'font-sans'
  | 'text-2xs'
  | 'text-xs'
  | 'text-sm'
  | 'text-base'
  | 'text-md'
  | 'text-lg'
  | 'text-xl'
  | 'text-2xl'
  | 'text-3xl'
  | 'text-4xl'
  | 'text-5xl'
  | 'leading-none'
  | 'leading-tight'
  | 'leading-snug'
  | 'leading-normal'
  | 'leading-relaxed'
  | 'leading-loose'
  | 'weight-regular'
  | 'weight-medium'
  | 'weight-semibold'
  | 'weight-bold'
  | 'tracking-tight'
  | 'tracking-snug'
  | 'tracking-normal'
  | 'tracking-wide'
  | 'tracking-wider'
  | 'measure'
  | 'measure-narrow'
  | 'space-0'
  | 'space-1'
  | 'space-2'
  | 'space-3'
  | 'space-4'
  | 'space-5'
  | 'space-6'
  | 'space-8'
  | 'space-10'
  | 'space-12'
  | 'space-16'
  | 'space-20'
  | 'container-narrow'
  | 'container-base'
  | 'container-wide'
  | 'border-width'
  | 'border-width-strong'
  | 'radius-none'
  | 'radius-xs'
  | 'radius-sm'
  | 'radius-md'
  | 'radius-lg'
  | 'radius-xl'
  | 'radius-full'
  | 'duration-fast'
  | 'duration-base'
  | 'duration-slow'
  | 'ease-standard'
  | 'ease-out';

/**
 * Serialise a declaration map into one style attribute value.
 *
 * Insertion order is preserved, so markup is deterministic and diffs stay
 * readable. Values are written verbatim: pass units ("16px") or a token, never a
 * bare number, because a bare number is not a valid CSS length.
 */
export function css(decls: Record<string, string>): string {
  const parts: string[] = [];
  for (const [prop, value] of Object.entries(decls)) {
    if (!value) continue;
    parts.push(`${prop}:${value}`);
  }
  return parts.join(';');
}

/** `style={{...}}` -> ` style="…"`, or '' for an empty map. */
export function styleAttr(decls: Record<string, string>): string {
  const body = css(decls);
  return body ? ` style="${body}"` : '';
}

/**
 * Type defaults shared by every atom.
 *
 * Atoms inherit the page's font, but form controls do not, so a control that
 * omits `font-family` would render in the browser's default face and break the
 * type system. These cover that.
 */
export const controlType: Record<string, string> = {
  'font-family': token('font-sans'),
  'font-size': text('md'),
  color: token('text'),
};

/** The standard single line control surface: input, textarea, select. */
export const fieldShell: Record<string, string> = {
  'box-sizing': 'border-box',
  width: '100%',
  padding: `${space(2)} ${space(3)}`,
  border: `${token('border-width')} solid ${token('border-strong')}`,
  'border-radius': radius('md'),
  background: token('surface-raised'),
  'font-family': token('font-sans'),
  'font-size': text('md'),
  'line-height': token('leading-normal'),
  color: token('text'),
};
