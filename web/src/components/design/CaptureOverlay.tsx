import { useCallback, useEffect, useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Camera, Globe, Loader2, MousePointerClick, X } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { LIVE_CAPTURE_PATH, captureBrowsePath } from '@/lib/designApi';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/misc';
import { Tip } from '@/components/ui/tooltip';
import { LiveBrowser } from '@/components/layout/panels/LiveBrowser';
import { useApp } from '@/store/app';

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
interface Shot { file: string; label: string; src: string | null }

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
  const [shots, setShots] = useState<Shot[]>([]);
  const [target, setTarget] = useState(convId);
  const [autoCapture, setAutoCapture] = useState(false);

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
      if (r.unchanged) {
        if (!auto) toast.info('That screen is already captured');
      } else {
        const shot = r.pages.find((p) => p.file === r.file);
        setShots((prev) => [...prev, { file: r.file, label: r.title || r.url, src: shot && shot.shot ? `${r.base}${shot.shot}` : null }]);
        toast.success(`Captured ${r.file}`);
      }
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

  const done = useCallback(() => {
    if (target && target !== convId) void useApp.getState().openConv(target);
    else if (convId) void qc.invalidateQueries({ queryKey: ['design-pages', convId] });
    onClose();
  }, [target, convId, qc, onClose]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') done(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [done]);

  const busy = open.isPending || capture.isPending;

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
                ? `in ${host}. Sign in if you need to, then open each screen and capture it.`
                : 'Waiting for the browser'}
          </span>
          {shots.length ? (
            <span className="shrink-0 rounded-full bg-accent/10 px-2 py-0.5 text-[11.5px] text-accent">
              {shots.length} captured
            </span>
          ) : null}
          <div className="ml-auto flex items-center gap-1.5">
            <Button variant="ghost" size="sm" onClick={done}>
              {shots.length ? 'Done' : 'Close'}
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

        <footer className="flex shrink-0 flex-wrap items-center gap-2 border-t border-line px-3 py-2">
          <Button variant="primary" disabled={busy || !host} onClick={() => takeShot(false)}>
            {capture.isPending ? <Loader2 className="animate-spin" /> : <Camera />}
            {capture.isPending ? 'Capturing' : 'Capture this screen'}
          </Button>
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
              : shots.length
                ? 'Open the next screen in the browser, then capture again.'
                : 'Capture as many screens as the flow has.'}
          </span>

          {shots.length ? (
            <ul className="m-0 ml-auto flex list-none items-center gap-1.5 overflow-x-auto p-0">
              {shots.map((s, i) => (
                <li key={`${s.file}-${i}`} className="shrink-0">
                  <Tip label={s.label}>
                    <span className="block h-9 w-14 overflow-hidden rounded border border-line bg-panel">
                      {s.src ? (
                        <img src={s.src} alt={s.label} className="h-full w-full object-cover object-top" />
                      ) : (
                        <Globe className="m-auto mt-2.5 size-4 text-faint" />
                      )}
                    </span>
                  </Tip>
                </li>
              ))}
            </ul>
          ) : null}
        </footer>
      </div>
    </div>
  );
}
