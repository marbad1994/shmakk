import { describe, expect, it } from 'vitest';
import { MOD, cdpKeyFor, cdpKeyUp } from './keyboard';

describe('cdpKeyFor', () => {
  it('types a plain letter as text', () => {
    expect(cdpKeyFor({ key: 'a', code: 'KeyA' })).toEqual({
      key: 'a', code: 'KeyA', keyType: 'keyDown', modifiers: 0, text: 'a', windowsVirtualKeyCode: 65,
    });
  });

  it('keeps the shift that makes a capital', () => {
    const k = cdpKeyFor({ key: 'A', code: 'KeyA', shiftKey: true });
    expect(k).toMatchObject({ keyType: 'keyDown', text: 'A', modifiers: MOD.SHIFT, windowsVirtualKeyCode: 65 });
  });

  it('types @ from shift+2', () => {
    expect(cdpKeyFor({ key: '@', code: 'Digit2', shiftKey: true })).toMatchObject({
      keyType: 'keyDown', text: '@', modifiers: MOD.SHIFT,
    });
  });

  it('types @ from AltGr, which arrives as ctrl+alt', () => {
    expect(cdpKeyFor({ key: '@', code: 'Digit2', ctrlKey: true, altKey: true })).toMatchObject({
      keyType: 'keyDown', text: '@', modifiers: 0,
    });
    expect(cdpKeyFor({ key: '@', code: 'Digit2', altKey: true, altGraph: true })).toMatchObject({ text: '@' });
  });

  it('types a letter outside ascii', () => {
    expect(cdpKeyFor({ key: 'å', code: 'Semicolon' })).toMatchObject({ keyType: 'keyDown', text: 'å' });
  });

  it('sends backspace as a raw key so the page deletes a character', () => {
    expect(cdpKeyFor({ key: 'Backspace', code: 'Backspace' })).toEqual({
      key: 'Backspace', code: 'Backspace', keyType: 'rawKeyDown', modifiers: 0, text: undefined, windowsVirtualKeyCode: 8,
    });
  });

  it('sends enter with the newline it inserts', () => {
    expect(cdpKeyFor({ key: 'Enter', code: 'Enter' })).toMatchObject({ keyType: 'keyDown', text: '\r', windowsVirtualKeyCode: 13 });
  });

  it('derives the code when the layout does not report one', () => {
    expect(cdpKeyFor({ key: '7' })).toMatchObject({ code: 'Digit7', text: '7' });
    expect(cdpKeyFor({ key: ' ' })).toMatchObject({ code: 'Space', text: ' ' });
  });

  it('leaves bare modifiers and real shortcuts to the surrounding UI', () => {
    for (const key of ['Shift', 'Control', 'Alt', 'Meta', 'CapsLock', 'Unidentified']) {
      expect(cdpKeyFor({ key }), key).toBeNull();
    }
    expect(cdpKeyFor({ key: 'c', code: 'KeyC', ctrlKey: true })).toBeNull();
    expect(cdpKeyFor({ key: 'v', code: 'KeyV', metaKey: true })).toBeNull();
  });

  it('does not insert the text of a named key held with a modifier', () => {
    expect(cdpKeyFor({ key: 'Enter', code: 'Enter', ctrlKey: true })).toBeNull();
    expect(cdpKeyFor({ key: 'Enter', code: 'Enter', altGraph: true })).toMatchObject({ keyType: 'rawKeyDown', text: undefined });
  });
});

describe('cdpKeyUp', () => {
  it('releases with the same key and modifiers but never text', () => {
    const down = cdpKeyFor({ key: '@', code: 'Digit2', shiftKey: true })!;
    expect(cdpKeyUp(down)).toEqual({
      key: '@', code: 'Digit2', keyType: 'keyUp', modifiers: MOD.SHIFT, windowsVirtualKeyCode: undefined,
    });
  });
});
