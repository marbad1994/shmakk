import { useEffect, useMemo, useRef, useState } from 'react';
import { ImageOff, Loader2 } from 'lucide-react';
import { crawlSheetPath, isConvId } from '@/lib/designApi';
import { parseSheetHeaders, sheetLayout, type SheetMeta, type SheetTile } from '@/lib/crawlStream';
import { cn } from '@/lib/utils';

/** A reload inside this window is folded into the next one. */
const COALESCE_MS = 1200;

/**
 * Every captured screen as one image, with each tile its own button.
 *
 * The alternative was a thumbnail request per screen, which a crawl turns into
 * dozens of requests and dozens of decodes. Here the server composes the sheet
 * once and puts the tile order and geometry in the response headers, so a tile
 * is a percentage box over the image: it stays aligned at any width, and the
 * buttons are real buttons, reachable with Tab and arrow keys like any other.
 *
 * `revision` is the caller's "the design folder changed" counter. Refreshes are
 * coalesced, because a crawl emits a screen roughly every second and composing
 * the sheet on every one of them is exactly the cost this component avoids.
 */
export function CaptureSheet({
  convId,
  revision,
  selected,
  onSelect,
  onLoaded,
}: {
  convId: string | null;
  revision: number;
  selected: string | null;
  onSelect: (tile: SheetTile) => void;
  onLoaded?: (count: number) => void;
}) {
  const [meta, setMeta] = useState<SheetMeta | null>(null);
  const [src, setSrc] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  // The object URL outlives the effect that made it, so it is revoked by hand.
  const objectUrl = useRef<string | null>(null);
  const lastLoad = useRef(0);
  useEffect(() => () => {
    if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
    objectUrl.current = null;
  }, []);

  useEffect(() => {
    if (!isConvId(convId)) {
      setMeta(null);
      setSrc(null);
      setError(null);
      return;
    }
    let dead = false;
    const ctrl = new AbortController();

    const load = async () => {
      lastLoad.current = Date.now();
      setLoading(true);
      try {
        const res = await fetch(crawlSheetPath(convId), { credentials: 'same-origin', signal: ctrl.signal });
        if (!res.ok) {
          const type = res.headers.get('content-type') || '';
          const detail = type.includes('json')
            ? ((await res.json().catch(() => null)) as { error?: string } | null)?.error
            : await res.text().catch(() => '');
          throw new Error(detail || (res.status === 404 ? 'No screens captured yet' : res.statusText || 'The contact sheet could not be loaded'));
        }
        const next = parseSheetHeaders(res.headers);
        const blob = await res.blob();
        if (dead) return;
        const url = URL.createObjectURL(blob);
        if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
        objectUrl.current = url;
        setMeta(next);
        setSrc(url);
        setError(null);
        onLoaded?.(next.tiles.length);
      } catch (e) {
        if (dead || ctrl.signal.aborted) return;
        setMeta(null);
        setSrc(null);
        setError(e instanceof Error ? e.message : 'The contact sheet could not be loaded');
        onLoaded?.(0);
      } finally {
        if (!dead) setLoading(false);
      }
    };

    // Trailing throttle: each new revision cancels the pending load, so a burst
    // of screens costs one composition, not one per screen.
    const wait = Math.max(0, COALESCE_MS - (Date.now() - lastLoad.current));
    let timer: ReturnType<typeof setTimeout> | null = null;
    if (wait > 0) timer = setTimeout(() => { void load(); }, wait);
    else void load();

    return () => {
      dead = true;
      ctrl.abort();
      if (timer) clearTimeout(timer);
    };
    // `onLoaded` is expected to be stable (useCallback); re-running on a new
    // function identity would refetch the sheet on every parent render.
  }, [convId, revision, onLoaded]);

  const layout = useMemo(() => (meta ? sheetLayout(meta) : null), [meta]);

  if (error) {
    return (
      <div className="flex items-center gap-2 rounded-lg border border-dashed border-line-strong px-3 py-4 text-[12.5px] text-faint">
        <ImageOff className="size-4 shrink-0" />
        <span className="min-w-0">{error}</span>
      </div>
    );
  }

  if (!meta || !src || !layout) {
    return (
      <div className="flex items-center gap-2 rounded-lg border border-dashed border-line-strong px-3 py-3 text-[12.5px] text-faint">
        <Loader2 className={cn('size-3.5 shrink-0', loading && 'animate-spin text-accent')} />
        <span className="min-w-0">{loading ? 'Composing the contact sheet' : 'No screens captured yet'}</span>
      </div>
    );
  }

  return (
    <div
      className="relative overflow-hidden rounded-lg border border-line bg-sunken"
      style={{ aspectRatio: `${layout.width} / ${layout.height}` }}
    >
      <img
        src={src}
        alt={`${meta.tiles.length} captured screen${meta.tiles.length === 1 ? '' : 's'}`}
        className="absolute inset-0 h-full w-full"
        draggable={false}
      />
      {layout.regions.map((region) => {
        const tile = meta.tiles[region.index];
        if (!tile) return null;
        const on = Boolean(selected) && selected === tile.file;
        return (
          <button
            key={`${tile.file}:${region.index}`}
            type="button"
            onClick={() => onSelect(tile)}
            aria-pressed={on}
            aria-label={tile.title || tile.url || tile.file}
            title={tile.title || tile.url || tile.file}
            className={cn(
              'absolute rounded-[3px] outline-none transition-colors',
              'hover:bg-accent/25 focus-visible:bg-accent/25 focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-0',
              on && 'bg-accent/15 ring-2 ring-accent',
            )}
            style={{
              left: `${region.left}%`,
              top: `${region.top}%`,
              width: `${region.width}%`,
              height: `${region.height}%`,
            }}
          />
        );
      })}
      {loading ? (
        <span className="pointer-events-none absolute right-1.5 top-1.5 rounded-full bg-black/60 px-2 py-0.5 text-[11px] text-white">
          Updating
        </span>
      ) : null}
    </div>
  );
}
