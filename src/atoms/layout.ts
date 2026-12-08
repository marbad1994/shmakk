/**
 * Layout atoms: the containers everything else is placed into.
 *
 * Design notes (Phosphor): real surfaces are paper white on a warm grey page,
 * separated by one hairline, never by a heavy border. Structure placeholders
 * (row, column, grid) use a dashed hairline so they read as scaffolding an
 * author drops content into, not as a finished card.
 */

import { radius, space, styleAttr, text, token } from './tokens';
import type { Atom } from './types';

const hairline = `${token('border-width')} solid ${token('border')}`;
const scaffold = `${token('border-width-strong')} dashed ${token('border-strong')}`;

const caption = {
  color: token('text-muted'),
  'font-size': text('xs'),
  'font-weight': token('weight-medium'),
  'line-height': token('leading-snug'),
};

/** One empty placeholder cell, so a grid reads as ready for content. */
const cell = `<div${styleAttr({
  'min-height': space(12),
  border: hairline,
  'border-radius': radius('sm'),
  background: token('surface-raised'),
})}></div>`;

export const layoutAtoms: Atom[] = [
  {
    id: 'box',
    name: 'Box',
    group: 'layout',
    description: 'A plain container with padding and a border.',
    markup: `<div${styleAttr({
      'box-sizing': 'border-box',
      padding: space(6),
      border: hairline,
      'border-radius': radius('lg'),
      background: token('surface-raised'),
      color: token('text'),
      'font-size': text('md'),
      'line-height': token('leading-relaxed'),
    })}>Box</div>`,
  },
  {
    id: 'section',
    name: 'Section',
    group: 'layout',
    description: 'A full-width band for a page section.',
    markup: `<section${styleAttr({
      'box-sizing': 'border-box',
      padding: `${space(12)} ${space(8)}`,
      background: token('surface-muted'),
      color: token('text'),
      'font-family': token('font-sans'),
    })}>Section</section>`,
  },
  {
    id: 'row',
    name: 'Row',
    group: 'layout',
    description: 'Children laid out left to right.',
    markup: `<div${styleAttr({
      'box-sizing': 'border-box',
      display: 'flex',
      'flex-direction': 'row',
      gap: space(4),
      'align-items': 'center',
      padding: space(3),
      border: scaffold,
      'border-radius': radius('md'),
    })}><span${styleAttr(caption)}>Row</span></div>`,
  },
  {
    id: 'column',
    name: 'Column',
    group: 'layout',
    description: 'Children stacked top to bottom.',
    markup: `<div${styleAttr({
      'box-sizing': 'border-box',
      display: 'flex',
      'flex-direction': 'column',
      gap: space(3),
      padding: space(3),
      border: scaffold,
      'border-radius': radius('md'),
    })}><span${styleAttr(caption)}>Column</span></div>`,
  },
  {
    id: 'grid-2',
    name: '2 columns',
    group: 'layout',
    description: 'Two equal columns.',
    markup: `<div${styleAttr({
      'box-sizing': 'border-box',
      display: 'grid',
      'grid-template-columns': '1fr 1fr',
      gap: space(4),
    })}>${cell}${cell}</div>`,
  },
  {
    id: 'grid-3',
    name: '3 columns',
    group: 'layout',
    description: 'Three equal columns.',
    markup: `<div${styleAttr({
      'box-sizing': 'border-box',
      display: 'grid',
      'grid-template-columns': 'repeat(3, 1fr)',
      gap: space(4),
    })}>${cell}${cell}${cell}</div>`,
  },
  {
    id: 'card',
    name: 'Card',
    group: 'layout',
    description: 'A raised surface for a piece of content.',
    markup: `<div${styleAttr({
      'box-sizing': 'border-box',
      padding: space(5),
      border: hairline,
      'border-radius': radius('lg'),
      background: token('surface-raised'),
      'box-shadow': token('shadow-sm'),
      color: token('text'),
      'font-size': text('md'),
      'line-height': token('leading-relaxed'),
      'max-width': `calc(${space(20)} * 4)`,
    })}>Card</div>`,
  },
  {
    id: 'spacer',
    name: 'Spacer',
    group: 'layout',
    description: 'Empty vertical space.',
    markup: `<div${styleAttr({ height: space(8) })} aria-hidden="true"></div>`,
  },
  {
    id: 'divider',
    name: 'Divider',
    group: 'layout',
    description: 'A horizontal rule.',
    markup: `<hr${styleAttr({
      border: '0',
      'border-top': hairline,
      margin: `${space(4)} 0`,
    })}>`,
  },
];
