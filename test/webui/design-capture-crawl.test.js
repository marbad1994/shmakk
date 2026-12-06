'use strict';

// Integration tests for src/webui/routes/design-crawl.js.
//
// The router is exercised through its own handle(), which is exactly the entry
// point server.js calls, so the test covers the transport (SSE framing, the
// contact sheet response) against the real crawl.run(), the real
// pageCapture.saveScreen() and the real design folder. Three things are faked
// because they belong to the machine rather than the code under test:
//
//   src/browser.ensurePage   the shared Playwright page
//   pageCapture.captureOpen  the screenshot plus rendered DOM of one state
//   XDG_STATE_HOME           so designs land in a temp folder
//
// Run with: node --test test/webui/design-capture-crawl.test.js

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { EventEmitter } = require('node:events');

const browserTool = require('../../src/browser');
const pageCapture = require('../../src/webui/page-capture');
const design = require('../../src/webui/design');
const { createDesignCrawl } = require('../../src/webui/routes/design-crawl');

let sharp = null;
try { sharp = require('sharp'); } catch { sharp = null; }

const ORIGIN = 'https://example.test';
const START = `${ORIGIN}/`;

// sharp decides whether a contact sheet can be composed at all; without it the
// route answers 503 by design, which is a different assertion.
const sheetSkip = sharp ? false : 'sharp is not installed, so no contact sheet can be composed';

// ── temp state ────────────────────────────────────────────────────────────

function withTempState(fn) {
  const saved = { HOME: process.env.HOME, XDG_STATE_HOME: process.env.XDG_STATE_HOME };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shmakk-crawl-int-'));
  process.env.HOME = dir;
  process.env.XDG_STATE_HOME = path.join(dir, 'state');
  return Promise.resolve()
    .then(() => fn(dir))
    .finally(() => {
      for (const key of ['HOME', 'XDG_STATE_HOME']) {
        if (saved[key] === undefined) delete process.env[key];
        else process.env[key] = saved[key];
      }
      fs.rmSync(dir, { recursive: true, force: true });
    });
}

// ── fakes ─────────────────────────────────────────────────────────────────

class FakeRes extends EventEmitter {
  constructor() {
    super();
    this.chunks = [];
    this.status = 0;
    this.headers = {};
    this.headersSent = false;
    this.writableEnded = false;
    this.destroyed = false;
  }

  writeHead(status, headers) {
    this.status = status;
    this.headers = headers || {};
    this.headersSent = true;
  }

  flushHeaders() { this.headersSent = true; }

  write(chunk) {
    this.chunks.push(Buffer.from(chunk));
    return true;
  }

  end(chunk) {
    if (chunk) this.chunks.push(Buffer.from(chunk));
    this.writableEnded = true;
    this.emit('close');
  }

  get body() { return Buffer.concat(this.chunks); }

  get text() { return this.body.toString('utf8'); }
}

function fakeSend(res, status, body, headers = {}) {
  res.writeHead(status, headers);
  res.end(Buffer.isBuffer(body) ? body : Buffer.from(JSON.stringify(body)));
}

// SSE blocks separated by a blank line; comments (a leading colon) are the
// keep-alive beat and carry no event.
function frames(text) {
  return text
    .split('\n\n')
    .map((block) => block.trim())
    .filter((block) => block && !block.startsWith(':'))
    .map((block) => {
      const event = /^event: (.+)$/m.exec(block);
      const data = /^data: (.*)$/m.exec(block);
      return { event: event ? event[1].trim() : null, data: data ? JSON.parse(data[1]) : null };
    });
}

function mockPage(links, png) {
  let current = START;
  const page = {
    reads: 0,
    url: () => current,
    async goto(next) { current = String(next); },
    async title() { return 'Example shop'; },
    async waitForTimeout() {},
    async waitForLoadState() {},
    async evaluate(fn, arg) {
      if (arg && typeof arg === 'object' && 'limit' in arg) {
        page.reads += 1;
        return links[current] || [];
      }
      return undefined;
    },
  };
  return page;
}

