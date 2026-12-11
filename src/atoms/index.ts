/**
 * The atom palette: the building blocks every component is made from.
 *
 * Atoms are plain, single-root HTML with inline styles, so the moment one lands
 * on the canvas it is a normal element: the select/drag/resize tools and the
 * element editor's colour and style fields all work on it with nothing extra to
 * learn. Nothing here needs writing by hand, and nothing here runs a script.
 *
 * Inline styles are the point: they are what the editor surfaces as editable
 * rows. But they reference design system tokens (`var(--ds-…)`) rather than
 * literals, so choosing a template rethemes every atom in place, and the editor
 * still shows one editable declaration per row.
 *
 * The stylesheet is imported here, once, so tokens are defined wherever ATOMS
 * is used. A token is never given a fallback literal in markup: a second copy of
 * the palette would drift from src/design-system/tokens.css.
 *
 * Invariants, checked by the palette test: single root element, no script, no
 * handlers, no javascript: URL, unique id, a group that appears in ATOM_GROUPS.
 */

import '../design-system/tokens.css';

import { layoutAtoms } from './layout';
import { textAtoms } from './text';
import { mediaAtoms } from './media';
import { formAtoms } from './form';
import { contentAtoms } from './content';
import type { Atom, AtomGroup, AtomGroupMeta } from './types';

export const ATOMS: Atom[] = [
  ...layoutAtoms,
  ...textAtoms,
  ...mediaAtoms,
  ...formAtoms,
  ...contentAtoms,
];

export const ATOM_GROUPS: AtomGroupMeta[] = [
  { id: 'layout', label: 'Layout' },
  { id: 'text', label: 'Text' },
  { id: 'media', label: 'Media' },
  { id: 'form', label: 'Form' },
  { id: 'content', label: 'Content' },
];

export function atomById(id: string): Atom | undefined {
  return ATOMS.find((a) => a.id === id);
}

/** The atoms of one group, in palette order. */
export function atomsInGroup(group: AtomGroup): Atom[] {
  return ATOMS.filter((a) => a.group === group);
}

export type { Atom, AtomGroup, AtomGroupMeta };
