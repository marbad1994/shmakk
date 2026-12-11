import { describe, expect, it } from 'vitest';
import { isDeleteKey } from './canvasKeys';

const key = (k: string, mods: Partial<Record<'metaKey' | 'ctrlKey' | 'altKey', boolean>> = {}) => ({ key: k, ...mods });

describe('canvas keys', () => {
  it('takes Backspace and Delete', () => {
    expect(isDeleteKey(key('Backspace'))).toBe(true);
    expect(isDeleteKey(key('Delete'))).toBe(true);
  });

  it('leaves characters, arrows and Escape alone', () => {
    for (const k of ['a', 'Enter', 'Escape', 'ArrowLeft', ' ']) expect(isDeleteKey(key(k))).toBe(false);
  });

  it('leaves modified presses to the browser', () => {
    expect(isDeleteKey(key('Backspace', { ctrlKey: true }))).toBe(false);
    expect(isDeleteKey(key('Backspace', { metaKey: true }))).toBe(false);
    expect(isDeleteKey(key('Delete', { altKey: true }))).toBe(false);
  });
});
