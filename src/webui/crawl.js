// Crawl a site the person is already looking at, one screen per state.
//
// page-capture.js captures a single screen. A flow is more than one screen, and
// the screens a flow needs are usually the ones the address never mentions: a
// tab, a wizard step, a detail view behind a link. This module walks the states
// reachable from the open page and captures each one into the same design
// folder, so the agent gets the whole flow instead of the first screen.
//
// Two steps, kept apart on purpose:
//
//   plan(page, opts)  read only. Follows same origin links from the open page,
//                     bounded by depth and by a hard state cap, and returns the
//                     graph it found. It leaves the page where it found it.
//   run(page, opts, onScreen)
//                     walks that graph, and for every state it settles the page,
//                     reads it with pageCapture.captureOpen and writes it with
//                     pageCapture.saveScreen(..., { byContent: true }).
//
// The browser is shared with the rest of shmakk, so this is deliberately timid:
// links only, never a click, never a form submit, same origin only, and a
// blocklist for the addresses that destroy things. `safeOnly` (the default)
// also refuses transitions that only change the hash, because those are the ones
// that hide behind a tab strip and multiply without limit.
//
// Progress is emitted as plain objects through `onScreen`, one per state, plus a
// `plan` event up front and a `done` event at the end. A caller streams them; a
// listener that throws cannot break the crawl.

const pageCapture = require('./page-capture');

const NAV_TIMEOUT_MS = 30000;
// The same window page-capture.js uses before it reads a page: fonts, lazy
// images and CSS-in-JS land shortly after DOMContentLoaded.
const SETTLE_MS = 700;
const SETTLE_SCROLL_MS = 150;
const SETTLE_NETWORK_MS = 6000;
// Discovery only needs the DOM, not the pixels, so it waits less.
const DISCOVER_NETWORK_MS = 6000;
const DISCOVER_WAIT_MS = 250;

const DEFAULT_DEPTH = 2;
const DEFAULT_CAP = 12;
const MAX_DEPTH = 5;
const MAX_STATES = 100;
const MAX_LINKS = 400;

