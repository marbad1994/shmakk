import { describe, it, expect } from 'vitest';
import {
  CATEGORIES,
  PRESET_COMPONENTS,
  categoryLabel,
  componentId,
  componentLibrary,
  countByCategory,
  filterComponents,
  previewDoc,
  validateComponent,
} from './components';

describe('preset library', () => {
  it('has a healthy number of presets across every category', () => {
    expect(PRESET_COMPONENTS.length).toBeGreaterThanOrEqual(25);
    const counts = countByCategory(PRESET_COMPONENTS);
    for (const c of CATEGORIES) expect(counts[c.id] ?? 0, `category ${c.id}`).toBeGreaterThan(0);
  });

  it('uses unique ids and names', () => {
    const ids = PRESET_COMPONENTS.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    const names = PRESET_COMPONENTS.map((c) => c.name);
    expect(new Set(names).size).toBe(names.length);
  });

  it('passes its own validation, so a preset could be saved back as a component', () => {
    for (const c of PRESET_COMPONENTS) expect(validateComponent(c), c.id).toBeNull();
  });

  it('styles with design tokens instead of fixed colours', () => {
    for (const c of PRESET_COMPONENTS) {
      expect(c.markup, c.id).toContain('var(--');
      expect(c.markup, c.id).not.toMatch(/#[0-9a-f]{6}\b/i);
    }
  });

  it('carries no scripts, only its own scoped style', () => {
    for (const c of PRESET_COMPONENTS) {
      expect(c.markup, c.id).not.toMatch(/<script/i);
      expect(c.markup, c.id).toContain(`data-shmakk-component="${c.id}"`);
    }
  });
});

describe('componentLibrary', () => {
  it('keeps presets first and marks saved components as mine', () => {
    const list = componentLibrary([
      { id: 'mine-a', name: 'A', category: 'hero', description: '', tags: [], markup: '<div>a</div>' },
    ]);
    expect(list.length).toBe(PRESET_COMPONENTS.length + 1);
    expect(list[list.length - 1].mine).toBe(true);
    expect(list[0].mine).toBeUndefined();
  });

  it('drops anything without markup', () => {
    const list = componentLibrary([
      { id: 'x', name: 'X', category: 'hero', description: '', tags: [], markup: '   ' },
    ]);
    expect(list.length).toBe(PRESET_COMPONENTS.length);
  });
});

describe('filterComponents', () => {
  it('matches on name, description and tags', () => {
    expect(filterComponents(PRESET_COMPONENTS, { query: 'pricing' }).length).toBeGreaterThan(0);
    expect(filterComponents(PRESET_COMPONENTS, { query: 'dashboard' }).length).toBeGreaterThan(0);
    expect(filterComponents(PRESET_COMPONENTS, { query: 'zzzz' })).toEqual([]);
  });

  it('narrows by category and by mine', () => {
    const heroes = filterComponents(PRESET_COMPONENTS, { category: 'hero' });
    expect(heroes.length).toBeGreaterThan(1);
    expect(heroes.every((c) => c.category === 'hero')).toBe(true);
    expect(filterComponents(PRESET_COMPONENTS, { category: 'mine' })).toEqual([]);
  });
});

describe('validateComponent', () => {
  it('wants a name and markup', () => {
    expect(validateComponent({ name: '', markup: '<div></div>' })).toMatch(/name/i);
    expect(validateComponent({ name: 'Card', markup: '  ' })).toMatch(/markup/i);
    expect(validateComponent({ name: 'Card', markup: 'not markup' })).toMatch(/markup/i);
  });

  it('refuses scripts', () => {
    expect(validateComponent({ name: 'X', markup: '<div></div><script>alert(1)</script>' })).toMatch(/script/i);
  });

  it('accepts plain markup', () => {
    expect(validateComponent({ name: 'Card', markup: '<div class="c">hi</div>' })).toBeNull();
  });
});

describe('helpers', () => {
  it('slugs a name into a stable id', () => {
    expect(componentId('Pricing Lite (v2)')).toBe('mine-pricing-lite-v2');
    expect(componentId('   ')).toBe('mine-component');
  });

  it('labels categories and falls back', () => {
    expect(categoryLabel('hero')).toBe('Heroes');
    expect(categoryLabel('nope')).toBe('Other');
  });

  it('builds a preview document around the markup', () => {
    const doc = previewDoc('<div class="c">hi</div>', ':root{--color-ink:#000}');
    expect(doc).toContain(':root{--color-ink:#000}');
    expect(doc).toContain('<div class="c">hi</div>');
  });
});
