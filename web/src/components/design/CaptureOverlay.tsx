import { useCallback, useEffect, useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Camera, ExternalLink, Layers, Loader2, MousePointerClick, Network, X } from 'lucide-react';import { toast } from 'sonner';
import { api } from '@/lib/api';
import { LIVE_CAPTURE_PATH, captureBrowsePath, isConvId } from '@/lib/designApi';
import { streamCrawl, type SheetTile } from '@/lib/crawlStream';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/misc';
import { Switch } from '@/components/ui/switch';
import { Tip } from '@/components/ui/tooltip';
import { CaptureSheet } from '@/components/design/CaptureSheet';
import { LiveBrowser } from '@/components/layout/panels/LiveBrowser';
import { useApp } from '@/store/app';
import { cn } from '@/lib/utils';

interface PageSummary { file: string; url: string; title: string; shot: string | null; captured: boolean }
interface CaptureResult {
  convId: string;
  created: boolean;
  file: string;
  url: string;
  title: string;
  base: string;
  pages: PageSummary[];
  /** The same screen was captured before; nothing was written. */
  unchanged?: boolean;
}
interface CrawlLine { key: string; label: string; phase: 'plan' | 'captured' | 'unchanged' | 'skipped' | 'error' }

/** A crawl in flight, or the report it left behind. */
interface CrawlRun {
  running: boolean;
  /** The index of the state being worked on, out of `total`. */
  done: number;
  total: number;
  /** Newest first: a hundred states would push the browser off the screen. */
  lines: CrawlLine[];
  error: string | null;
  summary: string | null;
}

function phaseTone(phase: CrawlLine['phase']): string {
  if (phase === 'error') return 'text-danger';
  if (phase === 'captured') return 'text-accent';
  if (phase === 'unchanged') return 'text-info';
  return 'text-faint';
}

/**
 * Capture every screen of a flow, one after the other.
 *
 * The site opens in the shared live browser, at full size, right here: the same
 * page the `browser` tool drives, with the person's own pointer and keyboard and
 * a profile that keeps a sign-in. So they sign in where they can see it, open the
 * next screen, press Capture, and repeat for as many screens as the flow has.
 * Each capture is a page in the current design and starts from the browser's
 * cookies and storage, so pages behind the login come out signed in.
 */
