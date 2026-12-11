import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Check, ChevronDown, FileCode, GitCompareArrows, History, MousePointerClick, Save } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { designComparePath, designPathRoot, isConvId } from '@/lib/designApi';
import { relTime } from '@/lib/utils';
import { useApp } from '@/store/app';
import { useDesign, type LayoutMode } from '@/store/design';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/misc';
import { Tip } from '@/components/ui/tooltip';
import { DropdownMenu, DropdownMenuContent, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { ElementEditor, type Selection, type SelectedDetail } from './ElementEditor';

interface DesignData {
  base: string; dir: string;
  files: { path: string; size: number; previewable: boolean }[];
  versions: { n: number; at: number; note: string; files: string[] }[];
}
interface PaneFile { path: string; previewable: boolean }

const fileLabel = (p: string) => (p.split('/').pop() || p).replace(/\.(html?|svg)$/i, '');

/**
 * Side-by-side compare of two versions (or the working copy). Each pane is a
 * scratch buffer under `.compare/<pane>`: editing writes the buffer, saving
 * commits it as a brand-new version so neither source is ever overwritten.
 */
export function CompareView({ convId, running }: { convId: string | null; running: boolean }) {
  const qc = useQueryClient();
  const tick = useApp((s) => (convId ? s.designTick[convId] || 0 : 0));
  const [data, setData] = useState<DesignData | null>(null);

  useEffect(() => {
    setData(null);
    // No real conversation yet (nothing picked, or a placeholder id): stay idle
    // instead of asking the server for a design that cannot exist.
    if (!isConvId(convId)) return;
    let alive = true;
    void (async () => {
      try { const d = await api.get<DesignData>(designPathRoot(convId)); if (alive) setData(d); }
      catch (e) { if (alive) toast.error((e as Error).message); }
    })();
    return () => { alive = false; };
  }, [convId, tick]);

  const refresh = useCallback(() => { void qc.invalidateQueries({ queryKey: ['design', convId] }); }, [qc, convId]);

  if (!isConvId(convId)) {
    return <div className="grid h-full place-content-center bg-sunken p-8 text-center text-dim">Open a design conversation to compare versions.</div>;
  }

  const versions = data?.versions ?? [];
  const base = data?.base ?? '';

  return (
    <div className="flex h-full min-h-0 flex-col bg-sunken">
      <div className="flex min-h-11 shrink-0 items-center gap-2 border-b border-line bg-panel px-3 py-1.5">
        <GitCompareArrows className="size-4 shrink-0 text-violet" />
        <span className="text-[13px] font-medium text-fg">Compare</span>
        <span className="truncate text-[12.5px] text-faint">Edit either side, then save it as a new version.</span>
      </div>
      {base ? (
        <div className="grid min-h-0 flex-1 grid-cols-1 gap-px bg-line md:grid-cols-2">
          <ComparePane key={`${convId}:a`} convId={convId} pane="a" base={base} versions={versions} tick={tick} running={running} defaultVersion={null} onSaved={refresh} />
          <ComparePane key={`${convId}:b`} convId={convId} pane="b" base={base} versions={versions} tick={tick} running={running} defaultVersion={versions.length ? versions[versions.length - 1].n : null} onSaved={refresh} />
        </div>
      ) : (
        <div className="grid flex-1 place-content-center justify-items-center gap-3 p-8 text-center text-dim">
          <Spinner className="size-5" />
          <span className="text-[13px]">Loading versions…</span>
        </div>
      )}
    </div>
  );
}

function ComparePane({ convId, pane, base, versions, tick, running, defaultVersion, onSaved }: {
  convId: string;
  pane: 'a' | 'b';
  base: string;
  versions: DesignData['versions'];
  tick: number;
  running: boolean;
  defaultVersion: number | null;
  onSaved: () => void;
}) {
  const layout = useDesign((s) => s.layout);
  const [version, setVersion] = useState<number | null>(defaultVersion);
  const [files, setFiles] = useState<PaneFile[]>([]);
  const [file, setFile] = useState<string | null>(null);
  const [editMode, setEditMode] = useState(false);
  const [saved, setSaved] = useState(false);
  const [selection, setSelection] = useState<Selection | null>(null);
  const frameRef = useRef<HTMLIFrameElement>(null);
  const loaded = useRef(false);

  const pages = useMemo(() => files.filter((f) => f.previewable).map((f) => f.path), [files]);
  const current = file && pages.includes(file) ? file : pages[0] ?? null;
  const src = current ? `${base}.compare/${pane}/${current}?v=${tick}` : null;
  const frameSrc = src && editMode ? `${src}&inspect=1` : src;

  const load = useMutation({
    mutationFn: (v: number | null) => api.post<{ files: PaneFile[] }>(designComparePath(convId, pane, 'load'), { version: v }),
    onSuccess: (res) => {
      setFiles(res.files);
      setFile((prev) => (prev && res.files.some((f) => f.path === prev) ? prev : null));
      setEditMode(false);
      setSelection(null);
      setSaved(false);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const save = useMutation({
    mutationFn: () => api.post<{ version: number }>(designComparePath(convId, pane, 'save'), {}),
    onSuccess: (res) => {
      setVersion(res.version);
      toast.success(`Side ${pane.toUpperCase()} saved as version ${res.version}`);
      setSaved(true);
      window.setTimeout(() => setSaved(false), 2000);
      onSaved();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const writeFile = useMutation({
    mutationFn: ({ path, content }: { path: string; content: string }) => api.put(designComparePath(convId, pane, 'file'), { path, content }),
    onError: (e: Error) => toast.error(e.message),
  });

  const postFrame = useCallback((msg: Record<string, unknown>) => {
    frameRef.current?.contentWindow?.postMessage({ source: 'shmakk-inspector', ...msg }, '*');
  }, []);

  const currentRef = useRef(current);
  currentRef.current = current;
  const writeRef = useRef(writeFile.mutate);
  writeRef.current = writeFile.mutate;

  // Auto-load once the pane mounts (defaultVersion for A is the working copy,
  // for B the latest version).
  useEffect(() => {
    if (!loaded.current && isConvId(convId)) {
      loaded.current = true;
      load.mutate(defaultVersion);
    }
  }, [convId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      const frame = frameRef.current;
      if (!frame || e.source !== frame.contentWindow) return;
      const d = e.data as { source?: string; type?: string; id?: string; detail?: SelectedDetail; html?: string };
      if (!d || d.source !== 'shmakk-inspector') return;
      if (d.type === 'selected' && d.id) {
        setSelection({ id: d.id, detail: d.detail ?? { tag: '', selector: '', text: '', hasChildren: false, styles: {}, computed: {} } });
      } else if (d.type === 'cleared') {
        setSelection(null);
      } else if (d.type === 'updated' && typeof d.html === 'string') {
        const p = currentRef.current;
        if (p) writeRef.current({ path: p, content: d.html });
      } else if (d.type === 'removed') {
        setSelection(null);
        if (typeof d.html === 'string') { const p = currentRef.current; if (p) writeRef.current({ path: p, content: d.html }); }
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  useEffect(() => { setSelection(null); }, [current, tick]);

  const clearSelection = useCallback(() => { setSelection(null); postFrame({ type: 'clear' }); }, [postFrame]);

  const toggleEdit = useCallback(() => {
    const next = !editMode;
    setEditMode(next);
    setSelection(null);
    if (!next) postFrame({ type: 'disable' });
  }, [editMode, postFrame]);

  const layoutLabel = layout === 'off' ? 'Move: off' : layout === 'snap' ? 'Move: snap' : 'Move: free';

  return (
    <section className="flex min-h-0 flex-col bg-panel">
      <header className="flex min-h-11 shrink-0 items-center gap-1.5 border-b border-line bg-panel px-2.5 py-1.5">
        <span className="grid size-5 shrink-0 place-items-center rounded-md bg-violet/10 font-mono text-[11px] font-semibold text-violet">{pane.toUpperCase()}</span>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="sm" className="min-w-0 gap-1.5 px-2 font-mono">
              <History />
              <span className="truncate">{version === null ? 'Current' : `v${version}`}</span>
              <ChevronDown className="shrink-0 text-faint" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="max-h-80 w-64 overflow-y-auto">
            <DropdownMenuLabel>Load into this side</DropdownMenuLabel>
            <DropdownMenuRadioGroup value={version === null ? 'latest' : String(version)} onValueChange={(v) => { setVersion(v === 'latest' ? null : Number(v)); load.mutate(v === 'latest' ? null : Number(v)); }}>
              <DropdownMenuRadioItem value="latest">Current (working copy)</DropdownMenuRadioItem>
              {[...versions].reverse().map((v) => (
                <DropdownMenuRadioItem key={v.n} value={String(v.n)}>
                  <span className="grid min-w-0"><span>v{v.n} <span className="text-faint">· {relTime(v.at)}</span></span><span className="truncate text-xs text-faint">{v.note || 'snapshot'}</span></span>
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>

        {pages.length > 1 ? (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="sm" className="min-w-0 gap-1.5 px-2">
                <FileCode />
                <span className="truncate font-mono text-xs text-fg">{fileLabel(current || '')}</span>
                <ChevronDown className="shrink-0 text-faint" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="max-h-72 w-64 overflow-y-auto">
              <DropdownMenuLabel>File</DropdownMenuLabel>
              <DropdownMenuRadioGroup value={current ?? ''} onValueChange={setFile}>
                {pages.map((p) => (
                  <DropdownMenuRadioItem key={p} value={p} className="font-mono text-[13px]"><span className="truncate">{fileLabel(p)}</span></DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null}

        <div className="min-w-0 flex-1" />
        {load.isPending ? <Spinner className="size-3.5 text-violet" /> : null}

        {editMode ? (
          <DropdownMenu>
            <DropdownMenuTrigger asChild><Button variant="ghost" size="sm" className="font-mono">{layoutLabel}</Button></DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuLabel>Drag layout</DropdownMenuLabel>
              <DropdownMenuRadioGroup value={layout} onValueChange={(v) => { useDesign.getState().setLayout(v as LayoutMode); postFrame({ type: 'layout', mode: v }); }}>
                <DropdownMenuRadioItem value="off">Off — select to edit only</DropdownMenuRadioItem>
                <DropdownMenuRadioItem value="snap">Snap — drag with spacing guides</DropdownMenuRadioItem>
                <DropdownMenuRadioItem value="free">Free — drag anywhere</DropdownMenuRadioItem>
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null}

        <Tip label={editMode ? 'Done editing' : 'Edit this side'}><Button variant="ghost" size="icon-sm" aria-label="Edit this side" aria-pressed={editMode} disabled={!current || load.isPending} onClick={toggleEdit} className={editMode ? 'bg-accent/10 text-accent' : undefined}><MousePointerClick /></Button></Tip>
        <Tip label={saved ? 'Saved as a new version' : 'Save this side as a new version'}>
          <Button variant="ghost" size="icon-sm" aria-label="Save as new version" disabled={!current || load.isPending || save.isPending} onClick={() => save.mutate()} className={saved ? 'text-accent' : undefined}>
            {saved ? <Check /> : save.isPending ? <Spinner className="size-3.5" /> : <Save />}
          </Button>
        </Tip>
      </header>

      <div className="relative min-h-0 flex-1 overflow-auto">
        {current ? (
          <iframe
            ref={frameRef}
            key={frameSrc ?? ''}
            title={`Compare ${pane.toUpperCase()}`}
            src={frameSrc ?? undefined}
            sandbox="allow-scripts allow-forms allow-modals allow-popups"
            onLoad={() => { if (editMode) { postFrame({ type: 'enable' }); postFrame({ type: 'layout', mode: layout }); } }}
            className="size-full border-0 bg-white"
          />
        ) : (
          <div className="grid h-full place-content-center justify-items-center gap-2 p-6 text-center text-dim">
            {load.isPending ? <Spinner className="size-5" /> : <span className="text-[13px]">Choose a version to load.</span>}
          </div>
        )}
      </div>

      {editMode && current ? (
        selection ? (
          <div className="pointer-events-none absolute inset-0 z-20">
            <ElementEditor convId={convId} file={current} selection={selection} running={running} postFrame={postFrame} onClear={clearSelection} ai={false} />
          </div>
        ) : (
          <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 flex justify-center px-3 pb-3">
            <div className="pointer-events-auto flex items-center gap-2 rounded-full border border-line bg-panel/95 py-1 pl-3 pr-1 shadow-pop backdrop-blur">
              <span className="text-[12.5px] text-dim">Click an element to edit it</span>
              <Button size="sm" variant="ghost" className="h-7" onClick={() => setEditMode(false)}>Done</Button>
            </div>
          </div>
        )
      ) : null}
    </section>
  );
}
