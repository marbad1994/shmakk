import { describe, expect, it } from 'vitest';
import { isEditableTarget, shortcutAction } from '@/hooks/useUndoRedoShortcuts';

function key(init: { key: string; ctrl?: boolean; meta?: boolean; shift?: boolean; alt?: boolean; code?: string }) {
  return {
    key: init.key,
    code: init.code ?? '',
    ctrlKey: !!init.ctrl,
    metaKey: !!init.meta,
    shiftKey: !!init.shift,
    altKey: !!init.alt,
  } as unknown as KeyboardEvent;
}

function fakeEl(tagName: string, attrs: Record<string, string> = {}, extra: Record<string, unknown> = {}) {
  return {
    nodeType: 1,
    tagName,
    parentNode: null,
    isContentEditable: false,
    getAttribute: (name: string) => (name in attrs ? attrs[name] : null),
    ...extra,
  } as unknown as EventTarget;
}

describe('shortcutAction', () => {
  it('reads undo and redo chords', () => {
    expect(shortcutAction(key({ key: 'z', ctrl: true }))).toBe('undo');
    expect(shortcutAction(key({ key: 'Z', meta: true }))).toBe('undo');
    expect(shortcutAction(key({ key: 'z', ctrl: true, shift: true }))).toBe('redo');
    expect(shortcutAction(key({ key: 'y', ctrl: true }))).toBe('redo');
    expect(shortcutAction(key({ key: '\u001a', ctrl: true, code: 'KeyZ' }))).toBe('undo');
  });

  it('ignores unmodified keys and AltGr', () => {
    expect(shortcutAction(key({ key: 'z' }))).toBeNull();
    expect(shortcutAction(key({ key: 'z', ctrl: true, alt: true }))).toBeNull();
    expect(shortcutAction(key({ key: 'a', ctrl: true }))).toBeNull();
  });
});

describe('isEditableTarget', () => {
  it('flags fields the user types into', () => {
    expect(isEditableTarget(fakeEl('INPUT', {}, { type: 'text' }))).toBe(true);
    expect(isEditableTarget(fakeEl('TEXTAREA'))).toBe(true);
    expect(isEditableTarget(fakeEl('DIV', { contenteditable: 'true' }))).toBe(true);
    expect(isEditableTarget(fakeEl('DIV', { contenteditable: '' }))).toBe(true);
  });

  it('leaves buttons, checkboxes and the page alone', () => {
    expect(isEditableTarget(fakeEl('INPUT', {}, { type: 'button' }))).toBe(false);
    expect(isEditableTarget(fakeEl('INPUT', {}, { type: 'checkbox' }))).toBe(false);
    expect(isEditableTarget(fakeEl('BUTTON'))).toBe(false);
    expect(isEditableTarget(fakeEl('CANVAS'))).toBe(false);
    expect(isEditableTarget(null)).toBe(false);
  });

  it('walks up to an editable parent', () => {
    const parent = fakeEl('DIV', { contenteditable: 'true' });
    const child = fakeEl('SPAN', {}, { parentNode: parent });
    expect(isEditableTarget(child)).toBe(true);
  });
});
