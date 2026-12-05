// Capture a live web page into a design page.
//
// A design is a folder of HTML that the agent writes (design.js). This drops a
// snapshot of a real page into the same folder: the DOM as Chromium rendered
// it, scripts and frames removed, stylesheets inlined, and every remaining URL
// made absolute. The artifact CSP already allows https images and fonts, so the
// captured page keeps its own artwork without us copying a site's assets.
//
// Chromium comes from Playwright, the browser shmakk already uses for the
// browser tool. Every request the captured page makes, and every stylesheet we
// fetch for it, is checked against the resolved address first, so a page cannot
// be used to read the machine it is captured on. SHMAKK_CAPTURE_PRIVATE=1 lifts
// that for local design work (localhost, 192.168.x, .local).

const fs = require('fs');
const path = require('path');
const net = require('net');
const crypto = require('crypto');
const dns = require('dns').promises;
const store = require('./store');

// Page file -> where it came from. Hidden like the version store, so the file
// list and the version snapshots never see it.
const META = '.captures.json';
const MAX_HTML = 8 * 1024 * 1024;
const MAX_CSS = 1024 * 1024;
const MAX_SHEETS = 12;
const NAV_TIMEOUT_MS = 30000;
const SETTLE_MS = 700;
// A plain browser UA: a capture of a signed-in page has to look like the
// browser that signed in, and anything extra in here is a reason to be refused.
const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

class CaptureError extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}

// ── addresses ─────────────────────────────────────────────────────────────

function v4Private(ip) {
  const p = ip.split('.').map(Number);
  if (p.length !== 4 || p.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;
  const [a, b] = p;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;          // link-local, cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // carrier NAT
  if (a === 192 && b === 0 && p[2] === 0) return true;
  if (a === 198 && (b === 18 || b === 19)) return true;
  if (a >= 224) return true;                         // multicast and reserved
  return false;
}

function v6Private(ip) {
  const addr = ip.split('%')[0].toLowerCase();
  if (addr.includes('.')) {                          // ::ffff:127.0.0.1 and friends
    return v4Private(addr.slice(addr.lastIndexOf(':') + 1));
  }
  const [head, tail] = addr.split('::');
  const h = head ? head.split(':') : [];
  const t = tail === undefined ? [] : tail ? tail.split(':') : [];
  const fill = addr.includes('::') ? Array(Math.max(0, 8 - h.length - t.length)).fill('0') : [];
  const g = [...h, ...fill, ...t].map((x) => parseInt(x || '0', 16));
  if (g.length < 8 || g.some((n) => Number.isNaN(n))) return true;
  if (g.every((n) => n === 0)) return true;           // ::
  if (g.slice(0, 7).every((n) => n === 0) && g[7] === 1) return true; // ::1
  if ((g[0] & 0xfe00) === 0xfc00) return true;        // unique local fc00::/7
  if ((g[0] & 0xffc0) === 0xfe80) return true;        // link local fe80::/10
  if ((g[0] & 0xff00) === 0xff00) return true;        // multicast
  if (g[0] === 0x2001 && g[1] === 0x0db8) return true; // documentation
  return false;
}

function isPrivateAddress(ip) {
  const kind = net.isIP(ip);
  if (kind === 4) return v4Private(ip);
  if (kind === 6) return v6Private(ip);
  return true; // not an address at all: refuse rather than guess
}

const allowPrivate = () => process.env.SHMAKK_CAPTURE_PRIVATE === '1';

function bareHost(hostname) {
  return String(hostname || '').replace(/^\[|\]$/g, '').toLowerCase();
}

async function assertPublicHost(hostname) {
  const host = bareHost(hostname);
  if (!host) throw new CaptureError('That address has no host');
  if (allowPrivate()) return;
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) {
    throw new CaptureError('That address is on your own network. Set SHMAKK_CAPTURE_PRIVATE=1 to allow it.');
  }
  if (net.isIP(host)) {
    if (isPrivateAddress(host)) throw new CaptureError('That address is on your own network. Set SHMAKK_CAPTURE_PRIVATE=1 to allow it.');
    return;
  }
  let records;
  try {
    records = await dns.lookup(host, { all: true, verbatim: true });
  } catch {
    throw new CaptureError(`Could not resolve ${host}`);
  }
  if (!records.length) throw new CaptureError(`Could not resolve ${host}`);
  if (records.some((r) => isPrivateAddress(r.address))) {
    throw new CaptureError(`${host} resolves to an address on your own network. Set SHMAKK_CAPTURE_PRIVATE=1 to allow it.`);
  }
}

