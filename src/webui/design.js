// Design mode: every design conversation owns a folder of self-contained
// HTML/CSS files that the agent writes and the UI previews live.
//
// Previews are served from /artifact/<conv>/<sig>/<path> with a CSP `sandbox`
// header, so a generated page can run its own scripts and load fonts/images
// but lives in an opaque origin: it cannot read the app's cookies, storage or
// API. The signature (HMAC of the conversation id) stands in for the cookie,
// which a sandboxed frame would not send.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const store = require('./store');

const VERSIONS = '.versions';
const COMPARE = '.compare';
const MAX_VERSIONS = 30;
const PREVIEWABLE = new Set(['.html', '.htm', '.svg']);
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.htm': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp',
  '.avif': 'image/avif', '.bmp': 'image/bmp', '.tif': 'image/tiff', '.tiff': 'image/tiff', '.heic': 'image/heic', '.heif': 'image/heif',
  '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.woff': 'font/woff', '.txt': 'text/plain; charset=utf-8', '.md': 'text/plain; charset=utf-8',
  '.zip': 'application/zip',
};

function designsRoot() { return path.join(store.stateDir(), 'designs'); }

function designDir(convId) {
  const id = store.safeId(convId);
  if (!id) return null;
  return path.join(designsRoot(), id);
}

function ensureDir(convId) {
  const dir = designDir(convId);
  if (dir) fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function walk(dir, base = dir, out = []) {
  let entries = [];
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return out; }
  for (const e of entries) {
    if (e.name.startsWith('.')) continue;
    const abs = path.join(dir, e.name);
    if (e.isDirectory()) walk(abs, base, out);
    else if (e.isFile()) {
      const st = fs.statSync(abs);
      out.push({ path: path.relative(base, abs).split(path.sep).join('/'), size: st.size, mtime: st.mtimeMs });
    }
    if (out.length > 500) break;
  }
  return out;
}

// index.html first, then other pages, then assets.
function listFiles(dir) {
  const rank = (f) => (f.path === 'index.html' ? 0 : PREVIEWABLE.has(path.extname(f.path).toLowerCase()) ? 1 : 2);
  return walk(dir).sort((a, b) => rank(a) - rank(b) || a.path.localeCompare(b.path))
    .map((f) => ({ ...f, previewable: PREVIEWABLE.has(path.extname(f.path).toLowerCase()) }));
}

function fingerprint(dir) {
  const h = crypto.createHash('sha1');
  for (const f of walk(dir).sort((a, b) => a.path.localeCompare(b.path))) {
    h.update(f.path);
    try { h.update(fs.readFileSync(path.join(dir, f.path))); } catch {}
  }
  return h.digest('hex');
}

function listVersions(dir) {
  const root = path.join(dir, VERSIONS);
  let names = [];
  try { names = fs.readdirSync(root).filter((n) => /^\d+$/.test(n)); } catch { return []; }
  return names.map(Number).sort((a, b) => a - b).map((n) => {
    let meta = {};
    try { meta = JSON.parse(fs.readFileSync(path.join(root, String(n), '.meta.json'), 'utf8')); } catch {}
    return { n, at: meta.at || 0, note: meta.note || '', files: meta.files || [], actor: meta.actor || '' };
  });
}

// Copy the current files into .versions/<n> if anything changed since the last
// snapshot. Returns the new version, or null when nothing changed.
function snapshot(dir, note = '', actor = '') {
  return snapshotFrom(dir, dir, note, false, actor);
}

// Like snapshot, but from an arbitrary source directory (compare panes commit
// their own buffer). Bypasses the fingerprint dedup so a save always creates a
// fresh version rather than re-using an identical one.
function snapshotFrom(dir, source, note = '', always = false, actor = '') {
  const files = walk(source);
  if (!files.length) return null;
  const versions = listVersions(dir);
  const fp = fingerprint(source);
  const root = path.join(dir, VERSIONS);
  const last = versions[versions.length - 1];
  if (!always && last) {
    try { if (JSON.parse(fs.readFileSync(path.join(root, String(last.n), '.meta.json'), 'utf8')).fingerprint === fp) return null; } catch {}
  }
  const n = (last ? last.n : 0) + 1;
  const dest = path.join(root, String(n));
  for (const f of files) {
    const to = path.join(dest, f.path);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.copyFileSync(path.join(source, f.path), to);
  }
  const meta = { at: Date.now(), note: String(note).slice(0, 140), files: files.map((f) => f.path), fingerprint: fp, actor: String(actor).slice(0, 16) };
  fs.writeFileSync(path.join(dest, '.meta.json'), JSON.stringify(meta));
  for (const old of versions.slice(0, Math.max(0, versions.length + 1 - MAX_VERSIONS))) {
    fs.rmSync(path.join(root, String(old.n)), { recursive: true, force: true });
  }
  return { n, at: meta.at, note: meta.note, files: meta.files, actor: meta.actor };
}

