'use strict';

// Unit tests for src/webui/crawl.js.
//
// plan() reads the state graph a site offers from the page that is already
// open, and run() walks that graph capturing one screen per state. Both drive a
// real Playwright page, so every test here runs against a mocked one: plan()
// only uses url/goto/title/evaluate, run() adds the settle helpers plus
// page-capture, which is stubbed so no browser and no disk are involved.
//
// Run with: node --test test/webui/crawl.test.js

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const crawl = require('../../src/webui/crawl');
const pageCapture = require('../../src/webui/page-capture');

const BASE = 'https://shop.test/';

// ── the mock page ─────────────────────────────────────────────────────────

const link = (href, text = '') => ({ href, text, kind: 'link' });

// `links` is keyed by the exact address the page is on, which is what
// readLinks() would have returned from the DOM. `redirects` maps an address to
// where the site really sends the browser, which is how a crawl discovers that
// two links are one screen.
function makePage(startUrl, links = {}, options = {}) {
  const redirects = options.redirects || {};
  const state = { url: String(startUrl), visits: [], reads: 0 };
  const page = {
    url: () => state.url,
    async goto(next) {
      const to = redirects[String(next)] || String(next);
      state.url = to;
      state.visits.push(to);
    },
    async title() {
      try { return `Title ${new URL(state.url).pathname}`; } catch { return 'Title'; }
    },
    async waitForTimeout() {},
    async waitForLoadState() {},
    async evaluate(fn, arg) {
      // readLinks passes { limit }. Anything else here is enter() handing the
      // page a hash for a router transition, or settle() scrolling.
      if (arg && typeof arg === 'object' && 'limit' in arg) {
        state.reads += 1;
        return links[state.url] || [];
      }
      if (typeof arg === 'string') {
        const u = new URL(state.url);
        u.hash = arg;
        state.url = u.href;
      }
      return undefined;
    },
  };
  return { page, state };
}

function tempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'shmakk-crawl-run-'));
}

// ── plan: guard rails ─────────────────────────────────────────────────────

test('crawl.plan: refuses a browser that has no page open', async () => {
  const { page } = makePage('about:blank');
  await assert.rejects(() => crawl.plan(page, { depth: 1 }), /no page open/i);
});

test('crawl.plan: refuses anything that is not a Playwright page', async () => {
  await assert.rejects(() => crawl.plan(null), (e) => e instanceof TypeError);
  await assert.rejects(() => crawl.plan({ url: () => BASE }), (e) => e instanceof TypeError);
});

// ── plan: depth ───────────────────────────────────────────────────────────

test('crawl.plan: depth bounds how far the walk goes', async () => {
  const links = {
    [BASE]: [link('https://shop.test/pricing', 'Pricing'), link('https://shop.test/about', 'About')],
    'https://shop.test/pricing': [link('https://shop.test/billing', 'Billing')],
    'https://shop.test/about': [],
    'https://shop.test/billing': [],
  };

  const shallow = await crawl.plan(makePage(BASE, links).page, { depth: 1 });
  assert.deepEqual(shallow.nodes.map((n) => n.path), ['/', '/pricing', '/about']);
  assert.equal(shallow.nodes.every((n) => n.depth <= 1), true);
  assert.equal(shallow.nodes.some((n) => n.path === '/billing'), false);
  assert.equal(shallow.depth, 1);
  // A node at the depth limit is captured but never expanded, so its own links
  // are never even read.
  assert.equal(shallow.edges.length, 2);

  const deeper = await crawl.plan(makePage(BASE, links).page, { depth: 2 });
  assert.deepEqual(deeper.nodes.map((n) => n.path), ['/', '/pricing', '/about', '/billing']);
  const billing = deeper.nodes.find((n) => n.path === '/billing');
  assert.equal(billing.depth, 2);
  assert.equal(billing.via, crawl.stateKey('https://shop.test/pricing'));
  assert.equal(deeper.depth, 2);
});

test('crawl.plan: depth is clamped, so one call cannot ask for the whole internet', async () => {
  const depthOf = async (depth) => (await crawl.plan(makePage(BASE).page, { depth })).depth;
  assert.equal(await depthOf(0), 1);
  assert.equal(await depthOf(-3), 1);
  assert.equal(await depthOf(1.9), 1);
  assert.equal(await depthOf(99), 5);
  assert.equal(await depthOf('nope'), crawl.DEFAULT_DEPTH);
  assert.equal(await depthOf(undefined), crawl.DEFAULT_DEPTH);
});