const link = (href, text = '') => ({ href, text, kind: 'link' });

const LINKS = {
  [START]: [link(`${ORIGIN}/pricing`, 'Pricing'), link(`${ORIGIN}/about`, 'About')],
  [`${ORIGIN}/pricing`]: [],
  [`${ORIGIN}/about`]: [],
};

// One harness per test: temp state, mocked page, mocked screenshot, router.
async function harness(options = {}) {
  const links = options.links || LINKS;
  const dirs = [];
  const cleanup = [];

  const png = sharp
    ? await sharp({ create: { width: 48, height: 30, channels: 4, background: { r: 26, g: 92, b: 64, alpha: 1 } } }).png().toBuffer()
    : Buffer.from('89504e470d0a1a0a', 'hex');

  const page = mockPage(links, png);
  const savedEnsurePage = browserTool.ensurePage;
  browserTool.ensurePage = async () => page;
  cleanup.push(() => { browserTool.ensurePage = savedEnsurePage; });

  const savedCaptureOpen = pageCapture.captureOpen;
  const captured = [];
  pageCapture.captureOpen = async (p) => {
    const url = p.url();
    captured.push(url);
    if (options.onCaptureOpen) return options.onCaptureOpen(p);
    return {
      url,
      title: `Example ${new URL(url).pathname}`,
      html: `<!doctype html><title>${url}</title><h1>${url}</h1>`,
      shot: png,
      at: Date.now(),
    };
  };
  cleanup.push(() => { pageCapture.captureOpen = savedCaptureOpen; });

  const conversations = new Map();
  let created = 0;
  const app = {
    artifactSecret: 'test-artifact-secret',
    chat: {
      get: (id) => conversations.get(id) || null,
      create: (init) => {
        created += 1;
        // Real conversations carry ids shaped like c_ab12cd34; store.safeId
        // rejects anything shorter, and the design folder is keyed by it.
        const conv = { id: `c_${String(created).padStart(6, '0')}`, ...init };
        conversations.set(conv.id, conv);
        return conv;
      },
    },
    broadcast: () => {},
  };

  class HttpError extends Error {
    constructor(status, message) { super(message); this.status = status; }
  }

  const router = createDesignCrawl({
    app,
    HttpError,
    readBody: async (req) => Buffer.from(JSON.stringify(req.body || {})),
    send: fakeSend,
    log: () => {},
  });

  const call = async (method, pathname, body) => {
    const url = new URL(`http://localhost${pathname}`);
    const req = Object.assign(new EventEmitter(), { method, body });
    const res = new FakeRes();
    const handled = await router.handle(req, res, url, url.pathname);
    return { handled, req, res, url };
  };

  const teardown = () => {
    while (cleanup.length) cleanup.pop()();
  };

  return { app, page, png, router, captured, call, teardown, conversations };
}

// ── POST: the crawl stream ────────────────────────────────────────────────

