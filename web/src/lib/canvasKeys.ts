/**
 * Keys the edit canvas claims for itself.
 *
 * Two places need to agree on this: the app (focus in the element editor or in
 * the toolbar) and the inspector script inside the preview frame (focus in the
 * page). Keeping the test pure means both can be checked without a DOM.
 */

export interface KeyLike {
  key: string;
  metaKey?: boolean;
  ctrlKey?: boolean;
  altKey?: boolean;
}

/**
 * Backspace or Delete on its own. A modified press belongs to the browser
 * (Ctrl+Backspace deletes a word, Cmd+Delete deletes a line), so only the bare
 * key takes the selected element away.
 */
export function isDeleteKey(event: KeyLike): boolean {
  if (event.metaKey || event.ctrlKey || event.altKey) return false;
  return event.key === 'Backspace' || event.key === 'Delete';
}
