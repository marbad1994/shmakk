// A logo as data, not as a picture.
//
// One document per design conversation, kept in .studio/logo.json. The person
// edits it on the canvas in the studio; the agent edits the same file through
// the `design_logo` tool. Both go through normalize() on the way in, so a bad
// number from either side cannot corrupt the file, and toSvg() is the single
// renderer used for export, previews and the saved brand kit.
//
// Shapes are the small vocabulary a logo actually needs: rectangles (with
// corner radius), ellipses, lines, paths, text, and placed images. Anything
// heavier (gradients, masks, filters) belongs in a hand-written SVG file.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DOC_FILE = path.join('.studio', 'logo.json');
const CANVAS_MIN = 64;
const CANVAS_MAX = 4096;
const MAX_ITEMS = 200;
const MAX_TEXT = 240;
const TYPES = new Set(['rect', 'ellipse', 'line', 'path', 'text', 'image']);

const DEFAULT_DOC = {
  version: 1,
  width: 512,
  height: 512,
  background: null,
  fonts: { display: 'Inter, system-ui, sans-serif', sans: 'Inter, system-ui, sans-serif', mono: 'ui-monospace, SFMono-Regular, Menlo, monospace' },
  items: [],
};

const INK = '#111111';

const clamp = (v, lo, hi, fallback) => {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(hi, Math.max(lo, Math.round(n * 100) / 100));
};