// Addresses that do something irreversible, or that leave the flow. Matched
// against the path and the query, never against the whole href.
const DEFAULT_BLOCK = [
  /(^|\/)(log-?out|sign-?out|signout|logoff|logout)(\/|$|[?#._-])/i,
  /(^|\/)(delete|destroy|remove|purge)(\/|$|[?#._-])/i,
  /(^|\/)(unsubscribe|deactivate|revoke|disable-account)(\/|$|[?#._-])/i,
  /(^|\/)(checkout|purchase|pay|payment|place-order)(\/|$|[?#._-])/i,
];

// A link labelled like this is destructive whatever its address says.
const BLOCKED_TEXT = /^\s*(log ?out|sign ?out|logoff|delete|destroy|remove|purge|unsubscribe|deactivate|revoke|delete account|close account|cancel account|place order|pay now|buy now|checkout)\b/i;

const SKIP_SCHEMES = /^(javascript|mailto|tel|sms|data|blob|about|file|chrome):/i;
const TRACKING_PARAM = /^(utm_|gclid$|fbclid$|msclkid$|dclid$|yclid$|mc_cid$|mc_eid$|igshid$|ref$|ref_src$|_ga$)/i;

// ── small helpers ─────────────────────────────────────────────────────────

function clampInt(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(n)));
}

function assertPage(page) {
  if (!page || typeof page.url !== 'function' || typeof page.goto !== 'function') {
    throw new TypeError('crawl needs an open Playwright page');
  }
}

function readUrl(page) {
  try { return String(page.url() || ''); } catch { return ''; }
}

function isWebUrl(raw) {
  return /^https?:\/\//i.test(String(raw || ''));
}

const tick = async (page, ms) => {
  if (typeof page.waitForTimeout === 'function') await page.waitForTimeout(ms).catch(() => {});
};

async function waitForIdle(page, timeout) {
  if (typeof page.waitForLoadState === 'function') {
    await page.waitForLoadState('networkidle', { timeout }).catch(() => {});
  }
}

async function titleOf(page) {
  if (typeof page.title !== 'function') return '';
  try { return String((await page.title()) || '').trim().slice(0, 120); } catch { return ''; }
}

// ── addresses ─────────────────────────────────────────────────────────────

function normalizePath(pathname) {
  let p = String(pathname || '/').replace(/\/{2,}/g, '/');
  if (p.length > 1) p = p.replace(/\/+$/, '');
  return p || '/';
}

// "#", "#/" and "" are the same place, and so are "#/pricing" and "#pricing".
// Without this, a router that writes one form and a link that writes the other
// spend the state budget twice on one screen.
function normalizeHash(raw) {
  let v = String(raw || '');
  if (v.startsWith('#')) v = v.slice(1);
  v = v.replace(/^\/+/, '');
  return v;
}

function hashPart(raw) {
  try { return normalizeHash(new URL(raw).hash); } catch { return ''; }
}

function pathOf(raw) {
  try { return normalizePath(new URL(raw).pathname); } catch { return '/'; }
}

// Drop the parameters that only ever track, so one screen cannot become ten.
function cleanUrl(raw) {
  const url = new URL(raw);
  for (const key of [...url.searchParams.keys()]) {
    if (TRACKING_PARAM.test(key)) url.searchParams.delete(key);
  }
  return url.href;
}

// The name of a screen. The query is deliberately not part of it: ?page=2 and
// ?page=3 are usually the same template, and counting them separately is how a
// crawl eats its budget before it reaches a second real page.
function stateKey(raw) {
  let url;
  try { url = new URL(raw); } catch { return null; }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  const hash = normalizeHash(url.hash);
  return `${url.origin}${normalizePath(url.pathname)}${hash ? `#${hash}` : ''}`;
}

// The document a screen belongs to. Two states with the same document key are
// one page load apart only by hash, which is a router transition, not a fetch.
function docKey(raw) {
  let url;
  try { url = new URL(raw); } catch { return null; }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  return `${url.origin}${normalizePath(url.pathname)}${url.search}`;
}

function sameDocument(a, b) {
  const ka = docKey(a);
  const kb = docKey(b);
  return Boolean(ka) && ka === kb;
}

// A hash only transition: same document, different hash.
function hashOnly(fromRaw, toRaw) {
  if (!sameDocument(fromRaw, toRaw)) return false;
  return hashPart(fromRaw) !== hashPart(toRaw);
}

function safeUrl(raw, base) {
  const text = String(raw || '').trim();
  if (!text || SKIP_SCHEMES.test(text)) return null;
  let url;
  try { url = new URL(text, base || undefined); } catch { return null; }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  if (url.username || url.password) return null;
  try { return cleanUrl(url.href); } catch { return null; }
}

// ── blocklist ─────────────────────────────────────────────────────────────

function compileBlocklist(extra) {
  const out = DEFAULT_BLOCK.slice();
  if (!Array.isArray(extra)) return out;
  for (const entry of extra) {
    if (entry instanceof RegExp) { out.push(entry); continue; }
    const source = String(entry || '').trim();
    if (!source) continue;
    try {
      out.push(new RegExp(source, 'i'));
    } catch {
      out.push(new RegExp(source.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'));
    }
  }
  return out;
}

// Why a candidate is not worth capturing, or null when it is fine.
function blockedReason(href, text, ctx = {}) {
  if (!href) return 'not-a-web-address';
  let url;
  try { url = new URL(href); } catch { return 'not-a-web-address'; }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return 'not-a-web-address';
  if (ctx.origin && url.origin !== ctx.origin) return 'external-host';

  const label = String(text || '');
  if (label && BLOCKED_TEXT.test(label)) return 'destructive-label';

  const haystack = `${url.pathname}${url.search}`;
  for (const re of ctx.blocklist || []) {
    if (re.test(haystack)) return 'blocked-address';
  }
  return null;
}

// ── discovery inside the page ─────────────────────────────────────────────
// Playwright serialises this, so it may only touch its own arguments and the
// DOM. Links only: a click is a side effect, and this module does not take
// side effects while it is looking around.

function collectLinks(input) {
  const limit = (input && Number(input.limit)) || 400;
  const base = document.baseURI;
  const out = [];
  const seen = new Set();
  const push = (href, label) => {
    if (!href || out.length >= limit) return;
    if (seen.has(href)) return;
    seen.add(href);
    out.push({ href, text: String(label || '').replace(/\s+/g, ' ').trim().slice(0, 80), kind: 'link' });
  };

  const anchors = document.querySelectorAll('a[href], area[href]');
  for (const el of anchors) {
    let href;
    try { href = new URL(el.getAttribute('href'), base).href; } catch { continue; }
    const label = el.getAttribute('aria-label') || el.getAttribute('title') || el.textContent || '';
    push(href, label);
  }

  // A router link rendered as something other than an anchor opts in here, with
  // the address it stands for. Nothing is clicked either way.
  for (const el of document.querySelectorAll('[data-shmakk-crawl]')) {
    const target = String(el.getAttribute('data-shmakk-crawl') || '').trim();
    if (!target || target === 'click') continue;
    let href;
    try { href = new URL(target, base).href; } catch { continue; }
    const label = el.getAttribute('aria-label') || el.textContent || '';
    push(href, label);
  }

  return out;
}

async function readLinks(page) {
  if (typeof page.evaluate !== 'function') return [];
  const found = await page.evaluate(collectLinks, { limit: MAX_LINKS }).catch(() => []);
  return Array.isArray(found) ? found : [];
}

// ── moving the page ───────────────────────────────────────────────────────

// Put the shared page on a state. Returns how it got there:
//   'stay' when it is already there, 'hash' for a router transition inside the
//   loaded document, 'goto' for a real navigation.
async function enter(page, node) {
  const target = typeof node === 'string' ? { url: node, id: node } : node;
  const live = readUrl(page);
  if (sameDocument(live, target.url)) {
    const want = hashPart(target.url);
    if (hashPart(live) === want) return 'stay';
    await page.evaluate((hash) => {
      if (hash) {
        window.location.hash = hash;
      } else {
        history.replaceState(null, '', window.location.pathname + window.location.search);
        // A router that listens for popstate will not hear replaceState.
        window.dispatchEvent(new Event('popstate'));
      }
    }, want).catch(() => {});
    await waitForIdle(page, 3000);
    await tick(page, DISCOVER_WAIT_MS);
    return 'hash';
  }
  await page.goto(target.url, { waitUntil: 'domcontentloaded', timeout: NAV_TIMEOUT_MS });
  return 'goto';
}

// The window page-capture.js gives a page before it reads it. Kept in one place
// here because every state goes through it, and it has to match what a single
// capture does or the crawled pages will look half loaded next to the others.
async function settle(page, options = {}) {
  const quiet = Number.isFinite(options.quietMs) ? Math.max(0, options.quietMs) : SETTLE_MS;
  await waitForIdle(page, options.networkMs || SETTLE_NETWORK_MS);
  await tick(page, quiet);
  if (typeof page.evaluate === 'function') {
    await page.evaluate(() => window.scrollTo(0, document.body ? document.body.scrollHeight : 0)).catch(() => {});
    await tick(page, SETTLE_SCROLL_MS);
    await page.evaluate(() => window.scrollTo(0, 0)).catch(() => {});
  }
}

// ── plan ──────────────────────────────────────────────────────────────────

async function plan(page, options = {}) {
  const options_ = options || {};
  assertPage(page);

  const depth = clampInt(options_.depth, 1, MAX_DEPTH, DEFAULT_DEPTH);
  const maxStates = clampInt(options_.maxStates, 1, MAX_STATES, DEFAULT_CAP);
  const safeOnly = options_.safeOnly !== false;
  const blocklist = compileBlocklist(options_.blocklist);

  const live = readUrl(page);
  if (!isWebUrl(live)) {
    throw new Error('The browser has no page open yet. Give it an address first.');
  }
  const rootUrl = safeUrl(live) || live;
  const origin = new URL(rootUrl).origin;

  const nodes = [];
  const edges = [];
  const skipped = [];
  const byKey = new Map();
  let capped = false;

  const addNode = (url, level, via, kind) => {
    const key = stateKey(url);
    const node = {
      id: key,
      url,
      path: pathOf(url),
      hash: hashPart(url),
      depth: level,
      via: via || null,
      kind: kind || 'link',
      title: '',
    };
    nodes.push(node);
    byKey.set(key, node);
    return node;
  };

  const start = addNode(rootUrl, 0, null, 'start');
  start.title = await titleOf(page);

  const queue = [start];
  try {
    while (queue.length) {
      const node = queue.shift();
      if (node.depth >= depth) continue;

      let moved;
      try {
        moved = await enter(page, node);
      } catch (e) {
        skipped.push({ url: node.url, reason: 'unreachable', from: node.id });
        continue;
      }
      if (moved !== 'stay') {
        await waitForIdle(page, DISCOVER_NETWORK_MS);
        await tick(page, DISCOVER_WAIT_MS);
      }
      if (!node.title) node.title = await titleOf(page);

      for (const candidate of await readLinks(page)) {
        const href = safeUrl(candidate.href, node.url);
        if (!href) {
          skipped.push({ url: String(candidate.href || ''), reason: 'not-a-web-address', from: node.id });
          continue;
        }

        const reason = blockedReason(href, candidate.text, { origin, blocklist });
        if (reason) {
          skipped.push({ url: href, reason, from: node.id });
          continue;
        }

        const key = stateKey(href);
        if (!key) {
          skipped.push({ url: href, reason: 'not-a-web-address', from: node.id });
          continue;
        }

        const known = byKey.get(key);
        if (known) {
          if (known.id !== node.id) {
            edges.push({ from: node.id, to: known.id, kind: candidate.kind || 'link', label: candidate.text, url: known.url });
          }
          continue;
        }

        // A tab strip rewrites the hash and never fetches anything. That is the
        // unbounded part of a site, so safeOnly leaves it alone.
        if (safeOnly && hashOnly(node.url, href)) {
          skipped.push({ url: href, reason: 'hash-only', from: node.id });
          continue;
        }

        if (nodes.length >= maxStates) {
          capped = true;
          skipped.push({ url: href, reason: 'state-cap', from: node.id });
          continue;
        }

        const child = addNode(href, node.depth + 1, node.id, candidate.kind || 'link');
        edges.push({ from: node.id, to: child.id, kind: candidate.kind || 'link', label: candidate.text, url: child.url });
        queue.push(child);
      }
    }
  } finally {
    // Looking around is not supposed to move the person's browser.
    if (options_.restore !== false) await enter(page, start).catch(() => {});
  }

  return {
    start: start.id,
    origin,
    depth,
    maxStates,
    safeOnly,
    capped,
    nodes,
    edges,
    skipped,
  };
}

// ── run ───────────────────────────────────────────────────────────────────

function emitter(onScreen) {
  if (typeof onScreen !== 'function') return () => {};
  return (event) => {
    try { onScreen(event); } catch { /* a listener that throws must not stop the crawl */ }
  };
}

async function run(page, options = {}, onScreen) {
  const options_ = options || {};
  assertPage(page);

  const emit = emitter(typeof onScreen === 'function' ? onScreen : options_.onScreen);

  const dir = options_.dir;
  if (!dir || typeof dir !== 'string') {
    throw new TypeError('crawl.run needs opts.dir, the design folder to write screens into');
  }

  const graph = options_.graph && Array.isArray(options_.graph.nodes)
    ? options_.graph
    : await plan(page, { ...options_, restore: false });

  emit({
    t: 'plan',
    states: graph.nodes.length,
    edges: graph.edges.length,
    depth: graph.depth,
    maxStates: graph.maxStates,
    safeOnly: graph.safeOnly,
    capped: Boolean(graph.capped),
    skipped: graph.skipped.length,
  });

  const total = graph.nodes.length;
  const screens = [];
  const captured = new Set();
  let index = 0;
  let failed = 0;
  let unchangedCount = 0;

  for (const node of graph.nodes) {
    index += 1;
    const base = { t: 'state', state: node.id, url: node.url, depth: node.depth, index, total };

    try {
      // A page that redirected back to one already captured is not a second
      // screen, whatever the link said.
      if (captured.has(node.id)) {
        emit({ ...base, phase: 'duplicate' });
        continue;
      }

      await enter(page, node);
      await settle(page, options_);

      const finalUrl = readUrl(page);
      const finalKey = stateKey(finalUrl) || node.id;
      if (captured.has(finalKey)) {
        emit({ ...base, phase: 'redirected', state: finalKey, url: finalUrl });
        continue;
      }

      // captureOpen reads the page as it stands, without navigating. settle has
      // already run, so this is the same window a single capture gets.
      const shot = await pageCapture.captureOpen(page);
      const saved = pageCapture.saveScreen(dir, shot, { byContent: true });

      captured.add(finalKey);
      if (saved.unchanged) unchangedCount += 1;

      const screen = {
        file: saved.file,
        unchanged: Boolean(saved.unchanged),
        url: shot.url,
        title: shot.title,
        state: finalKey,
        depth: node.depth,
      };
      screens.push(screen);

      emit({
        ...base,
        phase: saved.unchanged ? 'unchanged' : 'captured',
        state: finalKey,
        url: shot.url,
        title: shot.title,
        file: saved.file,
        unchanged: Boolean(saved.unchanged),
      });
    } catch (e) {
      failed += 1;
      emit({
        ...base,
        phase: 'error',
        error: (e && e.message) || String(e),
        status: (e && e.status) || null,
      });
    }
  }

  if (options_.restore && graph.nodes.length) {
    await enter(page, graph.nodes[0]).catch(() => {});
  }

  const result = {
    captured: screens.filter((s) => !s.unchanged).length,
    unchanged: unchangedCount,
    failed,
    total,
    capped: Boolean(graph.capped),
    screens,
    skipped: graph.skipped,
  };
  emit({ t: 'done', ...result });
  return result;
}

module.exports = {
  plan,
  run,
  // Exported so a caller can reason about what the crawler will do, and so the
  // pieces can be tested without a browser.
  stateKey,
  docKey,
  normalizeHash,
  pathOf,
  cleanUrl,
  safeUrl,
  sameDocument,
  hashOnly,
  blockedReason,
  compileBlocklist,
  collectLinks,
  settle,
  enter,
  DEFAULT_BLOCK,
  DEFAULT_DEPTH,
  DEFAULT_CAP,
};
