import { describe, expect, it } from 'vitest';
import { asMode, modeWindowUrl, windowMode } from './windowMode';

describe('asMode', () => {
  it('accepts a space id and rejects anything else', () => {
    expect(asMode('design')).toBe('design');
    expect(asMode('DESIGN')).toBeNull();
    expect(asMode('settings')).toBeNull();
    expect(asMode(null)).toBeNull();
  });
});

describe('windowMode', () => {
  it('has no mode without parameters', () => {
    expect(windowMode('')).toEqual({ mode: null, locked: false });
  });

  it('starts in a space without locking it', () => {
    expect(windowMode('?mode=cowork')).toEqual({ mode: 'cowork', locked: false });
  });

  it('locks the window for solo=1', () => {
    expect(windowMode('?mode=design&solo=1')).toEqual({ mode: 'design', locked: true });
  });

  it('reads solo=design as both the space and the lock', () => {
    expect(windowMode('?solo=design')).toEqual({ mode: 'design', locked: true });
  });

  it('treats solo=0 and solo=false as not locked', () => {
    expect(windowMode('?mode=chat&solo=0')).toEqual({ mode: 'chat', locked: false });
    expect(windowMode('?mode=chat&solo=false')).toEqual({ mode: 'chat', locked: false });
  });

  it('ignores an unknown space', () => {
    expect(windowMode('?mode=nope&solo=1')).toEqual({ mode: null, locked: true });
  });
});

describe('modeWindowUrl', () => {
  it('addresses one space in a locked window', () => {
    const url = new URL(modeWindowUrl('code', 'http://127.0.0.1:4917/'));
    expect(url.origin).toBe('http://127.0.0.1:4917');
    expect(url.searchParams.get('mode')).toBe('code');
    expect(url.searchParams.get('solo')).toBe('1');
  });
});