// Colours are accepted as hex, a CSS keyword, rgb()/hsl() or a var() token.
// Anything else falls back, so the renderer never has to trust the input.
function color(v, fallback = null) {
  if (v === null || v === undefined) return fallback;
  const s = String(v).trim().slice(0, 80);
  if (!s) return fallback;
  if (/^#[0-9a-f]{3,8}$/i.test(s)) return s.toLowerCase();
  if (/^(none|transparent|currentcolor)$/i.test(s)) return s.toLowerCase();
  if (/^[a-z]{3,20}$/i.test(s)) return s;
  if (/^(rgb|hsl)a?\(\s*[\d\s.,%/]+\)$/i.test(s)) return s;
  if (/^var\(--[a-z0-9-]{1,40}\)$/i.test(s)) return s;
  return fallback;
}

const str = (v, max, fallback = '') => String(v === null || v === undefined ? fallback : v).slice(0, max);

function escapeXml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// Image references stay inside the design folder: a relative path, no scheme,
// no traversal. Uploaded assets land in art/ by convention.
function href(v) {
  const s = String(v || '').trim();
  if (!s || s.length > 300) return null;
  if (/^[a-z][a-z0-9+.-]*:/i.test(s)) return null;
  if (s.startsWith('/') || s.split('/').some((seg) => seg === '..' || seg.startsWith('.'))) return null;
  return s;
}

const id = () => crypto.randomBytes(5).toString('hex');

function normalizeItem(raw, fallbackType) {
  if (!raw || typeof raw !== 'object') return null;
  const type = TYPES.has(raw.type) ? raw.type : fallbackType;
  if (!TYPES.has(type)) return null;
  const base = { id: /^[a-z0-9]{6,24}$/i.test(String(raw.id || '')) ? String(raw.id) : id(), type };
  const common = {
    opacity: clamp(raw.opacity, 0, 1, 1),
    rotate: clamp(raw.rotate, -360, 360, 0),
    label: str(raw.label, 40, ''),
    // Layer state from the layers panel: hidden items stay in the document but
    // are not drawn or exported; locked items can be seen but not edited.
    hidden: raw.hidden === true,
    locked: raw.locked === true,
  };

  if (type === 'text') {
    const text = str(raw.text, MAX_TEXT, '').trim();
    if (!text) return null;
    return {
      ...base, ...common,
      x: clamp(raw.x, -CANVAS_MAX, CANVAS_MAX, 0),
      y: clamp(raw.y, -CANVAS_MAX, CANVAS_MAX, 0),
      text,
      font: str(raw.font, 120, DEFAULT_DOC.fonts.sans),
      size: clamp(raw.size, 4, 400, 48),
      weight: clamp(raw.weight, 100, 900, 500),
      tracking: clamp(raw.tracking, -20, 60, 0),
      fill: color(raw.fill, INK),
      anchor: ['start', 'middle', 'end'].includes(raw.anchor) ? raw.anchor : 'start',
    };
  }

  if (type === 'line') {
    return {
      ...base, ...common,
      x1: clamp(raw.x1, -CANVAS_MAX, CANVAS_MAX, 0),
      y1: clamp(raw.y1, -CANVAS_MAX, CANVAS_MAX, 0),
      x2: clamp(raw.x2, -CANVAS_MAX, CANVAS_MAX, 120),
      y2: clamp(raw.y2, -CANVAS_MAX, CANVAS_MAX, 120),
      stroke: color(raw.stroke, INK),
      strokeWidth: clamp(raw.strokeWidth, 0.5, 200, 6),
    };
  }

  if (type === 'path') {
    const d = str(raw.d, 4000, '').trim();
    if (!/^[Mm][\d\s.,+\-a-zA-Z]*$/.test(d)) return null;
    return {
      ...base, ...common,
      d,
      x: clamp(raw.x, -CANVAS_MAX, CANVAS_MAX, 0),
      y: clamp(raw.y, -CANVAS_MAX, CANVAS_MAX, 0),
      fill: color(raw.fill, 'none'),
      stroke: color(raw.stroke, INK),
      strokeWidth: clamp(raw.strokeWidth, 0, 200, 0),
    };
  }

  if (type === 'image') {
    const src = href(raw.href);
    if (!src) return null;
    return {
      ...base, ...common,
      x: clamp(raw.x, -CANVAS_MAX, CANVAS_MAX, 0),
      y: clamp(raw.y, -CANVAS_MAX, CANVAS_MAX, 0),
      w: clamp(raw.w, 1, CANVAS_MAX, 256),
      h: clamp(raw.h, 1, CANVAS_MAX, 256),
      href: src,
    };
  }

  const box = {
    ...base, ...common,
    x: clamp(raw.x, -CANVAS_MAX, CANVAS_MAX, 0),
    y: clamp(raw.y, -CANVAS_MAX, CANVAS_MAX, 0),
    w: clamp(raw.w, 0.5, CANVAS_MAX, 160),
    h: clamp(raw.h, 0.5, CANVAS_MAX, 160),
    fill: color(raw.fill, INK),
    stroke: color(raw.stroke, null),
    strokeWidth: clamp(raw.strokeWidth, 0, 200, 0),
  };
  if (type === 'rect') box.r = clamp(raw.r, 0, 2000, 0);
  return box;
}

function normalizeDoc(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const items = [];
  for (const it of Array.isArray(src.items) ? src.items.slice(0, MAX_ITEMS) : []) {
    const n = normalizeItem(it);
    if (n) items.push(n);
  }
  return {
    version: 1,
    width: clamp(src.width, CANVAS_MIN, CANVAS_MAX, DEFAULT_DOC.width),
    height: clamp(src.height, CANVAS_MIN, CANVAS_MAX, DEFAULT_DOC.height),
    background: color(src.background, null),
    fonts: {
      display: str(src.fonts && src.fonts.display, 120, DEFAULT_DOC.fonts.display) || DEFAULT_DOC.fonts.display,
      sans: str(src.fonts && src.fonts.sans, 120, DEFAULT_DOC.fonts.sans) || DEFAULT_DOC.fonts.sans,
      mono: str(src.fonts && src.fonts.mono, 120, DEFAULT_DOC.fonts.mono) || DEFAULT_DOC.fonts.mono,
    },
    items,
  };
}

function docPath(dir) {
  return path.join(dir, DOC_FILE);
}

function readDoc(dir) {
  try {
    return normalizeDoc(JSON.parse(fs.readFileSync(docPath(dir), 'utf8')));
  } catch {
    return normalizeDoc(DEFAULT_DOC);
  }
}

function writeDoc(dir, doc) {
  const next = normalizeDoc(doc);
  const file = docPath(dir);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(next, null, 2)}\n`, 'utf8');
  return next;
}

// ── the one renderer ───────────────────────────────────────────────────────

const attrs = (o) => Object.entries(o)
  .filter(([, v]) => v !== null && v !== undefined && v !== '' && v !== false)
  .map(([k, v]) => `${k}="${escapeXml(v)}"`)
  .join(' ');

function transformOf(item) {
  if (!item.rotate) return '';
  const cx = item.type === 'line' ? (item.x1 + item.x2) / 2 : item.x + (item.w || 0) / 2;
  const cy = item.type === 'line' ? (item.y1 + item.y2) / 2 : item.y + (item.h || 0) / 2;
  return `rotate(${item.rotate} ${cx} ${cy})`;
}

function itemToSvg(item) {
  if (item.hidden) return ''; // visible in the panel, never in the art
  const paint = { fill: item.fill, stroke: item.stroke, 'stroke-width': item.strokeWidth || null };
  const shared = { opacity: item.opacity === 1 ? null : item.opacity, transform: transformOf(item) || null };
  switch (item.type) {
    case 'rect':
      return `<rect ${attrs({ x: item.x, y: item.y, width: item.w, height: item.h, rx: item.r || null, ...paint, ...shared })} />`;
    case 'ellipse':
      return `<ellipse ${attrs({ cx: item.x + item.w / 2, cy: item.y + item.h / 2, rx: item.w / 2, ry: item.h / 2, ...paint, ...shared })} />`;
    case 'line':
      return `<line ${attrs({ x1: item.x1, y1: item.y1, x2: item.x2, y2: item.y2, stroke: item.stroke, 'stroke-width': item.strokeWidth, 'stroke-linecap': 'round', opacity: shared.opacity, transform: shared.transform })} />`;
    case 'path':
      return `<path ${attrs({ d: item.d, transform: `translate(${item.x} ${item.y})${item.rotate ? ` ${transformOf(item)}` : ''}`, ...paint, opacity: shared.opacity })} />`;
    case 'text':
      return `<text ${attrs({
        x: item.x, y: item.y, fill: item.fill, 'font-family': item.font, 'font-size': item.size,
        'font-weight': item.weight, 'letter-spacing': item.tracking || null, 'text-anchor': item.anchor === 'start' ? null : item.anchor,
        'dominant-baseline': 'text-before-edge', opacity: shared.opacity, transform: shared.transform,
      })}>${escapeXml(item.text)}</text>`;
    case 'image':
      return `<image ${attrs({ href: item.href, x: item.x, y: item.y, width: item.w, height: item.h, preserveAspectRatio: 'xMidYMid meet', opacity: shared.opacity, transform: shared.transform })} />`;
    default:
      return '';
  }
}

function toSvg(doc) {
  const d = normalizeDoc(doc);
  const bg = d.background ? `<rect x="0" y="0" width="${d.width}" height="${d.height}" fill="${escapeXml(d.background)}" />` : '';
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${d.width} ${d.height}" width="${d.width}" height="${d.height}">`,
    bg,
    ...d.items.map(itemToSvg),
    '</svg>',
  ].filter(Boolean).join('\n');
}

