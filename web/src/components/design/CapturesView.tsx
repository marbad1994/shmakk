import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowUpRight, Check, ExternalLink, Globe, Loader2, LogIn, RefreshCw, X } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { relTime } from '@/lib/utils';
import { useApp } from '@/store/app';
import { useDesign } from '@/store/design';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/input';
import { Empty, Spinner } from '@/components/ui/misc';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tip } from '@/components/ui/tooltip';

export interface CapturedPage { file: string; url: string; title: string; at: number; shot: string | null }
interface DesignCaptures { convId: string; title: string; at: number; base: string; pages: CapturedPage[] }
interface CaptureSession { host: string; cookies: number; savedAt: number }
interface Overview { designs: DesignCaptures[]; sessions: CaptureSession[] }

function hostOf(url: string): string {
  try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; }
}

/**
 * All captured pages, as a grid.
 *
 * This is the overview, not a dialog: you come here to see what has been
 * collected, rename a page so the flow reads properly, sign in to a site (in
 * the browser pane beside the chat) and capture the pages behind its login. One design is one site (or one flow);
 * its pages sit next to each other in a row of tiles.
 */
export function CapturesView() {
  const qc = useQueryClient();
  const setPane = useDesign((s) => s.setPane);
  const convs = useApp((s) => s.convs);
  const openConv = useApp((s) => s.openConv);
  const refreshConvs = useApp((s) => s.refreshConvs);

  const [url, setUrl] = useState('');
  const [target, setTarget] = useState('new');
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ convId: string; file: string } | null>(null);
  const [draft, setDraft] = useState('');

  const overview = useQuery({
    queryKey: ['design-captures'],
    queryFn: () => api.get<Overview>('/api/design-captures'),
  });
  const designs = overview.data?.designs ?? [];
  const sessions = overview.data?.sessions ?? [];

  const designTargets = useMemo(() => convs.filter((c) => c.mode === 'design'), [convs]);
  const signedIn = (host: string) => sessions.some((s) => s.host === host);

  const capture = useMutation({
    mutationFn: (address: string) => api.post<{ convId: string; created: boolean; file: string; title: string }>('/api/design-capture', {
      url: address,
      convId: target === 'new' ? undefined : target,
    }),
    onSuccess: (r) => {
      setError(null);
      setUrl('');
      // The next capture belongs to the design this one just created.
      if (r.created) setTarget(r.convId);
      void refreshConvs();
      void qc.invalidateQueries({ queryKey: ['design-captures'] });
      toast.success(r.created ? `Started a design from ${r.title}` : `Added ${r.file}`);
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
    mutationFn: ({ convId, file, title }: { convId: string; file: string; title: string }) =>
      api.patch(`/api/design/${convId}/capture`, { file, title }),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ['design-captures'] }); },
    onError: (e: Error) => toast.error(e.message),
  });

  const forget = useMutation({
    mutationFn: (host: string) => api.del(`/api/design-sessions/${encodeURIComponent(host)}`),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ['design-captures'] }); toast.success('Cookies deleted'); },
    onError: (e: Error) => toast.error(e.message),
  });

  const submit = () => {
    const address = url.trim();
    if (!address) { setError('Paste a web address first'); return; }
    const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(address) ? address : `https://${address}`;
    capture.mutate(withScheme);
  };

  const begin = (convId: string, page: CapturedPage) => {
    setEditing({ convId, file: page.file });
    setDraft(page.title || page.file);
  };
  const commit = () => {
    if (!editing) return;
    const title = draft.trim();
    setEditing(null);
    rename.mutate({ ...editing, title });
  };
  const cancel = () => setEditing(null);

  const host = hostOf(url.trim() ? (/^[a-z][a-z0-9+.-]*:\/\//i.test(url.trim()) ? url.trim() : `https://${url.trim()}`) : '');

  return (
    <div className="flex h-full min-h-0 flex-col bg-sunken">
      <div className="flex min-h-11 shrink-0 flex-wrap items-center gap-2 border-b border-line bg-panel px-3 py-1.5">
        <Globe className="size-4 shrink-0 text-accent" />
        <span className="text-[13px] font-medium text-fg">Captured pages</span>
        <span className="min-w-0 truncate text-[12.5px] text-faint">
          {designs.length ? `${designs.reduce((n, d) => n + d.pages.length, 0)} pages in ${designs.length} design${designs.length === 1 ? '' : 's'}` : 'Nothing captured yet'}
        </span>
        {overview.isFetching ? <Spinner className="size-3" /> : null}
        <div className="ml-auto">
          <Tip label="Fetch again">
            <Button variant="ghost" size="icon-sm" aria-label="Fetch again" onClick={() => { void overview.refetch(); }}>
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
        <Field label="Save into" className="w-56">
          <Select value={target} onValueChange={setTarget}>
            <SelectTrigger aria-label="Save into"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="new">New design</SelectItem>
              {designTargets.map((c) => <SelectItem key={c.id} value={c.id}>{c.title}</SelectItem>)}
            </SelectContent>
          </Select>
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
        {overview.isPending ? (
          <div className="grid place-content-center justify-items-center gap-3 py-16 text-center text-dim">
            <Spinner className="size-5" />
            <span className="text-[13px]">Loading captures…</span>
          </div>
        ) : designs.length === 0 ? (
          <div className="mx-auto max-w-xl pt-10">
            <Empty icon={<Globe />} title="No pages captured yet">
              Paste a page address above. The first one starts a design, and every capture after that adds a page to
              the design you pick, so a whole flow ends up in one place.
            </Empty>
          </div>
        ) : (
          <div className="mx-auto flex max-w-5xl flex-col gap-5">
            {designs.map((d) => {
              const designHost = hostOf(d.pages[0]?.url || '');
              return (
                <section key={d.convId} aria-label={d.title} className="grid gap-2">
                  <header className="flex min-w-0 items-center gap-2">
                    <h2 className="min-w-0 truncate text-[13px] font-semibold text-fg">{d.title || 'Design'}</h2>
                    <span className="shrink-0 rounded-full bg-line/60 px-1.5 py-0.5 text-[11.5px] text-dim">{d.pages.length}</span>
                    {designHost ? (
                      signedIn(designHost) ? (
                        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-accent/10 px-2 py-0.5 text-[11.5px] text-accent">
                          <Check className="size-3" /> signed in to {designHost}
                        </span>
                      ) : null
                    ) : null}
                    <div className="ml-auto flex shrink-0 items-center gap-1">
                      {designHost ? (
                        <Tip label={signedIn(designHost) ? `Sign in to ${designHost} again in the browser pane` : `Sign in to ${designHost} in the browser pane`}>
                          <Button
                            size="sm"
                            variant="ghost"
                            disabled={login.isPending}
                            onClick={() => login.mutate(d.pages[0].url)}
                          >
                            <LogIn /> Sign in
                          </Button>
                        </Tip>
                      ) : null}
                      <Button size="sm" variant="ghost" onClick={() => { void openConv(d.convId); setPane('preview'); }}>
                        <ArrowUpRight /> Open
                      </Button>
                    </div>
                  </header>

                  <div className="grid gap-2.5 [grid-template-columns:repeat(auto-fill,minmax(180px,1fr))]">
                    {d.pages.map((p) => (
                      <figure key={p.file} className="m-0 overflow-hidden rounded-xl border border-line bg-panel">
                        <a
                          href={`${d.base}${p.file}`}
                          target="_blank"
                          rel="noreferrer noopener"
                          className="block aspect-[16/10] overflow-hidden bg-sunken"
                          aria-label={`Open ${p.title || p.file}`}
                        >
                          {p.shot ? (
                            <img src={`${d.base}${p.shot}`} alt="" loading="lazy" className="h-full w-full object-cover object-top transition-transform duration-300 hover:scale-[1.02]" />
                          ) : (
                            <span className="grid h-full place-items-center text-faint"><Globe className="size-6" /></span>
                          )}
                        </a>
                        <figcaption className="grid gap-0.5 px-2.5 py-2">
                          {editing && editing.convId === d.convId && editing.file === p.file ? (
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
                              title="Click to rename"
                              onClick={() => begin(d.convId, p)}
                              className="w-full truncate text-left text-[13px] font-medium text-fg hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
                            >
                              {p.title || p.file}
                            </button>
                          )}
                          <div className="flex items-center gap-1.5 text-[11.5px] text-faint">
                            <span className="truncate">{hostOf(p.url)}</span>
                            {p.at ? <span className="shrink-0">· {relTime(p.at)}</span> : null}
                            <a
                              href={p.url}
                              target="_blank"
                              rel="noreferrer noopener"
                              aria-label={`Open ${p.url} in a new tab`}
                              className="ml-auto shrink-0 hover:text-fg"
                            >
                              <ExternalLink className="size-3" />
                            </a>
                          </div>
                        </figcaption>
                      </figure>
                    ))}
                  </div>
                </section>
              );
            })}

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
