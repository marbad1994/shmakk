#!/usr/bin/env node
// End-to-end check for the design inspector (src/webui/inspector.js).
//
// It needs playwright; without it the script reports and exits 0 so runs on a
// machine without browsers do not fail for the wrong reason.
// Run it directly: node test/inspector-e2e.js
//
// The inspector posts to window.parent, so the harness is a page with an
// iframe: the test sits where the app sits and answers the messages.

const assert = require('assert');

let inspector;
try {
  require.resolve('playwright');
  inspector = require('../src/webui/inspector');
} catch {
  console.log('inspector: playwright not installed, skipping');
  process.exit(0);
}

const PAGE = `<!DOCTYPE html>
<html><head><style>
  body { margin: 24px; font-family: sans-serif; }
  .row > div { width: 160px; height: 60px; margin-bottom: 12px; background: #eee; }
</style></head>
<body>
  <main>
    <h1>Original title</h1>
    <div class="row"><div>A</div><div>B</div><div>C</div></div>
  </main>
</body></html>`;

const findBy = (node, pred) => {
  const stack = [node];
  while (stack.length) {
    const n = stack.pop();
    if (!n) continue;
    if (pred(n)) return n;
    if (Array.isArray(n.children)) stack.push(...n.children);
  }
  return null;
};