test('POST /api/design-capture-crawl streams one screen frame per state, then one done', () => withTempState(async () => {
  const h = await harness();
  try {
    const { handled, res } = await h.call('POST', '/api/design-capture-crawl', {});

    assert.equal(handled, true);
    assert.equal(res.status, 200);
    assert.match(res.headers['content-type'], /^text\/event-stream/);
    assert.equal(res.writableEnded, true);

    const stream = frames(res.text);
    const names = stream.map((f) => f.event);

    // start first, one plan, one screen per captured state, done last.
    assert.equal(names[0], 'start');
    assert.equal(names.filter((n) => n === 'plan').length, 1);
    assert.equal(names.filter((n) => n === 'screen').length, 3);
    assert.equal(names.filter((n) => n === 'done').length, 1);
    assert.equal(names.at(-1), 'done');
    assert.equal(names.filter((n) => n === 'error').length, 0);

    const start = stream[0].data;
    assert.equal(start.url, START);
    assert.equal(start.safeOnly, true);
    assert.equal(start.sheet, `/api/design-capture-crawl/sheet?convId=${encodeURIComponent(start.convId)}`);
    assert.equal(start.created, true);

    const plan = stream.find((f) => f.event === 'plan').data;
    assert.equal(plan.states, 3);
    assert.equal(plan.capped, false);

    const screens = stream.filter((f) => f.event === 'screen').map((f) => f.data);
    assert.deepEqual(
      screens.map((s) => s.url).sort(),
      [START, `${ORIGIN}/about`, `${ORIGIN}/pricing`].sort(),
    );
    for (const screen of screens) {
      assert.equal(screen.phase, 'captured');
      assert.match(screen.file, /\.html$/);
      // Ready-to-load addresses, which is what the overlay draws.
      assert.equal(screen.href, `${start.base}${screen.file}`);
      assert.match(screen.thumb, /\.png$/);
      assert.equal(screen.thumb, `${start.base}${screen.file.replace(/\.html$/, '.png')}`);
      assert.equal(screen.unchanged, false);
    }
    assert.deepEqual(screens.map((s) => s.index), [1, 2, 3]);

    const done = stream.at(-1).data;
    assert.equal(done.ok, true);
    assert.equal(done.captured, 3);
    assert.equal(done.failed, 0);
    assert.equal(done.total, 3);
    assert.equal(done.screens.length, 3);
    assert.equal(done.pages.length, 3);
    // The contact sheet is announced on the start frame and repeated here.
    assert.equal(done.sheet, start.sheet);

    // The screens really landed in the design folder.
    const dir = design.ensureDir(done.convId);
    const files = fs.readdirSync(dir);
    assert.equal(files.filter((f) => f.endsWith('.html')).length, 3);
    assert.equal(files.filter((f) => f.endsWith('.png')).length, 3);
    const listed = pageCapture.list(dir).pages;
    assert.equal(listed.length, 3);
    assert.equal(listed.every((p) => p.shot && fs.existsSync(path.join(dir, p.shot))), true);
  } finally {
    h.teardown();
  }
}));

test('POST /api/design-capture-crawl reports a state that will not capture as progress, not as a screen', () => withTempState(async () => {
  const h = await harness({
    onCaptureOpen: () => { throw Object.assign(new Error('the page went away'), { status: 409 }); },
  });
  try {
    const { res } = await h.call('POST', '/api/design-capture-crawl', {});
    const stream = frames(res.text);
    const names = stream.map((f) => f.event);

    assert.equal(names.filter((n) => n === 'screen').length, 0);
    const progress = stream.filter((f) => f.event === 'progress').map((f) => f.data);
    assert.equal(progress.length, 3);
    assert.equal(progress.every((p) => p.phase === 'error'), true);
    assert.match(progress[0].error, /went away/);
    assert.equal(progress[0].status, 409);

    const done = stream.at(-1);
    assert.equal(done.event, 'done');
    assert.equal(done.data.ok, true);
    assert.equal(done.data.captured, 0);
    assert.equal(done.data.failed, 3);
  } finally {
    h.teardown();
  }
}));

test('POST /api/design-capture-crawl honours the depth and state cap it was given', () => withTempState(async () => {
  const h = await harness();
  try {
    const { res } = await h.call('POST', '/api/design-capture-crawl', { depth: 1, maxStates: 2 });
    const stream = frames(res.text);
    const start = stream[0].data;
    assert.equal(start.depth, 1);
    assert.equal(start.maxStates, 2);

    const plan = stream.find((f) => f.event === 'plan').data;
    assert.equal(plan.states, 2);
    assert.equal(plan.capped, true);
    assert.equal(plan.maxStates, 2);

    const done = stream.at(-1).data;
    assert.equal(done.total, 2);
    assert.equal(done.capped, true);
    assert.equal(done.skipped > 0, true);
    // The sample is capped so a wide site cannot flood the frame.
    assert.equal(done.skippedSample.length <= 20, true);
  } finally {
    h.teardown();
  }
}));