// Bring an old version back as the working copy (snapshotting the current one first).
function restore(dir, n) {
  const src = path.join(dir, VERSIONS, String(Number(n)));
  if (!fs.existsSync(src)) return false;
  snapshot(dir, 'before restore', 'you');
  for (const f of walk(dir)) fs.rmSync(path.join(dir, f.path), { force: true });
  for (const f of walk(src)) {
    const to = path.join(dir, f.path);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.copyFileSync(path.join(src, f.path), to);
  }
  return true;
}

// Fork a new line from an old version without losing the current one: the tip
// is snapshotted as a branch point, the old version's files become the working
// copy, and that copy is snapshotted again as the new head. Both the old line
// and the fork stay in the list, so nothing is overwritten.
function branch(dir, n) {
  const src = path.join(dir, VERSIONS, String(Number(n)));
  if (!fs.existsSync(src)) return null;
  snapshot(dir, `branch point before v${Number(n)}`, 'you');
  for (const f of walk(dir)) fs.rmSync(path.join(dir, f.path), { force: true });
  for (const f of walk(src)) {
    const to = path.join(dir, f.path);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.copyFileSync(path.join(src, f.path), to);
  }
  return snapshotFrom(dir, dir, `branched from v${Number(n)}`, true, 'you');
}

// ── compare view ──────────────────────────────────────────────────────────
// Two scratch buffers ('.compare/a' and '.compare/b') back the panes of the
// side-by-side compare. Editing a pane writes to its buffer; saving a pane
// commits the buffer as a brand-new version, never touching its source.

function compareDir(dir, pane) {
  const p = String(pane || '');
  if (!/^[a-z0-9-]{1,24}$/i.test(p)) return null;
  return path.join(dir, COMPARE, p);
}

function copyTree(from, to) {
  for (const f of walk(from)) {
    const target = path.join(to, f.path);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.copyFileSync(path.join(from, f.path), target);
  }
}

// Load a source (null = working copy, otherwise a version number) into a pane.
function loadCompare(dir, pane, version) {
  const dest = compareDir(dir, pane);
  if (!dest) return null;
  let src = dir;
  if (version !== null && version !== undefined) src = path.join(dir, VERSIONS, String(Number(version)));
  if (!fs.existsSync(src)) return null;
  fs.rmSync(dest, { recursive: true, force: true });
  fs.mkdirSync(dest, { recursive: true });
  copyTree(src, dest);
  return listFiles(dest);
}

function compareFiles(dir, pane) {
  const d = compareDir(dir, pane);
  return d ? listFiles(d) : [];
}

function clearCompare(dir, pane) {
  const d = compareDir(dir, pane);
  if (d) fs.rmSync(d, { recursive: true, force: true });
  return true;
}

// Resolve a compare-buffer file for writing (no other dot paths, no .versions).
function resolveCompare(dir, pane, relPath) {
  const base = compareDir(dir, pane);
  if (!base) return null;
  const rel = String(relPath || '').replace(/^\/+/, '') || 'index.html';
  if (rel.split('/').some((seg) => seg === '..' || seg.startsWith('.'))) return null;
  const abs = path.resolve(base, rel);
  if (abs !== base && !abs.startsWith(base + path.sep)) return null;
  try {
    const real = fs.realpathSync(abs);
    const realBase = fs.realpathSync(base);
    if (!real.startsWith(realBase + path.sep) || !fs.statSync(real).isFile()) return null;
    return real;
  } catch { return null; }
}

function writeCompare(dir, pane, relPath, content) {
  const real = resolveCompare(dir, pane, relPath);
  if (!real) return false;
  fs.writeFileSync(real, String(content ?? ''), 'utf8');
  return true;
}

