import { describe, expect, it } from 'vitest';
import { ATOMS, ATOM_GROUPS, atomById } from './atoms';

const VOID_TAGS = new Set([
  'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input',
  'link', 'meta', 'param', 'source', 'track', 'wbr',
]);

/**
 * Count the top-level elements in a fragment without a DOM. It walks the tags
 * with a stack, the same way the backend's bulk-replace walker does, so it
 * agrees with what "single root" means once the atom is saved to disk.
 */
function topLevelElements(markup: string): number {
  const clean = markup.replace(/<!--[\s\S]*?-->/g, '');
  const tagRe = /<\/?([a-zA-Z][a-zA-Z0-9-]*)([^>]*)>/g;
  let depth = 0;
  let top = 0;
  let m: RegExpExecArray | null;
  while ((m = tagRe.exec(clean))) {
    const full = m[0];
    const tag = m[1].toLowerCase();
    const attrs = m[2];
    if (full[1] === '/') {
      depth = Math.max(0, depth - 1);
    } else {
      if (depth === 0) top += 1;
      const selfClosing = /\/\s*$/.test(attrs) || VOID_TAGS.has(tag);
      if (!selfClosing) depth += 1;
    }
  }
  return top;
}

describe('atom catalog', () => {
  it('ships the full palette', () => {
    expect(ATOMS).toHaveLength(34);
  });

  it('uses a unique, non-empty id per atom', () => {
    const ids = ATOMS.map((a) => a.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id.length).toBeGreaterThan(0);
  });

  it('every atom is a single-root, non-empty fragment with a name', () => {
    for (const atom of ATOMS) {
      expect(topLevelElements(atom.markup), atom.id).toBe(1);
      expect(atom.markup.trim().length).toBeGreaterThan(0);
      expect(atom.name.trim().length).toBeGreaterThan(0);
    }
  });

  it('is script free: no script tags, handlers or javascript URLs', () => {
    for (const atom of ATOMS) {
      expect(atom.markup, atom.id).not.toMatch(/<script[\s>]/i);
      expect(atom.markup, atom.id).not.toMatch(/\son[a-z]+\s*=/i);
      expect(atom.markup, atom.id).not.toMatch(/javascript:/i);
    }
  });

  it('groups every atom and reconciles with the group list', () => {
    expect(ATOM_GROUPS).toHaveLength(5);
    const groupIds = new Set(ATOM_GROUPS.map((g) => g.id));
    for (const atom of ATOMS) {
      expect(groupIds.has(atom.group), `${atom.id} group ${atom.group}`).toBe(true);
    }
    for (const group of ATOM_GROUPS) {
      expect(group.label.trim().length).toBeGreaterThan(0);
      expect(ATOMS.some((a) => a.group === group.id), group.id).toBe(true);
    }
  });

  it('atomById returns the exact matching atom', () => {
    for (const atom of ATOMS) {
      expect(atomById(atom.id)).toBe(atom);
    }
    expect(atomById('button')).toMatchObject({ id: 'button', name: 'Button', group: 'form' });
  });

  it('atomById rejects missing, empty and wrong-case ids', () => {
    expect(atomById('nope')).toBeUndefined();
    expect(atomById('')).toBeUndefined();
    expect(atomById('Button')).toBeUndefined();
    expect(atomById('mine-button')).toBeUndefined();
  });
});
