// Geometry and undo transport for the logo canvas. No React and no DOM, so the
// marquee and the undo stack can be checked against the real server ops.

export interface Box { x: number; y: number; w: number; h: number }

interface Placed {
  type: string;
  x: number;
  y: number;
  x1?: number;
  y1?: number;
  x2?: number;
  y2?: number;
}

const round1 = (n: number) => Math.round(n * 10) / 10;

/**
 * Absolute x/y for every item type. Lines carry their geometry in their
 * endpoints, so patching only x/y would leave them behind.
 */
export function translatePatch(it: Placed, dx: number, dy: number): Record<string, unknown> {
  const patch: Record<string, unknown> = { x: round1(it.x + dx), y: round1(it.y + dy) };
  if (it.type === 'line') {
    patch.x1 = round1((it.x1 ?? 0) + dx);
    patch.y1 = round1((it.y1 ?? 0) + dy);
    patch.x2 = round1((it.x2 ?? 0) + dx);
    patch.y2 = round1((it.y2 ?? 0) + dy);
  }
  return patch;
}

export function unionOfBoxes(boxes: Box[]): Box | null {
  if (!boxes.length) return null;
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const b of boxes) {
    x0 = Math.min(x0, b.x);
    y0 = Math.min(y0, b.y);
    x1 = Math.max(x1, b.x + b.w);
    y1 = Math.max(y1, b.y + b.h);
  }
  return { x: x0, y: y0, w: Math.max(0, x1 - x0), h: Math.max(0, y1 - y0) };
}

/**
 * Touching edges do not count, but a straight line has a zero height (or a zero
 * width) and still has to be catchable, so degenerate boxes grow to one pixel.
 */
export function boxesIntersect(a: Box, b: Box): boolean {
  const w = Math.max(b.w, 1);
  const h = Math.max(b.h, 1);
  return a.x < b.x + w && a.x + a.w > b.x && a.y < b.y + h && a.y + a.h > b.y;
}

/**
 * Ops that turn `current` into `target`. This is how undo and redo travel: the
 * canvas keeps item snapshots, the server keeps one document, and the smallest
 * set of ops gets back to the snapshot, z-order included.
 */
export function diffOps<T extends { id: string }>(current: T[], target: T[]): unknown[] {
  const ops: unknown[] = [];
  const nowById = new Map(current.map((i) => [i.id, i]));
  const wantById = new Map(target.map((i) => [i.id, i]));
  for (const it of current) if (!wantById.has(it.id)) ops.push({ op: 'remove', id: it.id });
  for (const it of target) {
    const now = nowById.get(it.id);
    if (!now) ops.push({ op: 'add', item: it });
    else if (JSON.stringify(now) !== JSON.stringify(it)) ops.push({ op: 'update', id: it.id, patch: it });
  }
  // Z-order last, walked against a simulation of the server's splice semantics.
  const sim = current.filter((i) => wantById.has(i.id)).map((i) => i.id);
  for (const it of target) if (!sim.includes(it.id)) sim.push(it.id);
  for (let index = 0; index < target.length; index++) {
    const id = target[index].id;
    const at = sim.indexOf(id);
    if (at === index) continue;
    sim.splice(at, 1);
    sim.splice(index, 0, id);
    ops.push({ op: 'reorder', id, to: index });
  }
  return ops;
}
