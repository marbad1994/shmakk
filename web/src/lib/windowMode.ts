import type { Mode } from './types';

/**
 * A window can be opened for one space alone. `?mode=design` starts the window
 * in Design, and `?solo=1` also hides the switcher so the window never leaves
 * that space; `?solo=design` does both in one parameter.
 *
 * The desktop app uses this for `shmakk --design` (and friends) and for "open
 * in its own window", so two spaces can sit side by side without fighting over
 * the one stored mode.
 */
export const MODE_IDS: Mode[] = ['chat', 'code', 'design', 'cowork'];

export interface WindowMode {
  mode: Mode | null;   // the space this window was asked to open in
  locked: boolean;     // it may not switch to another space
}

export const asMode = (value: string | null | undefined): Mode | null =>
  (value && (MODE_IDS as string[]).includes(value) ? (value as Mode) : null);

export function windowMode(search: string = location.search): WindowMode {
  let params: URLSearchParams;
  try { params = new URLSearchParams(search); } catch { return { mode: null, locked: false }; }
  const mode = asMode(params.get('mode'));
  const solo = params.get('solo');
  if (solo === null || solo === '0' || solo === 'false') return { mode, locked: false };
  return { mode: asMode(solo) ?? mode, locked: true };
}

/** Address of a window that shows `mode` and nothing else. */
export function modeWindowUrl(mode: Mode, base: string = location.origin): string {
  const url = new URL('/', base);
  url.searchParams.set('mode', mode);
  url.searchParams.set('solo', '1');
  return url.href;
}

/** Open a space in a window of its own: an Electron window, or a browser tab. */
export function openModeWindow(mode: Mode): void {
  const bridge = window.shmakkDesktop;
  if (bridge?.openMode) { bridge.openMode(mode); return; }
  window.open(modeWindowUrl(mode), '_blank', 'noopener,width=1100,height=860');
}
