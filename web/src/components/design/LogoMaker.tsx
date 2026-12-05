import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowUpRight, Check, Circle, Copy, Download, Loader2, RefreshCcw, Shapes, Wand2 } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { cn, copyText } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input, Label, Textarea } from '@/components/ui/input';
import { Segmented } from '@/components/ui/misc';
import { Tip } from '@/components/ui/tooltip';

interface Variant { id: string; name: string; rationale: string; mark: string; full: string }
interface SavedLogo { id: string; name: string; createdAt: number; files: string[]; mark: string; full: string }
interface SaveResult { id: string; dir: string; files: string[]; warnings: string[] }
interface LogoAsset { id: string; name: string; mark: string; full: string; files?: string[] }

const STYLES = ['Minimal', 'Geometric', 'Editorial', 'Playful', 'Technical'];
const PAPER = '#f4f1eb';
const INK = '#111111';
const ACCENT = '#f2683c';

const svgUrl = (svg: string) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;

/**
 * Flatten a mark to one ink, for the light and dark lockups the brand needs.
 * Generated marks are drawn with explicit fills, so a monochrome brand recolours
 * cleanly; a deliberately multicolour mark is flattened here and stays intact in
 * the master logo.svg the save writes.
 */
function recolor(svg: string, color: string): string {
  let out = svg.replace(/currentColor/gi, color);
  out = out.replace(/\b(fill|stroke|stop-color)\s*=\s*"(?!none\b)[^"]*"/gi, (_m, attr: string) => `${attr}="${color}"`);
  return out;
}

/**
 * Lookup transforms a real logo studio bakes in: rounded corners on rects that
 * have none, an optical size that zooms the viewBox (never clips), and a small
 * optical correction for tighter small-size rendering.
 */
function transformSvg(input: string, radius: number, optical: number, corrections: boolean): string {
  let out = input.trim();
  if (radius > 0) {
    out = out.replace(/<rect\b([^>]*?)(\/?)>/g, (m, attrs: string, slash: string) => {
      if (/\brx\s*=/.test(attrs) || /\bry\s*=/.test(attrs)) return m;
      return `<rect${attrs} rx="${Math.round(radius)}" ry="${Math.round(radius)}"${slash}>`;
    });
  }
  const scale = Math.max(0.5, Math.min(1.6, (optical / 100) * (corrections ? 1.02 : 1)));
  if (Math.abs(scale - 1) > 0.002) {
    const vb = /viewBox\s*=\s*"([^"]+)"/.exec(out);
    if (vb) {
      const nums = vb[1].trim().split(/[\s,]+/).map(Number);
      if (nums.length === 4 && nums.every((n) => Number.isFinite(n)) && nums[2] > 0 && nums[3] > 0) {
        const [x, y, w, h] = nums;
        const cx = x + w / 2;
        const cy = y + h / 2;
        const nw = w / scale;
        const nh = h / scale;
        out = out.replace(vb[0], `viewBox="${(cx - nw / 2).toFixed(2)} ${(cy - nh / 2).toFixed(2)} ${nw.toFixed(2)} ${nh.toFixed(2)}"`);
      }
    }
  }
  return out;
}

// Give the raster a real size when the SVG only has a viewBox.
function sized(svg: string, size: number): string {
  const withW = /<svg\b[^>]*\swidth\s*=/.test(svg) ? svg : svg.replace(/<svg\b/, `<svg width="${size}"`);
  return /<svg\b[^>]*\sheight\s*=/.test(withW) ? withW : withW.replace(/<svg\b/, `<svg height="${size}"`);
}

async function svgToPng(svg: string, size: number): Promise<Uint8Array> {
  const img = new Image();
  img.decoding = 'async';
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error('Could not rasterise the SVG'));
    img.src = svgUrl(sized(svg, size));
  });
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('No canvas 2D context');
  ctx.clearRect(0, 0, size, size);
  ctx.drawImage(img, 0, 0, size, size);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('PNG encoding failed');
  return new Uint8Array(await blob.arrayBuffer());
}

