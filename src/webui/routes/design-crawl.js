// Design crawl: POST /api/design-capture-crawl and GET /api/design-capture-crawl/sheet
//
// The crawling itself lives in ../crawl.js: plan() reads the state graph without
// moving anything, run() settles each state and writes it with captureOpen +
// saveScreen. This module is only the transport.
//
// The POST answers with server-sent events, so the capture overlay can draw a
// screen the moment it lands in the design folder instead of waiting for the
// whole crawl to finish:
//
//   event: start     the design it writes into, and the signed preview base
//   event: plan      how many states the crawl found, and whether it was capped
//   event: screen    one captured (or already captured) screen, with its image
//   event: progress  a state that was skipped, deduplicated or failed
//   event: done      totals, plus the contact-sheet address
//
// The GET composes the thumbnails that were saved next to the pages into one
// image, so picking screens costs one request instead of N.

const fs = require('fs');
const path = require('path');

const design = require('../design');
const pageCapture = require('../page-capture');
const crawl = require('../crawl');

const MAX_BODY = 64 * 1024;
// A contact sheet is a picker, not an archive. More than this and the sheet is
// unreadable anyway, so the newest screens win.
const MAX_TILES = 24;
const TILE_W = 480;
const TILE_H = 300;
const GAP = 12;
const PAD = 16;
const BEAT_MS = 15000;
const NAV_TIMEOUT_MS = 30000;

const SHEET_CACHE_MAX = 24;

let sharp = null;
try { sharp = require('sharp'); } catch { sharp = null; }

// One crawl at a time per design folder: two would fight over the shared page
// and interleave writes into the same meta.
const active = new Set();

// Composed sheets, keyed by folder. The signature is the shot list plus each
// file's mtime and size, so a new capture invalidates the sheet without a
// timestamp pickled anywhere.
const sheets = new Map();

function signature(dir, pages) {
  const parts = [];
  for (const page of pages) {
    try {
      const st = fs.statSync(path.join(dir, page.shot));
      parts.push(`${page.shot}:${st.mtimeMs}:${st.size}`);
    } catch {
      parts.push(`${page.shot}:missing`);
    }
  }
  return parts.join('|');
}

function readUrl(page) {
  try { return String(page.url() || ''); } catch { return ''; }
}

function stripHash(raw) {
  try {
    const u = new URL(String(raw));
    u.hash = '';
    return u.toString();
  } catch { return String(raw || ''); }
}

function hostOf(raw) {
  try { return new URL(String(raw)).hostname; } catch { return ''; }
}

// `example.com/pricing` is what people paste; parseTarget decides whether it is
// a web address at all and refuses anything that is not http or https.
function webAddress(raw) {
  const target = pageCapture.parseTarget(raw);
  target.hash = '';
  return target.toString();
}

const int = (value, min, max, fallback) => {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(n)));
};

function sseHead(res) {
  res.writeHead(200, {
    'content-type': 'text/event-stream; charset=utf-8',
    // no-transform keeps a proxy from buffering the stream into one blob.
    'cache-control': 'no-cache, no-transform',
    connection: 'keep-alive',
    'x-accel-buffering': 'no',
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'no-referrer',
  });
  if (typeof res.flushHeaders === 'function') res.flushHeaders();
  res.write(': crawl open\n\n');
}

function sseWrite(res, state, event, data) {
  if (state.closed || res.writableEnded || res.destroyed) return false;
  try {
    // JSON.stringify escapes the newlines that would otherwise split an event.
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    return true;
  } catch {
    state.closed = true;
    return false;
  }
}

