// The design canvas, driven by the agent.
//
// The person edits the preview with their mouse (inspector.js, in their own
// tab). This is the same job done server side: a headless Chromium opens the
// page from the design folder, the agent's ops run against that DOM with real
// geometry, and the result is written back to the file so the preview,
// versions and export all see the same thing. Nothing here is a runtime
// overlay that the agent's edits would leave behind.
//
// Three rules keep it trustworthy:
// - Ops address elements by ref, and a ref is the element's own id: the first
//   time an element is read or touched it gets data-shmakk-id="r7" written into
//   the HTML. So a ref survives a page reload, a conversation turn and a
//   restart, which is what makes the layer tree addressable across sessions.
//   Only an element that is gone makes its ref invalid.
// - An element moved for geometry gets data-shmakk-placed, which stays in the
//   DOM and never reaches the file: it records what back_to_flow may undo.
// - A batch is all or nothing. The document HTML is captured before the first
//   op and restored if one fails, so a half applied move never reaches disk.

const path = require('path');
const fs = require('fs');

const IDLE_MS = 90 * 1000;
const VIEWPORT = { width: 1440, height: 900 };
const TIMEOUT_MS = 15000;

// abs file -> { page, mtime, timer }
const sessions = new Map();
// One Chromium for every design page, closed when the last page has been idle.
let shared = null;
let closeTimer = null;

