/**
 * The atom palette the design canvas offers.
 *
 * The catalog itself lives in src/atoms/, next to the design system it draws
 * from, because atoms are not a web-UI concern: the same catalog is what a
 * template switches and what saved components are assembled from. This module
 * stays as the import path the app already uses (`@/components/design/atoms`)
 * so nothing downstream has to move.
 *
 * Markup is single-root and inline styled so a dropped atom is a normal,
 * editable element. Every value is a `var(--ds-…)` design token, so retheming
 * happens in src/design-system/tokens.css and never in the markup.
 */

export { ATOMS, ATOM_GROUPS, atomById, atomsInGroup } from '../../../../src/atoms/index';
export type { Atom, AtomGroup, AtomGroupMeta } from '../../../../src/atoms/index';