// ── plan: the state cap ───────────────────────────────────────────────────

test('crawl.plan: never exceeds maxStates, and says when it was capped', async () => {
  const links = {
    [BASE]: ['/a', '/b', '/c', '/d', '/e'].map((p) => link(`https://shop.test${p}`, p)),
  };

  const graph = await crawl.plan(makePage(BASE, links).page, { depth: 2, maxStates: 3 });
  assert.equal(graph.nodes.length, 3);
  assert.equal(graph.maxStates, 3);
  assert.equal(graph.capped, true);
  // Root plus the first two links fit; the three left over are recorded with the
  // reason, so the overlay can explain the shortfall.
  const capped = graph.skipped.filter((s) => s.reason === 'state-cap');
  assert.equal(capped.length, 3);
  assert.equal(capped.every((s) => s.from === crawl.stateKey(BASE)), true);
});

test('crawl.plan: a cap of one keeps only the open page', async () => {
  const links = { [BASE]: [link('https://shop.test/a', 'A')] };
  const graph = await crawl.plan(makePage(BASE, links).page, { depth: 2, maxStates: 1 });
  assert.deepEqual(graph.nodes.map((n) => n.path), ['/']);
  assert.equal(graph.nodes[0].kind, 'start');
  assert.equal(graph.capped, true);
});

test('crawl.plan: maxStates is clamped to a positive number', async () => {
  const links = { [BASE]: [link('https://shop.test/a', 'A')] };
  const graph = await crawl.plan(makePage(BASE, links).page, { depth: 2, maxStates: 0 });
  assert.equal(graph.maxStates, 1);
  assert.equal(graph.nodes.length, 1);
});

// ── plan: safeOnly and the blocklist ──────────────────────────────────────

test('crawl.plan: safeOnly skips hash-only tabs and destructive links', async () => {
  const links = {
    [BASE]: [
      link('https://shop.test/#/pricing', 'Pricing'),
      link('https://shop.test/checkout', 'Continue'),
      link('https://shop.test/logout', 'Log out'),
      link('https://shop.test/settings', 'Delete account'),
      link('https://elsewhere.test/pricing', 'Elsewhere'),
      link('mailto:hi@shop.test', 'Mail us'),
      link('javascript:void(0)', 'Open menu'),
      link('https://shop.test/billing', 'Billing'),
    ],
    'https://shop.test/billing': [],
  };

  const graph = await crawl.plan(makePage(BASE, links).page, { depth: 2 });
  assert.equal(graph.safeOnly, true);
  assert.deepEqual(graph.nodes.map((n) => n.path), ['/', '/billing']);

  const reason = new Map(graph.skipped.map((s) => [s.url, s.reason]));
  assert.equal(reason.get('https://shop.test/#/pricing'), 'hash-only');
  assert.equal(reason.get('https://shop.test/checkout'), 'blocked-address');
  assert.equal(reason.get('https://shop.test/logout'), 'destructive-label');
  assert.equal(reason.get('https://shop.test/settings'), 'destructive-label');
  assert.equal(reason.get('https://elsewhere.test/pricing'), 'external-host');
  assert.equal(reason.get('mailto:hi@shop.test'), 'not-a-web-address');
});

test('crawl.plan: safeOnly false allows hash only transitions, the blocklist still holds', async () => {
  const links = {
    [BASE]: [
      link('https://shop.test/#/pricing', 'Pricing'),
      link('https://shop.test/checkout', 'Continue'),
    ],
  };

  const graph = await crawl.plan(makePage(BASE, links).page, { depth: 2, safeOnly: false });
  assert.equal(graph.safeOnly, false);
  assert.deepEqual(graph.nodes.map((n) => n.hash), ['', 'pricing']);
  assert.equal(graph.skipped.some((s) => s.url === 'https://shop.test/checkout'), true);
  // The hash state is entered through the router, not by fetching the address.
  assert.equal(graph.nodes[1].url, 'https://shop.test/#/pricing');
});

