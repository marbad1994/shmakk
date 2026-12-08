import { describe, expect, it } from 'vitest';
import {
  DEFAULT_TEMPLATE_ID,
  TEMPLATE_IDS,
  TEMPLATES,
  isTemplateId,
  templateById,
  templateSwatch,
  themeVariables,
} from '../../src/templates/_registry';

/**
 * The registry asserts itself at module load, so reaching this file at all means
 * the ten definitions are internally consistent. These checks are the ones the
 * templates pane depends on: every id resolves, every template carries a palette
 * for both modes, and the variables it would write are actually names atoms read.
 */
describe('template registry', () => {
  it('defines every declared id exactly once', () => {
    expect(TEMPLATES).toHaveLength(TEMPLATE_IDS.length);
    expect(TEMPLATES.map((t) => t.id)).toEqual([...TEMPLATE_IDS]);
  });

  it('has the ten looks the gallery offers', () => {
    expect(TEMPLATE_IDS.length).toBe(10);
    for (const id of TEMPLATE_IDS) expect(isTemplateId(id)).toBe(true);
    expect(isTemplateId('not-a-template')).toBe(false);
    expect(isTemplateId(null)).toBe(false);
  });

  it('resolves the default and every id', () => {
    expect(templateById(DEFAULT_TEMPLATE_ID)).toBeTruthy();
    for (const id of TEMPLATE_IDS) expect(templateById(id)?.id).toBe(id);
  });

  it('gives every template but the base look a palette in both modes', () => {
    for (const template of TEMPLATES) {
      if (template.id === DEFAULT_TEMPLATE_ID) continue;
      expect(template.palette, template.id).toBeTruthy();
      for (const mode of ['light', 'dark'] as const) {
        const colours = template.palette![mode];
        for (const [name, value] of Object.entries(colours)) {
          expect(value, `${template.id}.${mode}.${name}`).toMatch(/^(#[0-9a-f]{3,8}|rgba?\()/i);
        }
      }
    }
  });

  it('writes variables that atoms read, and distinct palettes per template', () => {
    const ledger = themeVariables('ledger', 'light');
    expect(ledger['--ds-surface']).toBeTruthy();
    expect(ledger['--ds-radius-md']).toBeTruthy();
    expect(ledger['--ds-font-sans']).toBeTruthy();

    // Colour and shape both have to move, or "pick a look" changes nothing.
    const phosphor = themeVariables('phosphor', 'light');
    const orchids = themeVariables(TEMPLATE_IDS[TEMPLATE_IDS.length - 1], 'light');
    expect(ledger['--ds-surface']).not.toBe(phosphor['--ds-surface']);
    expect(orchids['--ds-surface']).not.toBe(ledger['--ds-surface']);

    const sharp = themeVariables('signal', 'light')['--ds-radius-md'];
    const round = themeVariables('nocturne', 'light')['--ds-radius-md'];
    expect(sharp).not.toBe(round);
  });

  it('draws a card swatch from the template own palette', () => {
    const swatch = templateSwatch('coastal', 'light');
    expect(swatch.surface).toBe(TEMPLATES.find((t) => t.id === 'coastal')!.palette!.light.surface);
    expect(swatch.accent).toMatch(/^#/);
  });
});