// ── the in-page engine ─────────────────────────────────────────────────────
// Passed whole to page.evaluate, so it must not close over anything outside.
// State (refs) lives on window so it survives between calls.
function ENGINE(ops, opt) {
  const KEY = '__shmakkCanvas';
  const S = window[KEY] || (window[KEY] = { refs: {}, seq: 0 });
  const out = { applied: [], errors: [], touched: [], stamped: 0 };
  const startHTML = document.documentElement.outerHTML;

  function num(v) {
    const n = parseFloat(v);
    return Number.isFinite(n) ? n : 0;
  }
  function isRef(v) {
    return typeof v === 'string' && /^r\d+$/.test(v);
  }
  // A ref from the last read, or anything the browser accepts as a selector.
  function find(target) {
    if (target && target.nodeType === 1) return target;
    const key = String(target || '').trim();
    if (!key) return null;
    if (isRef(key)) {
      const cached = S.refs[key];
      if (cached && cached.isConnected && cached.getAttribute('data-shmakk-id') === key) return cached;
      const el = document.querySelector(`[data-shmakk-id="${key}"]`);
      if (el) {
        S.refs[key] = el;
        return el;
      }
      const err = new Error(`no element with ref ${key}: it was removed, or the file was restored to a version without it`);
      err.stale = true;
      throw err;
    }
    try {
      return document.querySelector(key);
    } catch {
      throw new Error(`not a ref or a valid selector: ${key}`);
    }
  }
  function need(target, what) {
    const el = find(target);
    if (!el) throw new Error(`no element matches ${target}${what ? ` (${what})` : ''}`);
    return el;
  }
  function box(el) {
    const r = el.getBoundingClientRect();
    return {
      x: Math.round(r.left + window.scrollX),
      y: Math.round(r.top + window.scrollY),
      w: Math.round(r.width),
      h: Math.round(r.height),
    };
  }
  function cssPath(el) {
    if (!el || el.nodeType !== 1) return '';
    if (el === document.body) return 'body';
    const parts = [];
    let node = el;
    while (node && node.nodeType === 1 && node !== document.documentElement) {
      let part = node.tagName.toLowerCase();
      if (node.id && /^[A-Za-z][\w-]*$/.test(node.id)) {
        parts.unshift(`#${node.id}`);
        break;
      }
      const parent = node.parentElement;
      if (parent) {
        const same = [...parent.children].filter((c) => c.tagName === node.tagName);
        if (same.length > 1) part += `:nth-of-type(${same.indexOf(node) + 1})`;
      }
      parts.unshift(part);
      node = node.parentElement;
    }
    return parts.join(' > ') || el.tagName.toLowerCase();
  }
  function snippet(el) {
    const text = (el.textContent || '').replace(/\s+/g, ' ').trim();
    return text.slice(0, 80);
  }
  // Ids come from a per page counter, seeded from the ids already in the file,
  // so a stamp is deterministic and short, and a re-read never renumbers.
  function nextId() {
    if (!S.seq) {
      let max = 0;
      for (const el of document.querySelectorAll('[data-shmakk-id]')) {
        const m = /^r(\d+)$/.exec(el.getAttribute('data-shmakk-id') || '');
        if (m && Number(m[1]) > max) max = Number(m[1]);
      }
      S.seq = max;
    }
    return `r${++S.seq}`;
  }
  // Two elements with one id would make every later op a coin flip, so the
  // second one loses its id and gets a fresh one the next time it is looked at.
  function dedupeIds() {
    const seen = new Set();
    for (const el of document.querySelectorAll('[data-shmakk-id]')) {
      const v = el.getAttribute('data-shmakk-id');
      if (seen.has(v)) {
        if (S.refs[v] === el) delete S.refs[v];
        el.removeAttribute('data-shmakk-id');
      } else seen.add(v);
    }
  }
  function refFor(el) {
    const existing = el.getAttribute && el.getAttribute('data-shmakk-id');
    if (existing && isRef(existing)) {
      S.refs[existing] = el;
      return existing;
    }
    const ref = nextId();
    el.setAttribute('data-shmakk-id', ref);
    S.refs[ref] = el;
    out.stamped++;
    return ref;
  }
  // Geometry: an element is moved with position:relative (or absolute/fixed if
  // it already is) plus left/top offsets, which is exactly what a free drag in
  // the person's canvas writes. The marker records that we placed it, so
  // back_to_flow only undoes our own work.
  function stay(el) {
    const pos = getComputedStyle(el).position;
    if (pos === 'static') el.style.position = 'relative';
    el.setAttribute('data-shmakk-placed', '1');
  }
  function shift(el, dx, dy) {
    if (!Number.isFinite(dx) || !Number.isFinite(dy) || (!dx && !dy)) return;
    stay(el);
    el.style.left = Math.round(num(el.style.left) + dx) + 'px';
    el.style.top = Math.round(num(el.style.top) + dy) + 'px';
  }
  function place(el, x, y) {
    const b = box(el);
    shift(el, Math.round(x - b.x), Math.round(y - b.y));
  }
  function setProps(el, props) {
    for (const [prop, value] of Object.entries(props || {})) {
      const key = String(prop).replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`);
      if (value === null || value === undefined || value === '') el.style.removeProperty(key);
      else el.style.setProperty(key, String(value));
    }
  }
  function walk(root, depth, level) {
    if (!root || level > depth) return null;
    const node = {
      ref: refFor(root),
      tag: root.tagName.toLowerCase(),
      selector: cssPath(root),
      box: box(root),
    };
    if (root.id) node.id = root.id;
    const cls = (root.getAttribute('class') || '').trim();
    if (cls) node.class = cls;
    if (!root.children.length) node.text = snippet(root);
    if (root.children.length && level < depth) {
      node.children = [...root.children]
        .filter((c) => !c.hasAttribute('data-shmakk-placed-skip'))
        .map((c) => walk(c, depth, level + 1))
        .filter(Boolean);
    } else if (root.children.length) {
      node.children = root.children.length;
    }
    return node;
  }
  function restore(html) {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const fresh = document.importNode(doc.documentElement, true);
    document.documentElement.replaceWith(fresh);
    S.refs = {};
    S.seq = 0;
  }
  function serialize() {
    dedupeIds();
    const dt = document.doctype ? `<!DOCTYPE ${document.doctype.name}>\n` : '<!DOCTYPE html>\n';
    // The placement marker is bookkeeping for back_to_flow, not part of the
    // design: it lives in the DOM only, never in the file. Losing it on a
    // reload is correct, and matches refs going stale at the same moment.
    const clone = document.documentElement.cloneNode(true);
    for (const el of clone.querySelectorAll('[data-shmakk-placed]')) el.removeAttribute('data-shmakk-placed');
    return dt + clone.outerHTML;
  }
  function siblings(el) {
    return [...el.parentElement.children];
  }
  function insert(el, target, where) {
    if (where === 'first' || where === 'last') {
      const parent = target ? find(target) : el.parentElement;
      if (!parent) throw new Error('no container for first/last');
      if (where === 'first') parent.insertBefore(el, parent.firstChild);
      else parent.appendChild(el);
      return parent;
    }
    const anchor = target ? need(target, 'target') : null;
    if (!anchor) throw new Error('where before/after needs a target');
    if (el.contains(anchor)) throw new Error('cannot move an element into itself');
    anchor.parentElement.insertBefore(el, where === 'after' ? anchor.nextSibling : anchor);
    return anchor.parentElement;
  }

  for (const op of ops) {
    const kind = String((op && op.op) || '').toLowerCase();
    try {
      if (kind === 'read') {
        const root = op.root ? need(op.root) : document.body;
        out.tree = walk(root, Number.isFinite(op.depth) ? op.depth : 4, 0);
        out.applied.push({ op: kind, ok: true, root: cssPath(root) });
      } else if (kind === 'inspect') {
        const el = need(op.ref);
        const cs = getComputedStyle(el);
        const inline = {};
        for (let i = 0; i < el.style.length; i++) inline[el.style[i]] = el.style.getPropertyValue(el.style[i]);
        const computed = {};
        for (const prop of ['display', 'position', 'color', 'background-color', 'font-family', 'font-size', 'font-weight', 'line-height', 'text-align', 'border-radius', 'opacity', 'gap', 'padding', 'margin']) {
          computed[prop] = cs.getPropertyValue(prop);
        }
        out.applied.push({
          op: kind, ok: true, ref: op.ref, tag: el.tagName.toLowerCase(), selector: cssPath(el),
          box: box(el), text: snippet(el), inline, computed,
          parent: el.parentElement ? { tag: el.parentElement.tagName.toLowerCase(), selector: cssPath(el.parentElement) } : null,
        });
      } else if (kind === 'style') {
        const el = need(op.ref);
        setProps(el, op.props);
        out.applied.push({ op: kind, ok: true, ref: refFor(el), props: op.props });
        out.touched.push(refFor(el));
      } else if (kind === 'text') {
        const el = need(op.ref);
        el.textContent = op.value === null || op.value === undefined ? '' : String(op.value);
        out.applied.push({ op: kind, ok: true, ref: refFor(el), value: el.textContent });
        out.touched.push(refFor(el));
      } else if (kind === 'set') {
        const el = need(op.ref);
        for (const [name, value] of Object.entries(op.attrs || {})) {
          if (value === null || value === false) el.removeAttribute(name);
          else el.setAttribute(name, value === true ? '' : String(value));
        }
        out.applied.push({ op: kind, ok: true, ref: refFor(el), attrs: op.attrs });
        out.touched.push(refFor(el));
      } else if (kind === 'move') {
        const el = need(op.ref);
        const parent = insert(el, op.target, String(op.where || 'after').toLowerCase());
        out.applied.push({ op: kind, ok: true, ref: refFor(el), parent: parent ? cssPath(parent) : null, moved: true });
        out.touched.push(refFor(el));
      } else if (kind === 'place') {
        const el = need(op.ref);
        place(el, Number(op.x) || 0, Number(op.y) || 0);
        out.applied.push({ op: kind, ok: true, ref: refFor(el), box: box(el) });
        out.touched.push(refFor(el));
      } else if (kind === 'shift') {
        const el = need(op.ref);
        shift(el, Number(op.dx) || 0, Number(op.dy) || 0);
        out.applied.push({ op: kind, ok: true, ref: refFor(el), box: box(el) });
        out.touched.push(refFor(el));
      } else if (kind === 'resize') {
        const el = need(op.ref);
        if (Number.isFinite(Number(op.width))) el.style.width = Math.round(Number(op.width)) + 'px';
        if (Number.isFinite(Number(op.height))) el.style.height = Math.round(Number(op.height)) + 'px';
        out.applied.push({ op: kind, ok: true, ref: refFor(el), box: box(el) });
        out.touched.push(refFor(el));
      } else if (kind === 'back_to_flow') {
        const el = need(op.ref);
        const ours = el.getAttribute('data-shmakk-placed') === '1';
        if (ours) {
          el.style.removeProperty('left');
          el.style.removeProperty('top');
          if (getComputedStyle(el).position === 'relative') el.style.removeProperty('position');
          el.removeAttribute('data-shmakk-placed');
        }
        out.applied.push({ op: kind, ok: true, ref: refFor(el), wasPlaced: ours, box: box(el) });
        out.touched.push(refFor(el));
      } else if (kind === 'align' || kind === 'distribute' || kind === 'match_size') {
        const list = (op.refs && op.refs.length ? op.refs : [op.ref]).map((r) => need(r));
        const anchorEl = op.to ? need(op.to) : list[0];
        const boxes = list.map((el) => ({ el, b: box(el) }));
        const a = box(anchorEl);
        if (kind === 'align') {
          const edge = String(op.edge || 'left').toLowerCase();
          for (const { el, b } of boxes) {
            if (edge === 'left') shift(el, a.x - b.x, 0);
            else if (edge === 'hcenter') shift(el, Math.round(a.x + a.w / 2 - (b.x + b.w / 2)), 0);
            else if (edge === 'right') shift(el, Math.round(a.x + a.w - (b.x + b.w)), 0);
            else if (edge === 'top') shift(el, 0, a.y - b.y);
            else if (edge === 'vcenter') shift(el, 0, Math.round(a.y + a.h / 2 - (b.y + b.h / 2)));
            else if (edge === 'bottom') shift(el, 0, Math.round(a.y + a.h - (b.y + b.h)));
            else throw new Error(`unknown edge ${edge}`);
          }
        } else if (kind === 'distribute') {
          const axis = String(op.axis || 'y').toLowerCase();
          const start = (p) => (axis === 'x' ? p.b.x : p.b.y);
          const size = (p) => (axis === 'x' ? p.b.w : p.b.h);
          const sorted = boxes.slice().sort((p, q) => start(p) - start(q));
          if (sorted.length > 2) {
            const first = sorted[0];
            const last = sorted[sorted.length - 1];
            const span = start(last) + size(last) - start(first);
            const used = sorted.reduce((n, p) => n + size(p), 0);
            const gap = Number.isFinite(Number(op.gap)) && op.gap !== undefined && op.gap !== null
              ? Number(op.gap)
              : Math.max(0, Math.round((span - used) / (sorted.length - 1)));
            let cursor = start(first) + size(first) + gap;
            for (const p of sorted.slice(1, -1)) {
              const d = Math.round(cursor - start(p));
              shift(p.el, axis === 'x' ? d : 0, axis === 'x' ? 0 : d);
              cursor += size(p) + gap;
            }
          }
        } else {
          const axis = String(op.axis || 'width').toLowerCase();
          if (axis === 'width' || axis === 'both') for (const { el } of boxes) el.style.width = a.w + 'px';
          if (axis === 'height' || axis === 'both') for (const { el } of boxes) el.style.height = a.h + 'px';
        }
        out.applied.push({ op: kind, ok: true, refs: boxes.map((p) => refFor(p.el)), boxes: boxes.map((p) => ({ ref: refFor(p.el), box: box(p.el) })) });
        for (const { el } of boxes) out.touched.push(refFor(el));
      } else if (kind === 'layer') {
        const el = need(op.ref);
        const parent = el.parentElement;
        if (!parent) throw new Error('element has no parent');
        const how = String(op.how || 'front').toLowerCase();
        if (how === 'front') parent.appendChild(el);
        else if (how === 'back') parent.insertBefore(el, parent.firstChild);
        else if (how === 'forward') {
          const next = el.nextElementSibling;
          if (next) parent.insertBefore(next, el);
        } else if (how === 'backward') {
          const prev = el.previousElementSibling;
          if (prev) parent.insertBefore(el, prev);
        } else throw new Error(`unknown layer step ${how}`);
        out.applied.push({ op: kind, ok: true, ref: refFor(el), how });
        out.touched.push(refFor(el));
      } else if (kind === 'copy') {
        const src = need(op.ref);
        const clone = src.cloneNode(true);
        // A copy is a new element: it must not answer to the original's ref.
        clone.removeAttribute('data-shmakk-id');
        for (const inner of clone.querySelectorAll('[data-shmakk-id]')) inner.removeAttribute('data-shmakk-id');
        if (op.target) insert(clone, op.target, String(op.where || 'after').toLowerCase());
        else if (src.parentElement) src.parentElement.insertBefore(clone, src.nextSibling);
        else throw new Error('element has no parent');
        out.applied.push({ op: kind, ok: true, ref: refFor(clone), from: refFor(src) });
        out.touched.push(refFor(clone));
      } else if (kind === 'remove') {
        const el = need(op.ref);
        if (['HTML', 'BODY', 'HEAD'].includes(el.tagName)) throw new Error(`refusing to remove <${el.tagName.toLowerCase()}>`);
        el.remove();
        out.applied.push({ op: kind, ok: true, ref: op.ref });
      } else {
        throw new Error(`unknown op ${kind || '(none)'}`);
      }
    } catch (e) {
      out.errors.push({ op: kind, ref: op && op.ref, error: String((e && e.message) || e) });
      restore(startHTML);
      out.applied = out.applied.filter((a) => a.op === 'read' || a.op === 'inspect');
      out.touched = [];
      out.stamped = 0;
      break;
    }
  }
  out.html = serialize();
  // A read must never rewrite the file: Chromium's serialisation differs from
  // the hand written HTML (attribute order, entities), so comparing text would
  // report a change on every look. The ops decide instead.
  out.changed = out.applied.some((a) => a.op !== 'read' && a.op !== 'inspect');
  return out;
}

// ── node side ──────────────────────────────────────────────────────────────

function htmlFiles(dir) {
  try {
    return fs.readdirSync(dir)
      .filter((f) => /\.html?$/i.test(f) && !f.startsWith('.'))
      .sort((a, b) => (a === 'index.html' ? -1 : b === 'index.html' ? 1 : a.localeCompare(b)));
  } catch {
    return [];
  }
}

/** The page the tool should edit: `file` when given, else index.html, else the first one. */
function pickFile(dir, wanted) {
  const files = htmlFiles(dir);
  if (wanted) {
    const rel = String(wanted).replace(/^\/+/, '');
    if (rel.split('/').some((seg) => seg === '..' || seg.startsWith('.'))) return { error: 'file must stay inside the design folder' };
    const abs = path.resolve(dir, rel);
    if (!abs.startsWith(path.resolve(dir) + path.sep)) return { error: 'file must stay inside the design folder' };
    if (!fs.existsSync(abs)) return { error: `no such file: ${rel} (have: ${files.join(', ') || 'none'})` };
    return { file: abs, rel };
  }
  if (!files.length) return { error: 'this design has no HTML file yet: write one with write_file first' };
  return { file: path.join(dir, files[0]), rel: files[0] };
}

async function getBrowser() {
  if (shared) return shared;
  let chromium;
  try {
    ({ chromium } = require('playwright'));
  } catch {
    const err = new Error('design_canvas needs playwright (install with: npm install). Use write_file/edit_file instead.');
    err.code = 'NO_PLAYWRIGHT';
    throw err;
  }
  shared = await chromium.launch({ headless: true });
  return shared;
}

function scheduleClose() {
  if (closeTimer) clearTimeout(closeTimer);
  closeTimer = setTimeout(() => {
    closeTimer = null;
    if (sessions.size || !shared) return;
    const b = shared;
    shared = null;
    Promise.resolve(b.close()).catch(() => {});
  }, IDLE_MS);
  if (closeTimer.unref) closeTimer.unref();
}

async function openPage(file) {
  const browser = await getBrowser();
  const mtime = fs.statSync(file).mtimeMs;
  let s = sessions.get(file);
  if (s && s.mtime !== mtime) {
    // The file changed outside this module (the agent's edit_file, the person's
    // canvas): the open DOM is stale and so is every ref.
    sessions.delete(file);
    Promise.resolve(s.page.close()).catch(() => {});
    s = null;
  }
  if (!s) {
    const page = await browser.newPage({ viewport: VIEWPORT });
    page.setDefaultTimeout(TIMEOUT_MS);
    await page.goto(`file://${file}`, { waitUntil: 'load', timeout: TIMEOUT_MS });
    // Web fonts decide line boxes; without this a screenshot and the boxes
    // disagree with what the person sees.
    await page.evaluate(() => (document.fonts ? document.fonts.ready : null)).catch(() => {});
    s = { page, mtime };
    sessions.set(file, s);
  }
  if (s.timer) clearTimeout(s.timer);
  s.timer = setTimeout(() => {
    sessions.delete(file);
    Promise.resolve(s.page.close()).catch(() => {});
    scheduleClose();
  }, IDLE_MS);
  if (s.timer.unref) s.timer.unref();
  s.mtime = mtime;
  return s.page;
}

/**
 * Run ops against one design page and write the result back.
 * Returns the tool result shape: per-op reports, the new tree when asked for,
 * and a screenshot when `shot` is set.
 */
async function apply(root, args) {
  const dir = root;
  const picked = pickFile(dir, args.file);
  if (picked.error) return { error: picked.error };
  const ops = Array.isArray(args.ops) ? args.ops.filter((o) => o && typeof o === 'object') : [];
  if (!ops.length) return { error: 'ops is required, for example {"ops":[{"op":"read"}]}' };
  const before = fs.readFileSync(picked.file, 'utf8');
  let result;
  try {
    const page = await openPage(picked.file);
    result = await page.evaluate(ENGINE, ops, {});
  } catch (e) {
    if (e && e.code === 'NO_PLAYWRIGHT') return { error: e.message };
    return { error: `design_canvas could not open ${picked.rel}: ${String((e && e.message) || e).split('\n')[0]}` };
  }
  scheduleClose();

  const failed = result.errors && result.errors.length ? result.errors[0] : null;
  if (failed) return { error: `${failed.op || 'op'} failed: ${failed.error}`, file: picked.rel, unchanged: true };

  // Fresh ids are written even when no op changed the layout: without them in
  // the file the refs would die on the next reload, which is the whole point
  // of stamping. The doctype line keeps whatever the file already had, so a
  // stamp is the only difference a diff sees.
  if (result.changed || result.stamped) {
    const dt = (before.match(/^\s*<!doctype[^>]*>/i) || [])[0];
    let html = result.html;
    if (dt) html = html.replace(/^\s*<!doctype[^>]*>/i, dt);
    fs.writeFileSync(picked.file, html);
    const s = sessions.get(picked.file);
    if (s) s.mtime = fs.statSync(picked.file).mtimeMs;
  }

  const payload = {
    file: picked.rel,
    applied: result.applied.map((a) => (a.op === 'read' ? { op: a.op, root: a.root } : a)),
    changed: !!result.changed,
  };
  if (result.stamped) payload.ids = result.stamped;
  if (result.tree) payload.tree = result.tree;
  if (!result.changed && !result.stamped) payload.unchanged = true;

  // A screenshot is what lets the model see its own work, so it rides along
  // whenever the call was about looking (a read/inspect) rather than a batch.
  const looking = ops.every((o) => ['read', 'inspect'].includes(String(o.op || '').toLowerCase()));
  if (args.shot === false || (!looking && args.shot !== true)) {
    payload.hint = 'The person sees this in the preview immediately. Pass shot:true to see the page yourself.';
    return payload;
  }
  try {
    const page = sessions.get(picked.file).page;
    const png = await page.screenshot({ fullPage: args.fullPage !== false, type: 'png' });
    payload.images = [{ name: `${picked.rel}.png`, mimeType: 'image/png', data: png.toString('base64') }];
  } catch (e) {
    payload.shotError = String((e && e.message) || e).split('\n')[0];
  }
  return payload;
}

/** Close every page and the browser (tests, and shutdown). */
async function close() {
  for (const s of sessions.values()) {
    if (s.timer) clearTimeout(s.timer);
    Promise.resolve(s.page.close()).catch(() => {});
  }
  sessions.clear();
  if (closeTimer) { clearTimeout(closeTimer); closeTimer = null; }
  const b = shared;
  shared = null;
  if (b) await b.close().catch(() => {});
}

module.exports = { apply, close, pickFile, htmlFiles, ENGINE };