test('crawl.plan: an extra blocklist entry is honoured, and a plain string is escaped', async () => {
  // 'reports[' is not a usable regular expression on its own, so it is escaped
  // and must match that address only, not every address starting with reports.
  const links = {
    [BASE]: [link('https://shop.test/reports[1]', 'One'), link('https://shop.test/reports', 'All')],
  };
  const graph = await crawl.plan(makePage(BASE, links).page, { depth: 2, blocklist: ['reports['] });
  assert.deepEqual(graph.nodes.map((n) => n.path), ['/', '/reports']);
  assert.equal(graph.skipped[0].reason, 'blocked-address');
  assert.equal(graph.skipped[0].url, 'https://shop.test/reports[1]');
});

// ── plan: hashes and duplicates ───────────────────────────────────────────

test('crawl.plan: one screen per hash, whichever way the router spells it', async () => {
  const links = {
    [BASE]: [
      link('https://shop.test/#/pricing', 'Pricing'),
      link('https://shop.test/#pricing', 'Pricing'),
    ],
  };

  const strict = await crawl.plan(makePage(BASE, links).page, { depth: 2 });
  assert.deepEqual(strict.nodes.map((n) => n.hash), ['']);
  assert.equal(strict.skipped.filter((s) => s.reason === 'hash-only').length, 2);

  const open = await crawl.plan(makePage(BASE, links).page, { depth: 2, safeOnly: false });
  assert.deepEqual(open.nodes.map((n) => n.hash), ['', 'pricing']);
  assert.equal(open.nodes.length, 2);
});

test('crawl.plan: a state reached twice is planned once and becomes an edge', async () => {
  const links = {
    [BASE]: [link('https://shop.test/a', 'A'), link('https://shop.test/b', 'B')],
    'https://shop.test/a': [],
    'https://shop.test/b': [link('https://shop.test/a', 'A'), link('https://shop.test/b', 'B')],
  };

  const graph = await crawl.plan(makePage(BASE, links).page, { depth: 3 });
  const aId = crawl.stateKey('https://shop.test/a');
  const bId = crawl.stateKey('https://shop.test/b');

  assert.deepEqual(graph.nodes.map((n) => n.path), ['/', '/a', '/b']);
  assert.equal(graph.edges.length, 3);
  assert.equal(graph.edges.some((e) => e.from === bId && e.to === aId), true);
  // A self link adds nothing: it is not a transition to a new screen.
  assert.equal(graph.edges.some((e) => e.from === bId && e.to === bId), false);
});

test('crawl.plan: tracking parameters do not spend the state budget', async () => {
  const links = {
    [BASE]: [
      link('https://shop.test/pricing?utm_source=news&utm_medium=mail'),
      link('https://shop.test/pricing'),
    ],
    'https://shop.test/pricing': [],
  };

  const graph = await crawl.plan(makePage(BASE, links).page, { depth: 2 });
  assert.deepEqual(graph.nodes.map((n) => n.path), ['/', '/pricing']);
});

// ── plan: the start state ─────────────────────────────────────────────────

test('crawl.plan: the open page is always the start state, never filtered out', async () => {
  const { page } = makePage('https://shop.test/pricing?utm_source=news&plan=pro', {});
  const graph = await crawl.plan(page, { depth: 1 });

  const start = graph.nodes[0];
  assert.equal(graph.start, start.id);
  assert.equal(start.kind, 'start');
  assert.equal(start.depth, 0);
  assert.equal(start.url, 'https://shop.test/pricing?plan=pro');
  assert.equal(start.path, '/pricing');
  assert.equal(start.title, 'Title /pricing');
  assert.equal(graph.origin, 'https://shop.test');
});

test('crawl.plan: looking around does not move the browser', async () => {
  const links = {
    [BASE]: [link('https://shop.test/pricing', 'Pricing')],
    'https://shop.test/pricing': [],
  };

  const restored = makePage(BASE, links);
  await crawl.plan(restored.page, { depth: 2 });
  assert.equal(restored.state.url, BASE);

  const left = makePage(BASE, links);
  await crawl.plan(left.page, { depth: 2, restore: false });
  assert.equal(left.state.url, 'https://shop.test/pricing');
});

// ── run: capture and save ─────────────────────────────────────────────────