export function CaptureOverlay({
  url,
  convId,
  onClose,
}: {
  url: string;
  convId: string | null;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const [host, setHost] = useState('');
  const [target, setTarget] = useState(convId);
  const [autoCapture, setAutoCapture] = useState(false);
  // Where the captures live, for the "open this screen" link.
  const [base, setBase] = useState('');
  // Bumped whenever the design folder changes; the contact sheet refetches on it.
  const [sheetRev, setSheetRev] = useState(0);
  const [sheetCount, setSheetCount] = useState(0);
  const [picked, setPicked] = useState<SheetTile | null>(null);
  const [crawl, setCrawl] = useState<CrawlRun | null>(null);
  // Level 1 follows links and cannot change anything. Anything past that clicks
  // the page, so it is a switch the person has to turn on.
  const [deep, setDeep] = useState(false);

  // The address the browser was opened at is what the flow belongs to; later
  // captures land in whichever design the first one made.
  const open = useMutation({
    mutationFn: (address: string) => api.post<{ host: string; url: string }>(captureBrowsePath(), { url: address }),
    onSuccess: (r) => setHost(r.host),
    onError: (e: Error) => toast.error(e.message),
  });

  // Open the address once per flow. `open` is a fresh object on every render,
  // so depending on it fired the request again after each state update: one
  // mount turned into a steady stream of POSTs, each launching a browser.
  const { mutate: openSite } = open;
  const opened = useRef<string | null>(null);
  useEffect(() => {
    if (!url || opened.current === url) return;
    opened.current = url;
    openSite(url);
  }, [openSite, url]);

  // `auto` is true when the capture came from a click rather than the button,
  // which only changes how much it says: a flow of ten screens does not need
  // ten toasts, and a screen that was already captured needs none.
  const capture = useMutation({
    mutationFn: (_auto: boolean) => api.post<CaptureResult>(LIVE_CAPTURE_PATH, { live: true, convId: target ?? undefined }),
    onSuccess: (r, auto) => {
      setTarget(r.convId);
      setBase(r.base);
      if (r.unchanged) {
        if (!auto) toast.info('That screen is already captured');
      } else {
        setPicked({ file: r.file, shot: '', url: r.url, title: r.title || r.url });
        toast.success(`Captured ${r.file}`);
      }
      // One screen landed in the folder, so the sheet is one screen out of date.
      setSheetRev((v) => v + 1);
      if (r.convId !== convId) void qc.invalidateQueries({ queryKey: ['design-pages', r.convId] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  // One capture at a time: a click that lands while a capture is running is
  // already covered by the next one, since it reads the page as it is by then.
  const pending = useRef(false);
  const autoRef = useRef(autoCapture);
  autoRef.current = autoCapture;
  const hostRef = useRef(host);
  hostRef.current = host;
  const { mutate: runCapture } = capture;
  const takeShot = useCallback((auto: boolean) => {
    if (pending.current || !hostRef.current) return;
    pending.current = true;
    runCapture(auto, { onSettled: () => { pending.current = false; } });
  }, [runCapture]);

  // The browser says when a click has finished loading, so a capture after a
  // click is of the screen the click led to, not of the one it started from.
  const onSettled = useCallback(() => {
    if (autoRef.current) takeShot(true);
  }, [takeShot]);

  // One crawl at a time, and closing the overlay stops it: the server treats a
  // dropped connection as a cancel, so nothing keeps walking the site behind a
  // dialog the person has already closed.
  const crawlAbort = useRef<AbortController | null>(null);
  const targetRef = useRef(target);
  targetRef.current = target;
  const deepRef = useRef(deep);
  deepRef.current = deep;

  const onSheetLoaded = useCallback((count: number) => setSheetCount(count), []);

  const startCrawl = useCallback(() => {
    if (crawlAbort.current) return;
    const ctrl = new AbortController();
    crawlAbort.current = ctrl;
    setCrawl({ running: true, done: 0, total: 0, lines: [], error: null, summary: null });

    const push = (entry: CrawlLine) => setCrawl((state) => (
      state ? { ...state, lines: [entry, ...state.lines].slice(0, 40) } : state
    ));

    void streamCrawl(
      {
        live: true,
        depth: 2,
        // Level 1 is a cheap read of the links on the page. Level 2 clicks, so
        // it gets a smaller cap: every state is a real interaction.
        maxStates: deepRef.current ? 24 : 12,
        safeOnly: !deepRef.current,
        convId: targetRef.current ?? undefined,
      },
      {
        signal: ctrl.signal,
        onEvent: (event) => {
          switch (event.event) {
            case 'start':
              setTarget(event.data.convId);
              setBase(event.data.base);
              return;
            case 'plan':
              setCrawl((state) => (state ? { ...state, total: event.data.states } : state));
              push({
                key: 'plan',
                phase: 'plan',
                label: `${event.data.states} state${event.data.states === 1 ? '' : 's'} reachable${event.data.capped ? `, capped at ${event.data.maxStates}` : ''}`,
              });
              return;
            case 'screen':
              setCrawl((state) => (state ? { ...state, done: event.data.index } : state));
              push({
                key: event.data.state || String(event.data.index),
                phase: event.data.unchanged ? 'unchanged' : 'captured',
                label: event.data.title || event.data.url,
              });
              // A screen landed in the design folder while the crawl runs: the
              // sheet is stale by one. It coalesces, so this is not a request
              // per screen.
              setSheetRev((v) => v + 1);
              return;
            case 'progress':
              push({
                key: event.data.state || String(event.data.index),
                phase: event.data.phase === 'error' ? 'error' : 'skipped',
                label: event.data.error ? `${event.data.url}: ${event.data.error}` : event.data.url,
              });
              return;
            case 'error':
              setCrawl((state) => (state ? { ...state, error: event.data.message } : state));
              return;
            case 'done': {
              const d = event.data;
              setTarget(d.convId);
              if (d.base) setBase(d.base);
              setSheetRev((v) => v + 1);
              void qc.invalidateQueries({ queryKey: ['design-pages', d.convId] });
              const parts = [
                `${d.captured ?? 0} captured`,
                d.unchanged ? `${d.unchanged} already there` : '',
                d.failed ? `${d.failed} failed` : '',
                d.skipped ? `${d.skipped} skipped` : '',
              ].filter(Boolean);
              setCrawl((state) => (state ? {
                ...state,
                summary: d.ok === false ? (d.error || 'The crawl stopped') : parts.join(' · '),
                error: d.ok === false ? (d.error || 'The crawl stopped') : state.error,
              } : state));
              return;
            }
          }
        },
      },
    )
      .catch((e: unknown) => {
        if (ctrl.signal.aborted) return;
        setCrawl((state) => (state ? { ...state, error: e instanceof Error ? e.message : 'The crawl could not start' } : state));
      })
      .finally(() => {
        crawlAbort.current = null;
        setCrawl((state) => (state ? { ...state, running: false } : state));
      });
  }, [qc]);

  // Leaving with a crawl in flight closes its connection, which cancels it.
  useEffect(() => () => {
    crawlAbort.current?.abort();
    crawlAbort.current = null;
  }, []);

  const done = useCallback(() => {
    crawlAbort.current?.abort();
    crawlAbort.current = null;
    if (target && target !== convId) void useApp.getState().openConv(target);
    else if (convId) void qc.invalidateQueries({ queryKey: ['design-pages', convId] });
    onClose();
  }, [target, convId, qc, onClose]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') done(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [done]);

  const crawling = Boolean(crawl?.running);
  const busy = open.isPending || capture.isPending || crawling;
  // A crawl can start a design of its own, so the sheet follows the id the last
  // event reported rather than the one the overlay was opened with.
  const design = isConvId(target) ? target : isConvId(convId) ? convId : null;
  const capturedLabel = sheetCount || crawl?.done || 0;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Capture screens"
      className="fixed inset-0 z-50 flex flex-col bg-black/70 p-2 backdrop-blur-sm sm:p-4"
    >
      <div className="mx-auto flex min-h-0 w-full max-w-6xl flex-1 flex-col overflow-hidden rounded-2xl border border-line bg-panel shadow-2xl">
        <header className="flex shrink-0 flex-wrap items-center gap-2 border-b border-line px-3 py-2">
          <Camera className="size-4 shrink-0 text-accent" />
          <span className="text-[13px] font-medium text-fg">Capture screens</span>
          <span className="min-w-0 truncate text-[12.5px] text-faint">
            {open.isPending
              ? 'Opening the site'
              : host
                ? `in ${host}. Sign in if you need to, then capture a screen or crawl the site.`
                : 'Waiting for the browser'}
          </span>
          {capturedLabel ? (
            <span className="shrink-0 rounded-full bg-accent/10 px-2 py-0.5 text-[11.5px] text-accent">
              {capturedLabel} captured
            </span>
          ) : null}
          <div className="ml-auto flex items-center gap-1.5">
            <Button variant="ghost" size="sm" onClick={done}>
              {capturedLabel ? 'Done' : 'Close'}
            </Button>
            <Tip label="Close">
              <Button variant="ghost" size="icon-sm" aria-label="Close" onClick={done}>
                <X />
              </Button>
            </Tip>
          </div>
        </header>

        <div className="relative min-h-0 flex-1 bg-sunken">
          {open.isPending ? (
            <div className="grid h-full place-items-center gap-3">
              <Spinner className="size-5" />
              <span className="text-[13px] text-dim">Opening {url}</span>
            </div>
          ) : open.isError ? (
            <div className="grid h-full place-items-center px-6 text-center text-[13px] text-dim">
              {open.error instanceof Error ? open.error.message : 'The site could not be opened'}
            </div>
          ) : (
            <LiveBrowser onSettled={onSettled} />
          )}
        </div>

        {crawl ? (
          <div className="shrink-0 border-t border-line bg-panel px-3 py-2">
            <div className="flex items-center gap-2 text-[12.5px]">
              {crawling
                ? <Loader2 className="size-3.5 shrink-0 animate-spin text-accent" />
                : <Network className="size-3.5 shrink-0 text-accent" />}
              <span className="shrink-0 font-medium text-fg">{crawling ? 'Crawling' : 'Crawl'}</span>
              <span className={cn('min-w-0 truncate', crawl.error ? 'text-danger' : 'text-faint')}>
                {crawl.error
                  ? crawl.error
                  : crawl.summary
                    ?? (crawl.total ? `${crawl.done} of ${crawl.total} states` : 'Planning: reading the links on the page')}
              </span>
              <Button variant="ghost" size="sm" className="ml-auto" disabled={crawling} onClick={() => setCrawl(null)}>
                Hide
              </Button>
            </div>
            {crawl.total ? (
              <div
                className="mt-1.5 h-1 overflow-hidden rounded-full bg-line"
                role="progressbar"
                aria-label="Crawl progress"
                aria-valuemin={0}
                aria-valuemax={crawl.total}
                aria-valuenow={Math.min(crawl.done, crawl.total)}
              >
                <div
                  className="h-full rounded-full bg-accent transition-[width] duration-300"
                  style={{ width: `${Math.round((Math.min(crawl.done, crawl.total) / crawl.total) * 100)}%` }}
                />
              </div>
            ) : null}
            {crawl.lines.length ? (
              <ul className="m-0 mt-1.5 grid max-h-20 list-none gap-0.5 overflow-y-auto p-0 text-[12px]">
                {crawl.lines.map((entry, i) => (
                  <li key={`${entry.key}:${i}`} className="flex items-baseline gap-2">
                    <span className={cn('w-16 shrink-0 text-[10.5px] uppercase tracking-wide', phaseTone(entry.phase))}>
                      {entry.phase}
                    </span>
                    <span className="min-w-0 truncate text-dim" title={entry.label}>{entry.label}</span>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : null}

        {design || crawl ? (
          <div className="shrink-0 border-t border-line bg-panel px-3 py-2">
            <div className="flex items-center gap-2">
              <Layers className="size-3.5 shrink-0 text-accent" />
              <span className="shrink-0 text-[12.5px] text-dim">Captured screens</span>
              {sheetCount ? <span className="shrink-0 text-[11.5px] text-faint">{sheetCount}</span> : null}
              {picked ? (
                <>
                  <span className="min-w-0 truncate text-[12px] text-fg">{picked.title || picked.url || picked.file}</span>
                  {base && picked.file ? (
                    <a
                      href={`${base}${picked.file}`}
                      target="_blank"
                      rel="noreferrer"
                      className="ml-auto inline-flex shrink-0 items-center gap-1 text-[12px] text-accent hover:underline"
                    >
                      Open <ExternalLink className="size-3" />
                    </a>
                  ) : null}
                </>
              ) : (
                <span className="ml-auto shrink-0 text-[11.5px] text-faint">Click a screen to pick it</span>
              )}
            </div>
            <div className="mt-1.5 max-h-[32vh] overflow-y-auto">
              <CaptureSheet
                convId={design}
                revision={sheetRev}
                selected={picked?.file ?? null}
                onSelect={setPicked}
                onLoaded={onSheetLoaded}
              />
            </div>
          </div>
        ) : null}

        <footer className="flex shrink-0 flex-wrap items-center gap-2 border-t border-line px-3 py-2">
          <Button variant="primary" disabled={busy || !host} onClick={() => takeShot(false)}>
            {capture.isPending ? <Loader2 className="animate-spin" /> : <Camera />}
            {capture.isPending ? 'Capturing' : 'Capture this screen'}
          </Button>
          <Tip label="Walk the site from the page the browser is on and capture every screen the links reach. It follows links only, so it cannot change anything.">
            <Button variant="default" disabled={busy || !host} onClick={startCrawl}>
              {crawling ? <Loader2 className="animate-spin" /> : <Network />}
              {crawling ? 'Crawling' : 'Crawl this site'}
            </Button>
          </Tip>
          <span className="flex items-center gap-1.5">
            <Switch
              id="crawl-deep"
              checked={deep}
              disabled={busy}
              onCheckedChange={(value) => setDeep(value === true)}
            />
            <Tip label="Level 2. The crawl clicks tab, pill and accordion controls to reach the screens behind them. It stops at 24 states and never clicks anything that reads like sign out, delete or pay, but every step is still a real click: use a test login.">
              <label htmlFor="crawl-deep" className="cursor-pointer text-[12px] text-dim">
                Also click tabs and pills
              </label>
            </Tip>
          </span>
          <Tip label="Capture every screen a click leads to, as soon as the page has loaded">
            <Button
              variant="ghost"
              size="sm"
              aria-pressed={autoCapture}
              className={autoCapture ? 'bg-accent/10 text-accent' : undefined}
              onClick={() => setAutoCapture((v) => !v)}
            >
              <MousePointerClick />
              Capture on each click
            </Button>
          </Tip>
          <span className="text-[12px] text-faint">
            {autoCapture
              ? 'Click through the flow in the browser; each screen is captured as it loads.'
              : sheetCount
                ? 'Pick a screen below, or open the next one in the browser and capture again.'
                : 'Capture as many screens as the flow has, or let the crawl walk the links.'}
          </span>
        </footer>
      </div>
    </div>
  );
}
