#!/usr/bin/env node
// Tests for the design component save + replace flow:
//
//   serializeOne — the selected element cleaned up for saving (browser)
//   insert       — data-component is stamped on the root of a dropped piece
//   replaceAll   — bulk replacement across the design folders (pure Node)
//
// The browser checks drive the injected inspector script over the same
// postMessage protocol as test/inspector-e2e.js, so they need playwright and
// are skipped cleanly when it is not installed. The bulk-replacement checks
// are plain filesystem work and always run.
//
// Run: node test/inspector-serialize.test.js

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

// ── bulk replacement (no browser needed) ────────────────────────────────────
function testReplaceAll() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'shmakk-components-'));
  const prev = process.env.XDG_STATE_HOME;
  process.env.XDG_STATE_HOME = tmp;
  // design.designsRoot() = <XDG_STATE_HOME>/shmakk/web/designs
  const components = require('../src/webui/components');
  try {
    const dir = path.join(tmp, 'shmakk', 'web', 'designs', 'c_test01');
    fs.mkdirSync(dir, { recursive: true });
    const index = path.join(dir, 'index.html');
    fs.writeFileSync(index, [
      '<!DOCTYPE html>',
      '<html><body>',
      '  <div data-component="mine-button" class="a">Old A</div>',
      '  <section><span data-component="mine-button">Old B</span></section>',
      '  <div data-component="mine-other">Keep me</div>',
      '</body></html>',
    ].join('\n'));

    const res = components.replaceAll('mine-button', '<button class="fresh">New</button>');

    assert.strictEqual(res.ok, true);
    assert.strictEqual(res.replaced, 2, 'two matching instances replaced');
    assert.deepStrictEqual(res.files, ['index.html']);

    const out = fs.readFileSync(index, 'utf8');
    const stamped = '<button data-component="mine-button" class="fresh">New</button>';
    assert.strictEqual(out.split(stamped).length - 1, 2, 'each replacement is re-stamped with the same id');
    assert.ok(out.includes('<div data-component="mine-other">Keep me</div>'), 'a non-matching component is left alone');
    assert.ok(!out.includes('Old A') && !out.includes('Old B'), 'the old markup is gone');

    // A file without the component is never rewritten. The blocks we just
    // stamped keep their id, so a second pass still finds them in index.html
    // and only that file is reported.
    const other = path.join(dir, 'other.html');
    const otherHtml = '<main><div data-component="mine-other">x</div></main>';
    fs.writeFileSync(other, otherHtml);
    const res2 = components.replaceAll('mine-button', '<em>New</em>');
    assert.strictEqual(res2.replaced, 2, 'the re-stamped blocks still match on a second pass');
    assert.deepStrictEqual(res2.files, ['index.html'], 'only the file that held the component is reported');
    assert.strictEqual(fs.readFileSync(other, 'utf8'), otherHtml, 'unrelated file left byte-for-byte alone');

    // Bad input is a 400, not a silent no-op.
    assert.throws(() => components.replaceAll('', '<b>x</b>'), (e) => e.status === 400);
    assert.throws(() => components.replaceAll('mine-button', '   '), (e) => e.status === 400);
    assert.throws(() => components.replaceAll('mine-button', '<script>alert(1)</script>'), (e) => e.status === 400);
  } finally {
    process.env.XDG_STATE_HOME = prev;
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

// ── browser checks (serializeOne + insert stamping) ─────────────────────────
const PAGE = `<!DOCTYPE html>
<html><head></head><body>
  <div id="card" data-component="mine-card" class="nice card" style="padding:8px">
    Card text
    <span data-shmakk-guide="1">guide child</span>
    <img src="x.png" alt="icon">
  </div>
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

async function testInspector() {
  const inspector = require('../src/webui/inspector');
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

  // Select the card, then ask for its save-ready markup.
  const tree = await ask({ type: 'tree' }, 'tree');
  const card = findBy(tree.nodes, (n) => n.tag === 'div');
  assert.ok(card, 'the card is in the tree');
  await ask({ type: 'select', ref: card.ref }, 'selected');

  const saved = await ask({ type: 'save-selection' }, 'save-selection-result');
  assert.strictEqual(saved.ok, true);
  assert.ok(saved.markup, 'serializeOne returns markup');

  // The clean markup keeps the content and the real attributes...
  assert.ok(saved.markup.startsWith('<div'), 'starts at the root element: ' + saved.markup.slice(0, 60));
  assert.ok(saved.markup.includes('id="card"'), 'keeps its own id');
  assert.ok(saved.markup.includes('class="nice card"'), 'keeps its own class');
  assert.ok(saved.markup.includes('style="padding:8px"'), 'keeps the inline style');
  assert.ok(saved.markup.includes('Card text'), 'keeps the text');
  assert.ok(saved.markup.includes('guide child'), 'keeps nested content');
  assert.ok(saved.markup.includes('<img src="x.png" alt="icon">'), 'keeps children');
  // ...and drops the ref, the component id and every bit of editor chrome.
  assert.ok(!saved.markup.includes('data-shmakk-id'), 'no ref survives');
  assert.ok(!saved.markup.includes('data-component'), 'no component id survives');
  assert.ok(!saved.markup.includes('data-shmakk-guide'), 'no guide chrome survives');
  assert.ok(!saved.markup.includes('data-shmakk-inspector'), 'no inspector chrome survives');
  assert.ok(!saved.markup.includes('data-shmakk-dragging'), 'no drag chrome survives');

  // Saving with nothing selected is refused, not thrown.
  await ask({ type: 'clear' }, 'cleared');
  const empty = await ask({ type: 'save-selection' }, 'save-selection-result');
  assert.strictEqual(empty.ok, false, 'save with no selection reports an error');

  // Insert stamps the component id on the dropped root.
  const inserted = await ask({ type: 'insert', markup: '<div class="stamped">Plan X</div>', componentId: 'mine-badge' }, 'inserted');
  assert.strictEqual(inserted.ok, true);
  assert.ok(inserted.html.includes('data-component="mine-badge"'), 'the saved html carries the stamp');
  const attr = await inFrame((doc) => {
    const el = doc.querySelector('.stamped');
    return el ? el.getAttribute('data-component') : null;
  });
  assert.strictEqual(attr, 'mine-badge', 'the stamp is on the live element');

  assert.deepStrictEqual(errors, [], 'no page errors: ' + errors.join(' | '));
  await browser.close();
}

(async () => {
  testReplaceAll();
  console.log('inspector-serialize: bulk replacement ok');

  let hasPlaywright = false;
  try { require.resolve('playwright'); hasPlaywright = true; } catch { /* not installed */ }
  if (hasPlaywright) {
    await testInspector();
    console.log('inspector-serialize: ok');
  } else {
    console.log('inspector-serialize: playwright not installed, skipping browser checks');
  }
})().catch((err) => {
  console.error('inspector-serialize: FAILED');
  console.error(err && err.message ? err.message : err);
  process.exit(1);
});
