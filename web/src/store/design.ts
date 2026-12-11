import { create } from 'zustand';

// Studio state for design mode: how wide the chat column is, whether it is
// showing at all, and which tool owns the right-hand pane.
//
// It lives outside the chat view because three separate places drive it: the
// divider, the design rail (the thin sidebar that replaces the normal one) and
// the preview toolbar. Everything is remembered per browser.

export type DesignPane = 'preview' | 'captures' | 'compare' | 'history' | 'logo' | 'system' | 'components' | 'templates';
export type LayoutMode = 'off' | 'snap' | 'free';
/**
 * Where the element editor sits while editing the canvas: floating over the
 * preview, or docked in the same column as the layers, sharing its width and
 * half of its height.
 */
export type EditorPlace = 'float' | 'dock';

const SPLIT_KEY = 'shmakk.designSplit';
const HIDDEN_KEY = 'shmakk.designChatHidden';
const PANE_KEY = 'shmakk.designPane';
const LAYOUT_KEY = 'shmakk.designLayout';
const EDITOR_PLACE_KEY = 'shmakk.designEditorPlace';

export const SPLIT_MIN = 300;
export const SPLIT_MAX = 900;
export const SPLIT_DEFAULT = 460;
// The preview never gets narrower than this, however far the divider moves.
const PREVIEW_MIN = 320;

const PANES: DesignPane[] = ['preview', 'captures', 'compare', 'history', 'logo', 'system', 'components', 'templates'];
const LAYOUTS: LayoutMode[] = ['off', 'snap', 'free'];

function read<T>(key: string, allowed: T[], fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return (allowed as string[]).includes(raw ?? '') ? (raw as T) : fallback;
  } catch { return fallback; }
}

function readSplit(): number {
  try {
    const n = Number(localStorage.getItem(SPLIT_KEY));
    return Number.isFinite(n) && n >= SPLIT_MIN && n <= SPLIT_MAX ? n : SPLIT_DEFAULT;
  } catch { return SPLIT_DEFAULT; }
}

function persist(key: string, value: string | number | boolean) {
  try { localStorage.setItem(key, String(value)); } catch { /* private mode */ }
}

// Kept apart from `read` so the fallback is a pure function tests can call.
function readRaw(key: string): string | null {
  try { return localStorage.getItem(key); } catch { return null; }
}

/** An unknown or missing value means the popup, which is where it started. */
export function editorPlaceOf(raw: string | null | undefined): EditorPlace {
  return raw === 'dock' ? 'dock' : 'float';
}

/** Clamp a wanted chat width against the pane it has to share with the preview. */
export function clampSplit(w: number, total = 0): number {
  const upper = total > PREVIEW_MIN + SPLIT_MIN ? Math.min(SPLIT_MAX, total - PREVIEW_MIN) : SPLIT_MAX;
  return Math.round(Math.min(Math.max(SPLIT_MIN, w), Math.max(SPLIT_MIN, upper)));
}

interface DesignState {
  split: number;
  chatHidden: boolean;
  chatDetached: boolean;
  pane: DesignPane;
  layout: LayoutMode;
  /** Where the element editor sits while the canvas is being edited. */
  editorPlace: EditorPlace;
  // Version shown in the preview, or null for the working copy. Shared so the
  // history pane can open a step in the studio.
  previewVersion: number | null;
  // The page the studio is showing. Shared so the header menu, the composer
  // (which tells the agent what is on screen) and the preview agree on it.
  activeFile: string | null;
  setSplit(w: number, opts?: { persist?: boolean; total?: number }): void;
  setChatHidden(hidden: boolean): void;
  toggleChat(): void;
  setChatDetached(detached: boolean): void;
  setPane(pane: DesignPane): void;
  setLayout(mode: LayoutMode): void;
  setEditorPlace(place: EditorPlace): void;
  setPreviewVersion(version: number | null): void;
  setActiveFile(path: string | null): void;
  // A component waiting to be dropped into the page. The library sets it and
  // switches to the studio, which consumes it once the canvas is ready: the
  // library pane and the canvas are never mounted at the same time, so the
  // request has to survive the switch. `componentId` is stamped on the root as
  // data-component so bulk replacement can find every instance later.
  insert: { html: string; componentId: string | null; nonce: number } | null;
  requestInsert(html: string, opts?: { componentId?: string | null }): void;
  clearInsert(): void;
}

export const useDesign = create<DesignState>((set, get) => ({
  split: readSplit(),
  chatHidden: read(HIDDEN_KEY, ['true', 'false'], 'false') === 'true',
  chatDetached: false,
  pane: read(PANE_KEY, PANES, 'preview'),
  layout: read(LAYOUT_KEY, LAYOUTS, 'off'),
  editorPlace: editorPlaceOf(readRaw(EDITOR_PLACE_KEY)),
  previewVersion: null,
  activeFile: null,
  insert: null,
  setSplit(w, opts) {
    const next = clampSplit(w, opts?.total);
    set({ split: next });
    if (opts?.persist) persist(SPLIT_KEY, next);
  },
  setChatHidden(hidden) {
    set({ chatHidden: hidden });
    persist(HIDDEN_KEY, hidden);
  },
  toggleChat() {
    const next = !get().chatHidden;
    set({ chatHidden: next });
    persist(HIDDEN_KEY, next);
  },
  setChatDetached(detached) {
    set({ chatDetached: detached });
    // Floating is a way to view the chat, so it can never be both hidden and
    // detached; attaching back re-shows it inline.
    if (detached && get().chatHidden) set({ chatHidden: false });
  },
  setPane(pane) {
    set({ pane });
    persist(PANE_KEY, pane);
  },
  setLayout(mode) {
    set({ layout: mode });
    persist(LAYOUT_KEY, mode);
  },
  setEditorPlace(place) {
    const next = editorPlaceOf(place);
    set({ editorPlace: next });
    persist(EDITOR_PLACE_KEY, next);
  },
  setPreviewVersion(version) {
    set({ previewVersion: version });
  },
  setActiveFile(path) {
    set({ activeFile: path });
  },
  requestInsert(html, opts) {
    set({ insert: { html, componentId: opts?.componentId ?? null, nonce: Date.now() } });
  },
  clearInsert() {
    set({ insert: null });
  },
}));
