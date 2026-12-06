import { afterEach, describe, expect, it } from 'vitest';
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
