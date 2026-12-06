// Element inspector for design-mode previews.
//
// The preview iframe is served from an opaque (sandboxed) origin so generated
// pages cannot touch the app. To let the editor "point at" a live element we
// inject this tiny script into the HTML we serve (only when ?inspect=1 is in
// the artifact URL). It talks to the parent window over postMessage using a
// tiny protocol, and can apply text/style edits or delete an element in the
// live DOM. It never touches the app's cookies, storage or API.
//
// Note: nothing is injected as a visible element. An earlier version injected
// a <style> tag carrying the same data attribute as the outline, and its own
// rule (display:block!important) made the stylesheet's source render as text in
// the preview. Keep all injected nodes invisible.

const INSPECTOR_JS = `(function () {
  var KEY = 'shmakk-inspector';
  var ACTIVE = false;
  var SELECTED = null;
  var outline = null;
  var _uid = 0;
  var LAYOUT = 'off';   // 'off' | 'snap' | 'free'
  var DRAG = null;
  var RESIZE = null;
  var guide = null;
  var handles = null;
  var GRID = 8;

  // Computed properties we surface (and let the user override inline) even when
  // the element has no inline style of its own.
  var COMPUTED_PROPS = ['color', 'background-color', 'font-family', 'font-size', 'font-weight', 'text-align', 'border-radius', 'opacity'];

  function post(msg) {
    try { window.parent.postMessage(Object.assign({ source: KEY }, msg), '*'); } catch (e) {}
  }

  function addOutline() {
    if (outline) return;
    outline = document.createElement('div');
    outline.setAttribute('data-shmakk-inspector', '1');
    outline.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;display:none;pointer-events:none;z-index:2147483646;border:1.5px solid #8b5cf6;background:rgba(139,92,246,0.08);box-sizing:border-box;transition:left 60ms ease,top 60ms ease,width 60ms ease,height 60ms ease;';
    if (document.body) document.body.appendChild(outline);
    addHandles();
  }

  // Resize handles live on the outline's corners and edges. They carry
  // data-shmakk-inspector so the hover/click/own() guards skip them, and their
  // own pointerdown path (see onDown) starts a resize instead of a move.
  var HANDLES = [
    ['nw', 'left:0;top:0;', 'nwse-resize'],
    ['n', 'left:50%;top:0;', 'ns-resize'],
    ['ne', 'left:100%;top:0;', 'nesw-resize'],
    ['e', 'left:100%;top:50%;', 'ew-resize'],
    ['se', 'left:100%;top:100%;', 'nwse-resize'],
    ['s', 'left:50%;top:100%;', 'ns-resize'],
    ['sw', 'left:0;top:100%;', 'nesw-resize'],
    ['w', 'left:0;top:50%;', 'ew-resize'],
  ];

  function addHandles() {
    if (handles) return;
    handles = {};
    if (!outline) return;
    for (var i = 0; i < HANDLES.length; i++) {
      var d = HANDLES[i];
      var h = document.createElement('div');
      h.setAttribute('data-shmakk-inspector', '1');
      h.setAttribute('data-shmakk-handle', d[0]);
      h.style.cssText = 'position:absolute;' + d[1] + 'width:10px;height:10px;transform:translate(-50%,-50%);background:#fff;border:1.5px solid #8b5cf6;border-radius:3px;box-sizing:border-box;cursor:' + d[2] + ';z-index:1;pointer-events:auto;';
      outline.appendChild(h);
      handles[d[0]] = h;
    }
  }

  function isHandle(el) {
    return !!(el && el.getAttribute && el.getAttribute('data-shmakk-handle'));
  }

  function placeOutline(el) {
    if (!el) return;
    addOutline();
    var r = el.getBoundingClientRect();
    outline.style.left = r.left + 'px';
    outline.style.top = r.top + 'px';
    outline.style.width = r.width + 'px';
    outline.style.height = r.height + 'px';
    outline.style.display = 'block';
  }

  function hideOutline() { if (outline) outline.style.display = 'none'; }

  // A ref is data-shmakk-id: the same r7 the agent's canvas ops use. It is
  // minted once per element, seeded from what the file already carries, so the
  // panel, the agent and a later session all address a node the same way.
  function uid(el) {
    var have = el.getAttribute && el.getAttribute('data-shmakk-id');
    if (have && /^r\\d+$/.test(have)) return have;
    if (!_uid) {
      var all = document.querySelectorAll('[data-shmakk-id]');
      for (var i = 0; i < all.length; i++) {
        var m = /^r(\\d+)$/.exec(all[i].getAttribute('data-shmakk-id') || '');
        if (m && +m[1] > _uid) _uid = +m[1];
      }
    }
    var ref = 'r' + (++_uid);
    el.setAttribute('data-shmakk-id', ref);
    return ref;
  }

  function byId(id) {
    if (!id) return null;
    var el = document.querySelector('[data-shmakk-id="' + String(id).replace(/"/g, '') + '"]');
    if (el) return el;
    // older uids (el3) can still arrive from a parent that has not reloaded
    var all = document.querySelectorAll('*');
    for (var i = 0; i < all.length; i++) if (all[i].__shmakkId === id) return all[i];
    return null;
  }

  function esc(s) {
    try { return CSS.escape(String(s)); } catch (e) {
      return String(s).replace(/[^a-zA-Z0-9_-]/g, function (c) { return '\\\\' + c; });
    }
  }

  function selector(el) {
    if (el.id) return '#' + esc(el.id);
    var parts = [];
    var node = el;
    while (node && node.nodeType === 1 && node.tagName.toLowerCase() !== 'html') {
      var part = node.tagName.toLowerCase();
      if (node.classList && node.classList.length) {
        part += '.' + Array.prototype.map.call(node.classList, function (c) { return esc(c); }).join('.');
      }
      parts.unshift(part);
      node = node.parentElement;
    }
    return parts.join(' > ');
  }

  function inlineStyles(el) {
    var out = {};
    var st = el.style;
    for (var i = 0; i < st.length; i++) {
      var name = st.item(i);
      if (!name) continue;
      out[name] = st.getPropertyValue(name);
    }
    return out;
  }

  function computedStyles(el, inline) {
    var out = {};
    try {
      var cs = getComputedStyle(el);
      for (var i = 0; i < COMPUTED_PROPS.length; i++) {
        var p = COMPUTED_PROPS[i];
        if (p in inline) continue;
        var v = cs.getPropertyValue(p);
        if (v && v.trim()) out[p] = v.trim();
      }
    } catch (e) {}
    return out;
  }

  function describe(el) {
    var hasChildren = el.children.length > 0;
    var styles = inlineStyles(el);
    return {
      tag: el.tagName.toLowerCase(),
      selector: selector(el),
      text: hasChildren ? '' : (el.textContent || '').trim(),
      hasChildren: hasChildren,
      styles: styles,
      computed: computedStyles(el, styles),
    };
  }

  function select(el) {
    SELECTED = el;
    if (el) {
      placeOutline(el);
      post({ type: 'selected', id: uid(el), detail: describe(el) });
    } else {
      hideOutline();
      post({ type: 'cleared' });
    }
  }

  // Layers are the DOM, nothing invented: tag, a text sample on leaves, and
  // children. Capped so a deep page cannot flood the parent with a message.
  var TREE_MAX = 600;
  var treeCount = 0;
  function node(el, depth) {
    var kids = [];
    if (depth < 24 && treeCount < TREE_MAX) {
      for (var i = 0; i < el.children.length; i++) {
        var c = el.children[i];
        if (c.hasAttribute('data-shmakk-inspector') || c.hasAttribute('data-shmakk-guide')) continue;
        if (treeCount >= TREE_MAX) break;
        treeCount++;
        kids.push(node(c, depth + 1));
      }
    }
    var text = kids.length ? '' : (el.textContent || '').replace(/\\s+/g, ' ').trim().slice(0, 44);
    return { ref: uid(el), tag: el.tagName.toLowerCase(), text: text, children: kids };
  }
  function tree() {
    treeCount = 0;
    return node(document.body || document.documentElement, 0);
  }

  function serialize() {
    var clone = document.documentElement.cloneNode(true);
    var remove = clone.querySelectorAll('[data-shmakk-inspector],[data-shmakk-guide]');
    for (var i = 0; i < remove.length; i++) {
      if (remove[i].parentNode) remove[i].parentNode.removeChild(remove[i]);
    }
    var dragging = clone.querySelectorAll('[data-shmakk-dragging]');
    for (var j = 0; j < dragging.length; j++) dragging[j].removeAttribute('data-shmakk-dragging');
    var dt = document.doctype ? '<!DOCTYPE ' + document.doctype.name + '>' : '<!DOCTYPE html>';
    return dt + clone.outerHTML;
  }

  // The selected element alone, clean enough to save as a reusable component:
  // no ref (a ref would collide when the component is dropped in again), no
  // component id (it gets re-stamped on insert) and no editor chrome.
  function serializeOne() {
    if (!SELECTED || SELECTED === document.body || SELECTED === document.documentElement) return '';
    var clone = SELECTED.cloneNode(true);
    var strip = clone.querySelectorAll('[data-shmakk-id],[data-component],[data-shmakk-inspector],[data-shmakk-guide],[data-shmakk-dragging]');
    for (var i = 0; i < strip.length; i++) {
      strip[i].removeAttribute('data-shmakk-id');
      strip[i].removeAttribute('data-component');
      strip[i].removeAttribute('data-shmakk-inspector');
      strip[i].removeAttribute('data-shmakk-guide');
      strip[i].removeAttribute('data-shmakk-dragging');
    }
    clone.removeAttribute('data-shmakk-id');
    clone.removeAttribute('data-component');
    return clone.outerHTML;
  }

  // Keyboard nudges arrive in bursts; one save after the burst is enough.
  var pushTimer = null;
  function pushSoon() {
    if (!SELECTED) return;
    var el = SELECTED;
    if (pushTimer) clearTimeout(pushTimer);
    pushTimer = setTimeout(function () {
      pushTimer = null;
      post({ type: 'updated', ok: true, id: uid(el), html: serialize(), moved: 'nudge' });
    }, 260);
  }

  function onOver(e) {
    if (!ACTIVE || PASSING) return;
    var el = e.target;
    if (!el || el === outline || (el.getAttribute && el.getAttribute('data-shmakk-inspector'))) return;
    placeOutline(el);
  }

  function onClick(e) {
    if (!ACTIVE || PASSING) return;
    e.preventDefault();
    e.stopPropagation();
    var el = e.target;
    if (!el || el === outline || (el.getAttribute && el.getAttribute('data-shmakk-inspector'))) return;
    select(el);
  }

  // Fields inside the page keep their own undo. The canvas chords are only
  // taken when the key started on the page itself.
  function typing(el) {
    if (!el || el.nodeType !== 1) return false;
    var tag = el.tagName ? el.tagName.toUpperCase() : '';
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
    return !!el.isContentEditable;
  }

  // Taking an element away is the same road the element editor's bin takes:
  // the node leaves the page, nothing stays selected, and the saved markup goes
  // back so the app can push an undo step.
  function removeSelected() {
    if (!SELECTED) return false;
    if (SELECTED === document.body || SELECTED === document.documentElement) return false;
    var gone = SELECTED;
    if (gone.parentNode) gone.parentNode.removeChild(gone);
    select(null);
    post({ type: 'removed', ok: true, html: serialize() });
    return true;
  }

  function onKey(e) {
    if (!ACTIVE) return;
    if (e.key === 'Escape') { select(null); return; }
    // Undo and redo belong to the app's history stack, which cannot reach into
    // this frame, so the chord is forwarded instead of handled here. The parent
    // writes the snapshot back to the file and reloads us.
    var mod = e.metaKey || e.ctrlKey;
    var key = e.key ? e.key.toLowerCase() : '';
    var named = key === 'z' || key === 'y' ? key : e.code === 'KeyZ' ? 'z' : e.code === 'KeyY' ? 'y' : '';
    if (mod && !e.altKey && (named === 'z' || named === 'y') && !typing(e.target)) {
      e.preventDefault();
      post({ type: named === 'y' || e.shiftKey ? 'redo' : 'undo' });
      return;
    }
    // Backspace and Delete take the selected element off the page. Fields keep
    // their own keys, so typing in the page never deletes a component.
    if ((e.key === 'Backspace' || e.key === 'Delete') && !mod && !e.altKey && !typing(e.target)) {
      if (removeSelected()) { e.preventDefault(); return; }
    }
    if (LAYOUT !== 'free' || !SELECTED) return;
    var map = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    var step = map[e.key];
    if (!step) return;
    e.preventDefault();
    var delta = e.shiftKey ? 10 : 1;
    if (getComputedStyle(SELECTED).position === 'static') SELECTED.style.position = 'relative';
    SELECTED.style.left = (num(SELECTED.style.left) + step[0] * delta) + 'px';
    SELECTED.style.top = (num(SELECTED.style.top) + step[1] * delta) + 'px';
    placeOutline(SELECTED);
    pushSoon();
  }

  // ── right button ────────────────────────────────────────────────────────
  // The left button selects and drags, so the page's own controls are out of
  // reach while editing. The right button is spare, and does one of two things
  // with the press a left click would send, at the same point:
  //
  //   * on a control (a button, a summary, a label, a field, a link, anything
  //     with a click handler) the press is handed to the page, so the component
  //     opens or the button runs, the way a preview should behave;
  //   * anywhere else it is a plain left click, which is how the canvas selects
  //     a component.
  //
  // The browser menu never opens, and a link cannot navigate the frame away
  // mid edit. src/components/canvas/rightClickAsLeftClick.ts does the same for
  // same-origin canvases; the rules are kept identical.

  var REPLAYING = false;
  // Set while a press belongs to the page: the inspector's own handlers step
  // aside instead of swallowing the event.
  var PASSING = false;

  function chrome(el) {
    if (!el || !el.getAttribute || el.nodeType !== 1) return true;
    return !!(el.getAttribute('data-shmakk-inspector') || el.getAttribute('data-shmakk-guide') || el.getAttribute('data-shmakk-handle'));
  }

  function at(x, y) {
    var stack = document.elementsFromPoint ? document.elementsFromPoint(x, y) : [];
    for (var st = 0; st < stack.length; st++) {
      if (!chrome(stack[st])) return stack[st];
    }
    var single = document.elementFromPoint ? document.elementFromPoint(x, y) : null;
    return chrome(single) ? null : single;
  }

  var ROLES = { button: 1, tab: 1, link: 1, checkbox: 1, radio: 1, menuitem: 1, switch: 1 };
  var CONTROLS = { BUTTON: 1, SUMMARY: 1, LABEL: 1, SELECT: 1, OPTION: 1, INPUT: 1, TEXTAREA: 1, DETAILS: 1 };

  // The nearest thing that reacts to a press, so a right click on a span inside
  // a button presses the button, exactly as a left click would.
  function control(el) {
    for (var node = el; node && node.nodeType === 1; node = node.parentElement) {
      var tag = node.tagName ? node.tagName.toUpperCase() : '';
      if (CONTROLS[tag]) return tag === 'DETAILS' ? null : node;
      if (tag === 'A' && node.hasAttribute('href')) return node;
      var role = node.getAttribute && node.getAttribute('role');
      if (role && ROLES[role]) return node;
      if (node.onclick || (node.getAttribute && node.getAttribute('onclick'))) return node;
      if (node === document.body || node === document.documentElement) return null;
    }
    return null;
  }

  // Keeps a link or a form from unloading the frame in the middle of an edit,
  // while still letting the page's own click handlers run.
  function holdNavigation(e) {
    var t = e.target;
    if (!t || !t.closest) return;
    if (t.closest('a[href]') || t.closest('form')) e.preventDefault();
  }

  function replay(el, x, y, pass) {
    var win = document.defaultView || window;
    var Mouse = win.MouseEvent;
    if (!Mouse || !el || !el.dispatchEvent) return;
    var Pointer = win.PointerEvent || null;
    var base = { bubbles: true, cancelable: true, composed: true, view: win, clientX: x, clientY: y, screenX: x, screenY: y, button: 0, detail: 1 };
    var down = { buttons: 1 };
    var up = { buttons: 0 };
    var pointer = { pointerId: 1, pointerType: 'mouse', isPrimary: true, width: 1, height: 1 };
    REPLAYING = true;
    if (pass) {
      PASSING = true;
      document.addEventListener('click', holdNavigation, true);
    }
    try {
      if (Pointer) el.dispatchEvent(new Pointer('pointerdown', Object.assign({}, base, down, pointer)));
      el.dispatchEvent(new Mouse('mousedown', Object.assign({}, base, down)));
      if (Pointer) el.dispatchEvent(new Pointer('pointerup', Object.assign({}, base, up, pointer)));
      el.dispatchEvent(new Mouse('mouseup', Object.assign({}, base, up)));
      el.dispatchEvent(new Mouse('click', Object.assign({}, base, up)));
    } finally {
      if (pass) {
        PASSING = false;
        document.removeEventListener('click', holdNavigation, true);
      }
      REPLAYING = false;
    }
  }

  function onContextMenu(e) {
    if (!ACTIVE || REPLAYING) return;
    e.preventDefault();
    e.stopPropagation();
    var el = at(e.clientX, e.clientY);
    if (!el && e.target && e.target.nodeType === 1) el = e.target;
    if (!el || chrome(el)) return;
    var hit = control(el);
    replay(hit || el, e.clientX, e.clientY, !!hit);
  }

  // ── moving things around ────────────────────────────────────────────────
  // Two modes, both of which end up as inline style or DOM order, so the saved
  // file is exactly what the canvas shows:
  //   snap: the element stays in the flow and is reordered among its siblings.
  //   free: it keeps its space and is nudged with relative left/top, so nothing
  //         else on the page jumps while it moves.

  function own(el) { return !el || (el.getAttribute && (el.getAttribute('data-shmakk-inspector') || el.getAttribute('data-shmakk-guide') || el.getAttribute('data-shmakk-dragging'))); }
  function num(v) { var n = parseFloat(v); return isFinite(n) ? n : 0; }

  function mkGuide() {
    if (guide) return guide;
    guide = document.createElement('div');
    guide.setAttribute('data-shmakk-guide', '1');
    guide.style.cssText = 'position:fixed;display:none;pointer-events:none;z-index:2147483645;background:#8b5cf6;border-radius:2px;height:3px';
    (document.body || document.documentElement).appendChild(guide);
    return guide;
  }
  function hideGuide() { if (guide) guide.style.display = 'none'; }

  function onDown(e) {
    if (!ACTIVE || e.button !== 0) return;
    var el = e.target;
    if (isHandle(el)) { startResize(el, e); return; }
    if (LAYOUT === 'off') return;
    if (own(el) || el === document.body || el === document.documentElement) return;
    DRAG = {
      el: el,
      parent: el.parentElement,
      startLeft: num(el.style.left),
      startTop: num(el.style.top),
      staticPos: getComputedStyle(el).position === 'static',
      sx: e.clientX,
      sy: e.clientY,
      moved: false,
      target: null,
    };
    e.preventDefault();
    e.stopPropagation();
  }

  // ── resizing the selection ──────────────────────────────────────────────
  // Dragging a handle rewrites inline width/height (and, for left/top handles,
  // relative left/top) so the opposite edge stays put. The element keeps its
  // place in the flow: only east/south handles touch size, west/north handles
  // switch a static element to position:relative to anchor the far edge.

  function boxMetrics(el) {
    var cs = getComputedStyle(el);
    var rect = el.getBoundingClientRect();
    return {
      rect: rect,
      pos: cs.position,
      left: num(el.style.left),
      top: num(el.style.top),
      borderBox: cs.boxSizing === 'border-box',
      bw: num(cs.borderLeftWidth) + num(cs.borderRightWidth),
      bh: num(cs.borderTopWidth) + num(cs.borderBottomWidth),
      pw: num(cs.paddingLeft) + num(cs.paddingRight),
      ph: num(cs.paddingTop) + num(cs.paddingBottom),
    };
  }

  function startResize(handleEl, e) {
    var el = SELECTED;
    if (!el) return;
    var dir = handleEl.getAttribute('data-shmakk-handle');
    var m = boxMetrics(el);
    // West/north handles move the near edge, which needs a positioned element
    // so the far edge can stay anchored via left/top.
    if ((dir.indexOf('w') !== -1 || dir.indexOf('n') !== -1) && m.pos === 'static') {
      el.style.position = 'relative';
      el.style.left = '0px';
      el.style.top = '0px';
      m.pos = 'relative';
    }
    if (outline) outline.style.transition = 'none';
    RESIZE = { el: el, dir: dir, m: m, sx: e.clientX, sy: e.clientY, startW: m.rect.width, startH: m.rect.height };
    e.preventDefault();
    e.stopPropagation();
  }

  function setSize(el, m, w, h) {
    // w/h are the wanted outer (border-box) sizes in px.
    var cw = m.borderBox ? w : w - m.bw - m.pw;
    var ch = m.borderBox ? h : h - m.bh - m.ph;
    el.style.width = (cw < 0 ? 0 : Math.round(cw)) + 'px';
    el.style.height = (ch < 0 ? 0 : Math.round(ch)) + 'px';
  }

  function onResizeMove(e) {
    if (!RESIZE) return;
    var r = RESIZE;
    var dir = r.dir;
    var dx = e.clientX - r.sx;
    var dy = e.clientY - r.sy;
    var min = 4;
    var w = r.startW, h = r.startH, left = r.m.left, top = r.m.top;
    if (dir.indexOf('e') !== -1) w = Math.max(min, r.startW + dx);
    if (dir.indexOf('w') !== -1) {
      dx = Math.min(dx, r.startW - min);
      w = r.startW - dx;
      left = r.m.left + dx;
    }
    if (dir.indexOf('s') !== -1) h = Math.max(min, r.startH + dy);
    if (dir.indexOf('n') !== -1) {
      dy = Math.min(dy, r.startH - min);
      h = r.startH - dy;
      top = r.m.top + dy;
    }
    setSize(r.el, r.m, w, h);
    if (dir.indexOf('w') !== -1) r.el.style.left = Math.round(left) + 'px';
    if (dir.indexOf('n') !== -1) r.el.style.top = Math.round(top) + 'px';
    placeOutline(r.el);
    e.preventDefault();
  }

  function onResizeUp() {
    if (!RESIZE) return;
    var r = RESIZE;
    RESIZE = null;
    if (outline) outline.style.transition = '';
    post({ type: 'updated', ok: true, id: uid(r.el), html: serialize(), moved: 'resize' });
  }

  function snapTarget(x, y) {
    if (!DRAG || !DRAG.parent) return null;
    var kids = Array.prototype.filter.call(DRAG.parent.children, function (c) {
      return c !== DRAG.el && !own(c) && c.tagName.toLowerCase() !== 'script';
    });
    if (!kids.length) return null;
    var best = null, bestDist = Infinity, before = true;
    for (var pass = 0; pass < 2 && !best; pass++) {
      for (var i = 0; i < kids.length; i++) {
        var r = kids[i].getBoundingClientRect();
        if (pass === 0 && (x < r.left || x > r.right || y < r.top - 40 || y > r.bottom + 40)) continue;
        var mid = r.top + r.height / 2;
        var d = Math.abs(y - mid);
        if (d < bestDist) { bestDist = d; best = kids[i]; before = y < mid; }
      }
    }
    return best ? { ref: best, before: before } : null;
  }

  function showSnap(x, y) {
    var hit = snapTarget(x, y);
    DRAG.target = hit;
    var g = mkGuide();
    if (!hit) { g.style.display = 'none'; return; }
    var r = hit.ref.getBoundingClientRect();
    g.style.display = 'block';
    g.style.left = r.left + 'px';
    g.style.width = r.width + 'px';
    g.style.top = Math.round(hit.before ? r.top - 2 : r.bottom) + 'px';
  }

  function onMove(e) {
    if (!ACTIVE) return;
    if (RESIZE) { onResizeMove(e); return; }
    if (!DRAG) return;
    var dx = e.clientX - DRAG.sx;
    var dy = e.clientY - DRAG.sy;
    if (!DRAG.moved && Math.abs(dx) + Math.abs(dy) < 4) return;
    if (!DRAG.moved) {
      DRAG.moved = true;
      DRAG.el.setAttribute('data-shmakk-dragging', '1');
      post({ type: 'dragging', on: true, id: uid(DRAG.el), mode: LAYOUT });
    }
    e.preventDefault();
    if (LAYOUT === 'free') {
      if (DRAG.staticPos) { DRAG.el.style.position = 'relative'; DRAG.staticPos = false; }
      DRAG.el.style.left = Math.round(DRAG.startLeft + dx) + 'px';
      DRAG.el.style.top = Math.round(DRAG.startTop + dy) + 'px';
      placeOutline(DRAG.el);
    } else {
      showSnap(e.clientX, e.clientY);
    }
  }

  function onUp() {
    if (RESIZE) { onResizeUp(); return; }
    if (!DRAG) return;
    var d = DRAG;
    DRAG = null;
    hideGuide();
    if (!d.moved) return;
    d.el.removeAttribute('data-shmakk-dragging');
    post({ type: 'dragging', on: false, mode: LAYOUT });
    if (LAYOUT === 'free') {
      // Free placement lands on whole pixels, no snapping: the person decides.
      d.el.style.left = Math.round(num(d.el.style.left)) + 'px';
      d.el.style.top = Math.round(num(d.el.style.top)) + 'px';
      placeOutline(d.el);
      post({ type: 'updated', ok: true, id: uid(d.el), html: serialize(), moved: 'free' });
      return;
    }
    if (d.target && d.target.ref && d.parent) {
      try {
        d.parent.insertBefore(d.el, d.target.before ? d.target.ref : d.target.ref.nextSibling);
        placeOutline(d.el);
        post({ type: 'updated', ok: true, id: uid(d.el), html: serialize(), moved: 'snap' });
      } catch (err) {
        post({ type: 'updated', ok: false, error: 'move failed' });
      }
    }
  }

  function enable() {
    if (ACTIVE) return;
    ACTIVE = true;
    addOutline();
    mkGuide();
    document.addEventListener('mouseover', onOver, true);
    document.addEventListener('click', onClick, true);
    document.addEventListener('contextmenu', onContextMenu, true);
    document.addEventListener('keydown', onKey, true);
    document.addEventListener('pointerdown', onDown, true);
    window.addEventListener('pointermove', onMove, true);
    window.addEventListener('pointerup', onUp, true);
    post({ type: 'mode', enabled: true, layout: LAYOUT });
  }

  function disable() {
    ACTIVE = false;
    LAYOUT = 'off';
    DRAG = null;
    RESIZE = null;
    hideOutline();
    hideGuide();
    document.removeEventListener('mouseover', onOver, true);
    document.removeEventListener('click', onClick, true);
    document.removeEventListener('contextmenu', onContextMenu, true);
    document.removeEventListener('keydown', onKey, true);
    document.removeEventListener('pointerdown', onDown, true);
    window.removeEventListener('pointermove', onMove, true);
    window.removeEventListener('pointerup', onUp, true);
    post({ type: 'mode', enabled: false });
  }

  function applyStyles(el, styles) {
    var keys = Object.keys(styles);
    for (var i = 0; i < keys.length; i++) {
      var prop = keys[i];
      var val = styles[prop];
      if (val === null || val === undefined) el.style.removeProperty(prop);
      else el.style.setProperty(prop, String(val));
    }
  }

  window.addEventListener('message', function (e) {
    var msg = e.data;
    if (!msg || msg.source !== KEY) return;
    if (msg.type === 'enable') { enable(); return; }
    if (msg.type === 'disable') { disable(); return; }
    if (msg.type === 'layout') {
      LAYOUT = msg.mode === 'snap' || msg.mode === 'free' ? msg.mode : 'off';
      if (LAYOUT !== 'off') enable();
      hideGuide();
      post({ type: 'layout', mode: LAYOUT });
      return;
    }
    if (msg.type === 'clear') { select(null); return; }
    if (msg.type === 'update') {
      var el = byId(msg.id);
      if (!el) { post({ type: 'updated', ok: false, error: 'element gone' }); return; }
      if (typeof msg.text === 'string') el.textContent = msg.text;
      if (msg.styles && typeof msg.styles === 'object') applyStyles(el, msg.styles);
      select(el);
      post({ type: 'updated', ok: true, id: uid(el), html: serialize() });
      return;
    }
    if (msg.type === 'insert') {
      // A saved component dropped in from the library: it lands inside the
      // selected container, after an inline selection, or at the end of the
      // page when nothing is selected. Scripts never survive the trip.
      var markup = typeof msg.markup === 'string' ? msg.markup : '';
      if (!markup.trim()) { post({ type: 'inserted', ok: false, error: 'nothing to insert' }); return; }
      var tpl = document.createElement('template');
      tpl.innerHTML = markup;
      var scripts = tpl.content.querySelectorAll('script');
      for (var si = 0; si < scripts.length; si++) if (scripts[si].parentNode) scripts[si].parentNode.removeChild(scripts[si]);
      if (!tpl.content.firstElementChild) { post({ type: 'inserted', ok: false, error: 'nothing to insert' }); return; }
      // Stamp the component id on the root so bulk replacement can find every
      // instance of this component later, whatever file it lands in.
      if (msg.componentId) tpl.content.firstElementChild.setAttribute('data-component', String(msg.componentId));
      var host = SELECTED && SELECTED !== document.documentElement && SELECTED !== document.body ? SELECTED : null;
      var inside = false;
      if (host) {
        var display = '';
        try { display = getComputedStyle(host).display || ''; } catch (e) {}
        inside = display.indexOf('inline') !== 0;
      }
      var parent = inside ? host : host ? host.parentNode : (document.body || document.documentElement);
      if (!parent) { post({ type: 'inserted', ok: false, error: 'nothing to insert into' }); return; }
      var count = parent.childNodes.length;
      if (inside) parent.appendChild(tpl.content);
      else if (host) parent.insertBefore(tpl.content, host.nextSibling);
      else parent.appendChild(tpl.content);
      var first = null;
      for (var ci = count; ci < parent.childNodes.length; ci++) {
        if (parent.childNodes[ci].nodeType === 1) { first = parent.childNodes[ci]; break; }
      }
      if (!ACTIVE) enable();
      if (first) {
        select(first);
        if (first.scrollIntoView) first.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      }
      post({ type: 'inserted', ok: true, ref: first ? uid(first) : null, html: serialize() });
      return;
    }
    if (msg.type === 'save-selection') {
      // The selected element alone, clean enough to save as a reusable
      // component. The parent posts it to /api/components.
      var clean = serializeOne();
      if (!clean) { post({ type: 'save-selection-result', ok: false, error: 'nothing selected to save' }); return; }
      post({ type: 'save-selection-result', ok: true, ref: uid(SELECTED), markup: clean });
      return;
    }
    if (msg.type === 'tree') { post({ type: 'tree', nodes: tree() }); return; }
    if (msg.type === 'snapshot') {
      // The whole document as it stands, chrome stripped: the starting point
      // of the app's undo stack for this canvas.
      post({ type: 'html', html: serialize() });
      return;
    }
    if (msg.type === 'select') {
      var wanted = byId(msg.ref);
      if (!wanted) { post({ type: 'cleared' }); return; }
      if (wanted.scrollIntoView) wanted.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      select(wanted);
      return;
    }
    if (msg.type === 'move') {
      var from = byId(msg.ref);
      var to = byId(msg.target);
      if (!from || !to) { post({ type: 'moved', ok: false, error: 'element gone' }); return; }
      if (from === document.body || from === document.documentElement) { post({ type: 'moved', ok: false, error: 'cannot move the page root' }); return; }
      if (from === to || from.contains(to)) { post({ type: 'moved', ok: false, error: 'cannot move an element into itself' }); return; }
      var where = msg.where === 'before' || msg.where === 'after' ? msg.where : 'last';
      if (where === 'last') to.appendChild(from);
      else to.insertAdjacentElement(where === 'before' ? 'beforebegin' : 'afterend', from);
      select(from);
      post({ type: 'moved', ok: true, ref: uid(from), html: serialize() });
      return;
    }
    if (msg.type === 'remove') {
      var el2 = byId(msg.id);
      if (!el2) { post({ type: 'removed', ok: false, error: 'element gone' }); return; }
      if (el2.parentNode) el2.parentNode.removeChild(el2);
      select(null);
      post({ type: 'removed', ok: true, html: serialize() });
      return;
    }
  });

  post({ type: 'ready' });
})();`;

function injectInspector(html) {
  // Injected node is a plain <script> (never rendered) with no companion <style>.
  const script = '<script data-shmakk-inspector>' + INSPECTOR_JS + '</' + 'script>';
  if (/<\/body>/i.test(html)) return html.replace(/<\/body>/i, script + '</body>');
  if (/<\/html>/i.test(html)) return html.replace(/<\/html>/i, script + '</html>');
  return html + script;
}

module.exports = { injectInspector };
