/**
 * Shared atom shapes.
 *
 * An atom is one HTML element (or a single-rooted small group) with inline
 * styles, script free, that lands on the canvas as a normal editable element.
 * Nothing here knows about React, the DOM or the editor.
 */

/** Palette groups. Order here is the order the palette renders them. */
export type AtomGroup = 'layout' | 'text' | 'media' | 'form' | 'content';

export interface Atom {
  /** Stable id, also stamped as data-component so bulk replace can find it. */
  id: string;
  name: string;
  group: AtomGroup;
  /** One line, shown under the name in the palette. */
  description: string;
  /** Single-root HTML fragment. Inline styled, script free. */
  markup: string;
}

/** A palette section heading. */
export interface AtomGroupMeta {
  id: AtomGroup;
  label: string;
}
