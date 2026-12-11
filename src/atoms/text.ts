/**
 * Text atoms: the reading layer.
 *
 * Design notes (Phosphor): ink is near black on paper, headings are tight and
 * slightly tracked in, body copy keeps a long measure (65 characters) and a
 * relaxed leading. Muted ink is for labels, captions and lists, never for the
 * body paragraph, which has to stay legible on its own.
 */

import { radius, space, styleAttr, text, token } from './tokens';
import type { Atom } from './types';

const sans = token('font-sans');

export const textAtoms: Atom[] = [
  {
    id: 'heading',
    name: 'Heading',
    group: 'text',
    description: 'A page or section title.',
    markup: `<h1${styleAttr({
      margin: '0',
      'font-family': sans,
      color: token('text'),
      'font-size': text('5xl'),
      'font-weight': token('weight-bold'),
      'line-height': token('leading-tight'),
      'letter-spacing': token('tracking-tight'),
    })}>Heading</h1>`,
  },
  {
    id: 'subheading',
    name: 'Subheading',
    group: 'text',
    description: 'A second-level title.',
    markup: `<h2${styleAttr({
      margin: '0',
      'font-family': sans,
      color: token('text'),
      'font-size': text('3xl'),
      'font-weight': token('weight-semibold'),
      'line-height': token('leading-snug'),
      'letter-spacing': token('tracking-snug'),
    })}>Subheading</h2>`,
  },
  {
    id: 'paragraph',
    name: 'Paragraph',
    group: 'text',
    description: 'A block of body copy.',
    markup: `<p${styleAttr({
      margin: '0',
      'font-family': sans,
      color: token('text'),
      'font-size': text('lg'),
      'line-height': token('leading-relaxed'),
      'max-width': token('measure'),
    })}>Write a few sentences of body copy here.</p>`,
  },
  {
    id: 'label',
    name: 'Label',
    group: 'text',
    description: 'A small caption above a field.',
    markup: `<label${styleAttr({
      display: 'block',
      margin: '0',
      'font-family': sans,
      color: token('text-muted'),
      'font-size': text('sm'),
      'font-weight': token('weight-semibold'),
      'line-height': token('leading-snug'),
    })}>Label</label>`,
  },
  {
    id: 'link',
    name: 'Link',
    group: 'text',
    description: 'Inline text that links somewhere.',
    markup: `<a href="#"${styleAttr({
      'font-family': sans,
      color: token('accent'),
      'font-size': text('lg'),
      'font-weight': token('weight-medium'),
      'text-decoration': 'underline',
      'text-decoration-thickness': token('border-width'),
      'text-underline-offset': token('space-1'),
      'border-radius': radius('xs'),
    })}>Link text</a>`,
  },
  {
    id: 'quote',
    name: 'Quote',
    group: 'text',
    description: 'A pulled-out quotation.',
    markup: `<blockquote${styleAttr({
      margin: '0',
      padding: `${space(3)} ${space(5)}`,
      'border-left': `${token('border-width-strong')} solid ${token('accent')}`,
      'font-family': sans,
      color: token('text-muted'),
      'font-size': text('xl'),
      'line-height': token('leading-relaxed'),
    })}>Something worth quoting.</blockquote>`,
  },
];