// A single-entry ICO that wraps a PNG (valid since Vista), so the browser can
// export a real favicon without the server.
function pngToIco(png: Uint8Array, size: number): Uint8Array {
  const out = new Uint8Array(22 + png.length);
  const dv = new DataView(out.buffer);
  dv.setUint16(0, 0, true);
  dv.setUint16(2, 1, true);
  dv.setUint16(4, 1, true);
  out[6] = size >= 256 ? 0 : size;
  out[7] = size >= 256 ? 0 : size;
  dv.setUint16(10, 1, true);
  dv.setUint16(12, 32, true);
  dv.setUint32(14, png.length, true);
  dv.setUint32(18, 22, true);
  out.set(png, 22);
  return out;
}

function download(bytes: Uint8Array | string, name: string, mime: string) {
  const part: BlobPart = typeof bytes === 'string' ? bytes : (bytes.slice().buffer as ArrayBuffer);
  const blob = new Blob([part], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.rel = 'noopener';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Logo studio: one working mark, the lockups a brand ships, and the lookup
 * controls that tune the artwork. Saving writes the full set (SVG masters,
 * light and dark, favicons, PWA icons, ICO); the export buttons pull a single
 * SVG, PNG or ICO straight from the tuned artwork.
 *
 * Artwork is only ever shown through an <img> data URL, so a stray script in
 * generated SVG cannot run in the app window.
 */
export function LogoMaker({ convId }: { convId: string | null }) {
  const qc = useQueryClient();
  const [brand, setBrand] = useState('');
  const [prompt, setPrompt] = useState('');
  const [style, setStyle] = useState(STYLES[0]);
  const [count, setCount] = useState('4');
  const [variants, setVariants] = useState<Variant[]>([]);
  const [saved, setSaved] = useState<SaveResult | null>(null);
  const [selected, setSelected] = useState(0);
  const [showBrief, setShowBrief] = useState(true);

  // Lookup controls.
  const [lookup, setLookup] = useState<'mark' | 'word'>('mark');
  const [ground, setGround] = useState<'ink' | 'paper'>('paper');
  const [radius, setRadius] = useState(32);
  const [optical, setOptical] = useState(104);
  const [corrections, setCorrections] = useState(true);
  const [guides, setGuides] = useState(true);
  const [exportFormat, setExportFormat] = useState<'svg' | 'png' | 'ico'>('svg');

  const logos = useQuery({
    queryKey: ['design-logos', convId],
    queryFn: () => api.get<{ logos: SavedLogo[] }>(`/api/design/${convId}/logo`),
    enabled: !!convId,
  });

  const generate = useMutation({
    mutationFn: () => api.post<{ variants: Variant[] }>(`/api/design/${convId}/logo`, {
      brand: brand.trim(), prompt: prompt.trim(), style, count: Number(count),
    }),
    onSuccess: (r) => { setVariants(r.variants); setSelected(0); setSaved(null); setShowBrief(false); },
    onError: (e: Error) => toast.error(e.message),
  });

  const save = useMutation({
    mutationFn: (v: LogoAsset) => api.post<SaveResult>(`/api/design/${convId}/logo/save`, { name: brand.trim() || v.name, mark: v.mark, full: v.full }),
    onSuccess: (r) => {
      setSaved(r);
      toast.success(`Saved ${r.files.length} files to ${r.dir}`);
      if (r.warnings.length) toast.warning(r.warnings[0]);
      void qc.invalidateQueries({ queryKey: ['design-logos', convId] });
      void qc.invalidateQueries({ queryKey: ['design', convId] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const place = useMutation({
    mutationFn: (dir: string) => api.post(`/api/design/${convId}/ai`, {
      prompt: `Use the saved logo in ${dir} in the design`,
      file: 'index.html',
    }),
    onSuccess: () => toast.success('Asked the agent to place the logo'),
    onError: (e: Error) => toast.error(e.message),
  });

  if (!convId) {
    return <div className="grid h-full place-items-center bg-sunken p-8 text-center text-dim">Open a design chat first.</div>;
  }

  const assets: LogoAsset[] = variants.length ? variants : (logos.data?.logos ?? []);
  const current = assets[selected] ?? assets[0] ?? null;
  const files = current?.files ?? [];
  const has = (re: RegExp) => files.some((f) => re.test(f));
  const checks = [
    { label: 'Icon redrawn at 16 / 24 / 32', done: has(/favicon-16/) && has(/favicon-32/) },
    { label: 'Favicon and touch icon', done: has(/favicon\.ico/) && has(/apple-touch-icon/) },
    { label: 'OG image 1200 × 630', done: has(/og-/) },
    { label: 'Dark and light lockups', done: has(/logo-light/) && has(/logo-dark/) },
    { label: 'Alt text and aria labels', done: false },
  ];
  const todo = checks.filter((c) => !c.done).length;

  const marked = current ? transformSvg(current.mark, radius, optical, corrections) : '';
  const worded = current ? transformSvg(current.full, radius, optical, corrections) : '';
  const activeSvg = lookup === 'word' ? worded : marked;
  const ink = ground === 'ink' ? PAPER : INK;
  const canvasSvg = current ? recolor(activeSvg, ink) : '';
  const base = (brand.trim() || current?.name || 'logo').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'logo';

  const copySvg = async () => {
    if (!current) return;
    await copyText(canvasSvg);
    toast.success(`Inline ${lookup} SVG copied`);
  };

  const runExport = async () => {
    if (!current) return;
    try {
      if (exportFormat === 'svg') download(canvasSvg, `${base}-${lookup}.svg`, 'image/svg+xml');
      else if (exportFormat === 'png') download(await svgToPng(canvasSvg, 1024), `${base}-${lookup}.png`, 'image/png');
      else download(pngToIco(await svgToPng(canvasSvg, 32), 32), `${base}.ico`, 'image/x-icon');
      toast.success(`Exported ${exportFormat.toUpperCase()}`);
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  return (
    <div className="flex h-full min-h-0 flex-col bg-sunken">
      <div className="flex min-h-11 shrink-0 items-center gap-2 border-b border-line bg-panel px-2.5 py-1.5">
        <Shapes className="size-4 shrink-0 text-dim" />
        <div className="min-w-0 flex-1 truncate text-[13px] font-semibold">Logo studio</div>
        <span className="hidden truncate text-[12px] text-faint md:block">
          {current ? `${brand.trim() || current.name} mark` : 'No logo yet'} · {files.length} assets · agent has tool control
        </span>
        <Tip label="Write every SVG, PNG and icon a brand ships">
          <Button variant="ghost" size="sm" onClick={() => { if (current) save.mutate(current); }} disabled={!current || save.isPending}>
            {save.isPending ? <Loader2 className="animate-spin" /> : <RefreshCcw />}Export set
          </Button>
        </Tip>
        <Tip label="Ask the agent to place the saved logo in the pages">
          <Button variant="primary" size="sm" onClick={() => { if (current) place.mutate(saved?.dir ?? `brand/${current.id}`); }} disabled={!current || place.isPending}>
            {place.isPending ? <Loader2 className="animate-spin" /> : <ArrowUpRight />}Hand to agent
          </Button>
        </Tip>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto grid max-w-[1360px] gap-4 px-4 py-4 lg:grid-cols-[minmax(0,1fr)_360px]">
          {/* Canvas and the lockups the brand ships. */}
          <section className="grid content-start gap-3" aria-label="Logo canvas">
            <div
              className="relative grid min-h-[360px] place-items-center overflow-hidden rounded-2xl border border-line"
              style={{ background: ground === 'ink' ? INK : PAPER }}
            >
              {guides ? (
                <div
                  className="pointer-events-none absolute inset-6 rounded-xl border border-dashed"
                  style={{ borderColor: ground === 'ink' ? 'rgba(255,255,255,0.22)' : 'rgba(0,0,0,0.18)' }}
                />
              ) : null}
              {current ? (
                <img
                  src={svgUrl(canvasSvg)}
                  alt={`${current.name} ${lookup === 'word' ? 'wordmark' : 'mark'}`}
                  className={cn('relative object-contain', lookup === 'word' ? 'max-h-[42%] w-auto max-w-[82%]' : 'max-h-[64%] w-auto max-w-[52%]')}
                  draggable={false}
                />
              ) : (
                <div className="px-6 text-center text-[13px] text-dim">
                  Describe the brand in the brief and generate a mark.
                </div>
              )}
              <div className="pointer-events-none absolute left-3 top-3 flex items-center gap-2 text-[10px] uppercase tracking-[0.14em]" style={{ color: ground === 'ink' ? 'rgba(255,255,255,0.55)' : 'rgba(0,0,0,0.45)' }}>
                <span>{lookup === 'word' ? 'Wordmark' : 'Mark'} 200 × 200</span>
                <span aria-hidden>·</span>
                <span>guides {guides ? 'on' : 'off'}</span>
              </div>
              <div className="absolute right-3 top-3 flex items-center gap-2">
                <span className="text-[10px] uppercase tracking-[0.14em]" style={{ color: ground === 'ink' ? 'rgba(255,255,255,0.55)' : 'rgba(0,0,0,0.45)' }}>Safe area 24</span>
                <button
                  type="button"
                  onClick={() => setGuides((v) => !v)}
                  className="rounded-md border px-1.5 py-0.5 text-[10px] uppercase tracking-[0.12em]"
                  style={{
                    color: ground === 'ink' ? 'rgba(255,255,255,0.75)' : 'rgba(0,0,0,0.6)',
                    borderColor: ground === 'ink' ? 'rgba(255,255,255,0.25)' : 'rgba(0,0,0,0.2)',
                  }}
                >
                  SVG
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <LockupCard label="Primary" caption="mark · paper" size="h-12" ground={PAPER} color={INK} svg={marked} onClick={() => { setLookup('mark'); setGround('paper'); }} />
              <LockupCard label="Reversed" caption="mark · ink" size="h-12" ground={INK} color={PAPER} svg={marked} onClick={() => { setLookup('mark'); setGround('ink'); }} />
              <LockupCard label="Favicon 16" caption="signal" size="h-4" ground={INK} color={ACCENT} svg={marked} onClick={() => { setLookup('mark'); setGround('ink'); setRadius(16); }} />
              <LockupCard label="Wordmark" caption="lockup · ink" size="h-7 w-auto max-w-[80%]" ground={INK} color={PAPER} svg={worded} onClick={() => { setLookup('word'); setGround('ink'); }} />
            </div>

            {/* Brief stays reachable without taking the canvas's space. */}
            <div className="rounded-2xl border border-line bg-panel">
              <button
                type="button"
                onClick={() => setShowBrief((v) => !v)}
                className="flex w-full items-center gap-2 px-3 py-2 text-left text-[12px] text-dim hover:text-fg"
              >
                <Wand2 className="size-3.5" />
                Brief
                <span className="ml-auto text-[11px] text-faint">{showBrief ? 'hide' : 'edit'}</span>
              </button>
              {showBrief ? (
                <div className="grid gap-3 border-t border-line px-3 py-3">
                  <div className="grid gap-1.5 sm:grid-cols-2">
                    <div className="grid gap-1.5">
                      <Label htmlFor="logo-brand">Brand name</Label>
                      <Input id="logo-brand" value={brand} onChange={(e) => setBrand(e.target.value)} placeholder="Marlowe" autoComplete="off" />
                    </div>
                    <div className="grid gap-1.5">
                      <Label>Options</Label>
                      <Segmented label="Number of options" value={count} onChange={setCount} options={['3', '4', '6'].map((v) => ({ value: v, label: v }))} />
                    </div>
                  </div>
                  <div className="grid gap-1.5">
                    <Label htmlFor="logo-prompt">What it is</Label>
                    <Textarea
                      id="logo-prompt"
                      rows={2}
                      value={prompt}
                      onChange={(e) => setPrompt(e.target.value)}
                      placeholder="Hand thrown stoneware and linen, made in small runs on the coast. Calm, tactile, a bit weathered."
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {STYLES.map((s) => (
                      <button
                        key={s}
                        type="button"
                        aria-pressed={style === s}
                        onClick={() => setStyle(s)}
                        className={cn('rounded-full border border-line px-2.5 py-1 text-xs text-dim hover:text-fg', style === s && 'border-accent/50 bg-accent/10 text-accent')}
                      >
                        {s}
                      </button>
                    ))}
                    <Button
                      variant="primary"
                      size="sm"
                      className="ml-auto"
                      disabled={!prompt.trim() || generate.isPending}
                      onClick={() => generate.mutate()}
                    >
                      {generate.isPending ? <Loader2 className="animate-spin" /> : <Wand2 />}
                      {generate.isPending ? 'Drawing…' : 'Generate'}
                    </Button>
                  </div>
                </div>
              ) : null}
            </div>

            {assets.length > 1 ? (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] uppercase tracking-[0.12em] text-faint">Options</span>
                {assets.map((a, i) => (
                  <button
                    key={`${a.id}-${i}`}
                    type="button"
                    aria-pressed={i === selected}
                    onClick={() => { setSelected(i); setSaved(null); }}
                    className={cn('rounded-md border border-line px-2 py-0.5 text-[11px] text-dim hover:text-fg', i === selected && 'border-accent/50 bg-accent/10 text-accent')}
                  >
                    {i + 1}
                  </button>
                ))}
              </div>
            ) : null}
          </section>

          {/* Lookup, auto fix and export. */}
          <aside className="grid content-start gap-3" aria-label="Lookup and export">
            <section className="rounded-2xl border border-line bg-panel p-3">
              <div className="mb-2 text-[11px] uppercase tracking-[0.16em] text-faint">Lookup</div>
              <Segmented
                label="Artwork"
                fullWidth
                value={lookup}
                onChange={(v) => setLookup(v)}
                options={[{ value: 'mark', label: 'Mark' }, { value: 'word', label: 'Word' }]}
              />
              <div className="mt-3 grid gap-1.5">
                <div className="flex items-baseline justify-between text-[12px]">
                  <span className="text-dim">Corner radius</span>
                  <span className="tabular-nums text-faint">{radius}</span>
                </div>
                <input
                  type="range" min={0} max={64} step={1} value={radius} aria-label="Corner radius"
                  onChange={(e) => setRadius(e.target.valueAsNumber)}
                  className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-line-strong accent-accent"
                />
              </div>
              <div className="mt-3 grid gap-1.5">
                <div className="flex items-baseline justify-between text-[12px]">
                  <span className="text-dim">Optical size</span>
                  <span className="tabular-nums text-faint">{optical}</span>
                </div>
                <input
                  type="range" min={60} max={140} step={1} value={optical} aria-label="Optical size"
                  onChange={(e) => setOptical(e.target.valueAsNumber)}
                  className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-line-strong accent-accent"
                />
              </div>
              <div className="mt-3 flex items-center justify-between">
                <span className="text-[12px] text-dim">Optical corrections</span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={corrections}
                  aria-label="Optical corrections"
                  onClick={() => setCorrections((v) => !v)}
                  className={cn('relative h-5 w-9 shrink-0 rounded-full transition-colors', corrections ? 'bg-accent' : 'bg-line-strong')}
                >
                  <span className={cn('absolute top-0.5 size-4 rounded-full bg-white shadow-sm transition-all', corrections ? 'left-[18px]' : 'left-0.5')} />
                </button>
              </div>
              <div className="mt-3 grid gap-1.5">
                <div className="text-[11px] uppercase tracking-[0.14em] text-faint">Ground</div>
                <Segmented
                  label="Ground"
                  fullWidth
                  value={ground}
                  onChange={(v) => setGround(v)}
                  options={[{ value: 'ink', label: 'On ink' }, { value: 'paper', label: 'On paper' }]}
                />
              </div>
            </section>

            <section className="rounded-2xl border border-line bg-panel p-3">
              <div className="mb-2 flex items-center justify-between">
                <div className="text-[11px] uppercase tracking-[0.16em] text-faint">Auto fix</div>
                <span className="text-[11px] tabular-nums text-faint">{checks.length - todo}/{checks.length}</span>
              </div>
              <ul className="m-0 grid gap-1.5 p-0">
                {checks.map((c) => (
                  <li key={c.label} className="flex items-center gap-2 text-[12px]">
                    {c.done ? <Check className="size-3.5 shrink-0 text-ok" /> : <Circle className="size-3.5 shrink-0 text-faint" />}
                    <span className={cn('min-w-0 truncate', c.done ? 'text-fg' : 'text-dim')}>{c.label}</span>
                    <span className={cn('ml-auto shrink-0 text-[10px] uppercase tracking-[0.1em]', c.done ? 'text-ok' : 'text-faint')}>{c.done ? 'done' : 'to fix'}</span>
                  </li>
                ))}
              </ul>
              <Button
                variant="ghost"
                size="sm"
                className="mt-2.5 w-full"
                disabled={!current || save.isPending}
                onClick={() => { if (current) save.mutate(current); }}
              >
                {save.isPending ? <Loader2 className="animate-spin" /> : <RefreshCcw />}
                Rebuild 12 icons
              </Button>
            </section>

            <section className="rounded-2xl border border-line bg-panel p-3">
              <div className="mb-2 flex items-center justify-between">
                <div className="text-[11px] uppercase tracking-[0.16em] text-faint">Export</div>
                <span className="text-[11px] tabular-nums text-faint">Files {files.length} ready</span>
              </div>
              <Segmented
                label="Export format"
                fullWidth
                value={exportFormat}
                onChange={(v) => setExportFormat(v)}
                options={[{ value: 'svg', label: 'SVG' }, { value: 'png', label: 'PNG' }, { value: 'ico', label: 'ICO' }]}
              />
              <Button variant="primary" size="sm" className="mt-2.5 w-full" disabled={!current} onClick={() => void runExport()}>
                <Download />
                Export {exportFormat.toUpperCase()}
              </Button>
              <Button variant="ghost" size="sm" className="mt-1.5 w-full" disabled={!current} onClick={() => void copySvg()}>
                <Copy />
                Copy inline SVG
              </Button>
              <p className="m-0 mt-2 text-[11px] text-faint">
                Export set writes the masters, light and dark lockups, favicons, PWA icons and ICO.
              </p>
            </section>
          </aside>
        </div>
      </div>
    </div>
  );
}

function LockupCard({ label, caption, size, ground, color, svg, onClick }: {
  label: string; caption: string; size: string; ground: string; color: string; svg: string; onClick: () => void;
}) {
  return (
    <button type="button" onClick={onClick} className="group grid gap-1.5 text-left">
      <span className="grid aspect-[4/3] place-items-center overflow-hidden rounded-xl border border-line" style={{ background: ground }}>
        {svg ? <img src={svgUrl(recolor(svg, color))} alt="" className={cn('object-contain', size)} draggable={false} /> : null}
      </span>
      <span className="flex items-baseline justify-between gap-1">
        <span className="text-[10px] uppercase tracking-[0.12em] text-dim group-hover:text-fg">{label}</span>
        <span className="truncate text-[10px] text-faint">{caption}</span>
      </span>
    </button>
  );
}
