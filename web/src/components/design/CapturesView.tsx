import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, ExternalLink, Globe, Loader2, LogIn, RefreshCw, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { DESIGN_SESSIONS_PATH, designPagesPath, designSessionPath, designPath, isConvId } from '@/lib/designApi';
import { relTime } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/input';
import { Empty, Spinner } from '@/components/ui/misc';
import { Tip } from '@/components/ui/tooltip';
import { useApp } from '@/store/app';

interface PageSummary { file: string; url: string; title: string; at: number; shot: string | null; captured: boolean }
interface PagesResponse { convId: string; title: string; base: string; pages: PageSummary[] }
interface CaptureSession { host: string; cookies: number; savedAt: number }

function hostOf(url: string): string {
  try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; }
}

// The name a file is shown and edited under: its path minus the extension.
function baseName(file: string): string {
  return file.replace(/\.[a-z0-9]+$/i, '');
}

/**
 * Every page the current design owns, as a grid.
 *
 * A design is one conversation: open the chat and its pages are here, whether
 * the agent wrote them or they were captured from a live site. New captures
 * always land in this design, so there is no "save into" choice to make.
 */
export function CapturesView({ convId }: { convId: string | null }) {
  const qc = useQueryClient();

  const [url, setUrl] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ file: string } | null>(null);
  const [draft, setDraft] = useState('');

  const pagesQuery = useQuery({
    queryKey: ['design-pages', convId],
    queryFn: () => api.get<PagesResponse>(designPagesPath(convId)),
    enabled: isConvId(convId),
  });
  const sessionsQuery = useQuery({
    queryKey: ['design-sessions'],
    queryFn: () => api.get<{ sessions: CaptureSession[] }>(DESIGN_SESSIONS_PATH),
  });
  const pages = pagesQuery.data?.pages ?? [];
  const base = pagesQuery.data?.base ?? '';
  const title = pagesQuery.data?.title ?? '';
  const sessions = sessionsQuery.data?.sessions ?? [];

  const signedIn = (host: string) => sessions.some((s) => s.host === host);
  const designHost = hostOf(pages.find((p) => p.captured)?.url || '');

  // A capture does not need a design to exist first: without a conversation the
  // server starts one named after the page and hands back its id, which is what
  // the studio then switches to.
  const capture = useMutation({
    mutationFn: (address: string) => api.post<{ convId: string; created: boolean; file: string; title: string }>('/api/design-capture', {
      url: address,
      convId: isConvId(convId) ? convId : undefined,
    }),
    onSuccess: async (r) => {
      setError(null);
      setUrl('');
      toast.success(`${r.created ? 'Started a design with' : 'Added'} ${r.file}`);
      if (r.convId !== convId) await useApp.getState().openConv(r.convId);
      else void qc.invalidateQueries({ queryKey: ['design-pages', convId] });
    },
    onError: (e: Error) => setError(e.message),
  });

  // Signing in happens in the browser pane on the right, on the page the agent
  // drives. The cookies it collects are what the next capture starts from.
  const login = useMutation({
    mutationFn: (address: string) => api.post<{ host: string; url: string }>('/api/design-login', { url: address }),
    onSuccess: (r) => {
      toast.info(`Sign in to ${r.host} in the browser on the right, then capture the page.`);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const rename = useMutation({
    mutationFn: ({ file, name: next }: { file: string; name: string }) =>
      api.patch<{ ok: boolean; file: string }>(designPath(convId, '/page'), { file, name: next }),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ['design-pages', convId] }); },
    onError: (e: Error) => toast.error(e.message),
  });

  const delPage = useMutation({
    mutationFn: (file: string) => api.del<{ ok: boolean }>(`${designPath(convId, '/page')}?file=${encodeURIComponent(file)}`),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ['design-pages', convId] }); toast.success('Deleted'); },
    onError: (e: Error) => toast.error(e.message),
  });

  const forget = useMutation({
    mutationFn: (host: string) => api.del(designSessionPath(host)),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ['design-sessions'] }); toast.success('Cookies deleted'); },
    onError: (e: Error) => toast.error(e.message),
  });

  const submit = () => {
    const address = url.trim();
    if (!address) { setError('Paste a web address first'); return; }
    capture.mutate(/^[a-z][a-z0-9+.-]*:\/\//i.test(address) ? address : `https://${address}`);
  };

  const begin = (page: PageSummary) => {
    setEditing({ file: page.file });
    setDraft(baseName(page.file));
  };
  const commit = () => {
    if (!editing) return;
    const next = draft.trim();
    const file = editing.file;
    setEditing(null);
    if (!next || next === baseName(file)) return;
    rename.mutate({ file, name: next });
  };
  const cancel = () => setEditing(null);

  const ready = isConvId(convId);
  const host = hostOf(url.trim() ? (/^[a-z][a-z0-9+.-]*:\/\//i.test(url.trim()) ? url.trim() : `https://${url.trim()}`) : '');

  return (
    <div className="flex h-full min-h-0 flex-col bg-sunken">
      <div className="flex min-h-11 shrink-0 flex-wrap items-center gap-2 border-b border-line bg-panel px-3 py-1.5">
        <Globe className="size-4 shrink-0 text-accent" />
        <span className="text-[13px] font-medium text-fg">Pages</span>
        <span className="min-w-0 truncate text-[12.5px] text-faint">
          {!ready ? 'Capture a page to start a design' : pages.length ? `${pages.length} page${pages.length === 1 ? '' : 's'} in ${title || 'this design'}` : 'Nothing here yet'}
        </span>
        {(pagesQuery.isFetching || sessionsQuery.isFetching) ? <Spinner className="size-3" /> : null}
        <div className="ml-auto">
          <Tip label="Fetch again">
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Fetch again"
              onClick={() => { void pagesQuery.refetch(); void sessionsQuery.refetch(); }}
            >
              <RefreshCw />
            </Button>
          </Tip>
        </div>
      </div>

      <div className="flex flex-wrap items-end gap-2 border-b border-line bg-panel px-3 pb-3 pt-2">
        <Field label="Page address" htmlFor="capture-url" className="min-w-52 flex-1">
          <Input
            id="capture-url"
            value={url}
            spellCheck={false}
            placeholder="https://example.com/pricing"
            disabled={capture.isPending}
            onChange={(e) => { setUrl(e.target.value); setError(null); }}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); submit(); } }}
          />
        </Field>
        <Button variant="primary" disabled={capture.isPending || !url.trim()} onClick={submit}>
          {capture.isPending ? <Loader2 className="animate-spin" /> : <Globe />}
          {capture.isPending ? 'Capturing' : 'Capture'}
        </Button>
        <Tip label="Open the site in the browser beside the chat and sign in there. Captures then include the pages behind its login.">
          <Button
            variant="ghost"
            disabled={!host || login.isPending}
            onClick={() => login.mutate(/^[a-z][a-z0-9+.-]*:\/\//i.test(url.trim()) ? url.trim() : `https://${url.trim()}`)}
          >
            {login.isPending ? <Loader2 className="animate-spin" /> : <LogIn />}
            {host && signedIn(host) ? 'Sign in again' : 'Sign in'}
          </Button>
        </Tip>
      </div>

      {error ? <p className="m-0 shrink-0 bg-danger/10 px-3 py-2 text-[13px] text-danger" role="alert">{error}</p> : null}

      <div className="min-h-0 flex-1 overflow-y-auto p-3">
        {!ready ? (
          <div className="mx-auto max-w-xl pt-10">
            <Empty icon={<Globe />} title="Nothing captured yet">
              Paste an address above and capture it. The page starts a design here, with its markup, styles and a thumbnail.
            </Empty>
          </div>
        ) : pagesQuery.isPending ? (
          <div className="grid place-content-center justify-items-center gap-3 py-16 text-center text-dim">
            <Spinner className="size-5" />
            <span className="text-[13px]">Loading pages…</span>
          </div>
        ) : pages.length === 0 ? (
          <div className="mx-auto max-w-xl pt-10">
            <Empty icon={<Globe />} title="No pages yet">
              Capture a page above, or ask the agent to write one. Every page ends up here, in the design you opened.
            </Empty>
          </div>
        ) : (
          <div className="mx-auto flex max-w-5xl flex-col gap-5">
            <section aria-label={title || 'Design pages'} className="grid gap-2">
              <header className="flex min-w-0 items-center gap-2">
                <h2 className="min-w-0 truncate text-[13px] font-semibold text-fg">{title || 'Design'}</h2>
                <span className="shrink-0 rounded-full bg-line/60 px-1.5 py-0.5 text-[11.5px] text-dim">{pages.length}</span>
                {designHost ? (
                  signedIn(designHost) ? (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-accent/10 px-2 py-0.5 text-[11.5px] text-accent">
                      <Check className="size-3" /> signed in to {designHost}
                    </span>
                  ) : (
                    <Tip label={`Sign in to ${designHost} in the browser pane`}>
                      <Button size="sm" variant="ghost" disabled={login.isPending} onClick={() => login.mutate(pages.find((p) => p.captured)!.url)}>
                        <LogIn /> Sign in
                      </Button>
                    </Tip>
                  )
                ) : null}
              </header>

              <div className="grid gap-2.5 [grid-template-columns:repeat(auto-fill,minmax(180px,1fr))]">
                {pages.map((p) => (
                  <figure key={p.file} className="m-0 overflow-hidden rounded-xl border border-line bg-panel">
                    {p.captured && p.shot ? (
                      <a
                        href={`${base}${p.file}`}
                        target="_blank"
                        rel="noreferrer noopener"
                        className="block aspect-[16/10] overflow-hidden bg-sunken"
                        aria-label={`Open ${p.file}`}
                      >
                        <img src={`${base}${p.shot}`} alt="" loading="lazy" className="h-full w-full object-cover object-top transition-transform duration-300 hover:scale-[1.02]" />
                      </a>
                    ) : (
                      <div className="aspect-[16/10] overflow-hidden bg-sunken">
                        <iframe
                          src={`${base}${p.file}`}
                          title={`Preview of ${p.file}`}
                          loading="lazy"
                          className="pointer-events-none h-full w-full border-0"
                        />
                      </div>
                    )}
                    <figcaption className="grid gap-0.5 px-2.5 py-2">
                      {editing && editing.file === p.file ? (
                        <Input
                          autoFocus
                          aria-label="Page name"
                          value={draft}
                          className="h-7 text-[13px]"
                          onChange={(e) => setDraft(e.target.value)}
                          onBlur={commit}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') { e.preventDefault(); commit(); }
                            if (e.key === 'Escape') { e.preventDefault(); cancel(); }
                          }}
                        />
                      ) : (
                        <button
                          type="button"
                          title="Rename"
                          onClick={() => begin(p)}
                          className="w-full truncate text-left text-[13px] font-medium text-fg hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
                        >
                          {p.file}
                        </button>
                      )}
                      <div className="flex items-center gap-1.5 text-[11.5px] text-faint">
                        {p.captured ? (
                          <>
                            <span className="min-w-0 truncate">{p.title || hostOf(p.url)}</span>
                            {p.at ? <span className="shrink-0">· {relTime(p.at)}</span> : null}
                            {p.url ? (
                              <a
                                href={p.url}
                                target="_blank"
                                rel="noreferrer noopener"
                                aria-label={`Open the live site for ${p.file}`}
                                className="ml-auto shrink-0 rounded p-1 text-faint hover:bg-hover hover:text-fg"
                              >
                                <Globe className="size-3" />
                              </a>
                            ) : null}
                          </>
                        ) : (
                          <>
                            <span>Studio page</span>
                            <a
                              href={`${base}${p.file}`}
                              target="_blank"
                              rel="noreferrer noopener"
                              aria-label={`Open ${p.file}`}
                              className="ml-auto shrink-0 rounded p-1 text-faint hover:bg-hover hover:text-fg"
                            >
                              <ExternalLink className="size-3" />
                            </a>
                          </>
                        )}
                        <Tip label="Delete page">
                          <Button variant="ghost" size="icon-sm" aria-label={`Delete ${p.file}`} onClick={() => delPage.mutate(p.file)}>
                            <Trash2 />
                          </Button>
                        </Tip>
                      </div>
                    </figcaption>
                  </figure>
                ))}
              </div>
            </section>

            {sessions.length ? (
              <section aria-label="Signed-in sites" className="grid gap-1.5 border-t border-line pt-3">
                <h2 className="m-0 text-[12.5px] font-medium text-dim">Signed-in sites</h2>
                <ul className="m-0 flex list-none flex-wrap gap-1.5 p-0">
                  {sessions.map((s) => (
                    <li key={s.host} className="flex items-center gap-1.5 rounded-full border border-line bg-panel px-2 py-1 text-[12px]">
                      <Check className="size-3 text-accent" />
                      <span className="text-fg">{s.host}</span>
                      <span className="text-faint">{s.cookies} cookies</span>
                      <Button size="icon-sm" variant="ghost" aria-label={`Delete cookies for ${s.host}`} onClick={() => forget.mutate(s.host)}>
                        <X />
                      </Button>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
          </div>
        )}
      </div>
    </div>
  );
}