// Commit a pane's buffer as a fresh version. always=true so saving never
// re-uses an identical snapshot: compare saves always branch.
function saveCompare(dir, pane, note = '') {
  const src = compareDir(dir, pane);
  if (!src || !fs.existsSync(src)) return null;
  return snapshotFrom(dir, src, note || `compared ${pane}`, true);
}

// Resolve a working-copy file path safely (no signature, no .versions: this
// is for internal writes from the canvas editor).
function resolveFile(dir, relPath) {
  const rel = String(relPath || '').replace(/^\/+/, '') || 'index.html';
  if (rel.split('/').some((seg) => seg === '..' || seg.startsWith('.'))) return null;
  const abs = path.resolve(dir, rel);
  if (abs !== dir && !abs.startsWith(dir + path.sep)) return null;
  try {
    const real = fs.realpathSync(abs);
    const realDir = fs.realpathSync(dir);
    if (!real.startsWith(realDir + path.sep) || !fs.statSync(real).isFile()) return null;
    return real;
  } catch { return null; }
}

function writeFile(dir, relPath, content) {
  const real = resolveFile(dir, relPath);
  if (!real) return false;
  fs.writeFileSync(real, String(content ?? ''), 'utf8');
  return true;
}

// Write a file into a design even when it does not exist yet. `writeFile` is an
// editor: it only touches files the canvas already shows. Applying a template
// has to create pages that were never there, so this one resolves the target
// through the same guard, makes the directories, and refuses anything that would
// land outside the folder (the guard covers `..` and dot segments).
function createFile(dir, relPath, content) {
  if (!dir) return null;
  const rel = String(relPath || '').replace(/\\/g, '/');
  if (!rel || rel.startsWith('/') || rel.endsWith('/')) return null;
  if (rel.split('/').some((seg) => !seg || seg.startsWith('.'))) return null;
  const target = path.join(dir, rel);
  if (!target.startsWith(dir + path.sep) || path.isAbsolute(rel)) return null;
  try {
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, String(content ?? ''), 'utf8');
    return rel;
  } catch {
    return null;
  }
}

// Rename a canvas file in place. `toName` is the new base name; the extension
// is kept from the source so a page stays a page. Returns the new relative
// path, or null when the source is missing, the name is unsafe or it collides.
function rename(dir, relPath, toName) {
  const real = resolveFile(dir, relPath);
  if (!real) return null;
  const base = String(toName || '').trim();
  if (!base || /[\\/]/.test(base) || base.startsWith('.')) return null;
  const ext = path.extname(real);
  const next = base.toLowerCase().endsWith(ext.toLowerCase()) ? base.slice(0, base.length - ext.length) + ext : base + ext;
  if (!next || next.startsWith('.')) return null;
  const target = path.join(path.dirname(real), next);
  const rel = path.relative(dir, target);
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) return null;
  if (rel.split(path.sep).some((seg) => seg.startsWith('.'))) return null;
  if (target === real) return path.relative(dir, real).split(path.sep).join('/');
  if (fs.existsSync(target)) return null;
  try {
    fs.renameSync(real, target);
    return rel.split(path.sep).join('/');
  } catch { return null; }
}

// Delete a canvas file. Returns true when it was removed.
function remove(dir, relPath) {
  const real = resolveFile(dir, relPath);
  if (!real) return false;
  try { fs.rmSync(real, { force: true }); return true; } catch { return false; }
}

// Context the AI composer sends so a targeted edit lands on the right element.
function elementEditHint(file, element) {
  if (!file && !element) return null;
  const lines = ['Targeted element edit in this design'];
  if (file) lines.push(`- File to edit: ${file}`);
  if (element && element.tag) {
    lines.push(`- Selected element: <${element.tag}>${element.text ? ` with text "${element.text}"` : ''}`);
    if (element.selector) lines.push(`- A selector for it: ${element.selector}`);
    if (element.styles && typeof element.styles === 'object') {
      const styles = Object.entries(element.styles).map(([k, v]) => `${k}: ${v}`).join('; ');
      if (styles) lines.push(`- Its inline styles: ${styles}`);
    }
    if (element.computed && typeof element.computed === 'object') {
      const computed = Object.entries(element.computed).map(([k, v]) => `${k}: ${v}`).join('; ');
      if (computed) lines.push(`- Its computed styles: ${computed}`);
    }
  }
  lines.push('Apply the user\'s request to this element/file. Use edit_file with a tight old_string so only the requested change is made; keep everything else identical.');
  return lines.join('\n');
}