// ── operations, shared by the canvas API and the agent tool ────────────────

// Applies a batch in order. `read` and `list_assets` are answered by the
// caller; everything here mutates one document.
function applyOps(doc, ops) {
  let cur = normalizeDoc(doc);
  const touched = [];
  for (const op of Array.isArray(ops) ? ops.slice(0, 60) : []) {
    const kind = String((op && op.op) || '').toLowerCase();
    if (kind === 'clear') { cur = { ...cur, items: [] }; continue; }
    if (kind === 'set') {
      cur = normalizeDoc({ ...cur, width: op.width ?? cur.width, height: op.height ?? cur.height, background: op.background === undefined ? cur.background : op.background, fonts: { ...cur.fonts, ...(op.fonts || {}) } });
      continue;
    }
    if (kind === 'add') {
      const item = normalizeItem(op.item || op);
      if (!item) throw new Error('that item is not a valid shape');
      if (cur.items.length >= MAX_ITEMS) throw new Error(`the logo already has ${MAX_ITEMS} items`);
      cur.items.push(item);
      touched.push(item.id);
      continue;
    }
    if (kind === 'update') {
      const at = cur.items.findIndex((it) => it.id === String(op.id || ''));
      if (at < 0) throw new Error(`no item ${op.id}`);
      const merged = normalizeItem({ ...cur.items[at], ...(op.patch || op.item || {}) }, cur.items[at].type);
      if (!merged) throw new Error('the patch would make the item invalid');
      merged.id = cur.items[at].id;
      cur.items[at] = merged;
      touched.push(merged.id);
      continue;
    }
    if (kind === 'remove') {
      const at = cur.items.findIndex((it) => it.id === String(op.id || ''));
      if (at < 0) throw new Error(`no item ${op.id}`);
      cur.items.splice(at, 1);
      continue;
    }
    if (kind === 'reorder') {
      // Z-order: items later in the array paint on top. `to` is the new index
      // after the item is lifted out (0 = bottom, items.length = top).
      const at = cur.items.findIndex((it) => it.id === String(op.id || ''));
      if (at < 0) throw new Error(`no item ${op.id}`);
      const [item] = cur.items.splice(at, 1);
      const raw = Number(op.to);
      const to = Number.isFinite(raw) ? Math.min(cur.items.length, Math.max(0, Math.round(raw))) : cur.items.length;
      cur.items.splice(to, 0, item);
      touched.push(item.id);
      continue;
    }
    if (kind === 'text') {
      // Convenience: the wordmark is usually one text item, so let a caller set
      // its copy without hunting for the id.
      const at = cur.items.findIndex((it) => it.type === 'text');
      if (at < 0) {
        const item = normalizeItem({ type: 'text', text: op.text, x: 0, y: (cur.height * 0.72) / 1, size: Math.round(cur.height / 8), ...(op.item || {}) });
        if (!item) throw new Error('text is required');
        cur.items.push(item);
        touched.push(item.id);
      } else {
        const merged = normalizeItem({ ...cur.items[at], text: op.text ?? cur.items[at].text, ...(op.item || {}) }, 'text');
        if (!merged) throw new Error('text is required');
        merged.id = cur.items[at].id;
        cur.items[at] = merged;
        touched.push(merged.id);
      }
      continue;
    }
    throw new Error(`unknown op "${kind}"`);
  }
  return { doc: cur, touched };
}

module.exports = {
  DOC_FILE,
  DEFAULT_DOC,
  docPath,
  normalizeDoc,
  normalizeItem,
  readDoc,
  writeDoc,
  toSvg,
  applyOps,
  itemToSvg,
  escapeXml,
  href,
  TYPES,
};
