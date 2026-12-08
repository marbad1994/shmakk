/**
 * Form atoms: the controls a visitor actually touches.
 *
 * Design notes (Phosphor): one accent, used on the primary button and on the
 * native check mark. Secondary controls are a paper surface behind a stronger
 * hairline, so a form reads as a stack of fields rather than a set of boxes.
 *
 * Every control sets `font-family` explicitly: form elements do not inherit the
 * page's face, and an input in a browser default font is the fastest way to make
 * a design look unfinished. Buttons carry 12px vertical padding around a 15px
 * label, which lands over the 44px minimum touch target.
 */

import { fieldShell, radius, space, styleAttr, text, token } from './tokens';
import type { Atom } from './types';

const fieldWidth = `calc(${space(20)} * 4)`;

const buttonBase: Record<string, string> = {
  display: 'inline-flex',
  'align-items': 'center',
  'justify-content': 'center',
  gap: space(2),
  padding: `${space(3)} ${space(5)}`,
  'border-radius': radius('md'),
  'font-family': token('font-sans'),
  'font-size': text('md'),
  'font-weight': token('weight-semibold'),
  'line-height': token('leading-snug'),
  cursor: 'pointer',
};

const choice: Record<string, string> = {
  display: 'inline-flex',
  'align-items': 'center',
  gap: space(2),
  'font-family': token('font-sans'),
  'font-size': text('md'),
  color: token('text'),
  cursor: 'pointer',
};

const tick = {
  width: space(4),
  height: space(4),
  margin: '0',
  'accent-color': token('accent'),
};

const input = `<input type="text" placeholder="Type here"${styleAttr({
  ...fieldShell,
  'max-width': fieldWidth,
})}>`;

export const formAtoms: Atom[] = [
  {
    id: 'button',
    name: 'Button',
    group: 'form',
    description: 'The primary call to action.',
    markup: `<button type="button"${styleAttr({
      ...buttonBase,
      border: '0',
      background: token('accent'),
      color: token('accent-ink'),
    })}>Button</button>`,
  },
  {
    id: 'button-secondary',
    name: 'Button · secondary',
    group: 'form',
    description: 'A quieter, outlined button.',
    markup: `<button type="button"${styleAttr({
      ...buttonBase,
      border: `${token('border-width')} solid ${token('border-strong')}`,
      background: token('surface-raised'),
      color: token('text'),
    })}>Button</button>`,
  },
  {
    id: 'input',
    name: 'Text input',
    group: 'form',
    description: 'A single-line field.',
    markup: input,
  },
  {
    id: 'textarea',
    name: 'Text area',
    group: 'form',
    description: 'A multi-line field.',
    markup: `<textarea rows="4" placeholder="Write something longer"${styleAttr({
      ...fieldShell,
      'max-width': fieldWidth,
      resize: 'vertical',
    })}></textarea>`,
  },
  {
    id: 'select',
    name: 'Select',
    group: 'form',
    description: 'A dropdown list.',
    markup: `<select${styleAttr({
      ...fieldShell,
      'max-width': fieldWidth,
      cursor: 'pointer',
    })}><option>Option one</option><option>Option two</option></select>`,
  },
  {
    id: 'checkbox',
    name: 'Checkbox',
    group: 'form',
    description: 'A labelled tick box.',
    markup: `<label${styleAttr(choice)}><input type="checkbox"${styleAttr(tick)}>Remember me</label>`,
  },
  {
    id: 'radio',
    name: 'Radio',
    group: 'form',
    description: 'A labelled radio option.',
    markup: `<label${styleAttr(choice)}><input type="radio" name="atom-radio"${styleAttr(tick)}>One choice</label>`,
  },
  {
    id: 'field',
    name: 'Field',
    group: 'form',
    description: 'A label and input together.',
    markup: `<div${styleAttr({
      display: 'flex',
      'flex-direction': 'column',
      gap: space(2),
      'max-width': fieldWidth,
    })}><label${styleAttr({
      'font-family': token('font-sans'),
      color: token('text-muted'),
      'font-size': text('sm'),
      'font-weight': token('weight-semibold'),
      'line-height': token('leading-snug'),
    })}>Label</label><input type="text" placeholder="Type here"${styleAttr(fieldShell)}></div>`,
  },
  {
    id: 'form',
    name: 'Form',
    group: 'form',
    description: 'A grouped set of fields and a submit button.',
    markup: `<form${styleAttr({
      display: 'flex',
      'flex-direction': 'column',
      gap: space(4),
      'max-width': fieldWidth,
    })}><input type="text" placeholder="Name" aria-label="Name"${styleAttr(fieldShell)}><input type="email" placeholder="Email" aria-label="Email"${styleAttr(fieldShell)}><button type="submit"${styleAttr({
      ...buttonBase,
      border: '0',
      background: token('accent'),
      color: token('accent-ink'),
      'align-self': 'flex-start',
    })}>Submit</button></form>`,
  },
];
