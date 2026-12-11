// Saved components: the pieces someone writes in the component creator.
//
// The presets that ship with the studio live in the web bundle (they are code,
// and they change with the app). What a person makes is data, so it lives on
// disk beside their designs:
//
//   <state>/components/<id>.json
//
// One file per component keeps a broken record to one broken card, makes the
// library greppable and copyable between machines, and means no schema
// migration when a field is added (missing fields default). The shape is the
// same as the web side's DesignComponent, so the pane does not translate.

const fs = require('fs');
const path = require('path');
const store = require('./store');
const design = require('./design');

const CATEGORIES = ['navigation', 'hero', 'features', 'content', 'pricing', 'forms', 'cta', 'footer', 'app'];
const MAX_NAME = 80;
const MAX_MARKUP = 80_000;
const MAX_DESCRIPTION = 200;

function componentsDir() {
  return path.join(store.stateDir(), 'components');
}

function ensureDir() {
  const dir = componentsDir();
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

const str = (v, fallback = '') => (typeof v === 'string' ? v : fallback);

function slug(name) {
  return str(name)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40) || 'component';
}

// Ids carry a prefix so a saved component can never collide with a preset id,
// and a repeated name gets a suffix instead of overwriting the earlier piece.
function idFor(name) {
  const base = `mine-${slug(name)}`;
  let id = base;
  for (let n = 2; fs.existsSync(path.join(componentsDir(), `${id}.json`)); n += 1) id = `${base}-${n}`;
  return id;
}

// Write through a temporary file so a crash mid-write cannot leave half a
// component on disk (the list skips it, but the file is then a mystery).
function writeAtomic(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, data);
  fs.renameSync(tmp, file);
}

function fileFor(id) {
  const safe = String(id || '').replace(/[^a-z0-9-]/gi, '');
  if (!safe) return null;
  return path.join(componentsDir(), `${safe}.json`);
}

/**
 * Validate the parts that matter. A component is markup that will be inserted
 * into a design page, so it must not carry a script: the inserted block would
 * otherwise run with the page's origin and could reach the API.
 */
function validate(input) {
  const name = str(input && input.name).trim();
  const markup = str(input && input.markup).trim();
  if (!name) return 'Give the component a name.';
  if (name.length > MAX_NAME) return `Keep the name under ${MAX_NAME} characters.`;
  if (!markup) return 'The component needs some markup.';
  if (markup.length > MAX_MARKUP) return 'That is a lot of markup; keep it under 80k characters.';
  if (!/<[a-z][\s\S]*>/i.test(markup)) return 'That does not look like markup.';
  if (/<script[\s>]/i.test(markup)) return 'Scripts are not allowed in a component.';
  const category = str(input && input.category).trim();
  if (category && !CATEGORIES.includes(category)) return `Unknown category: ${category}`;
  return null;
}

function normalize(rec) {
  if (!rec || typeof rec !== 'object' || typeof rec.id !== 'string') return null;
  const markup = str(rec.markup);
  if (!markup.trim()) return null;
  const category = CATEGORIES.includes(rec.category) ? rec.category : 'content';
  return {
    id: rec.id,
    name: str(rec.name) || rec.id,
    category,
    description: str(rec.description).slice(0, MAX_DESCRIPTION),
    tags: Array.isArray(rec.tags) ? rec.tags.filter((t) => typeof t === 'string').slice(0, 12) : [],
    markup,
    createdAt: Number(rec.createdAt) || Date.now(),
    updatedAt: Number(rec.updatedAt) || Number(rec.createdAt) || Date.now(),
  };
}