// page-capture is required by crawl.js as a module object and looked up at call
// time, so replacing its two functions is enough to keep the browser out.
function stubCapture(handlers = {}) {
  const saved = { captureOpen: pageCapture.captureOpen, saveScreen: pageCapture.saveScreen };
  const calls = [];
  pageCapture.captureOpen = async (page) => {
    calls.push({ fn: 'captureOpen', url: page.url() });
    if (handlers.onCaptureOpen) return handlers.onCaptureOpen(page);
    return { url: page.url(), title: `T ${page.url()}`, html: `<p>${page.url()}</p>`, shot: null, at: Date.now() };
  };
  pageCapture.saveScreen = (dir, shot, opts) => {
    calls.push({ fn: 'saveScreen', dir, shot, opts });
    if (handlers.onSaveScreen) return handlers.onSaveScreen(dir, shot, opts);
    return { file: `page-${calls.filter((c) => c.fn === 'saveScreen').length}.html`, unchanged: false };
  };
  return {
    calls,
    of: (fn) => calls.filter((c) => c.fn === fn),
    restore() {
      pageCapture.captureOpen = saved.captureOpen;
      pageCapture.saveScreen = saved.saveScreen;
    },
  };
}

// A graph shaped like the one plan() returns, so run() can be exercised without
// walking a site first.
function graphOf(entries) {
  const nodes = entries.map((entry, i) => ({
    id: crawl.stateKey(entry.url),
    url: entry.url,
    path: crawl.pathOf(entry.url),
    hash: '',
    depth: entry.depth === undefined ? i : entry.depth,
    via: i ? crawl.stateKey(entries[0].url) : null,
    kind: i ? 'link' : 'start',
    title: '',
  }));
  return {
    start: nodes[0].id,
    origin: new URL(nodes[0].url).origin,
    depth: 2,
    maxStates: 12,
    safeOnly: true,
    capped: false,
    nodes,
    edges: [],
    skipped: [],
  };
}

