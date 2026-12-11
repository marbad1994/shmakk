import { describe, expect, it, vi } from 'vitest';
import {
  contextMenuAsLeftClick,
  dispatchLeftClick,
  hitTestElement,
  installRightClickAsLeftClick,
} from '@/components/canvas/rightClickAsLeftClick';

// The edit canvas owns the left button, so the preview turns a right click into
// the left press the page expects. These tests run in a node environment, which
// is why the DOM is faked with the few pieces the module actually reads. What
// they pin down is the contract the canvas depends on: a right click produces
// the same five events a left click would, at the same coordinates, aimed at
// whatever is really under the pointer, and the browser menu never appears.

// ---------------------------------------------------------------------------
// Fakes
// ---------------------------------------------------------------------------

class FakeMouseEvent {
  type: string;
  [key: string]: unknown;
  constructor(type: string, init: Record<string, unknown> = {}) {
    this.type = type;
    Object.assign(this, init);
  }
  preventDefault() {}
  stopPropagation() {}
}

interface Emitted {
  type: string;
  init: Record<string, unknown>;
}

function fakeElement(attrs: Record<string, string> = {}) {
  const emitted: Emitted[] = [];
  const element = {
    nodeType: 1,
    ownerDocument: null as unknown,
    getAttribute: (name: string) => (name in attrs ? attrs[name] : null),
    dispatchEvent: (event: { type: string } & Record<string, unknown>) => {
      emitted.push({ type: event.type, init: { ...event } });
      return true;
    },
    emitted,
  };
  return element;
}

/** An element that already knows its window, so the replay can build events. */
function fakeWindowedElement(attrs: Record<string, string> = {}) {
  const element = fakeElement(attrs);
  element.ownerDocument = {
    defaultView: { MouseEvent: FakeMouseEvent, PointerEvent: FakeMouseEvent },
  };
  return element;
}

function fakeDocument(stack: unknown[]) {
  const listeners: Array<{ type: string; fn: (event: unknown) => void; capture: boolean }> = [];
  const removed: Array<{ type: string; fn: (event: unknown) => void }> = [];
  const doc = {
    elementsFromPoint: (_x: number, _y: number) => stack,
    elementFromPoint: (_x: number, _y: number) => stack[0] ?? null,
    addEventListener: (type: string, fn: (event: unknown) => void, capture: boolean) => {
      listeners.push({ type, fn, capture });
    },
    removeEventListener: (type: string, fn: (event: unknown) => void) => {
      removed.push({ type, fn });
    },
    listeners,
    removed,
  };
  return doc;
}

const asDoc = (doc: unknown) => doc as unknown as Document;
const asEl = (element: unknown) => element as unknown as Element;

function contextMenuEvent(clientX: number, clientY: number, extra: Record<string, unknown> = {}) {
  return {
    clientX,
    clientY,
    preventDefault: vi.fn(),
    stopPropagation: vi.fn(),
    ...extra,
  };
}

const deps = {
  MouseEvent: FakeMouseEvent as unknown as typeof MouseEvent,
  PointerEvent: FakeMouseEvent as unknown as typeof PointerEvent,
};

// ---------------------------------------------------------------------------
// hit testing
// ---------------------------------------------------------------------------

