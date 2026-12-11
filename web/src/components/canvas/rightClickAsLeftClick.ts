/**
 * Right mouse button as a left click.
 *
 * The edit canvas owns the left button: it selects on click and drags or
 * resizes on press. That leaves the page's own controls unreachable while
 * editing, which is the wrong way round for a preview you want to poke at. The
 * right button is spare, so it replays the same hit-tested press a left click
 * would send: pointerdown, mousedown, pointerup, mouseup and click, all with
 * button 0 at the pointer's own coordinates. Whatever the canvas does with a
 * left click, it does with the right one, and the browser menu never opens.
 *
 * This module works on the host document. The preview iframe is sandboxed
 * without `allow-same-origin`, so its document is out of reach from here and
 * the same replay lives in `src/webui/inspector.js`, which runs inside the
 * frame. Both apply the rules below, so keep them in step.
 */

/** Attributes the canvas draws its own selection chrome with. */
export const CHROME_ATTRIBUTES = [
  'data-shmakk-inspector',
  'data-shmakk-guide',
  'data-shmakk-handle',
] as const;

/** Where a press landed, in viewport pixels. */
export interface ClickPoint {
  clientX: number;
  clientY: number;
  /** Click count. A context menu is always a first press. */
  detail?: number;
}

/** Constructors to build the synthetic events with. Defaults to the target's window. */
export interface ClickReplayDeps {
  MouseEvent?: typeof MouseEvent;
  PointerEvent?: typeof PointerEvent;
}

/** The parts of a contextmenu event this module reads, so React's fits too. */
export interface ContextMenuLike {
  clientX: number;
  clientY: number;
  preventDefault(): void;
  stopPropagation(): void;
  currentTarget?: unknown;
  target?: unknown;
}

/**
 * True for a node the canvas drew itself: the selection outline, the snap
 * guide, a resize handle. Presses on chrome belong to the element underneath.
 */
export function isEditorChrome(element: Element | null | undefined): boolean {
  if (!element || typeof element.getAttribute !== 'function') return false;
  for (const name of CHROME_ATTRIBUTES) {
    if (element.getAttribute(name) !== null) return true;
  }
  return false;
}

/**
 * The element a press at these coordinates would really hit: the topmost thing
 * under the pointer that is not editor chrome. Falls back to nothing when the
 * point is outside the document.
 */
export function hitTestElement(doc: Document | null, clientX: number, clientY: number): Element | null {
  if (!doc) return null;

  // elementsFromPoint is what the browser itself uses to route a press, and it
  // hands back the whole stack, so chrome can be skipped without losing the
  // element it was drawn over.
  const stack = typeof doc.elementsFromPoint === 'function' ? doc.elementsFromPoint(clientX, clientY) : [];
  for (const element of stack) {
    if (!isEditorChrome(element)) return element;
  }

  const single = typeof doc.elementFromPoint === 'function' ? doc.elementFromPoint(clientX, clientY) : null;
  return single && !isEditorChrome(single) ? single : null;
}

// One replay at a time. A page handler that re-fires contextmenu (some menus
// do) must not start a second press in the middle of the first.
let replaying = false;

/**
 * Send a left press to `target`. Returns false when the press could not be
 * built, e.g. a target from a document without a window.
 */
export function dispatchLeftClick(
  target: Element | null,
  at: ClickPoint,
  deps: ClickReplayDeps = {},
): boolean {
  if (!target || replaying) return false;
  if (typeof target.dispatchEvent !== 'function') return false;

  const view = target.ownerDocument?.defaultView ?? null;
  const Mouse = deps.MouseEvent ?? view?.MouseEvent;
  if (!Mouse) return false;
  const Pointer = deps.PointerEvent ?? view?.PointerEvent ?? null;

  const base = {
    bubbles: true,
    cancelable: true,
    composed: true,
    view,
    clientX: at.clientX,
    clientY: at.clientY,
    screenX: at.clientX,
    screenY: at.clientY,
    button: 0,
    detail: at.detail ?? 1,
  };
  const pressed = { ...base, buttons: 1 };
  const released = { ...base, buttons: 0 };
  const pointer = { pointerId: 1, pointerType: 'mouse', isPrimary: true, width: 1, height: 1 };

  replaying = true;
  try {
    // pointerdown first: the canvas starts its drag from there and ignores
    // mouse events on a pointer device.
    if (Pointer) target.dispatchEvent(new Pointer('pointerdown', { ...pressed, ...pointer }));
    target.dispatchEvent(new Mouse('mousedown', pressed));
    if (Pointer) target.dispatchEvent(new Pointer('pointerup', { ...released, ...pointer }));
    target.dispatchEvent(new Mouse('mouseup', released));
    target.dispatchEvent(new Mouse('click', released));
  } catch {
    return false;
  } finally {
    replaying = false;
  }
  return true;
}

/** Extra rules for a canvas that wants some right clicks to stay its own. */
export interface RightClickOptions {
  /** Return true to leave this press alone, e.g. over a region with its own menu. */
  shouldSkip?: (target: Element, event: MouseEvent) => boolean;
  /** Called after the replay, for chrome that has to catch up. */
  onReplay?: (target: Element, point: ClickPoint) => void;
}

/** A first press, so pages that read `detail` see a normal click. */
const FIRST_PRESS = 1;

/**
 * Install the replay on a document. Returns the function that removes it.
 *
 * The listener runs in the capture phase and stops there, so a page cannot
 * cancel the replay after it has been dispatched and cannot also open its own
 * menu.
 */
export function installRightClickAsLeftClick(
  doc: Document | null,
  options: RightClickOptions = {},
): () => void {
  if (!doc) return () => {};

  const onContextMenu = (event: Event) => {
    const menu = event as MouseEvent;
    menu.preventDefault();
    menu.stopPropagation();

    const target = hitTestElement(doc, menu.clientX, menu.clientY);
    if (!target) return;
    if (options.shouldSkip?.(target, menu)) return;

    const point: ClickPoint = { clientX: menu.clientX, clientY: menu.clientY, detail: FIRST_PRESS };
    if (dispatchLeftClick(target, point)) options.onReplay?.(target, point);
  };

  doc.addEventListener('contextmenu', onContextMenu, true);
  return () => doc.removeEventListener('contextmenu', onContextMenu, true);
}

function ownerDocumentOf(node: unknown): Document | null {
  if (!node || typeof node !== 'object') return null;
  const doc = (node as Element).ownerDocument;
  return doc && typeof doc === 'object' ? doc : null;
}

/**
 * `onContextMenu` handler for a React canvas container: cancels the menu and
 * replays the press on whatever is under the pointer.
 *
 * Usage: `<div onContextMenu={contextMenuAsLeftClick()}>`.
 */
export function contextMenuAsLeftClick(
  options: RightClickOptions = {},
): (event: ContextMenuLike) => void {
  return (event) => {
    event.preventDefault();
    event.stopPropagation();

    const doc = ownerDocumentOf(event.currentTarget) ?? ownerDocumentOf(event.target);
    const target = hitTestElement(doc, event.clientX, event.clientY);
    if (!target) return;
    if (options.shouldSkip?.(target, event as unknown as MouseEvent)) return;

    const point: ClickPoint = { clientX: event.clientX, clientY: event.clientY, detail: FIRST_PRESS };
    if (dispatchLeftClick(target, point)) options.onReplay?.(target, point);
  };
}

/**
 * Cancel the browser menu over editor chrome without replaying anything, for
 * regions that hold no page content, such as the layer panel or the toolbar.
 */
export function blockContextMenu(event: ContextMenuLike): void {
  event.preventDefault();
  event.stopPropagation();
}
