/**
 * The client half of `POST /api/design-capture-crawl`.
 *
 * The route answers with server-sent events, one per screen as the crawl
 * reaches it, because a crawl of a real site takes a minute or two and the
 * person wants to watch screens land instead of a spinner. `EventSource` cannot
 * send a POST body, so the framing is read here by hand: same text/event-stream
 * grammar, one `AbortController`, and no reconnect. A crawl writes files into
 * the design folder, so it must never restart itself.
 *
 * The second half of this module is the contact sheet. The server composes
 * every captured screen into one PNG and puts the tile order in the response
 * headers, so the overlay can map a click on the image back to a file without a
 * second request per screen.
 */
import { ApiError } from '@/lib/api';
import { CRAWL_PATH } from '@/lib/designApi';

export interface SseFrame { event: string; data: string }

/** Frames end on a blank line; the spec allows both line endings. */
const FRAME_END = /\r?\n\r?\n/;

function parseBlock(block: string): SseFrame | null {
  let event = '';
  const data: string[] = [];
  for (const line of block.split(/\r?\n/)) {
    // A line starting with a colon is a comment: the route sends one every 15s
    // to keep an idle proxy from dropping a connection that is still working.
    if (!line || line.startsWith(':')) continue;
    const colon = line.indexOf(':');
    const field = colon === -1 ? line : line.slice(0, colon);
    let value = colon === -1 ? '' : line.slice(colon + 1);
    if (value.startsWith(' ')) value = value.slice(1);
    if (field === 'event') event = value;
    else if (field === 'data') data.push(value);
  }
  // An event with no data field is a keep-alive, not something to act on.
  if (!data.length) return null;
  return { event, data: data.join('\n') };
}

/**
 * Incremental server-sent-events decoder. Feed it decoded text; it returns the
 * frames that are complete. A frame can be split across chunks at any byte, so
 * the tail is kept until the terminating blank line arrives.
 */
export class SseDecoder {
  private buffer = '';

  push(chunk: string): SseFrame[] {
    this.buffer += chunk;
    const frames: SseFrame[] = [];
    for (;;) {
      const match = FRAME_END.exec(this.buffer);
      if (!match) break;
      const block = this.buffer.slice(0, match.index);
      this.buffer = this.buffer.slice(match.index + match[0].length);
      const frame = parseBlock(block);
      if (frame) frames.push(frame);
    }
    return frames;
  }

  /** Whatever is left when the stream ends without a trailing blank line. */
  flush(): SseFrame | null {
    const block = this.buffer;
    this.buffer = '';
    return block.trim() ? parseBlock(block) : null;
  }
}

export interface CrawlStart {
  convId: string;
  created: boolean;
  base: string;
  url: string;
  depth: number;
  maxStates: number;
  safeOnly: boolean;
  sheet: string;
}

export interface CrawlPlan {
  states: number;
  edges: number;
  depth: number;
  maxStates: number;
  safeOnly: boolean;
  capped: boolean;
  skipped: number;
}

export interface CrawlScreen {
  state: string;
  url: string;
  title: string;
  /** Null only when the screen was already there and the file name was lost. */
  file: string | null;
  unchanged: boolean;
  href: string | null;
  thumb: string | null;
  index: number;
  total: number;
  depth: number;
}

export interface CrawlProgress {
  state: string;
  url: string;
  index: number;
  total: number;
  /** `duplicate`, `redirected` or `error`: states that produced no screen. */
  phase: string;
  error?: string;
  status?: number | null;
}

export interface CrawlDone {
  ok: boolean;
  convId: string;
  created?: boolean;
  base: string;
  sheet?: string;
  captured?: number;
  unchanged?: number;
  failed?: number;
  total?: number;
  capped?: boolean;
  skipped?: number;
  skippedSample?: { url?: string; reason?: string }[];
  screens?: { file: string; url: string; title?: string; unchanged?: boolean }[];
  error?: string;
}

export interface CrawlFailure { message: string; status?: number | null }

export type CrawlEvent =
  | { event: 'start'; data: CrawlStart }
  | { event: 'plan'; data: CrawlPlan }
  | { event: 'screen'; data: CrawlScreen }
  | { event: 'progress'; data: CrawlProgress }
  | { event: 'done'; data: CrawlDone }
  | { event: 'error'; data: CrawlFailure };

function toCrawlEvent(frame: SseFrame): CrawlEvent | null {
  let data: unknown;
  try { data = JSON.parse(frame.data); } catch { return null; }
  if (!data || typeof data !== 'object') return null;
  // The route names the event in the `event:` line, and repeats it as `t` in the
  // payload. Trust the line, fall back to the payload, and keep the crawler's
  // own `state` spelling out of the client.
  const t = (data as { t?: unknown }).t;
  const name = frame.event || (typeof t === 'string' ? t : '');
  const event = name === 'state' ? 'screen' : name;
  if (event === 'start' || event === 'plan' || event === 'screen' || event === 'progress' || event === 'done' || event === 'error') {
    return { event, data } as CrawlEvent;
  }
  return null;
}

export interface CrawlOptions {
  /** Skip work already done: the browser keeps the signed-in profile. */
  live?: boolean;
  depth?: number;
  maxStates?: number;
  /** Level 1. `false` is the opt-in level 2: it clicks tabs and pills. */
  safeOnly?: boolean;
  /** The design to write into; omitted, the server starts one. */
  convId?: string | null;
  /** An address to open first, when the shared browser is not on the site yet. */
  url?: string;
}

