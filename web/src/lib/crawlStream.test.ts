import { describe, expect, it } from 'vitest';
import { SseDecoder, parseSheetHeaders, sheetLayout, type SheetMeta } from './crawlStream';

// The route frames an event as `event: <name>\ndata: <json>\n\n`, and a comment
// starts with a colon. Both are what the real stream contains, keep-alive
// included.
const frame = (event: string, data: unknown) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;

describe('SseDecoder', () => {
  it('reads one event out of one chunk', () => {
    const decoder = new SseDecoder();
    const frames = decoder.push(frame('start', { convId: 'c_mxade6p0b09a45da' }));
    expect(frames).toEqual([{ event: 'start', data: '{"convId":"c_mxade6p0b09a45da"}' }]);
  });

  it('holds a frame that is split mid-JSON until the blank line arrives', () => {
    const decoder = new SseDecoder();
    const whole = frame('screen', { index: 2, total: 5 });
    // Split inside the payload, which is where a socket boundary really lands.
    expect(decoder.push(whole.slice(0, 14))).toEqual([]);
    expect(decoder.push(whole.slice(14))).toHaveLength(1);
  });

  it('reads several events from one chunk', () => {
    const decoder = new SseDecoder();
    const frames = decoder.push(frame('plan', { states: 3 }) + frame('done', { ok: true }));
    expect(frames.map((f) => f.event)).toEqual(['plan', 'done']);
  });

  it('ignores a keep-alive comment without swallowing the next event', () => {
    const decoder = new SseDecoder();
    const frames = decoder.push(': still crawling\n\n' + frame('progress', { phase: 'duplicate' }));
    expect(frames).toHaveLength(1);
    expect(frames[0].event).toBe('progress');
  });

  it('accepts CRLF, which a proxy may rewrite the stream to', () => {
    const decoder = new SseDecoder();
    const frames = decoder.push('event: start\r\ndata: {"convId":"x"}\r\n\r\n');
    expect(frames).toEqual([{ event: 'start', data: '{"convId":"x"}' }]);
  });

  it('joins multi-line data with a newline, per the spec', () => {
    const decoder = new SseDecoder();
    const frames = decoder.push('event: note\ndata: one\ndata: two\n\n');
    expect(frames[0].data).toBe('one\ntwo');
  });

  it('flushes a last frame that arrives without a trailing blank line', () => {
    const decoder = new SseDecoder();
    expect(decoder.push('event: done\ndata: {"ok":true}')).toEqual([]);
    expect(decoder.flush()).toEqual({ event: 'done', data: '{"ok":true}' });
    expect(decoder.flush()).toBeNull();
  });
});

const meta = (over: Partial<SheetMeta> = {}): SheetMeta => ({
  tiles: [
    { file: 'a.html', shot: 'a.png', url: 'https://x.test/', title: 'Home' },
    { file: 'b.html', shot: 'b.png', url: 'https://x.test/pricing', title: 'Pricing' },
  ],
  columns: 2,
  tileWidth: 480,
  tileHeight: 300,
  gap: 12,
  pad: 16,
  ...over,
});

describe('parseSheetHeaders', () => {
  const headers = (values: Record<string, string>) => ({ get: (name: string) => values[name] ?? null });

  it('decodes the URI-encoded tile list and the geometry', () => {
    const tiles = [{ file: 'a.html', shot: 'a.png', url: 'https://x.test/', title: 'Home' }];
    const parsed = parseSheetHeaders(headers({
      'x-shmakk-sheet-tiles': encodeURIComponent(JSON.stringify(tiles)),
      'x-shmakk-sheet-columns': '1',
      'x-shmakk-sheet-tile-width': '480',
      'x-shmakk-sheet-tile-height': '300',
      'x-shmakk-sheet-gap': '12',
      'x-shmakk-sheet-pad': '16',
    }));
    expect(parsed.tiles).toEqual(tiles);
    expect(parsed.columns).toBe(1);
    expect(parsed.tileHeight).toBe(300);
  });

  it('keeps a zero gap, and falls back on a garbage one', () => {
    const tiles = encodeURIComponent(JSON.stringify([{ file: 'a.html', shot: 'a.png', url: '', title: '' }]));
    const parsed = parseSheetHeaders(headers({ 'x-shmakk-sheet-tiles': tiles, 'x-shmakk-sheet-gap': 'nonsense' }));
    expect(parsed.gap).toBe(12);
    const zero = parseSheetHeaders(headers({ 'x-shmakk-sheet-tiles': tiles, 'x-shmakk-sheet-gap': '0' }));
    expect(zero.gap).toBe(0);
  });

  it('refuses a sheet with no tile list instead of drawing N unknown boxes', () => {
    expect(() => parseSheetHeaders(headers({}))).toThrow(/screen list/i);
    expect(() => parseSheetHeaders(headers({ 'x-shmakk-sheet-tiles': 'not-json' }))).toThrow(/screen list/i);
    expect(() => parseSheetHeaders(headers({ 'x-shmakk-sheet-tiles': encodeURIComponent('[]') }))).toThrow(/empty/i);
  });
});

describe('sheetLayout', () => {
  it('sizes the image the same way the server composed it', () => {
    const layout = sheetLayout(meta({ tiles: [...meta().tiles, ...meta().tiles], columns: 2 }));
    // 2 columns, 2 rows: pad*2 + 2*480 + gap, pad*2 + 2*300 + gap.
    expect(layout.width).toBe(16 * 2 + 2 * 480 + 12);
    expect(layout.height).toBe(16 * 2 + 2 * 300 + 12);
    expect(layout.rows).toBe(2);
  });

  it('puts the first tile inside the padding and the second one a gap later', () => {
    const layout = sheetLayout(meta({ columns: 2 }));
    const [first, second] = layout.regions;
    expect(first.left).toBeCloseTo((16 / layout.width) * 100, 6);
    expect(first.top).toBeCloseTo((16 / layout.height) * 100, 6);
    expect(second.left).toBeCloseTo(((16 + 480 + 12) / layout.width) * 100, 6);
    // Same row: a click meant for one tile must never land on the other.
    expect(second.top).toBe(first.top);
  });

  it('gives every tile one region and wraps after `columns`', () => {
    const tiles = Array.from({ length: 5 }, (_, i) => ({ file: `${i}.html`, shot: `${i}.png`, url: '', title: '' }));
    const layout = sheetLayout(meta({ tiles, columns: 3 }));
    expect(layout.regions).toHaveLength(5);
    expect(layout.rows).toBe(2);
    expect(layout.regions[3].left).toBe(layout.regions[0].left);
    expect(layout.regions[3].top).toBeGreaterThan(layout.regions[0].top);
  });

  it('survives a count of zero without dividing by zero', () => {
    const layout = sheetLayout(meta({ tiles: [], columns: 1 }), 0);
    expect(layout.regions).toEqual([]);
    expect(Number.isFinite(layout.width)).toBe(true);
    expect(layout.height).toBeGreaterThan(0);
  });
});