function sign(secret, convId) {
  return crypto.createHmac('sha256', String(secret)).update(`artifact:${convId}`).digest('base64url').slice(0, 32);
}

// Constant-time check of a signed preview link, for handlers that resolve the
// file themselves (export bundles live in .studio, not in the canvas).
function verifySig(secret, convId, sig) {
  if (designDir(convId) === null) return false;
  const want = sign(secret, convId);
  const a = Buffer.from(String(sig || ''));
  const b = Buffer.from(want);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// Resolve an artifact request to a file inside the design folder, or null.
function resolveArtifact(secret, convId, sig, relPath) {
  const dir = designDir(convId);
  if (!dir) return null;
  const want = sign(secret, convId);
  const a = Buffer.from(String(sig || '')); const b = Buffer.from(want);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  const rel = String(relPath || '').replace(/^\/+/, '') || 'index.html';
  if (rel.split('/').some((seg) => seg === '..' || (seg.startsWith('.') && seg !== VERSIONS && seg !== COMPARE))) return null;
  const abs = path.resolve(dir, rel);
  if (abs !== dir && !abs.startsWith(dir + path.sep)) return null;
  try {
    const real = fs.realpathSync(abs);
    const realDir = fs.realpathSync(dir);
    if (!real.startsWith(realDir + path.sep) || !fs.statSync(real).isFile()) return null;
    return { file: real, type: TYPES[path.extname(real).toLowerCase()] || 'application/octet-stream' };
  } catch { return null; }
}

const ARTIFACT_CSP = "sandbox allow-scripts allow-forms allow-modals allow-popups; default-src 'self' 'unsafe-inline' data: blob: https:; connect-src 'none'; frame-ancestors 'self'";

// What the person has open in the studio while they type, so "this page" means
// the page on their screen. One short line; the pane names come from the rail.
const PANE_LABEL = {
  preview: 'the live preview',
  captures: 'the captured pages',
  compare: 'a side-by-side comparison',
  history: 'the version history',
  logo: 'the logo maker',
  system: 'the design system',
};
function viewHint(view) {
  if (!view || typeof view !== 'object') return null;
  const pane = PANE_LABEL[String(view.pane || '')];
  if (!pane) return null;
  const file = typeof view.file === 'string' && view.file ? `, showing \`${view.file}\`` : '';
  return `The person is looking at ${pane}${file}. "This page" and "here" mean that.`;
}

const DESIGN_HINT = `
Specialist mode: Product Designer (Design mode)
You design interfaces and deliver them as real, viewable files — the user watches a live preview next to this chat.

Deliverables
- Write self-contained HTML with CSS in a <style> block. The main screen is index.html; put further screens in their own .html files (pricing.html, settings.html, …) and link between them with relative links.
- Use write_file for new files and edit_file for refinements. Never paste whole files into the chat — the preview is the deliverable.
- No build step, no frameworks, no placeholder "lorem ipsum": write realistic copy and plausible data. Inline SVG for icons and illustrations. Web fonts via <link> are fine. Small vanilla JS only when interaction is the point.

Craft
- Start from intent: who is this for, what is the one thing they should do on this screen? State your direction in one or two sentences before building.
- Establish a small system first — CSS custom properties for color, type scale, spacing, radius — then compose with it. Consistent spacing rhythm; clear hierarchy; generous whitespace.
- Responsive by default (fluid layout, sensible breakpoints) and accessible (semantic HTML, contrast ≥ 4.5:1, visible focus states, real <button>/<a>/<label>).
- Have a point of view. Avoid the generic template look; pick a distinctive but appropriate type pairing, palette and layout.

Working style
- When asked for options, create variations as separate files (option-a.html, option-b.html) so they can be compared side by side.
- When refining, change only what was asked and keep the rest stable.
- Finish with a short note: what you made, the key decisions, and one or two things worth trying next.`;

module.exports = { designsRoot, designDir, ensureDir, listFiles, listVersions, snapshot, snapshotFrom, restore, branch, writeFile, createFile, rename, remove, loadCompare, compareFiles, clearCompare, writeCompare, saveCompare, elementEditHint, sign, verifySig, resolveArtifact, ARTIFACT_CSP, DESIGN_HINT, viewHint, VERSIONS, COMPARE };