test('POST /api/design-capture-crawl refuses a GET with 405', () => withTempState(async () => {
  const h = await harness();
  try {
    const { handled, res } = await h.call('GET', '/api/design-capture-crawl');
    assert.equal(handled, true);
    assert.equal(res.status, 405);
    assert.deepEqual(JSON.parse(res.text), { error: 'POST only' });
  } finally {
    h.teardown();
  }
}));

// ── GET: the contact sheet ────────────────────────────────────────────────

test('GET /api/design-capture-crawl/sheet returns one image for a populated design', { skip: sheetSkip }, () => withTempState(async () => {
  const h = await harness();
  try {
    const crawl = await h.call('POST', '/api/design-capture-crawl', {});
    const convId = frames(crawl.res.text)[0].data.convId;

    const { handled, res } = await h.call('GET', `/api/design-capture-crawl/sheet?convId=${convId}`);
    assert.equal(handled, true);
    assert.equal(res.status, 200);
    assert.equal(res.headers['content-type'], 'image/png');

    const image = res.body;
    assert.deepEqual([...image.subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

    // Three tiles: two columns, two rows, with the documented padding and gap.
    const meta = await sharp(image).metadata();
    assert.equal(meta.width, 16 * 2 + 2 * 480 + 1 * 12);
    assert.equal(meta.height, 16 * 2 + 2 * 300 + 1 * 12);
    assert.equal(Number(res.headers['x-shmakk-sheet-columns']), 2);
    assert.equal(Number(res.headers['x-shmakk-sheet-tile-width']), 480);
    assert.equal(Number(res.headers['x-shmakk-sheet-tile-height']), 300);

    // The header carries the tile order so a click can be mapped to a file.
    const tiles = JSON.parse(decodeURIComponent(res.headers['x-shmakk-sheet-tiles']));
    assert.equal(tiles.length, 3);
    assert.equal(tiles.every((t) => /\.png$/.test(t.shot)), true);
    const dir = design.ensureDir(convId);
    assert.equal(tiles.every((t) => fs.existsSync(path.join(dir, t.shot))), true);

    // Asking twice does not recompose the same sheet.
    const again = await h.call('GET', `/api/design-capture-crawl/sheet?convId=${convId}`);
    assert.equal(again.res.status, 200);
    assert.equal(Buffer.compare(again.res.body, image), 0);
  } finally {
    h.teardown();
  }
}));

test('GET /api/design-capture-crawl/sheet answers 404 while a design has no screens', () => withTempState(async () => {
  const h = await harness();
  try {
    const conv = h.app.chat.create({ mode: 'design', title: 'Empty' });
    const { res } = await h.call('GET', `/api/design-capture-crawl/sheet?convId=${conv.id}`);
    assert.equal(res.status, 404);
    assert.deepEqual(JSON.parse(res.text), { error: 'no captured screens yet' });
  } finally {
    h.teardown();
  }
}));

test('GET /api/design-capture-crawl/sheet needs a convId', () => withTempState(async () => {
  const h = await harness();
  try {
    const { res } = await h.call('GET', '/api/design-capture-crawl/sheet');
    assert.equal(res.status, 400);
    assert.deepEqual(JSON.parse(res.text), { error: 'convId is required' });
  } finally {
    h.teardown();
  }
}));

test('the crawl endpoints ignore a conversation that is not a design', () => withTempState(async () => {
  const h = await harness();
  try {
    const conv = h.app.chat.create({ mode: 'chat', title: 'Chat' });
    const { res } = await h.call('GET', `/api/design-capture-crawl/sheet?convId=${conv.id}`);
    assert.equal(res.status, 400);
    assert.deepEqual(JSON.parse(res.text), { error: 'not a design conversation' });
  } finally {
    h.teardown();
  }
}));

test('the crawl router leaves unrelated paths alone', () => withTempState(async () => {
  const h = await harness();
  try {
    const { handled } = await h.call('POST', '/api/design-capture', {});
    assert.equal(handled, false);
  } finally {
    h.teardown();
  }
}));