(async () => {
  const { chromium } = require('playwright');
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));

  await page.setContent('<iframe id="f" style="width:900px;height:600px;border:0"></iframe>');
  await page.evaluate((html) => {
    const doc = document.getElementById('f').contentDocument;
    doc.open();
    doc.write(html);
    doc.close();
  }, inspector.injectInspector(PAGE));

  // Ask the inspector something and wait for the one message that answers it.
  const ask = (msg, want) => page.evaluate(({ m, w }) => new Promise((resolve, reject) => {
    const frame = document.getElementById('f');
    const timer = setTimeout(() => { window.removeEventListener('message', on); reject(new Error('no ' + w + ' for ' + m.type)); }, 4000);
    function on(e) {
      const d = e.data;
      if (!d || d.source !== 'shmakk-inspector' || d.type !== w) return;
      clearTimeout(timer);
      window.removeEventListener('message', on);
      resolve(d);
    }
    window.addEventListener('message', on);
    frame.contentWindow.postMessage({ source: 'shmakk-inspector', ...m }, '*');
  }), { m: msg, w: want });

  const inFrame = (fn, arg) => page.evaluate(({ src, a }) => {
    const doc = document.getElementById('f').contentDocument;
    // eslint-disable-next-line no-new-func
    return new Function('doc', 'arg', 'return (' + src + ')(doc, arg)')(doc, a);
  }, { src: fn.toString(), a: arg });

  // ── the tree is the document ─────────────────────────────────────────────
  const first = await ask({ type: 'tree' }, 'tree');
  assert.strictEqual(first.nodes.tag, 'body');
  assert.ok(findBy(first.nodes, (n) => n.tag === 'h1'), 'h1 is in the tree');
  assert.ok(findBy(first.nodes, (n) => n.text === 'A'), 'leaf text is a sample of the content');
  assert.ok(!findBy(first.nodes, (n) => n.tag === 'script'), 'the inspector script is not a layer');

  const refs = [];
  (function walk(n) { refs.push(n.ref); (n.children || []).forEach(walk); })(first.nodes);
  assert.strictEqual(new Set(refs).size, refs.length, 'every ref is unique');
  assert.ok(refs.every((r) => /^r\d+$/.test(r)), 'refs look like r7: ' + refs.join(','));
  assert.ok(refs.includes('r1'), 'the first ref starts at r1, not at a random number');

  // ── refs are minted once, not per message ────────────────────────────────
  const second = await ask({ type: 'tree' }, 'tree');
  const refs2 = [];
  (function walk(n) { refs2.push(n.ref); (n.children || []).forEach(walk); })(second.nodes);
  assert.deepStrictEqual(refs2, refs, 'a second tree reports the same refs');
  const stamped = await inFrame((doc) => doc.querySelectorAll('[data-shmakk-id]').length);
  assert.strictEqual(stamped, refs.length, 'the refs are in the DOM, one per element');

  // ── selecting an element by ref ──────────────────────────────────────────
  const h1 = findBy(first.nodes, (n) => n.tag === 'h1');
  const selected = await ask({ type: 'select', ref: h1.ref }, 'selected');
  assert.strictEqual(selected.id, h1.ref);
  assert.strictEqual(selected.detail.tag, 'h1');
  assert.strictEqual(selected.detail.text, 'Original title');

  // ── text and styles land in the markup that gets saved ───────────────────
  const typed = await ask({ type: 'update', id: h1.ref, text: 'New title' }, 'updated');
  assert.strictEqual(typed.ok, true);
  assert.ok(typed.html.includes('New title'), 'the returned html carries the edit');
  assert.ok(!/data-shmakk-inspector/.test(typed.html), 'editor chrome is stripped from saved html');
  assert.ok(typed.html.includes('data-shmakk-id="' + h1.ref + '"'), 'refs are saved with the file');

  const styled = await ask({ type: 'update', id: h1.ref, styles: { color: 'rgb(255, 0, 0)' } }, 'updated');
  assert.ok(/style="color:/.test(styled.html), 'inline styles are saved: ' + styled.html.slice(0, 120));

  // ── moving a layer reorders the real DOM ─────────────────────────────────
  const a = findBy(first.nodes, (n) => n.text === 'A');
  const b = findBy(first.nodes, (n) => n.text === 'B');
  const moved = await ask({ type: 'move', ref: b.ref, target: a.ref, where: 'before' }, 'moved');
  assert.strictEqual(moved.ok, true);
  const order = await inFrame((doc) => Array.from(doc.querySelectorAll('.row > div')).map((d) => d.textContent).join(''));
  assert.strictEqual(order, 'BAC', 'B now sits before A');
  assert.ok(moved.html.indexOf('>B<') < moved.html.indexOf('>A<'), 'the saved html has the new order');

  const rootMove = await ask({ type: 'move', ref: b.ref, target: first.nodes.ref, where: 'last' }, 'moved');
  assert.strictEqual(rootMove.ok, true, 'a child can be appended to body');

  // ── removing a layer ─────────────────────────────────────────────────────
  const gone = await ask({ type: 'remove', id: a.ref }, 'removed');
  assert.strictEqual(gone.ok, true);
  const after = await ask({ type: 'tree' }, 'tree');
  assert.ok(!findBy(after.nodes, (n) => n.text === 'A'), 'A is gone from the tree');

  // ── an unknown ref is reported, not thrown ───────────────────────────────
  const missing = await ask({ type: 'select', ref: 'r99999' }, 'cleared');
  assert.ok(missing, 'a stale ref clears the selection instead of failing');

  // ── dropping a saved component into the page ─────────────────────────────
  // Nothing selected: it lands at the end of the body.
  const appended = await ask({ type: 'insert', markup: '<section data-piece="one">Plan A</section>' }, 'inserted');
  assert.strictEqual(appended.ok, true);
  assert.ok(appended.html.includes('data-piece="one"'), 'the piece is in the saved html');
  const atEnd = await inFrame((doc) => {
    const piece = doc.querySelector('[data-piece="one"]');
    if (!piece) return 'missing';
    return piece.parentElement.tagName + ':' + (doc.querySelector('main').compareDocumentPosition(piece) & 4 ? 'after' : 'before');
  });
  assert.strictEqual(atEnd, 'BODY:after', 'with no selection it appends to the end of the page');

  // A container selection takes it inside; an inline one takes it after.
  const mainRef = findBy(first.nodes, (n) => n.tag === 'main').ref;
  await ask({ type: 'select', ref: mainRef }, 'selected');
  const intoMain = await ask({ type: 'insert', markup: '<p data-piece="two">Plan B</p>' }, 'inserted');
  assert.strictEqual(intoMain.ok, true);
  const parentTag = await inFrame((doc) => doc.querySelector('[data-piece="two"]').parentElement.tagName);
  assert.strictEqual(parentTag, 'MAIN', 'the piece goes inside the selected container');

  // An inline element cannot hold a block, so the piece lands right after it.
  const spanIns = await ask({ type: 'insert', markup: '<span data-piece="inline">i</span>' }, 'inserted');
  assert.strictEqual(spanIns.ok, true);
  await ask({ type: 'select', ref: spanIns.ref }, 'selected');
  await ask({ type: 'insert', markup: '<p data-piece="three">Plan C</p>' }, 'inserted');
  const afterSpan = await inFrame((doc) => {
    const next = doc.querySelector('[data-piece="inline"]').nextElementSibling;
    return next ? next.getAttribute('data-piece') : 'none';
  });
  assert.strictEqual(afterSpan, 'three', 'an inline selection takes the piece right after it');

  // Scripts in stored markup never reach the live page.
  const withScript = await ask({ type: 'insert', markup: '<div data-piece="four"><script>window.__pwned = 1<\/script></div>' }, 'inserted');
  assert.strictEqual(withScript.ok, true);
  const pwned = await inFrame((doc) => (doc.defaultView ? doc.defaultView.__pwned : window.__pwned) === undefined);
  assert.strictEqual(pwned, true, 'a script in the markup is dropped');

  const nothing = await ask({ type: 'insert', markup: '   ' }, 'inserted');
  assert.strictEqual(nothing.ok, false, 'empty markup is refused with an error');

  assert.deepStrictEqual(errors, [], 'no page errors: ' + errors.join(' | '));

  await browser.close();
  console.log('inspector: ok');
})().catch((err) => {
  console.error('inspector: FAILED');
  console.error(err && err.message ? err.message : err);
  process.exit(1);
});
