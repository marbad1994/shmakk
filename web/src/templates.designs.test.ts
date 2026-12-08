import { describe, expect, it } from 'vitest';
import {
  DESIGNS,
  DESIGN_TEMPLATE_IDS,
  designById,
  designComponents,
  designFolderFiles,
  designPages,
  designVariables,
  isDesignTemplateId,
} from '../../src/templates/design';
import { templateById } from '../../src/templates/_registry';

/**
 * The design registry asserts itself at module load, so reaching this file means
 * every design template is internally consistent. These are the checks the
 * Templates pane depends on: the gallery lists what the registry declares, each
 * design points at a colour template that exists, and applying one produces page
 * files the API accepts.
 */
describe('design templates', () => {
  it('defines every declared id exactly once', () => {
    expect(DESIGNS).toHaveLength(DESIGN_TEMPLATE_IDS.length);
    expect(DESIGNS.map((d) => d.id)).toEqual([...DESIGN_TEMPLATE_IDS]);
  });

  it('resolves ids through the narrowing helper', () => {
    for (const id of DESIGN_TEMPLATE_IDS) expect(isDesignTemplateId(id)).toBe(true);
    expect(designById(DESIGN_TEMPLATE_IDS[0])?.id).toBe(DESIGN_TEMPLATE_IDS[0]);
    expect(isDesignTemplateId('not-a-design')).toBe(false);
    expect(isDesignTemplateId(null)).toBe(false);
    expect(designById('not-a-design')).toBeUndefined();
  });

  it('names a registered colour template and carries its own parts', () => {
    for (const design of DESIGNS) {
      expect(templateById(design.theme), `${design.id} theme ${design.theme}`).toBeDefined();
      expect(design.atoms.length).toBeGreaterThan(0);
      expect(design.components.length).toBeGreaterThan(0);
      expect(design.layouts.length).toBeGreaterThan(0);
    }
  });

  it('promotes every layout to a page with markup', () => {
    for (const design of DESIGNS) {
      const pages = designPages(design);
      expect(pages).toHaveLength(design.layouts.length);
      for (const page of pages) {
        expect(page.sections.length).toBeGreaterThan(0);
        for (const part of page.sections) expect(part.markup.trim()).not.toBe('');
      }
    }
  });

  it('writes page files the API will accept', () => {
    for (const design of DESIGNS) {
      const files = designFolderFiles(design);
      expect(files.length).toBe(design.layouts.length + design.components.length);
      for (const file of files) {
        // POST /api/design/:id/pages rejects anything that is not a page.
        expect(file.path).toMatch(/\.html?$/);
        expect(file.content.length).toBeLessThan(400_000);
      }
    }
  });

  it('bakes its structural variables into the page documents', () => {
    const design = DESIGNS.find((d) => d.tokens && Object.keys(d.tokens).length);
    if (!design) return;
    const vars = Object.keys(designVariables(design));
    expect(vars.length).toBeGreaterThan(0);
    expect(vars.every((name) => name.startsWith('--dt-'))).toBe(true);

    const page = designFolderFiles(design).find((f) => !f.path.startsWith('components/'));
    expect(page).toBeDefined();
    expect(page?.content).toContain(':root{');
    for (const name of vars) expect(page?.content).toContain(name);
  });

  it('lists design components for the atom palette', () => {
    for (const design of DESIGNS) {
      expect(designComponents(design.id)).toEqual([...design.components]);
    }
    expect(designComponents(null)).toEqual([]);
  });
});
