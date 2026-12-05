import { describe, expect, it } from 'vitest';
import {
  CONV_ID_RE,
  DESIGN_SESSIONS_PATH,
  LIVE_CAPTURE_PATH,
  captureBrowsePath,
  designComparePath,
  designLogoDocPath,
  designPath,
  designPagesPath,
  designSessionPath,
  isConvId,
} from './designApi';

// The real ids: `c_` + Date.now() in base36 + 8 hex chars.
const ID = 'c_mxade6p0b09a45da';

describe('isConvId', () => {
  it('accepts a real conversation id', () => {
    expect(isConvId(ID)).toBe(true);
    expect(isConvId('c_abc123')).toBe(true);
  });

  it('rejects the placeholders the UI actually passes around', () => {
    for (const bad of [null, undefined, '', 'new', 'null', 'c_', 'c', 'abc', 'design-1', 'c_ab', `${ID}${ID}${ID}`]) {
      expect(isConvId(bad as string | null | undefined), String(bad)).toBe(false);
    }
  });

  it('is not anchored loosely enough to accept a path segment', () => {
    expect(isConvId(`${ID}/pages`)).toBe(false);
    expect(CONV_ID_RE.test(`${ID}?x=1`)).toBe(false);
  });
});

describe('design paths', () => {
  it('builds exactly the routes the server registers', () => {
    expect(designPath(ID)).toBe(`/api/design/${ID}`);
    expect(designPagesPath(ID)).toBe(`/api/design/${ID}/pages`);
    expect(designLogoDocPath(ID)).toBe(`/api/design/${ID}/logo/doc`);
    expect(designComparePath(ID, 'a', 'load')).toBe(`/api/design/${ID}/compare/a/load`);
    expect(designComparePath(ID, 'b', 'save')).toBe(`/api/design/${ID}/compare/b/save`);
  });

  it('never doubles the /api prefix', () => {
    const all = [
      designPath(ID),
      designPagesPath(ID),
      designLogoDocPath(ID),
      designComparePath(ID, 'a', 'load'),
      DESIGN_SESSIONS_PATH,
      designSessionPath('example.com'),
      captureBrowsePath(),
      LIVE_CAPTURE_PATH,
    ];
    for (const p of all) {
      expect(p.startsWith('/api/')).toBe(true);
      expect(p).not.toContain('/api/api');
      expect(p.slice(1)).not.toContain('/api/');
    }
  });

  it('encodes the host on the sessions route', () => {
    expect(designSessionPath('example.com')).toBe('/api/design-sessions/example.com');
    expect(designSessionPath('a/b?c')).toBe('/api/design-sessions/a%2Fb%3Fc');
  });

  it('points the capture flow at the browse and live-capture routes', () => {
    expect(captureBrowsePath()).toBe('/api/design-capture-browse');
    expect(LIVE_CAPTURE_PATH).toBe('/api/design-capture');
  });

  it('throws for an invalid id instead of requesting /api/design/null', () => {
    expect(() => designPath(null)).toThrow(/design conversation/i);
    expect(() => designPagesPath('new')).toThrow(/design conversation/i);
    expect(() => designComparePath('', 'a', 'load')).toThrow(/design conversation/i);
    expect(() => designLogoDocPath(undefined)).toThrow(/design conversation/i);
  });
});
