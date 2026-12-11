/**
 * Media atoms: images, avatars, icons, video.
 *
 * Design notes (Phosphor): assets sit on the muted surface while they load, in
 * the same warm graphite the placeholder art uses, so nothing flashes white.
 * The icon draws in `currentColor` and takes its ink from the text token, which
 * means an icon dropped into a button or a muted caption follows that context
 * instead of staying black.
 */

import { radius, space, styleAttr, token } from './tokens';
import type { Atom } from './types';

export const mediaAtoms: Atom[] = [
  {
    id: 'image',
    name: 'Image',
    group: 'media',
    description: 'A placeholder image, swapped for a real asset.',
    markup: `<img alt="Placeholder" src="https://placehold.co/400x240/e2e0d8/6c756f?text=Image"${styleAttr({
      display: 'block',
      'max-width': '100%',
      height: 'auto',
      'border-radius': radius('lg'),
      background: token('surface-muted'),
    })}>`,
  },
  {
    id: 'avatar',
    name: 'Avatar',
    group: 'media',
    description: 'A round profile image.',
    markup: `<img alt="Avatar" src="https://placehold.co/96x96/e2e0d8/6c756f?text=A"${styleAttr({
      display: 'block',
      width: space(12),
      height: space(12),
      'border-radius': radius('full'),
      'object-fit': 'cover',
      background: token('surface-muted'),
    })}>`,
  },
  {
    id: 'icon',
    name: 'Icon',
    group: 'media',
    description: 'A small inline SVG icon.',
    markup: `<svg viewBox="0 0 24 24" width="${space(6)}" height="${space(6)}" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"${styleAttr({
      color: token('text'),
      'flex-shrink': '0',
    })}><circle cx="12" cy="12" r="9"></circle></svg>`,
  },
  {
    id: 'video',
    name: 'Video',
    group: 'media',
    description: 'An embedded video player.',
    markup: `<video controls poster="https://placehold.co/480x270/e2e0d8/6c756f?text=Video"${styleAttr({
      display: 'block',
      'max-width': '100%',
      'border-radius': radius('lg'),
      background: token('surface-inverse'),
    })}></video>`,
  },
];
