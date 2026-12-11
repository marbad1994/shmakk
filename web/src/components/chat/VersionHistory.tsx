import { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Check, Eye, GitBranch, History, RotateCcw } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { relTime } from '@/lib/utils';
import { useApp } from '@/store/app';
import { useDesign } from '@/store/design';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/misc';
import { Tip } from '@/components/ui/tooltip';

interface DesignData {
  base: string; dir: string;
  files: { path: string; size: number; previewable: boolean }[];
  versions: { n: number; at: number; note: string; files: string[]; actor?: string }[];
}

/**
 * Every snapshot of a design conversation. A row opens that step in the studio
 * (the preview switches to it), branches from it, or restores it as the working
 * copy. Restoring snapshots the current files first, so nothing is lost.
 */
export function VersionHistory({ convId, running }: { convId: string | null; running: boolean }) {
  const qc = useQueryClient();
  const tick = useApp((s) => (convId ? s.designTick[convId] || 0 : 0));
  const previewVersion = useDesign((s) => s.previewVersion);
  const setPreviewVersion = useDesign((s) => s.setPreviewVersion);
  const setPane = useDesign((s) => s.setPane);
  const [data, setData] = useState<DesignData | null>(null);

  useEffect(() => {
    setData(null);
    if (!convId) return;
    let alive = true;
    void (async () => {
      try { const d = await api.get<DesignData>(`/api/design/${convId}`); if (alive) setData(d); }
      catch (e) { if (alive) toast.error((e as Error).message); }
    })();
    return () => { alive = false; };
  }, [convId, tick]);

  const refresh = () => { void qc.invalidateQueries({ queryKey: ['design', convId] }); };

  const restore = useMutation({
    mutationFn: (version: number) => api.post(`/api/design/${convId}/restore`, { version }),
    onSuccess: (_d, version) => { toast.success(`Restored version ${version}`); setPreviewVersion(null); refresh(); },
    onError: (e: Error) => toast.error(e.message),
  });
  const branch = useMutation({
    mutationFn: (version: number) => api.post<{ version: number }>(`/api/design/${convId}/branch`, { version }),
    onSuccess: (d) => { toast.success(`Branched into version ${d.version}`); setPreviewVersion(null); refresh(); },
    onError: (e: Error) => toast.error(e.message),
  });

  if (!convId) {
    return <div className="grid h-full place-content-center bg-sunken p-8 text-center text-dim">Open a design conversation to see its versions.</div>;
  }

  const versions = [...(data?.versions ?? [])].reverse();
  const busy = running || restore.isPending || branch.isPending;

  const open = (version: number | null) => {
    setPreviewVersion(version);
    setPane('preview');
  };

  return (
    <div className="flex h-full min-h-0 flex-col bg-sunken">
      <div className="flex min-h-11 shrink-0 items-center gap-2 border-b border-line bg-panel px-3 py-1.5">
        <History className="size-4 shrink-0 text-violet" />
        <span className="text-[13px] font-medium text-fg">Version control</span>
        <span className="truncate text-[12.5px] text-faint">Every snapshot, newest first. Open one in the studio.</span>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-3">
        {!data ? (
          <div className="grid place-content-center justify-items-center gap-3 py-16 text-center text-dim">
            <Spinner className="size-5" />
            <span className="text-[13px]">Loading versions…</span>
          </div>
        ) : (
          <ul className="mx-auto flex max-w-3xl flex-col gap-1.5">
            <li>
              <div className={`flex items-center gap-2 rounded-lg border px-3 py-2 ${previewVersion === null ? 'border-accent/40 bg-accent/5' : 'border-line bg-panel'}`}>
                <span className="grid size-6 shrink-0 place-items-center rounded-full bg-accent/10 text-accent"><Check className="size-3.5" /></span>
                <div className="grid min-w-0 flex-1">
                  <span className="truncate text-[13px] font-medium text-fg">Working copy</span>
                  <span className="truncate text-[12px] text-faint">{data.files.length} file{data.files.length === 1 ? '' : 's'} in the studio right now</span>
                </div>
                <Button size="sm" variant={previewVersion === null ? 'default' : 'ghost'} onClick={() => open(null)}>Open</Button>
              </div>
            </li>
            {versions.length === 0 ? (
              <li className="rounded-lg border border-dashed border-line px-3 py-8 text-center text-[13px] text-dim">
                No snapshots yet. They appear here after each design run or save.
              </li>
            ) : versions.map((v) => {
              const current = previewVersion === v.n;
              return (
                <li key={v.n}>
                  <div className={`flex items-center gap-2 rounded-lg border px-3 py-2 ${current ? 'border-accent/40 bg-accent/5' : 'border-line bg-panel'}`}>
                    <span className="grid size-6 shrink-0 place-items-center rounded-full bg-line/60 text-[11.5px] font-medium text-dim">v{v.n}</span>
                    <div className="grid min-w-0 flex-1">
                      <span className="truncate text-[13px] font-medium text-fg">{v.note || 'Snapshot'}</span>
                      <span className="truncate text-[12px] text-faint">{relTime(v.at)} · {v.files.length} file{v.files.length === 1 ? '' : 's'}{v.actor ? ` · ${v.actor}` : ''}</span>
                    </div>
                    <Tip label="Open in the studio"><Button size="icon-sm" variant={current ? 'default' : 'ghost'} aria-label={`Open version ${v.n}`} onClick={() => open(v.n)}><Eye /></Button></Tip>
                    <Tip label="Branch from here"><Button size="icon-sm" variant="ghost" aria-label={`Branch from version ${v.n}`} disabled={busy} onClick={() => branch.mutate(v.n)}><GitBranch /></Button></Tip>
                    <Tip label="Restore as working copy"><Button size="icon-sm" variant="ghost" aria-label={`Restore version ${v.n}`} disabled={busy} onClick={() => restore.mutate(v.n)}><RotateCcw /></Button></Tip>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