test('crawl.run: captures each state once and saves it content based', async () => {
  const links = {
    [BASE]: [link('https://shop.test/pricing', 'Pricing'), link('https://shop.test/about', 'About')],
    'https://shop.test/pricing': [],
    'https://shop.test/about': [],
  };
  const { page } = makePage(BASE, links);
  const dir = tempDir();
  const stub = stubCapture();
  const events = [];

  try {
    const result = await crawl.run(page, { dir, depth: 2, quietMs: 0 }, (e) => events.push(e));

    assert.equal(result.total, 3);
    assert.equal(result.captured, 3);
    assert.equal(result.failed, 0);
    assert.equal(result.screens.length, 3);

    // One capture, one save, never a save without a capture in front of it.
    assert.deepEqual(stub.calls.map((c) => c.fn), [
      'captureOpen', 'saveScreen',
      'captureOpen', 'saveScreen',
      'captureOpen', 'saveScreen',
    ]);
    assert.deepEqual(
      stub.of('captureOpen').map((c) => c.url).sort(),
      [BASE, 'https://shop.test/about', 'https://shop.test/pricing'].sort(),
    );

    // Every save is deduplicated by content and lands in the design folder.
    for (const call of stub.of('saveScreen')) {
      assert.deepEqual(call.opts, { byContent: true });
      assert.equal(call.dir, dir);
    }
    // The save receives the screenshot that was just read from that state.
    const pairs = [];
    for (let i = 0; i < stub.calls.length; i += 2) {
      pairs.push([stub.calls[i].url, stub.calls[i + 1].shot.url]);
    }
    assert.deepEqual(pairs, [
      [BASE, BASE],
      ['https://shop.test/pricing', 'https://shop.test/pricing'],
      ['https://shop.test/about', 'https://shop.test/about'],
    ]);

    // plan first, one state per screen, exactly one done at the end.
    assert.equal(events[0].t, 'plan');
    assert.equal(events[0].states, 3);
    assert.equal(events.filter((e) => e.t === 'state').length, 3);
    assert.equal(events.filter((e) => e.t === 'state' && e.phase === 'captured').length, 3);
    assert.equal(events.filter((e) => e.t === 'done').length, 1);
    assert.equal(events.at(-1).t, 'done');
    assert.equal(events.at(-1).captured, 3);
    assert.equal(events.at(-1).total, 3);
  } finally {
    stub.restore();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('crawl.run: needs somewhere to write the screens', async () => {
  const { page } = makePage(BASE, {});
  await assert.rejects(() => crawl.run(page, {}, () => {}), (e) => e instanceof TypeError);
  await assert.rejects(() => crawl.run(page, { dir: 42 }), (e) => e instanceof TypeError);
});

test('crawl.run: a state that redirects back to a captured one is not saved twice', async () => {
  const graph = graphOf([
    { url: BASE, depth: 0 },
    { url: 'https://shop.test/redirect', depth: 1 },
  ]);
  const { page, state } = makePage(BASE, {}, { redirects: { 'https://shop.test/redirect': BASE } });
  const dir = tempDir();
  const stub = stubCapture({
    onCaptureOpen: () => ({ url: BASE, title: 'Home', html: '<p>home</p>', shot: null, at: Date.now() }),
  });
  const events = [];

  try {
    const result = await crawl.run(page, { dir, graph, quietMs: 0 }, (e) => events.push(e));

    assert.equal(result.total, 2);
    assert.equal(result.captured, 1);
    assert.equal(stub.of('captureOpen').length, 1);
    assert.equal(stub.of('saveScreen').length, 1);
    const redirected = events.find((e) => e.phase === 'redirected');
    assert.ok(redirected, 'the second state is reported as a redirect, not a screen');
    assert.equal(redirected.state, crawl.stateKey(BASE));
    // A supplied graph means no discovery at all.
    assert.equal(state.reads, 0);
  } finally {
    stub.restore();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('crawl.run: an unchanged screen is reported but not counted as new', async () => {
  const graph = graphOf([{ url: BASE }]);
  const { page } = makePage(BASE, {});
  const dir = tempDir();
  const stub = stubCapture({ onSaveScreen: () => ({ file: 'home.html', unchanged: true }) });
  const events = [];

  try {
    const result = await crawl.run(page, { dir, graph, quietMs: 0 }, (e) => events.push(e));
    assert.equal(result.captured, 0);
    assert.equal(result.unchanged, 1);
    assert.equal(result.screens[0].unchanged, true);
    assert.equal(events.some((e) => e.phase === 'unchanged'), true);
  } finally {
    stub.restore();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('crawl.run: one failed capture does not abandon the rest of the crawl', async () => {
  const graph = graphOf([{ url: BASE }, { url: 'https://shop.test/about' }]);
  const { page } = makePage(BASE, {});
  const dir = tempDir();
  const stub = stubCapture({
    onCaptureOpen: (p) => {
      if (p.url() === BASE) throw new Error('the page was closed');
      return { url: p.url(), title: 'About', html: '<p>about</p>', shot: null, at: Date.now() };
    },
  });
  const events = [];

  try {
    const result = await crawl.run(page, { dir, graph, quietMs: 0 }, (e) => events.push(e));

    assert.equal(result.failed, 1);
    assert.equal(result.captured, 1);
    assert.equal(stub.of('saveScreen').length, 1);
    const failed = events.find((e) => e.phase === 'error');
    assert.ok(failed);
    assert.match(failed.error, /closed/);
    // The stream still ends with a done event, so the overlay can close.
    assert.equal(events.at(-1).t, 'done');
    assert.equal(events.at(-1).failed, 1);
  } finally {
    stub.restore();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('crawl.run: a listener that throws cannot break the crawl', async () => {
  const graph = graphOf([{ url: BASE }, { url: 'https://shop.test/about' }]);
  const { page } = makePage(BASE, {});
  const dir = tempDir();
  const stub = stubCapture();

  try {
    const result = await crawl.run(page, { dir, graph, quietMs: 0 }, () => { throw new Error('bad listener'); });
    assert.equal(result.total, 2);
    assert.equal(result.captured, 2);
  } finally {
    stub.restore();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('crawl.run: onScreen may also be passed as an option', async () => {
  const graph = graphOf([{ url: BASE }]);
  const { page } = makePage(BASE, {});
  const dir = tempDir();
  const stub = stubCapture();
  const events = [];

  try {
    await crawl.run(page, { dir, graph, quietMs: 0, onScreen: (e) => events.push(e) });
    assert.equal(events[0].t, 'plan');
    assert.equal(events.at(-1).t, 'done');
  } finally {
    stub.restore();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