describe('hitTestElement', () => {
  it('skips editor chrome and takes the page element underneath', () => {
    const outline = fakeElement({ 'data-shmakk-inspector': '1' });
    const handle = fakeElement({ 'data-shmakk-handle': 'se' });
    const button = fakeElement({ 'data-shmakk-id': 'r3' });
    const doc = fakeDocument([handle, outline, button]);

    expect(hitTestElement(asDoc(doc), 12, 34)).toBe(asEl(button));
  });

  it('falls back to elementFromPoint on a document without a stack', () => {
    const button = fakeElement();
    const doc = fakeDocument([button]);
    delete (doc as Record<string, unknown>).elementsFromPoint;

    expect(hitTestElement(asDoc(doc), 1, 2)).toBe(asEl(button));
  });

  it('reports nothing when the point is outside the document', () => {
    const doc = { elementsFromPoint: () => [], elementFromPoint: () => null };
    expect(hitTestElement(asDoc(doc), -5, -5)).toBeNull();
    expect(hitTestElement(null, 0, 0)).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// the replay itself
// ---------------------------------------------------------------------------

describe('dispatchLeftClick', () => {
  it('sends press, release and click at the pointer, as the left button', () => {
    const target = fakeElement();
    const ok = dispatchLeftClick(asEl(target), { clientX: 210, clientY: 96 }, deps);

    expect(ok).toBe(true);
    expect(target.emitted.map((each) => each.type)).toEqual([
      'pointerdown',
      'mousedown',
      'pointerup',
      'mouseup',
      'click',
    ]);
    for (const { init } of target.emitted) {
      expect(init.button).toBe(0);
      expect(init.clientX).toBe(210);
      expect(init.clientY).toBe(96);
      expect(init.screenX).toBe(210);
      expect(init.detail).toBe(1);
      expect(init.bubbles).toBe(true);
      expect(init.cancelable).toBe(true);
    }
  });

  it('lets a caller describe a later press with detail', () => {
    const target = fakeElement();
    dispatchLeftClick(asEl(target), { clientX: 0, clientY: 0, detail: 2 }, deps);

    expect(target.emitted.every(({ init }) => init.detail === 2)).toBe(true);
  });

  it('refuses to start a second replay from inside the first', () => {
    let nested: boolean | null = null;
    const emitted: string[] = [];
    const target = {
      nodeType: 1,
      ownerDocument: { defaultView: { MouseEvent: FakeMouseEvent, PointerEvent: FakeMouseEvent } },
      getAttribute: () => null,
      dispatchEvent: (event: { type: string }) => {
        emitted.push(event.type);
        // A page handler that re-fires contextmenu must not start another press.
        if (event.type === 'mousedown') {
          nested = dispatchLeftClick(asEl(target), { clientX: 1, clientY: 1 }, deps);
        }
        return true;
      },
    };

    expect(dispatchLeftClick(asEl(target), { clientX: 0, clientY: 0 }, deps)).toBe(true);
    expect(nested).toBe(false);
    expect(emitted).toEqual(['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']);
  });

  it('releases the guard after a handler throws', () => {
    const angry = {
      nodeType: 1,
      ownerDocument: { defaultView: { MouseEvent: FakeMouseEvent, PointerEvent: FakeMouseEvent } },
      getAttribute: () => null,
      dispatchEvent: () => {
        throw new Error('handler blew up');
      },
    };
    expect(dispatchLeftClick(asEl(angry), { clientX: 0, clientY: 0 }, deps)).toBe(false);

    const calm = fakeWindowedElement();
    expect(dispatchLeftClick(asEl(calm), { clientX: 0, clientY: 0 }, deps)).toBe(true);
  });

  it('gives up on a target it cannot dispatch to', () => {
    expect(dispatchLeftClick(asEl({ nodeType: 1 }), { clientX: 0, clientY: 0 }, deps)).toBe(false);
    expect(dispatchLeftClick(null, { clientX: 0, clientY: 0 }, deps)).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// the React handler on the preview container
// ---------------------------------------------------------------------------

describe('contextMenuAsLeftClick', () => {
  it('cancels the menu and clicks the component under the pointer', () => {
    const button = fakeWindowedElement({ 'data-shmakk-id': 'r9' });
    const doc = fakeDocument([fakeElement({ 'data-shmakk-inspector': '1' }), button]);
    const container = { ownerDocument: doc };

    const handler = contextMenuAsLeftClick();
    const event = contextMenuEvent(64, 128, { currentTarget: container });
    handler(event);

    expect(event.preventDefault).toHaveBeenCalledTimes(1);
    expect(event.stopPropagation).toHaveBeenCalledTimes(1);
    expect(button.emitted.map((each) => each.type)).toEqual([
      'pointerdown',
      'mousedown',
      'pointerup',
      'mouseup',
      'click',
    ]);
    // The press lands where the right click did, not at the container origin.
    expect(button.emitted[0].init.clientX).toBe(64);
    expect(button.emitted[0].init.clientY).toBe(128);
    expect(button.emitted[4].init.button).toBe(0);
  });

  it('stays quiet over a region the canvas claims for itself', () => {
    const menuRegion = fakeWindowedElement();
    const doc = fakeDocument([menuRegion]);
    const handler = contextMenuAsLeftClick({ shouldSkip: () => true });

    const event = contextMenuEvent(1, 1, { currentTarget: { ownerDocument: doc } });
    handler(event);

    expect(event.preventDefault).toHaveBeenCalledTimes(1);
    expect(menuRegion.emitted).toEqual([]);
  });

  it('reports the target and the point after the replay', () => {
    const link = fakeWindowedElement();
    const doc = fakeDocument([link]);
    const onReplay = vi.fn();

    contextMenuAsLeftClick({ onReplay })(
      contextMenuEvent(11, 22, { currentTarget: { ownerDocument: doc } }),
    );

    expect(onReplay).toHaveBeenCalledTimes(1);
    expect(onReplay).toHaveBeenCalledWith(asEl(link), { clientX: 11, clientY: 22, detail: 1 });
  });

  it('does nothing when the right click lands on nothing', () => {
    const doc = fakeDocument([]);
    const onReplay = vi.fn();

    expect(() =>
      contextMenuAsLeftClick({ onReplay })(contextMenuEvent(0, 0, { currentTarget: { ownerDocument: doc } })),
    ).not.toThrow();
    expect(onReplay).not.toHaveBeenCalled();
  });

  it('finds the document through the event target when the container has none', () => {
    const button = fakeWindowedElement();
    const doc = fakeDocument([button]);
    const event = contextMenuEvent(5, 6, { target: { ownerDocument: doc } });

    contextMenuAsLeftClick()(event);

    expect(button.emitted).toHaveLength(5);
  });
});

// ---------------------------------------------------------------------------
// the document level install, used inside the preview
// ---------------------------------------------------------------------------

describe('installRightClickAsLeftClick', () => {
  it('listens in the capture phase and can be removed again', () => {
    const doc = fakeDocument([fakeWindowedElement()]);
    const uninstall = installRightClickAsLeftClick(asDoc(doc));

    const listener = doc.listeners.find((each) => each.type === 'contextmenu');
    expect(listener?.capture).toBe(true);
    expect(doc.listeners).toHaveLength(1);

    uninstall();
    expect(doc.removed.map((each) => each.type)).toContain('contextmenu');
  });

  it('kills the native menu even when there is nothing to click', () => {
    const doc = fakeDocument([]);
    installRightClickAsLeftClick(asDoc(doc));
    const listener = doc.listeners[0];

    const event = contextMenuEvent(3, 4);
    listener.fn(event);

    expect(event.preventDefault).toHaveBeenCalledTimes(1);
    expect(event.stopPropagation).toHaveBeenCalledTimes(1);
  });

  it('does not replay when the pointer is over chrome only', () => {
    const guide = fakeWindowedElement({ 'data-shmakk-guide': '1' });
    const doc = fakeDocument([guide]);
    const onReplay = vi.fn();
    installRightClickAsLeftClick(asDoc(doc), { onReplay });

    doc.listeners[0].fn(contextMenuEvent(7, 8));

    expect(guide.emitted).toEqual([]);
    expect(onReplay).not.toHaveBeenCalled();
  });

  it('replays on the page element and reports it', () => {
    const card = fakeWindowedElement();
    const doc = fakeDocument([card]);
    const onReplay = vi.fn();
    installRightClickAsLeftClick(asDoc(doc), { onReplay });

    doc.listeners[0].fn(contextMenuEvent(40, 50));

    expect(card.emitted.map((each) => each.type)).toEqual([
      'pointerdown',
      'mousedown',
      'pointerup',
      'mouseup',
      'click',
    ]);
    expect(onReplay).toHaveBeenCalledWith(asEl(card), { clientX: 40, clientY: 50, detail: 1 });
  });
});
