/**
 * Content atoms: composed pieces an author drops in whole.
 *
 * Design notes (Phosphor): the badge is the accent wash, never a second colour,
 * so a page has exactly one accent even with several tags. Tables drop the outer
 * frame and keep only row hairlines, with small upper-case column heads. Nav and
 * footer echo the section band so page edges read as one system.
 */

import { radius, space, styleAttr, text, token } from './tokens';
import type { Atom } from './types';

const hairline = `${token('border-width')} solid ${token('border')}`;

const linkInNav = {
  'font-family': token('font-sans'),
  color: token('text-muted'),
  'font-size': text('base'),
  'font-weight': token('weight-medium'),
  'text-decoration': 'none',
};

const th = styleAttr({
  'text-align': 'left',
  padding: `${space(3)} ${space(3)}`,
  'border-bottom': `${token('border-width')} solid ${token('border-strong')}`,
  color: token('text-muted'),
  'font-size': text('2xs'),
  'font-weight': token('weight-semibold'),
  'letter-spacing': token('tracking-wider'),
  'text-transform': 'uppercase',
});

const td = styleAttr({
  padding: `${space(3)} ${space(3)}`,
  'border-bottom': hairline,
  color: token('text'),
});

export const contentAtoms: Atom[] = [
  {
    id: 'badge',
    name: 'Badge',
    group: 'content',
    description: 'A small pill for status or tags.',
    markup: `<span${styleAttr({
      display: 'inline-block',
      padding: `${space(1)} ${space(3)}`,
      'border-radius': radius('full'),
      background: token('accent-soft'),
      color: token('accent'),
      'font-family': token('font-sans'),
      'font-size': text('xs'),
      'font-weight': token('weight-semibold'),
      'letter-spacing': token('tracking-wide'),
      'line-height': token('leading-snug'),
    })}>New</span>`,
  },
  {
    id: 'list',
    name: 'List',
    group: 'content',
    description: 'A bulleted list.',
    markup: `<ul${styleAttr({
      margin: '0',
      'padding-left': space(5),
      'font-family': token('font-sans'),
      color: token('text-muted'),
      'font-size': text('lg'),
      'line-height': token('leading-loose'),
    })}><li>First item</li><li>Second item</li><li>Third item</li></ul>`,
  },
  {
    id: 'list-item',
    name: 'List item',
    group: 'content',
    description: 'One item for a list.',
    markup: `<li${styleAttr({
      'font-family': token('font-sans'),
      color: token('text-muted'),
      'font-size': text('lg'),
      'line-height': token('leading-loose'),
    })}>List item</li>`,
  },
  {
    id: 'table',
    name: 'Table',
    group: 'content',
    description: 'A simple data table.',
    markup: `<table${styleAttr({
      'border-collapse': 'collapse',
      width: '100%',
      'max-width': `calc(${space(20)} * 6)`,
      'font-family': token('font-sans'),
      'font-size': text('base'),
      color: token('text'),
    })}><thead><tr><th scope="col"${th}>Column</th><th scope="col"${th}>Value</th></tr></thead><tbody><tr><td${td}>A</td><td${td}>1</td></tr><tr><td${td}>B</td><td${td}>2</td></tr></tbody></table>`,
  },
  {
    id: 'nav',
    name: 'Nav bar',
    group: 'content',
    description: 'A simple top navigation.',
    markup: `<nav aria-label="Primary"${styleAttr({
      display: 'flex',
      'align-items': 'center',
      gap: space(6),
      padding: `${space(3)} ${space(5)}`,
      'border-bottom': hairline,
      background: token('surface-raised'),
    })}><span${styleAttr({
      'font-family': token('font-sans'),
      'font-size': text('lg'),
      'font-weight': token('weight-bold'),
      color: token('text'),
      'letter-spacing': token('tracking-snug'),
    })}>Logo</span><a href="#"${styleAttr(linkInNav)}>Home</a><a href="#"${styleAttr(linkInNav)}>About</a><a href="#"${styleAttr(linkInNav)}>Contact</a></nav>`,
  },
  {
    id: 'footer',
    name: 'Footer',
    group: 'content',
    description: 'A closing band with a small note.',
    markup: `<footer${styleAttr({
      padding: `${space(6)} ${space(8)}`,
      'border-top': hairline,
      background: token('surface-muted'),
      'font-family': token('font-sans'),
      color: token('text-muted'),
      'font-size': text('sm'),
      'text-align': 'center',
    })}>Footer note</footer>`,
  },
];
