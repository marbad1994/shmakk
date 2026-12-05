import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Globe, Loader2, ExternalLink } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { relTime } from '@/lib/utils';
import { useApp } from '@/store/app';
import { useDesign } from '@/store/design';
import { Button } from '@/components/ui/button';
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Field, Input } from '@/components/ui/input';
import { Segmented } from '@/components/ui/misc';

interface CapturedPage { file: string; url: string; title: string; at: number }
interface CaptureResult { convId: string; created: boolean; file: string; url: string; title: string; pages: CapturedPage[] }

/**
 * Capture a web page into a design.
 *
 * The dialog stays open after each capture, so collecting a flow screen by
 * screen is: paste, capture, click through to the next page, paste, capture.
 * The first page lands in a new design named after the page; after that every
 * capture adds a page to the same design.
 */
export function CapturePage() {
  const open = useDesign((s) => s.captureOpen);
  const setOpen = useDesign((s) => s.setCaptureOpen);
  const setPane = useDesign((s) => s.setPane);
  const qc = useQueryClient();
  const activeId = useApp((s) => s.activeId);
  const active = useApp((s) => s.convs.find((c) => c.id === s.activeId));
  const openConv = useApp((s) => s.openConv);
  const refreshConvs = useApp((s) => s.refreshConvs);

  const [url, setUrl] = useState('');
  const [error, setError] = useState<string | null>(null);
  // The design this dialog writes into. Own design conversation by default;
  // cleared when it makes a new one.
  const [designId, setDesignId] = useState<string | null>(null);
  const [target, setTarget] = useState<'current' | 'new'>('current');
  const current = active?.mode === 'design' ? active : null;
  const targetId = designId ?? (target === 'current' && current ? current.id : null);

  const pages = useQuery({
    queryKey: ['design-captures', targetId],
    queryFn: () => api.get<{ captures?: CapturedPage[] }>(`/api/design/${targetId}`),
    enabled: !!targetId && open,
  });
  const captured = pages.data?.captures ?? [];

  const capture = useMutation({
    mutationFn: (address: string) => api.post<CaptureResult>('/api/design-capture', { url: address, convId: targetId }),
    onSuccess: (r) => {
      setError(null);
      setUrl('');
      setDesignId(r.convId);
      void refreshConvs();
      // Open the design so the new page is on screen behind the dialog.
      if (r.created || r.convId !== activeId) void openConv(r.convId);
      setPane('preview');
      void qc.invalidateQueries({ queryKey: ['design-captures', r.convId] });
      void qc.invalidateQueries({ queryKey: ['design', r.convId] });
      toast.success(r.created ? `Started a design from ${r.title}` : `Added ${r.file} to the design`);
    },
    onError: (e: Error) => setError(e.message),
  });

  const reset = () => {
    setUrl('');
    setError(null);
    setDesignId(null);
    setTarget('current');
  };

  const submit = () => {
    const address = url.trim();
    if (!address) { setError('Paste a web address first'); return; }
    const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(address) ? address : `https://${address}`;
    capture.mutate(withScheme);
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (!o) reset(); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Capture a web page</DialogTitle>
          <DialogDescription>
            Snapshot a live page into a design. Scripts are stripped, styles are inlined and the rest of the
            page keeps loading from the site, so the copy looks like the original.
          </DialogDescription>
        </DialogHeader>

        <DialogBody>
          {current && !designId ? (
            <Segmented
              label="Where to save"
              value={target}
              onChange={setTarget}
              fullWidth
              options={[
                { value: 'current', label: `Add to ${current.title}` },
                { value: 'new', label: 'New design' },
              ]}
            />
          ) : null}

          <Field
            label="Page address"
            htmlFor="capture-url"
            hint={targetId ? 'Capture the next page of the flow and it joins the same design.' : 'The page becomes a new design, named after its title.'}
          >
            <div className="flex gap-2">
              <Input
                id="capture-url"
                autoFocus
                value={url}
                spellCheck={false}
                placeholder="https://example.com/pricing"
                disabled={capture.isPending}
                onChange={(e) => { setUrl(e.target.value); setError(null); }}
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); submit(); } }}
              />
              <Button variant="primary" disabled={capture.isPending || !url.trim()} onClick={submit}>
                {capture.isPending ? <Loader2 className="animate-spin" /> : <Globe />}
                {capture.isPending ? 'Capturing' : 'Capture'}
              </Button>
            </div>
          </Field>

          {capture.isPending ? (
            <p className="m-0 text-[13px] text-dim">Loading the page in a headless browser. This takes a few seconds.</p>
          ) : null}
          {error ? <p className="m-0 text-[13px] text-danger" role="alert">{error}</p> : null}

          {captured.length ? (
            <div className="grid gap-1.5">
              <span className="text-[12.5px] font-medium text-dim">Pages in this design</span>
              {captured.map((p) => (
                <div key={p.file} className="flex items-center gap-2 rounded-xl border border-line bg-sunken px-2.5 py-2">
                  <Globe className="size-3.5 shrink-0 text-faint" />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[13px] font-medium">{p.title || p.file}</div>
                    <a
                      href={p.url}
                      target="_blank"
                      rel="noreferrer noopener"
                      className="flex items-center gap-1 truncate text-[12px] text-faint hover:text-fg"
                    >
                      <span className="truncate">{p.url}</span>
                      <ExternalLink className="size-3 shrink-0" />
                    </a>
                  </div>
                  <div className="shrink-0 text-right text-[11.5px] text-faint">
                    <div>{p.file}</div>
                    <div>{p.at ? relTime(p.at) : ''}</div>
                  </div>
                </div>
              ))}
            </div>
          ) : null}
        </DialogBody>

        <DialogFooter>
          <Button variant="ghost" onClick={() => { setOpen(false); reset(); }}>Done</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