function parseTarget(raw) {
  let text = String(raw || '').trim();
  // "example.com/pricing" is what people paste; https is what they mean.
  if (text && !/^[a-z][a-z0-9+.-]*:/i.test(text)) text = `https://${text}`;
  let url;
  try {
    url = new URL(text);
  } catch {
    throw new CaptureError('That does not look like a web address. Try https://example.com');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new CaptureError('Only http and https pages can be captured');
  }
  if (url.username || url.password) throw new CaptureError('Take the user name and password out of the address');
  url.hash = '';
  return url;
}

// ── plain HTTP (stylesheets) ──────────────────────────────────────────────

function decode(buffer, contentType) {
  const m = /charset=([\w-]+)/i.exec(contentType || '');
  try { return new TextDecoder(m ? m[1] : 'utf-8').decode(buffer); } catch { return buffer.toString('utf8'); }
}

async function fetchText(rawUrl, { timeout = 15000, max = MAX_CSS } = {}) {
  let current = rawUrl;
  for (let hop = 0; hop < 5; hop += 1) {
    let url;
    try { url = new URL(current); } catch { throw new CaptureError('Bad address in the page'); }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new CaptureError('Only http and https can be fetched');
    await assertPublicHost(url.hostname);
    let res;
    try {
      res = await fetch(url.href, {
        redirect: 'manual',
        signal: AbortSignal.timeout(timeout),
        headers: { 'user-agent': UA, accept: 'text/css,*/*;q=0.5' },
      });
    } catch (e) {
      throw new CaptureError(`Could not fetch ${url.host}: ${e.message}`);
    }
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get('location');
      if (!loc) throw new CaptureError('The site answered with a redirect without a target');
      current = new URL(loc, url.href).href;
      continue;
    }
    if (!res.ok) throw new CaptureError(`${url.host} answered ${res.status}`, 502);
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > max) throw new CaptureError('That resource is too large to capture', 413);
    return decode(buf, res.headers.get('content-type'));
  }
  throw new CaptureError('Too many redirects');
}

// ── in-page passes ────────────────────────────────────────────────────────
// Playwright serialises these, so they must not touch anything outside their
// own arguments and the DOM.

function collectSheets() {
  return Array.from(document.querySelectorAll('link[rel~="stylesheet"][href]'))
    .slice(0, 24)
    .map((el) => {
      try { return new URL(el.getAttribute('href'), document.baseURI).href; } catch { return null; }
    })
    .filter(Boolean);
}

