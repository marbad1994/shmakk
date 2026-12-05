/**
 * One DOM keystroke translated into what Chrome's Input.dispatchKeyEvent wants.
 *
 * The live browser pane streams a page as an image, so the only way to type into
 * that page is to replay the keystroke over CDP. Chrome distinguishes two kinds
 * of key event: keys that insert a character carry it as `text` and are sent as
 * `keyDown`, while keys that act on the caret (Backspace, Enter, arrows) are sent
 * as `rawKeyDown` with a virtual key code and no text. Both paths need the
 * physical `code`, because the character alone does not say which key it was.
 */

/** CDP modifier bitmask: Alt 1, Ctrl 2, Meta 4, Shift 8. */
export const MOD = { ALT: 1, CTRL: 2, META: 4, SHIFT: 8 } as const;

export interface KeyStroke {
  key: string;
  code?: string;
  altKey?: boolean;
  ctrlKey?: boolean;
  metaKey?: boolean;
  shiftKey?: boolean;
  /** AltGr, the third-level shift a Nordic layout uses for @ and €. */
  altGraph?: boolean;
}

export interface CdpKey {
  key: string;
  code: string;
  keyType: 'keyDown' | 'rawKeyDown' | 'keyUp';
  modifiers: number;
  text?: string;
  windowsVirtualKeyCode?: number;
}

/** Keys that act on the page instead of typing into it. */
const NAMED: Record<string, { vk: number; text?: string }> = {
  Backspace: { vk: 8 },
  Tab: { vk: 9, text: '\t' },
  Enter: { vk: 13, text: '\r' },
  Escape: { vk: 27 },
  ' ': { vk: 32, text: ' ' },
  PageUp: { vk: 33 },
  PageDown: { vk: 34 },
  End: { vk: 35 },
  Home: { vk: 36 },
  ArrowLeft: { vk: 37 },
  ArrowUp: { vk: 38 },
  ArrowRight: { vk: 39 },
  ArrowDown: { vk: 40 },
  Insert: { vk: 45 },
  Delete: { vk: 46 },
};

export function modifierMask(s: KeyStroke): number {
  return (s.altKey ? MOD.ALT : 0) | (s.ctrlKey ? MOD.CTRL : 0) | (s.metaKey ? MOD.META : 0) | (s.shiftKey ? MOD.SHIFT : 0);
}

/** The physical key, derived from the character when the layout hides `code`. */
function codeFor(key: string): string {
  if (key === ' ') return 'Space';
  if (/^[a-zA-Z]$/.test(key)) return `Key${key.toUpperCase()}`;
  if (/^[0-9]$/.test(key)) return `Digit${key}`;
  return key;
}

function printableVk(key: string): number | undefined {
  if (/^[a-zA-Z]$/.test(key)) return key.toUpperCase().charCodeAt(0);
  if (/^[0-9]$/.test(key)) return key.charCodeAt(0);
  return undefined;
}

/**
 * Translate a keystroke, or return null for one the surrounding UI should keep:
 * a bare modifier, an unknown named key, or a real shortcut such as Ctrl+C.
 *
 * Shift and AltGr are not shortcuts here. Shift is how capitals and every
 * symbol above the number row are typed, and a Nordic layout types @ with
 * AltGr+2 but reports the same modifiers as Ctrl+Alt, so both reach the page.
 */
export function cdpKeyFor(stroke: KeyStroke): CdpKey | null {
  const key = stroke.key === 'Spacebar' ? ' ' : stroke.key === 'Esc' ? 'Escape' : stroke.key;
  if (!key) return null;

  const altGraph = Boolean(stroke.altGraph) || Boolean(stroke.altKey && stroke.ctrlKey);
  const modifiers = altGraph ? (stroke.shiftKey ? MOD.SHIFT : 0) : modifierMask(stroke);
  if (modifiers & ~MOD.SHIFT) return null;

  const code = stroke.code || codeFor(key);
  const named = NAMED[key];
  if (named) {
    // Ctrl+Enter and friends do not insert their text, only the shortcut.
    const text = altGraph ? undefined : named.text;
    return {
      key,
      code,
      keyType: text ? 'keyDown' : 'rawKeyDown',
      modifiers,
      text,
      windowsVirtualKeyCode: named.vk,
    };
  }

  if (key.length !== 1) return null;
  return {
    key,
    code,
    keyType: 'keyDown',
    modifiers,
    text: key,
    windowsVirtualKeyCode: printableVk(key),
  };
}

/** The matching release for a keyDown, so the page sees a complete press. */
export function cdpKeyUp(stroke: CdpKey): CdpKey {
  return { key: stroke.key, code: stroke.code, keyType: 'keyUp', modifiers: stroke.modifiers, windowsVirtualKeyCode: stroke.windowsVirtualKeyCode };
}
