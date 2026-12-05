import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import { boxesIntersect, diffOps, translatePatch, unionOfBoxes } from './logoGeometry';

// The real server-side op applier, so the undo transport is checked against the
// code that will actually run it, not a copy of it.
const require = createRequire(import.meta.url);
const { applyOps, normalizeDoc } = require('../../../src/webui/logo-doc.js') as {
  applyOps: (doc: unknown, ops: unknown[], variantId?: string | null) => { doc: { items: Item[] } };
  normalizeDoc: (doc: unknown) => { items: Item[] };
};

type Item = Record<string, unknown> & { id: string };

// Server ids must be 6 to 24 alphanumerics, so these look like real ones.
const box = (id: string, x: number, y: number, w = 10, h = 10): Item => ({ id, type: 'rect', x, y, w, h, opacity: 1, rotate: 0 });

const docWith = (items: Item[]) => normalizeDoc({ width: 512, height: 512, background: null, items });

const ids = (items: Item[]) => items.map((i) => String(i.id));

describe('logo canvas geometry', () => {
  it('unions the selection box', () => {
    expect(unionOfBoxes([{ x: 10, y: 10, w: 20, h: 20 }, { x: 50, y: 5, w: 10, h: 10 }])).toEqual({ x: 10, y: 5, w: 50, h: 25 });
    expect(unionOfBoxes([])).toBeNull();
  });

  it('treats a marquee as intersecting on boxes', () => {
    const sweep = { x: 20, y: 20, w: 30, h: 30 };
    expect(boxesIntersect(sweep, { x: 40, y: 40, w: 20, h: 20 })).toBe(true);
    expect(boxesIntersect(sweep, { x: 60, y: 20, w: 10, h: 10 })).toBe(false);
    expect(boxesIntersect(sweep, { x: 50, y: 20, w: 10, h: 10 })).toBe(false); // touching only
    expect(boxesIntersect(sweep, { x: 25, y: 30, w: 40, h: 0 })).toBe(true); // a horizontal line
  });

  it('moves a line by its endpoints', () => {
    const line = { type: 'line', x: 0, y: 0, x1: 0, y1: 0, x2: 40, y2: 40 };
    expect(translatePatch(line, 5, -3)).toEqual({ x: 5, y: -3, x1: 5, y1: -3, x2: 45, y2: 37 });
    expect(translatePatch({ type: 'rect', x: 10, y: 10 }, 2, 2)).toEqual({ x: 12, y: 12 });
  });
});

describe('undo transport', () => {
  it('restores a document that was reordered, edited, deleted from and added to', () => {
    const before = docWith([box('aaa111', 0, 0), box('bbb222', 20, 0), box('ccc333', 40, 0), box('ddd444', 60, 0)]);
    const after = docWith([box('ccc333', 40, 0), box('aaa111', 5, 5), box('ddd444', 60, 0), box('eee555', 80, 0)]);

    const restored = applyOps(after, diffOps(after.items, before.items), null).doc;
    expect(ids(restored.items)).toEqual(['aaa111', 'bbb222', 'ccc333', 'ddd444']);
    expect(restored.items[1]).toMatchObject({ id: 'bbb222', x: 20, y: 0 });
    expect(restored.items[1].opacity).toBe(1);
  });

  it('emits nothing when the snapshot already matches', () => {
    const items = [box('aaa111', 0, 0), box('bbb222', 20, 0)];
    expect(diffOps(items, items.map((i) => ({ ...i })))).toEqual([]);
  });

  it('redoes with the same transport in the other direction', () => {
    const before = docWith([box('aaa111', 0, 0), box('bbb222', 20, 0)]);
    const after = docWith([box('bbb222', 20, 0), box('aaa111', 3, 3)]);
    const forward = diffOps(before.items, after.items);
    const redone = applyOps(before, forward, null).doc;
    expect(ids(redone.items)).toEqual(['bbb222', 'aaa111']);
    expect(redone.items[1]).toMatchObject({ id: 'aaa111', x: 3, y: 3 });
  });
});
