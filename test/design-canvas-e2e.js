#!/usr/bin/env node
// End-to-end check for the agent's design canvas (src/webui/design-canvas.js).
//
// It needs playwright; without it the script reports and exits 0 so `npm test`
// style runs on a machine without browsers do not fail for the wrong reason.
// Run it directly: node test/design-canvas-e2e.js

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

let canvas;
try {
  require.resolve('playwright');
  canvas = require('../src/webui/design-canvas');
} catch {
  console.log('design-canvas: playwright not installed, skipping');
  process.exit(0);
}

const PAGE = `<!DOCTYPE html>
<html><head><style>
  body { margin: 24px; font-family: sans-serif; }
  .row { display: block; }
  .row > div { width: 160px; height: 60px; margin-bottom: 12px; background: #eee; }
</style></head>
<body>
  <h1 id="title">Original</h1>
  <div class="row"><div id="a">A</div><div id="b">B</div><div id="c">C</div></div>
</body></html>`;

const read = (f) => fs.readFileSync(f, 'utf8');
const refOf = (tree, pred) => {
  const stack = [tree];
  while (stack.length) {
    const n = stack.pop();
    if (n && pred(n)) return n.ref;
    if (n && Array.isArray(n.children)) stack.push(...n.children);
  }
  return null;
};

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shmakk-canvas-'));
  const file = path.join(dir, 'index.html');
  fs.writeFileSync(file, PAGE);
  const run = (ops, extra) => canvas.apply(dir, { ops, ...extra });
  const results = [];
  const ok = (name, extra = '') => { results.push(name); if (extra) console.log(`  ${name}: ${extra}`); };

  try {
    // read: refs, boxes, text, and a screenshot because it is a looking call
    const r1 = await run([{ op: 'read' }]);
    assert.ok(!r1.error, r1.error);
    assert.ok(r1.tree && r1.tree.ref, 'read returns a tree with a root ref');
    assert.ok(Array.isArray(r1.images) && r1.images[0].data.length > 100, 'read returns a screenshot');
    assert.strictEqual(r1.changed, false, 'read alone does not touch the file');
    const title = refOf(r1.tree, (n) => n.id === 'title');
    const a = refOf(r1.tree, (n) => n.id === 'a');
    const b = refOf(r1.tree, (n) => n.id === 'b');
    const c = refOf(r1.tree, (n) => n.id === 'c');
    assert.ok(title && a && b && c, 'refs for every element');
    ok('read', `${title} ${a} ${b} ${c}`);

    // style + text land in the file, not in a runtime overlay
    const r2 = await run([
      { op: 'style', ref: title, props: { color: '#ff0000', fontSize: '42px' } },
      { op: 'text', ref: title, value: 'Hello canvas' },
    ]);
    assert.ok(!r2.error, r2.error);
    let html = read(file);
    assert.match(html, /color:\s*rgb\(255, 0, 0\)/, 'inline colour written');
    assert.match(html, /font-size:\s*42px/, 'inline font-size written');
    assert.match(html, /Hello canvas/, 'text written');
    ok('style + text');

    // move: reorder in the DOM
    const c2 = refOf((await run([{ op: 'read', depth: 2 }])).tree, (n) => n.id === 'c');
    const a2 = refOf((await run([{ op: 'read', depth: 2 }])).tree, (n) => n.id === 'a');
    const r3 = await run([{ op: 'move', ref: c2, target: a2, where: 'before' }]);
    assert.ok(!r3.error, r3.error);
    html = read(file);
    assert.ok(html.indexOf('id="c"') < html.indexOf('id="a"'), 'c now sits before a');
    ok('move');

    // place: free placement in page pixels, same primitives a drag writes
    const r4 = await run([{ op: 'place', ref: c2, x: 40, y: 200 }]);
    assert.ok(!r4.error, r4.error);
    html = read(file);
    assert.match(html, /position:\s*relative/, 'becomes relative');
    assert.match(html, /left:\s*-?\d+px/, 'has a left offset');
    assert.ok(!/data-shmakk-placed/.test(html), 'the placement marker stays out of the file');
    ok('place');

    // align: two boxes share a left edge
    const r5 = await run([{ op: 'align', refs: [a2, b], edge: 'left', to: c2 }]);
    assert.ok(!r5.error, r5.error);
    const boxes = r5.applied[0].boxes.map((x) => x.box.x);
    assert.strictEqual(boxes[0], boxes[1], 'left edges match');
    ok('align', JSON.stringify(boxes));

    // back_to_flow undoes only what the canvas placed
    const r6 = await run([{ op: 'back_to_flow', ref: c2 }]);
    assert.ok(!r6.error, r6.error);
    assert.strictEqual(r6.applied[0].wasPlaced, true, 'knows it placed that element');
    // Back in flow: the body's 24px margin decides x again, not our 40.
    assert.strictEqual(r6.applied[0].box.x, 24, 'back in flow, x comes from the layout again');
    ok('back_to_flow', JSON.stringify(r6.applied[0].box));

    // a batch is all or nothing
    const before = read(file);
    const r7 = await run([
      { op: 'style', ref: title, props: { color: '#00ff00' } },
      { op: 'text', ref: '#does-not-exist', value: 'nope' },
    ]);
    assert.ok(r7.error, 'failed batch reports an error');
    assert.strictEqual(read(file), before, 'failed batch writes nothing');
    ok('atomic batch', r7.error);

    // an external edit invalidates refs instead of guessing
    fs.writeFileSync(file, before.replace('<h1', '<p>inserted</p><h1'));
    const r8 = await run([{ op: 'text', ref: title, value: 'stale' }]);
    assert.ok(r8.error && /read again|no element|stale/i.test(r8.error), `expected a stale ref error, got ${r8.error}`);
    ok('stale ref', r8.error);

    // remove refuses to delete the page itself
    const r9 = await run([{ op: 'remove', ref: 'body' }]);
    assert.ok(r9.error, 'refuses to remove body');
    ok('guarded remove', r9.error);

    console.log(`design-canvas: ${results.length} checks passed`);
  } catch (e) {
    console.error('design-canvas: FAILED');
    console.error(e && e.stack ? e.stack : e);
    process.exitCode = 1;
  } finally {
    await canvas.close().catch(() => {});
    fs.rmSync(dir, { recursive: true, force: true });
  }
})();