async function buildSheet(dir, pages) {
  if (!sharp) {
    const e = new Error('Image composition is not available on this install (sharp is missing)');
    e.status = 503;
    throw e;
  }
  const cols = Math.min(4, Math.max(1, Math.ceil(Math.sqrt(pages.length))));
  const rows = Math.ceil(pages.length / cols);
  const width = PAD * 2 + cols * TILE_W + (cols - 1) * GAP;
  const height = PAD * 2 + rows * TILE_H + (rows - 1) * GAP;
  const composites = [];
  for (let i = 0; i < pages.length; i += 1) {
    const src = path.join(dir, pages[i].shot);
    const tile = await sharp(src)
      .resize(TILE_W, TILE_H, {
        fit: 'contain',
        background: { r: 20, g: 24, b: 22, alpha: 1 },
      })
      .png()
      .toBuffer();
    composites.push({
      input: tile,
      left: PAD + (i % cols) * (TILE_W + GAP),
      top: PAD + Math.floor(i / cols) * (TILE_H + GAP),
    });
  }
  return sharp({
    create: { width, height, channels: 4, background: { r: 13, g: 15, b: 14, alpha: 1 } },
  })
    .composite(composites)
    .png({ compressionLevel: 6 })
    .toBuffer();
}

function createDesignCrawl({ app, HttpError, readBody, send, log = () => {} }) {
  const designConv = (id) => {
    const conv = app.chat.get(id);
    if (!conv) throw new HttpError(404, 'conversation not found');
    if (conv.mode !== 'design') throw new HttpError(400, 'not a design conversation');
    return conv;
  };

  // Point the shared page at an address. The page is the one the browser pane
  // is showing, which is what makes a wizard step or an open tab crawlable at
  // all: re-fetching the address would only ever give its first screen.
  async function openPage(url) {
    let browserTool;
    try {
      browserTool = require('../../browser');
    } catch {
      throw new HttpError(503, 'The browser is not available in this session');
    }
    if (typeof browserTool.ensurePage !== 'function') {
      throw new HttpError(503, 'The browser is not available in this session');
    }
    let page;
    try {
      page = await browserTool.ensurePage();
    } catch (e) {
      throw new HttpError(503, e.message || 'The browser could not be started');
    }
    if (!page || typeof page.goto !== 'function') {
      throw new HttpError(503, 'The browser could not be started');
    }
    const current = readUrl(page);
    if (!url) {
      if (!/^https?:/i.test(current)) throw new HttpError(409, 'Give the browser an address first, or pass url');
      return page;
    }
    if (stripHash(current) !== stripHash(url)) {
      try {
        await page.goto(url, { waitUntil: 'domcontentloaded', timeout: NAV_TIMEOUT_MS });
      } catch (e) {
        throw new HttpError(502, `Could not open ${url}: ${e.message || e}`);
      }
    }
    return page;
  }

  async function handleCrawl(req, res) {
    let body = {};
    try {
      const raw = await readBody(req, MAX_BODY);
      if (raw.length) {
        try { body = JSON.parse(raw.toString('utf8')); } catch { throw new HttpError(400, 'invalid JSON body'); }
      }
    } catch (e) {
      if (e instanceof HttpError) throw e;
      throw new HttpError(e.status || 400, e.message || 'could not read the request');
    }
    if (!body || typeof body !== 'object') throw new HttpError(400, 'invalid JSON body');

    const live = body.live !== false;
    // The crawler clamps again; doing it here keeps the numbers the overlay is
    // told at the start the same ones the crawl uses.
    const depth = int(body.depth, 1, 5, crawl.DEFAULT_DEPTH);
    const maxStates = int(body.maxStates, 1, 100, crawl.DEFAULT_CAP);
    // Safe by default: the caller has to ask for hash-only transitions and the
    // wider blocklist exemptions on purpose.
    const safeOnly = body.safeOnly !== false;

    let requested = '';
    if (body.url) {
      try { requested = webAddress(body.url); } catch (e) { throw new HttpError(400, e.message); }
    }
    if (!requested && !live) throw new HttpError(400, 'Paste a web address first');

    const page = await openPage(requested);

    // A freshly typed address is DNS-guarded the same way a single capture is,
    // unless the browser is already sitting on that host (a local dev server is
    // a legitimate thing to crawl). SHMAKK_CAPTURE_PRIVATE=1 lifts it entirely.
    if (requested) {
      const current = readUrl(page);
      const sameHost = hostOf(current) && hostOf(current) === hostOf(requested);
      if (!sameHost) {
        try { await pageCapture.assertPublicHost(hostOf(requested)); } catch (e) { throw new HttpError(400, e.message); }
      }
    }

    let conv = body.convId ? designConv(String(body.convId)) : null;
    if (conv && conv.run) throw new HttpError(409, 'wait for the current run to finish');

    const startUrl = readUrl(page);
    if (!/^https?:/i.test(startUrl)) throw new HttpError(409, 'The browser has no page open yet. Give it an address first.');

    const title = (await page.title().catch(() => '')) || hostOf(startUrl) || 'Site crawl';
    let created = false;
    if (!conv) {
      conv = app.chat.create({ mode: 'design', title: String(title).slice(0, 120) });
      created = true;
    }
    const dir = design.ensureDir(conv.id);
    if (!dir) throw new HttpError(400, 'could not create the design folder');

    if (active.has(dir)) throw new HttpError(409, 'a crawl is already running for this design');
    active.add(dir);

    const base = `/artifact/${conv.id}/${design.sign(app.artifactSecret, conv.id)}/`;
    const state = { closed: false };
    let beat = null;

    // The response, not the request: `req` emits close as soon as the body has
    // been read, which is long before the crawl is done.
    res.on('close', () => {
      if (!res.writableEnded) state.closed = true;
      if (beat) clearInterval(beat);
      beat = null;
    });

    sseHead(res);
    // A crawl can take a minute on a slow site; without a comment every 15s an
    // idle proxy or a sleeping laptop drops a connection that is still working.
    beat = setInterval(() => {
      if (state.closed || res.writableEnded) return;
      try { res.write(': still crawling\n\n'); } catch { state.closed = true; }
    }, BEAT_MS);
    if (typeof beat.unref === 'function') beat.unref();

    sseWrite(res, state, 'start', {
      convId: conv.id,
      created,
      base,
      url: startUrl,
      depth,
      maxStates,
      safeOnly,
      sheet: `/api/design-capture-crawl/sheet?convId=${encodeURIComponent(conv.id)}`,
    });

    const onScreen = (event) => {
      if (!event || state.closed) return;
      if (event.t === 'plan') {
        sseWrite(res, state, 'plan', event);
        return;
      }
      if (event.t === 'done') return; // the route sends its own, richer, done
      if (event.t !== 'state') return;
      if (event.phase === 'captured' || event.phase === 'unchanged') {
        const shot = event.file ? `${String(event.file).replace(/\.html?$/i, '')}.png` : null;
        sseWrite(res, state, 'screen', {
          ...event,
          file: event.file || null,
          // Ready-to-load addresses, so the overlay does not have to know how a
          // capture is laid out on disk.
          href: event.file ? `${base}${event.file}` : null,
          thumb: shot ? `${base}${shot}` : null,
        });
        return;
      }
      sseWrite(res, state, 'progress', event);
    };

    let result = null;
    try {
      result = await crawl.run(page, { dir, depth, maxStates, safeOnly, restore: true }, onScreen);
    } catch (e) {
      if (beat) clearInterval(beat);
      active.delete(dir);
      const message = (e && e.message) || String(e);
      if (state.closed) return;
      if (log) log(`[shmakk web] crawl failed: ${(e && e.stack) || e}`);
      sseWrite(res, state, 'error', { message, status: (e && e.status) || null });
      sseWrite(res, state, 'done', { ok: false, convId: conv.id, base, error: message });
      if (!res.writableEnded) res.end();
      return;
    }

    // Snapshot after the crawl, not before: the version history then shows the
    // crawl as one step, which is the thing a person would want to undo.
    try {
      const n = result.screens ? result.screens.length : 0;
      if (n) design.snapshot(dir, `crawled ${n} screen${n === 1 ? '' : 's'} from ${hostOf(startUrl) || startUrl}`, 'you');
    } catch { /* a failed snapshot is not a failed crawl */ }
    try { app.broadcast({ t: 'design.changed', convId: conv.id }); } catch {}

    if (beat) clearInterval(beat);
    active.delete(dir);

    let pages = [];
    try { pages = pageCapture.list(dir).pages; } catch { pages = []; }

    sseWrite(res, state, 'done', {
      ok: true,
      convId: conv.id,
      created,
      base,
      sheet: `/api/design-capture-crawl/sheet?convId=${encodeURIComponent(conv.id)}`,
      captured: result.captured,
      unchanged: result.unchanged,
      failed: result.failed,
      total: result.total,
      capped: Boolean(result.capped),
      // The full list can be hundreds of entries; a count plus the first few is
      // all an overlay needs to say why a state was left alone.
      skipped: result.skipped.length,
      skippedSample: result.skipped.slice(0, 20),
      screens: result.screens,
      pages,
    });
    if (!res.writableEnded) res.end();
  }

  async function handleSheet(req, res, url) {
    const convId = String(url.searchParams.get('convId') || '').trim();
    if (!convId) throw new HttpError(400, 'convId is required');
    const conv = designConv(convId);
    const dir = design.ensureDir(conv.id);
    if (!dir) throw new HttpError(400, 'that design has no folder yet');

    let pages = [];
    try { pages = pageCapture.list(dir).pages.filter((p) => p.shot && fs.existsSync(path.join(dir, p.shot))); } catch { pages = []; }
    if (!pages.length) throw new HttpError(404, 'no captured screens yet');
    // Newest last in list(), so slice from the end for the recent ones.
    const tiles = pages.slice(-MAX_TILES);

    const sig = signature(dir, tiles);
    const hit = sheets.get(conv.id);
    let buf = hit && hit.sig === sig ? hit.buf : null;
    if (!buf) {
      buf = await buildSheet(dir, tiles);
      sheets.delete(conv.id);
      sheets.set(conv.id, { sig, buf, at: Date.now() });
      while (sheets.size > SHEET_CACHE_MAX) {
        const oldest = sheets.keys().next();
        if (oldest.done) break;
        sheets.delete(oldest.value);
      }
    }

    // The header carries the tile order, so the client can map a click on the
    // sheet back to a file without asking for the page list again.
    const order = tiles.map((p) => ({ file: p.file, shot: p.shot, url: p.url, title: p.title || '' }));
    send(res, 200, buf, {
      'content-type': 'image/png',
      'content-length': buf.length,
      'x-shmakk-sheet-tiles': encodeURIComponent(JSON.stringify(order)),
      'x-shmakk-sheet-columns': String(Math.min(4, Math.max(1, Math.ceil(Math.sqrt(tiles.length))))),
      'x-shmakk-sheet-tile-width': String(TILE_W),
      'x-shmakk-sheet-tile-height': String(TILE_H),
      'x-shmakk-sheet-gap': String(GAP),
      'x-shmakk-sheet-pad': String(PAD),
    });
  }

  // Returns true when the request belonged to this router, so the server does
  // not fall through to the generic API dispatch or the static files.
  async function handle(req, res, url, pathname) {
    const isSheet = pathname === '/api/design-capture-crawl/sheet';
    const isCrawl = pathname === '/api/design-capture-crawl';
    if (!isSheet && !isCrawl) return false;

    try {
      if (isSheet) {
        if (req.method !== 'GET' && req.method !== 'HEAD') {
          send(res, 405, { error: 'GET only' });
          return true;
        }
        await handleSheet(req, res, url);
        return true;
      }
      if (req.method !== 'POST') {
        send(res, 405, { error: 'POST only' });
        return true;
      }
      await handleCrawl(req, res);
      return true;
    } catch (e) {
      const status = e instanceof HttpError ? e.status : 500;
      if (status === 500 && log) log(`[shmakk web] design crawl: ${(e && e.stack) || e}`);
      // Before the stream opens this is a normal JSON error; once it is open the
      // headers are already on the wire, so the message goes out as an event.
      if (res.headersSent) {
        if (!res.writableEnded) {
          try { res.write(`event: error\ndata: ${JSON.stringify({ message: String(e.message || e), status })}\n\n`); } catch {}
          try { res.write(`event: done\ndata: ${JSON.stringify({ ok: false, error: String(e.message || e) })}\n\n`); } catch {}
          try { res.end(); } catch {}
        }
        return true;
      }
      send(res, status, { error: String(e.message || e) });
      return true;
    }
  }

  return { handle, buildSheet, MAX_TILES, TILE_W, TILE_H };
}

module.exports = { createDesignCrawl, MAX_TILES, TILE_W, TILE_H };
