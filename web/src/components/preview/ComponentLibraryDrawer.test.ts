import { afterEach, describe, expect, it } from 'vitest';
import { DRAWER_TOKENS, appDrawerThemeStyle, appDrawerThemeVars } from '../../../../src/styles/tokens';
import {
  LIBRARY_MAX_WIDTH,
  LIBRARY_MIN_WIDTH,
  LIBRARY_OPEN_KEY,
  LIBRARY_RAIL_WIDTH,
  clampLibraryWidth,
  filterLibrary,
  loadLibraryOpen,
  saveLibraryOpen,
  type LibraryGroup,
} from './ComponentLibraryDrawer';

const group = (id: string, label: string, items: Partial<LibraryGroup['items'][number]>[]): LibraryGroup => ({
  id,
  label,
  items: items.map((item, i) => ({
    id: `${id}-${i}`,
    name: item.name ?? `item ${i}`,
    description: item.description ?? '',
    tags: item.tags ?? [],
    markup: item.markup ?? '<div></div>',
    kind: item.kind ?? 'preset',
    category: item.category ?? 'content',
  })),
});

describe('component library drawer', () => {
  it('keeps the drawer inside the width that leaves the canvas usable', () => {
    expect(clampLibraryWidth(200)).toBe(LIBRARY_MIN_WIDTH);
    expect(clampLibraryWidth(900)).toBe(LIBRARY_MAX_WIDTH);
    expect(clampLibraryWidth(336)).toBe(336);
    expect(LIBRARY_RAIL_WIDTH).toBeLessThan(LIBRARY_MIN_WIDTH);
  });

  it('filters on name, description, tags and group label', () => {
    const groups = [
      group('saved', 'Saved', [{ name: 'Card grid', tags: ['pricing'], kind: 'saved' }]),
      group('hero', 'Heros', [{ name: 'Split hero', description: 'Big statement', tags: ['marketing'] }]),
    ];
    const names = (q: string) => filterLibrary(groups, q).flatMap((g) => g.items.map((i) => i.name));

    expect(names('')).toEqual(['Card grid', 'Split hero']);
    expect(names('card')).toEqual(['Card grid']);
    expect(names('PRICING')).toEqual(['Card grid']);
    expect(names('statement')).toEqual(['Split hero']);
    expect(names('saved')).toEqual(['Card grid']);
  });

  it('drops groups that end up empty and tolerates a missing tag list', () => {
    const groups = [{ id: 'x', label: 'Other', items: [{ ...group('x', 'Other', [{ name: 'Orphan' }]).items[0], tags: undefined as unknown as string[] }] }];
    expect(filterLibrary(groups, 'orphan')).toHaveLength(1);
    expect(filterLibrary(groups, 'nothing here')).toHaveLength(0);
  });

  it('remembers whether it was left open', () => {
    const store = new Map<string, string>();
    const stub = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    } as unknown as Storage;
    const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');

    Object.defineProperty(globalThis, 'localStorage', { value: stub, configurable: true });
    try {
      expect(loadLibraryOpen()).toBe(true);
      saveLibraryOpen(false);
      expect(stub.getItem(LIBRARY_OPEN_KEY)).toBe('false');
      expect(loadLibraryOpen()).toBe(false);
    } finally {
      if (original) Object.defineProperty(globalThis, 'localStorage', original);
    }
  });
});

afterEach(() => {
  delete (globalThis as { localStorage?: Storage }).localStorage;
});

describe('drawer chrome follows the app palette', () => {
  const luminance = (hex: string): number | null => {
    const m = /^#([0-9a-f]{6})$/i.exec(hex.trim());
    if (!m) return null;
    const n = parseInt(m[1], 16);
    const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => c / 255);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };

  it('gives the panel a dark surface in dark mode and a light one in light mode', () => {
    const dark = appDrawerThemeStyle('dark');
    const light = appDrawerThemeStyle('light');

    expect(dark['--library-surface-muted']).not.toBe(light['--library-surface-muted']);
    expect(luminance(dark['--library-surface-muted']) ?? 1).toBeLessThan(0.2);
    expect(luminance(light['--library-surface-muted']) ?? 0).toBeGreaterThan(0.8);
    // Ink inverts too, or a dark panel would carry dark text.
    expect(luminance(dark['--library-text']) ?? 0).toBeGreaterThan(0.7);
    expect(luminance(light['--library-text']) ?? 1).toBeLessThan(0.3);
  });

  it('derives every piece of chrome from the palette, never from a literal', () => {
    for (const mode of ['light', 'dark'] as const) {
      const vars = appDrawerThemeVars(mode);
      for (const name of Object.values(DRAWER_TOKENS)) {
        expect(vars[name], `${mode} ${name}`).toBeTruthy();
      }
      // Hover and accent wash are mixed from the panel, so they stay tinted
      // instead of jumping to a fixed grey.
      expect(vars['--library-hover']).not.toBe(vars['--library-surface']);
      expect(luminance(vars['--library-border'])).not.toBeNull();
    }
  });
});