function buildSnapshot(input) {
  const css = (input && input.css) || {};
  const base = document.baseURI;
  const abs = (u) => { try { return new URL(String(u), base).href; } catch { return u; } };
  const absFrom = (u, from) => {
    if (!from) return abs(u);
    try { return new URL(String(u), from).href; } catch { return abs(u); }
  };
  const rewriteCss = (text, from) => String(text).replace(
    /url\(\s*(['"]?)([^'")]+)\1\s*\)/gi,
    (m, q, u) => {
      if (!u || /^(data:|blob:|https?:|#)/i.test(u)) return m;
      if (/^\/\//.test(u)) return `url("https:${u}")`;
      return `url("${absFrom(u, from)}")`;
    },
  );

  // Scripts would run against the artifact origin and rewrite the snapshot;
  // frames cannot render usefully from here. Preloads only cost requests.
  document.querySelectorAll([
    'script', 'noscript', 'iframe', 'frame', 'frameset', 'object', 'embed',
    'link[rel="preload"]', 'link[rel="prefetch"]', 'link[rel="modulepreload"]',
    'link[rel="prerender"]', 'link[rel="dns-prefetch"]', 'link[rel="preconnect"]',
    'meta[http-equiv="refresh" i]',
  ].join(',')).forEach((el) => el.remove());

  for (const link of Array.from(document.querySelectorAll('link[rel~="stylesheet"][href]'))) {
    let href = link.getAttribute('href');
    try { href = new URL(href, base).href; } catch { /* leave it */ }
    const text = css[href];
    if (typeof text === 'string') {
      const style = document.createElement('style');
      const media = link.getAttribute('media');
      if (media) style.setAttribute('media', media);
      style.textContent = rewriteCss(text, href);
      link.replaceWith(style);
    } else {
      // CSP allows https for stylesheets, so an external sheet can stay a link.
      link.setAttribute('href', href);
      link.removeAttribute('integrity');
      link.removeAttribute('crossorigin');
    }
  }
  for (const style of Array.from(document.querySelectorAll('style'))) {
    style.textContent = rewriteCss(style.textContent, '');
  }

  const srcset = (value) => value.split(',').map((part) => {
    const bits = part.trim().split(/\s+/);
    if (!bits[0]) return '';
    bits[0] = abs(bits[0]);
    return bits.join(' ');
  }).filter(Boolean).join(', ');

  const attrs = [
    ['img', 'src'], ['img', 'srcset'], ['source', 'src'], ['source', 'srcset'],
    ['video', 'src'], ['video', 'poster'], ['audio', 'src'], ['track', 'src'],
    ['input', 'src'], ['image', 'href'], ['use', 'href'], ['a', 'href'],
    ['area', 'href'], ['form', 'action'], ['link', 'href'],
  ];
  for (const [tag, attr] of attrs) {
    for (const el of Array.from(document.querySelectorAll(`${tag}[${attr}]`))) {
      const value = el.getAttribute(attr);
      if (!value) continue;
      if (/^(data:|blob:|mailto:|tel:|sms:|#)/i.test(value)) continue;
      if (/^javascript:/i.test(value)) { el.removeAttribute(attr); continue; }
      el.setAttribute(attr, attr === 'srcset' ? srcset(value) : abs(value));
    }
  }

  for (const el of Array.from(document.querySelectorAll('[style]'))) {
    const style = el.getAttribute('style');
    if (style && style.includes('url(')) el.setAttribute('style', rewriteCss(style, ''));
  }

  // A captured page should not carry behaviour or remote-form posts with it.
  for (const el of Array.from(document.querySelectorAll('*'))) {
    for (const attr of Array.from(el.attributes)) {
      if (/^on/i.test(attr.name)) el.removeAttribute(attr.name);
      if (attr.name === 'integrity' || attr.name === 'nonce') el.removeAttribute(attr.name);
    }
  }
  document.querySelectorAll('base').forEach((el) => el.remove());

  return `<!doctype html>\n${document.documentElement.outerHTML}`;
}

// ── browser ───────────────────────────────────────────────────────────────

function loadPlaywright() {
  try {
    return require('playwright');
  } catch {
    throw new CaptureError('Capturing a page needs Playwright. Install it with:\n  npm install playwright && npx playwright install chromium', 501);
  }
}

// One check per host per capture, covering redirects and every subresource.
function requestGuard() {
  const seen = new Map();
  return async (route) => {
    let url;
    try { url = new URL(route.request().url()); } catch { return route.abort(); }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return route.abort();
    const host = bareHost(url.hostname);
    if (!seen.has(host)) seen.set(host, assertPublicHost(host).then(() => true, () => false));
    if (!(await seen.get(host))) return route.abort();
    return route.continue();
  };
}

function isHtml(type) {
  if (!type) return true;
  return /text\/html|application\/xhtml/i.test(type);
}

// ── sessions (cookies) ────────────────────────────────────────────────────
//
// Pages behind a login can only be captured with the browser signed in. The
// sign-in window (login(), below) keeps writing Playwright's storage state for
// the host while it is open, and every later capture of that host starts from
// it. Cookies are secrets: one file per host, readable by this user only.

function sessionsRoot() { return path.join(store.stateDir(), 'capture-sessions'); }

function sessionFile(host) {
  const name = String(host || '').toLowerCase().replace(/[^a-z0-9.-]+/g, '-');
  return name ? path.join(sessionsRoot(), `${name}.json`) : null;
}

function readSession(host) {
  const file = sessionFile(host);
  if (!file) return null;
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!raw) return null;
    const cookies = Array.isArray(raw.cookies) ? raw.cookies : [];
    const origins = Array.isArray(raw.origins) ? raw.origins : [];
    if (cookies.length || origins.length) return { cookies, origins };
  } catch { /* never signed in */ }
  return null;
}

function writeSession(host, state) {
  const file = sessionFile(host);
  if (!file || !state) return false;
  const cookies = Array.isArray(state.cookies) ? state.cookies : [];
  const origins = Array.isArray(state.origins) ? state.origins : [];
  if (!cookies.length && !origins.length) return false;
  const body = JSON.stringify({ cookies, origins, savedAt: Date.now() });
  fs.mkdirSync(sessionsRoot(), { recursive: true, mode: 0o700 });
  fs.writeFileSync(file, body, { mode: 0o600 });
  return true;
}

function forgetSession(host) {
  const file = sessionFile(host);
  if (!file) return false;
  try { fs.unlinkSync(file); return true; } catch { return false; }
}

function sessions() {
  let names = [];
  try { names = fs.readdirSync(sessionsRoot()).filter((n) => n.endsWith('.json')); } catch { return []; }
  return names.map((name) => {
    const file = path.join(sessionsRoot(), name);
    let cookies = 0;
    let origins = 0;
    let savedAt = 0;
    try {
      const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
      cookies = Array.isArray(raw.cookies) ? raw.cookies.length : 0;
      origins = Array.isArray(raw.origins) ? raw.origins.length : 0;
      savedAt = raw.savedAt || fs.statSync(file).mtimeMs;
    } catch { /* unreadable counts as signed out */ }
    return { host: name.replace(/\.json$/, ''), cookies, origins, savedAt: Math.round(savedAt) };
  }).filter((s) => s.cookies || s.origins).sort((a, b) => b.savedAt - a.savedAt);
}

function cookieFor(domain, host) {
  const d = String(domain || '').toLowerCase().replace(/^\./, '');
  if (!d || !host) return false;
  return d === host || host.endsWith(`.${d}`);
}

/**
 * Cookies and storage the built-in browser already holds for a host.
 *
 * Signing in happens in the browser the capture pane shows: the same page the
 * `browser` tool drives, with the person's own pointer and keyboard, and a
 * profile that keeps the sign-in across restarts. Whatever that context holds
 * for the host is the freshest session there is, so it is copied into the
 * per-host session file and used for this capture. Origins carry localStorage
 * too: plenty of sites keep their token there and nowhere else.
 */
async function liveSession(host) {
  try {
    const { ensurePage } = require('../browser');
    const page = await ensurePage();
    const state = await page.context().storageState();
    const cookies = (state.cookies || []).filter((c) => cookieFor(c.domain, host));
    const origins = (state.origins || []).filter((o) => {
      try { return cookieFor(new URL(o.origin).hostname, host); } catch { return false; }
    });
    if (!cookies.length && !origins.length) return null;
    writeSession(host, { cookies, origins });
    return { cookies, origins };
  } catch {
    // No browser running, or a context that cannot be read. The session file
    // still holds the last sign-in, which is what the caller falls back to.
    return null;
  }
}

/**
 * The user agent the shared browser reports.
 *
 * A capture starts in a second Chromium, and some sites tie a session to the
 * browser that made it. Reading the string off the live page keeps the two the
 * same, instead of pasting a version here and letting it rot.
 */
async function liveUserAgent() {
  try {
    const { ensurePage } = require('../browser');
    const ua = await (await ensurePage()).evaluate(() => navigator.userAgent);
    return typeof ua === 'string' && ua ? ua : UA;
  } catch {
    return UA;
  }
}

async function snapshot(rawUrl) {
  const target = parseTarget(rawUrl);
  await assertPublicHost(target.hostname);
  const pw = loadPlaywright();

  const browser = await pw.chromium.launch({ headless: true, args: ['--disable-dev-shm-usage'] });
  try {
    const session = (await liveSession(target.hostname)) || readSession(target.hostname);
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      deviceScaleFactor: 1,
      serviceWorkers: 'block',
      userAgent: await liveUserAgent(),
      locale: 'en-US',
      ...(session ? { storageState: session } : {}),
    });
    await context.route('**/*', requestGuard());
    const page = await context.newPage();

    let response;
    try {
      response = await page.goto(target.href, { waitUntil: 'domcontentloaded', timeout: NAV_TIMEOUT_MS });
    } catch (e) {
      const msg = /timeout/i.test(e.message) ? 'The page took too long to load' : `Could not load that page: ${String(e.message).split('\n')[0]}`;
      throw new CaptureError(msg, 502);
    }
    if (response && response.status() >= 400) {
      throw new CaptureError(`The site answered ${response.status()}`, 502);
    }
    const type = response ? response.headers()['content-type'] || '' : '';
    if (!isHtml(type)) {
      throw new CaptureError(`That address serves ${type.split(';')[0]}, not a web page`, 415);
    }

    // Fonts, lazy images and CSS-in-JS land shortly after DOMContentLoaded.
    await page.waitForLoadState('networkidle', { timeout: 6000 }).catch(() => {});
    await page.waitForTimeout(SETTLE_MS);
    await page.evaluate(() => window.scrollTo(0, document.body ? document.body.scrollHeight : 0)).catch(() => {});
    await page.waitForTimeout(150);

    // A thumbnail for the overview grid. Screenshot the top of the page, since
    // the scroll above was only there to wake lazy images.
    await page.evaluate(() => window.scrollTo(0, 0)).catch(() => {});
    const read = await readPage(page);
    return {
      url: /^https?:/i.test(read.url) ? read.url : target.href,
      title: (read.title || bareHost(target.hostname)).slice(0, 120),
      html: read.html,
      shot: read.shot,
      at: read.at,
    };
  } finally {
    await browser.close().catch(() => {});
  }
}

// Read the page exactly as it stands: its DOM with the stylesheets inlined and
// every remaining URL absolute. Shared by the address capture above and the
// open-page capture below, so both produce the same kind of page.
async function readPage(page) {
  const css = {};
  for (const href of (await page.evaluate(collectSheets)).slice(0, MAX_SHEETS)) {
    try { css[href] = await fetchText(href); } catch { /* the link stays, CSP allows https */ }
  }
  const html = await page.evaluate(buildSnapshot, { css });
  if (html.length > MAX_HTML) throw new CaptureError('That page is too large to capture', 413);
  return {
    url: page.url(),
    title: ((await page.title()) || '').trim(),
    html,
    shot: await page.screenshot({ type: 'png', animations: 'disabled' }).catch(() => null),
    at: Date.now(),
  };
}

// Capture the page the shared browser is showing, without navigating anywhere.
// This is the point of the capture overlay: a wizard step, an open dialog or a
// tab that the address never mentions is the screen the person means, and
// re-fetching the URL would only ever give the address's first screen.
async function snapshotOpen(page) {
  const url = page.url();
  if (!url || !/^https?:/i.test(url)) {
    throw new CaptureError('The browser has no page open yet. Give it an address first.', 409);
  }
  let host = '';
  try { host = new URL(url).hostname; } catch { /* keep the empty host */ }
  const read = await readPage(page);
  return {
    url: /^https?:/i.test(read.url) ? read.url : url,
    title: (read.title || bareHost(host)).slice(0, 120),
    html: read.html,
    shot: read.shot,
    at: read.at,
  };
}

// ── design folder ─────────────────────────────────────────────────────────

function readMeta(dir) {
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(dir, META), 'utf8'));
    if (raw && raw.pages && typeof raw.pages === 'object') return { version: 1, pages: raw.pages };
  } catch { /* no captures yet */ }
  return { version: 1, pages: {} };
}

function writeMeta(dir, meta) {
  fs.writeFileSync(path.join(dir, META), JSON.stringify(meta, null, 1));
}

function slugify(url) {
  let name = '';
  try {
    const u = new URL(url);
    const last = u.pathname.split('/').filter(Boolean).pop() || '';
    name = last || u.hostname.replace(/^www\./, '');
  } catch { /* keep the fallback */ }
  const slug = String(name)
    .replace(/\.(html?|php|aspx?|jsp|md)$/i, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return slug || 'page';
}

// The same page captured twice refreshes its file instead of piling up copies,
// which is what "capture it again after the site changed" means.
function pickName(dir, meta, url) {
  const known = Object.keys(meta.pages);
  const same = known.find((name) => meta.pages[name].url === url);
  if (same) return same;
  const base = slugify(url);
  if (!known.length && !fs.existsSync(path.join(dir, 'index.html'))) return 'index.html';
  for (let n = 1; n < 200; n += 1) {
    const name = n === 1 ? `${base}.html` : `${base}-${n}.html`;
    if (!fs.existsSync(path.join(dir, name))) return name;
  }
  throw new CaptureError('That design already has a lot of pages');
}

// A flow capture names a file after its address, but two screens of one address
// (a wizard step, a tab, a dialog) are two pages, so a taken name is stepped
// over instead of reused. index.html stays first-come-first-served.
function pickFreshName(dir, meta, url) {
  const base = slugify(url);
  const taken = (name) => Object.prototype.hasOwnProperty.call(meta.pages, name) || fs.existsSync(path.join(dir, name));
  if (!Object.keys(meta.pages).length && !taken('index.html')) return 'index.html';
  for (let n = 1; n < 200; n += 1) {
    const name = n === 1 ? `${base}.html` : `${base}-${n}.html`;
    if (!taken(name)) return name;
  }
  throw new CaptureError('That design already has a lot of pages');
}

const hashOf = (html) => crypto.createHash('sha1').update(String(html)).digest('hex');

function save(dir, page) {
  return saveScreen(dir, page).file;
}

// Write a captured screen into the design.
//
// `byContent` is how a flow capture identifies a screen: the address is not an
// identity there, the rendered HTML is. So capturing a screen twice by accident
// reports it as unchanged rather than piling up copies, and capturing two
// different screens that share an address makes two pages.
function saveScreen(dir, page, opts = {}) {
  fs.mkdirSync(dir, { recursive: true });
  const meta = readMeta(dir);
  const hash = hashOf(page.html);
  if (opts.byContent) {
    const same = Object.keys(meta.pages).find((name) => meta.pages[name].hash === hash && fs.existsSync(path.join(dir, name)));
    if (same) return { file: same, unchanged: true };
  }
  const file = opts.byContent ? pickFreshName(dir, meta, page.url) : pickName(dir, meta, page.url);
  const note = `<!-- Captured from ${page.url} on ${new Date(page.at).toISOString()} -->\n`;
  fs.writeFileSync(path.join(dir, file), note + page.html);
  // The thumbnail sits next to its page and shares its name, which is how the
  // overview finds it without another file of bookkeeping.
  const shot = page.shot ? `${file.replace(/\.html?$/i, '')}.png` : null;
  if (shot) fs.writeFileSync(path.join(dir, shot), page.shot);
  const before = meta.pages[file] || {};
  meta.pages[file] = { url: page.url, title: page.title, at: page.at, shot: shot || before.shot || null, hash };
  writeMeta(dir, meta);
  return { file, unchanged: false };
}

// Rename a captured page and its thumbnail in place. `name` is the new base
// name; the .html extension and the capture's URL/title are kept. The
// screenshot sits next to its page and shares its name, so it moves too.
function rename(dir, file, name) {
  const meta = readMeta(dir);
  const info = meta.pages[file];
  if (!info || !fs.existsSync(path.join(dir, file))) return null;
  const base = String(name || '').trim();
  if (!base || /[\\/]/.test(base) || base.startsWith('.')) return null;
  const ext = path.extname(file);
  const next = base.toLowerCase().endsWith(ext.toLowerCase()) ? base.slice(0, base.length - ext.length) + ext : base + ext;
  if (!next || next.startsWith('.') || /[\\/]/.test(next)) return null;
  if (next !== file && fs.existsSync(path.join(dir, next))) return null;
  fs.renameSync(path.join(dir, file), path.join(dir, next));
  if (info.shot && fs.existsSync(path.join(dir, info.shot))) {
    const shotExt = path.extname(info.shot);
    const newShot = next.replace(/\.html?$/i, '') + shotExt;
    fs.renameSync(path.join(dir, info.shot), path.join(dir, newShot));
    info.shot = newShot;
  }
  delete meta.pages[file];
  meta.pages[next] = info;
  writeMeta(dir, meta);
  return next;
}

// Delete a captured page: its HTML, its thumbnail and its capture record.
function remove(dir, file) {
  const meta = readMeta(dir);
  const info = meta.pages[file];
  if (!info) return false;
  if (fs.existsSync(path.join(dir, file))) fs.rmSync(path.join(dir, file), { force: true });
  if (info.shot && fs.existsSync(path.join(dir, info.shot))) fs.rmSync(path.join(dir, info.shot), { force: true });
  delete meta.pages[file];
  writeMeta(dir, meta);
  return true;
}

function list(dir) {
  const meta = readMeta(dir);
  const pages = Object.entries(meta.pages)
    .filter(([file]) => fs.existsSync(path.join(dir, file)))
    .map(([file, info]) => {
      const shot = info.shot && fs.existsSync(path.join(dir, info.shot)) ? info.shot : null;
      return { file, url: info.url, title: info.title || '', at: info.at || 0, shot };
    })
    .sort((a, b) => a.at - b.at);
  return { pages };
}

module.exports = {
  capture: snapshot, captureOpen: snapshotOpen, save, saveScreen, rename, remove, list, slugify,
  parseTarget, isPrivateAddress, assertPublicHost,
  liveSession, sessions, forgetSession, CaptureError,
};