function list() {
  const dir = componentsDir();
  if (!fs.existsSync(dir)) return [];
  const out = [];
  for (const file of fs.readdirSync(dir)) {
    if (!file.endsWith('.json')) continue;
    try {
      const rec = normalize(JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8')));
      if (rec) out.push(rec);
    } catch {
      // A half-written or hand-edited file should cost one card, not the library.
    }
  }
  return out.sort((a, b) => b.updatedAt - a.updatedAt);
}

function get(id) {
  const file = fileFor(id);
  if (!file || !fs.existsSync(file)) return null;
  try {
    return normalize(JSON.parse(fs.readFileSync(file, 'utf8')));
  } catch {
    return null;
  }
}

/**
 * Create or update. Without an id the record is created with an id derived from
 * the name; with an id the existing record keeps its id and creation time.
 */
function save(input) {
  const problem = validate(input);
  if (problem) {
    const err = new Error(problem);
    err.status = 400;
    throw err;
  }
  ensureDir();
  const wanted = str(input.id).trim();
  const existing = wanted ? get(wanted) : null;
  if (wanted && !existing && !/^mine-[a-z0-9-]+$/.test(wanted)) {
    const err = new Error('that is not a saved component id');
    err.status = 400;
    throw err;
  }
  // A rename keeps the id, so links and muscle memory survive the edit.
  const id = existing ? existing.id : wanted || idFor(input.name);
  const now = Date.now();
  const record = normalize({
    id,
    name: str(input.name).trim(),
    category: str(input.category).trim() || (existing && existing.category) || 'content',
    description: str(input.description).trim(),
    tags: input.tags,
    markup: str(input.markup).trim(),
    createdAt: existing ? existing.createdAt : now,
    updatedAt: now,
  });
  const file = fileFor(record.id);
  writeAtomic(file, `${JSON.stringify(record, null, 2)}\n`);
  return record;
}

function remove(id) {
  const file = fileFor(id);
  if (!file || !fs.existsSync(file)) return false;
  fs.unlinkSync(file);
  return true;
}

// ── bulk replacement ──────────────────────────────────────────────────────
// A component is edited once and every instance across the design folders is
// updated in place. Instances are found by the data-component stamp the
// inspector writes on insert, so this is plain string surgery on the saved
// HTML files (no headless browser, no versions touched).

const VOID_TAGS = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr']);

// data-component="x", data-component='x', or the rare unquoted data-component=x.
function componentIdOf(attrs) {
  const quoted = /data-component\s*=\s*(["'])([\s\S]*?)\1/i.exec(attrs);
  if (quoted) return quoted[2];
  const bare = /data-component\s*=\s*([^\s"'>]+)/i.exec(attrs);
  return bare ? bare[1] : null;
}

// Stamp data-component on the first element of a chunk of markup, so a
// replacement keeps its identity and can be found by the next bulk replace.
function stampRoot(markup, id) {
  const m = /<[a-zA-Z][a-zA-Z0-9-]*(?=[\s/>])/.exec(markup);
  if (!m) return markup;
  const attr = ` data-component="${String(id).replace(/"/g, '&quot;')}"`;
  return markup.slice(0, m.index + m[0].length) + attr + markup.slice(m.index + m[0].length);
}

// Find the [start, end) spans of every element whose data-component matches.
// A simple stack walks the tags so nested matches resolve to their own extent;
// malformed markup that never closes is simply left alone.
function findSpans(html, targetId) {
  const spans = [];
  const tagRe = /<\/?([a-zA-Z][a-zA-Z0-9-]*)([^>]*)>/g;
  const stack = [];
  let m;
  while ((m = tagRe.exec(html))) {
    const full = m[0];
    const tag = m[1].toLowerCase();
    const attrs = m[2];
    if (full[1] === '/') {
      for (let i = stack.length - 1; i >= 0; i--) {
        if (stack[i].tag === tag) {
          if (stack[i].componentId === targetId) spans.push({ start: stack[i].start, end: m.index + full.length });
          stack.length = i;
          break;
        }
      }
      continue;
    }
    const cid = componentIdOf(attrs);
    const selfClosing = /\/\s*$/.test(attrs) || VOID_TAGS.has(tag);
    if (selfClosing) {
      if (cid === targetId) spans.push({ start: m.index, end: m.index + full.length });
    } else {
      stack.push({ tag, start: m.index, componentId: cid });
    }
  }
  return spans;
}

/**
 * Replace every instance of `targetComponentId` across all design folders with
 * `replacementHtml`. The new markup is re-stamped with the same id so the
 * instances stay linked to the component. Returns a count and the files that
 * changed; a file is left untouched when writing it would be unsafe.
 */
function replaceAll(targetComponentId, replacementHtml) {
  const target = String(targetComponentId || '').trim();
  if (!target) {
    const err = new Error('a component id is required');
    err.status = 400;
    throw err;
  }
  if (typeof replacementHtml !== 'string' || !replacementHtml.trim()) {
    const err = new Error('replacement markup is required');
    err.status = 400;
    throw err;
  }
  if (/<script[\s>]/i.test(replacementHtml)) {
    const err = new Error('Scripts are not allowed in a component');
    err.status = 400;
    throw err;
  }
  const stamped = stampRoot(replacementHtml.trim(), target);

  const files = [];
  let replaced = 0;
  const root = design.designsRoot();
  let dirs = [];
  try { dirs = fs.readdirSync(root, { withFileTypes: true }); } catch { dirs = []; }
  for (const entry of dirs) {
    if (!entry.isDirectory() || entry.name.startsWith('.')) continue;
    const dir = path.join(root, entry.name);
    for (const file of design.listFiles(dir)) {
      if (!file.previewable) continue;
      const abs = path.join(dir, file.path);
      let html;
      try { html = fs.readFileSync(abs, 'utf8'); } catch { continue; }
      const spans = findSpans(html, target);
      if (!spans.length) continue;
      let out = html;
      // From the end backwards, so earlier spans keep their indices.
      for (let i = spans.length - 1; i >= 0; i--) out = out.slice(0, spans[i].start) + stamped + out.slice(spans[i].end);
      if (!design.writeFile(dir, file.path, out)) continue;
      replaced += spans.length;
      files.push(file.path);
    }
  }
  return { ok: true, replaced, files };
}

module.exports = { CATEGORIES, componentsDir, list, get, save, remove, replaceAll, validate, idFor };