/**
 * Start a crawl and deliver its events as they arrive.
 *
 * Resolves when the stream ends. Rejects with an `ApiError` when the crawl could
 * not start (409 for one already running, 400 for a bad address) and with the
 * fetch's own `AbortError` when the overlay is closed mid-crawl.
 */
export async function streamCrawl(
  options: CrawlOptions,
  handlers: { onEvent: (event: CrawlEvent) => void; signal?: AbortSignal },
): Promise<void> {
  const body: Record<string, unknown> = { live: options.live !== false };
  if (options.depth !== undefined) body.depth = options.depth;
  if (options.maxStates !== undefined) body.maxStates = options.maxStates;
  if (options.safeOnly !== undefined) body.safeOnly = options.safeOnly;
  if (options.convId) body.convId = options.convId;
  if (options.url) body.url = options.url;

  const res = await fetch(CRAWL_PATH, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'content-type': 'application/json', accept: 'text/event-stream' },
    body: JSON.stringify(body),
    signal: handlers.signal,
  });

  if (!res.ok) {
    const type = res.headers.get('content-type') || '';
    let message = '';
    if (type.includes('json')) {
      const parsed = await res.json().catch(() => null) as { error?: string } | null;
      message = parsed?.error || '';
    } else {
      message = await res.text().catch(() => '');
    }
    throw new ApiError(res.status, message || res.statusText || 'the crawl could not start');
  }
  if (!res.body) throw new ApiError(0, 'This browser cannot stream the crawl');

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  const sse = new SseDecoder();
  const drain = (frames: SseFrame[]) => {
    for (const frame of frames) {
      const event = toCrawlEvent(frame);
      if (event) handlers.onEvent(event);
    }
  };

  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      drain(sse.push(decoder.decode(value, { stream: true })));
    }
    const tail = sse.flush();
    if (tail) drain([tail]);
  } finally {
    // A reader left half-read holds the socket, which keeps the crawl's `close`
    // handler from firing and leaves the design marked as busy on the server.
    reader.releaseLock();
  }
}

export interface SheetTile { file: string; shot: string; url: string; title: string }

export interface SheetMeta {
  tiles: SheetTile[];
  columns: number;
  tileWidth: number;
  tileHeight: number;
  gap: number;
  pad: number;
}

export interface SheetRegion { index: number; left: number; top: number; width: number; height: number }

export interface SheetLayout {
  width: number;
  height: number;
  rows: number;
  columns: number;
  /** Each tile as a percentage box of the image, which is scale-free. */
  regions: SheetRegion[];
}

function headerNumber(headers: { get(name: string): string | null }, name: string, fallback: number, allowZero = false): number {
  const value = Number(headers.get(name));
  if (!Number.isFinite(value)) return fallback;
  if (value > 0) return value;
  return allowZero && value === 0 ? 0 : fallback;
}

/**
 * Read the tile order and geometry the server put in the sheet's headers.
 *
 * `x-shmakk-sheet-tiles` is URI-encoded JSON: a header value cannot carry the
 * commas and quotes of a raw JSON array unescaped.
 */
export function parseSheetHeaders(headers: { get(name: string): string | null }): SheetMeta {
  const raw = headers.get('x-shmakk-sheet-tiles');
  if (!raw) throw new Error('The contact sheet came back without its screen list');
  let tiles: unknown;
  try { tiles = JSON.parse(decodeURIComponent(raw)); } catch { throw new Error('The contact sheet refused its screen list'); }
  if (!Array.isArray(tiles) || !tiles.length) throw new Error('The contact sheet is empty');
  return {
    tiles: tiles.map((tile) => {
      const t = (tile || {}) as Partial<SheetTile>;
      return {
        file: String(t.file ?? ''),
        shot: String(t.shot ?? ''),
        url: String(t.url ?? ''),
        title: String(t.title ?? ''),
      };
    }),
    columns: Math.max(1, Math.round(headerNumber(headers, 'x-shmakk-sheet-columns', 1))),
    tileWidth: headerNumber(headers, 'x-shmakk-sheet-tile-width', 480),
    tileHeight: headerNumber(headers, 'x-shmakk-sheet-tile-height', 300),
    gap: headerNumber(headers, 'x-shmakk-sheet-gap', 12, true),
    pad: headerNumber(headers, 'x-shmakk-sheet-pad', 16, true),
  };
}

/** The image's natural size and one percentage box per tile, pad and gaps included. */
export function sheetLayout(meta: SheetMeta, count = meta.tiles.length): SheetLayout {
  const columns = Math.max(1, meta.columns);
  const rows = Math.max(1, Math.ceil(Math.max(0, count) / columns));
  const width = meta.pad * 2 + columns * meta.tileWidth + (columns - 1) * meta.gap;
  const height = meta.pad * 2 + rows * meta.tileHeight + (rows - 1) * meta.gap;
  const pct = (value: number, total: number) => (total > 0 ? (value / total) * 100 : 0);
  const regions: SheetRegion[] = [];
  for (let i = 0; i < count; i += 1) {
    const col = i % columns;
    const row = Math.floor(i / columns);
    regions.push({
      index: i,
      left: pct(meta.pad + col * (meta.tileWidth + meta.gap), width),
      top: pct(meta.pad + row * (meta.tileHeight + meta.gap), height),
      width: pct(meta.tileWidth, width),
      height: pct(meta.tileHeight, height),
    });
  }
  return { width, height, rows, columns, regions };
}
