import { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Circle, Copy, Download, ImagePlus, Minus, MousePointer2, Save, Square, Trash2, Type, ZoomIn, ZoomOut } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input, Label } from '@/components/ui/input';
import { Tip } from '@/components/ui/tooltip';
import { useApp } from '@/store/app';

// ── the document, mirrored from the server (src/webui/logo-doc.js) ─────────

type ItemType = 'rect' | 'ellipse' | 'line' | 'path' | 'text' | 'image';

interface LogoItem {
  id: string;
  type: ItemType;
  x: number;
  y: number;
  w?: number;
  h?: number;
  r?: number;
  opacity: number;
  rotate: number;
  fill?: string | null;
  stroke?: string | null;
  strokeWidth?: number;
  x1?: number;
  y1?: number;
  x2?: number;
  y2?: number;
  d?: string;
  text?: string;
  font?: string;
  size?: number;
  weight?: number;
  tracking?: number;
  anchor?: 'start' | 'middle' | 'end';
  href?: string;
}

interface LogoDoc {
  version: number;
  width: number;
  height: number;
  background: string | null;
  fonts: { display: string; sans: string; mono: string };
  items: LogoItem[];
}

interface LogoDocData {
  base: string;
  doc: LogoDoc;
  svg: string;
  assets: { path: string; size: number; mimeType: string }[];
}

type Tool = 'select' | 'rect' | 'ellipse' | 'line' | 'text';

type Drag =
  | { kind: 'move'; id: string; sx: number; sy: number; ox: number; oy: number; cx: number; cy: number }
  | { kind: 'resize'; id: string; sx: number; sy: number; ow: number; oh: number; cx: number; cy: number }
  | { kind: 'draw'; tool: Tool; sx: number; sy: number; cx: number; cy: number };

const ACCENT = '#f2683c';
const CANVAS_MIN = 64;
const CANVAS_MAX = 4096;

const svgUrl = (svg: string) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;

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

const round1 = (n: number) => Math.round(n * 10) / 10;
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

function uid(): string {
  const b = new Uint8Array(6);
  crypto.getRandomValues(b);
  return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
}

function toDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(new Error('could not read the file'));
    r.readAsDataURL(file);
  });
}

function imageSize(url: string): Promise<{ w: number; h: number }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve({ w: img.naturalWidth, h: img.naturalHeight });
    img.onerror = () => reject(new Error('not an image'));
    img.src = url;
  });
}

function transformOf(item: LogoItem): string | undefined {
  if (!item.rotate) return undefined;
  const cx = item.type === 'line' ? (item.x1! + item.x2!) / 2 : item.x + (item.w || 0) / 2;
  const cy = item.type === 'line' ? (item.y1! + item.y2!) / 2 : item.y + (item.h || 0) / 2;
  return `rotate(${item.rotate} ${cx} ${cy})`;
}

function bboxOf(it: LogoItem): { x: number; y: number; w: number; h: number } {
  switch (it.type) {
    case 'line': {
      const x = Math.min(it.x1 ?? 0, it.x2 ?? 0);
      const y = Math.min(it.y1 ?? 0, it.y2 ?? 0);
      return { x, y, w: Math.abs((it.x2 ?? 0) - (it.x1 ?? 0)), h: Math.abs((it.y2 ?? 0) - (it.y1 ?? 0)) };
    }
    case 'text': {
      const size = it.size ?? 48;
      return { x: it.x, y: it.y, w: Math.max(20, (it.text ?? '').length * size * 0.6), h: size };
    }
    case 'path':
      return { x: it.x, y: it.y, w: it.w ?? 100, h: it.h ?? 100 };
    default:
      return { x: it.x, y: it.y, w: it.w ?? 0, h: it.h ?? 0 };
  }
}

const TOOLS: { id: Tool; icon: typeof MousePointer2; label: string }[] = [
  { id: 'select', icon: MousePointer2, label: 'Select and move' },
  { id: 'rect', icon: Square, label: 'Rectangle' },
  { id: 'ellipse', icon: Circle, label: 'Ellipse' },
  { id: 'line', icon: Minus, label: 'Line' },
  { id: 'text', icon: Type, label: 'Text' },
];

// One item rendered inside the shared <svg>, so it can carry pointer handlers.
function ItemShape({ item, base, cursor, onPointerDown }: {
  item: LogoItem;
  base: string;
  cursor: string;
  onPointerDown?: (e: React.PointerEvent) => void;
}) {
  const shared = { opacity: item.opacity === 1 ? undefined : item.opacity, transform: transformOf(item) };
  const paint = { fill: item.fill ?? undefined, stroke: item.stroke ?? undefined, strokeWidth: item.strokeWidth ?? undefined };
  const p = (e: React.PointerEvent) => onPointerDown?.(e);
  switch (item.type) {
    case 'rect':
      return <rect x={item.x} y={item.y} width={item.w} height={item.h} rx={item.r || undefined} {...paint} {...shared} style={{ cursor }} onPointerDown={p} />;
    case 'ellipse':
      return <ellipse cx={item.x + (item.w || 0) / 2} cy={item.y + (item.h || 0) / 2} rx={(item.w || 0) / 2} ry={(item.h || 0) / 2} {...paint} {...shared} style={{ cursor }} onPointerDown={p} />;
    case 'line':
      return <line x1={item.x1} y1={item.y1} x2={item.x2} y2={item.y2} stroke={item.stroke ?? '#111111'} strokeWidth={item.strokeWidth ?? 2} strokeLinecap="round" opacity={shared.opacity} transform={shared.transform} style={{ cursor }} onPointerDown={p} />;
    case 'path':
      return <path d={item.d} transform={`translate(${item.x} ${item.y})${item.rotate ? ` rotate(${item.rotate} ${(item.w || 0) / 2} ${(item.h || 0) / 2})` : ''}`} {...paint} opacity={shared.opacity} style={{ cursor }} onPointerDown={p} />;
    case 'text':
      return <text x={item.x} y={item.y} fill={item.fill ?? '#111111'} fontFamily={item.font} fontSize={item.size} fontWeight={item.weight} letterSpacing={item.tracking || undefined} textAnchor={item.anchor === 'start' ? undefined : item.anchor} dominantBaseline="text-before-edge" opacity={shared.opacity} transform={shared.transform} style={{ cursor }} onPointerDown={p}>{item.text}</text>;
    case 'image':
      return <image href={`${base}${item.href}`} x={item.x} y={item.y} width={item.w} height={item.h} preserveAspectRatio="xMidYMid meet" opacity={shared.opacity} transform={shared.transform} style={{ cursor }} onPointerDown={p} />;
    default:
      return null;
  }
}

function drawPreview(tool: Tool, sx: number, sy: number, cx: number, cy: number, fill: string, stroke: string | null, strokeWidth: number): LogoItem {
  const x = Math.min(sx, cx);
  const y = Math.min(sy, cy);
  const w = Math.abs(cx - sx);
  const h = Math.abs(cy - sy);
  const base = { id: '__preview', x, y, opacity: 1, rotate: 0, fill: fill || null, stroke, strokeWidth } as const;
  if (tool === 'rect') return { ...base, type: 'rect', w, h, r: 0 };
  if (tool === 'ellipse') return { ...base, type: 'ellipse', w, h };
  return { ...base, type: 'line', x1: sx, y1: sy, x2: cx, y2: cy, x: sx, y: sy };
}

/**
 * The graphic tool. One document per conversation, shared with the agent's
 * design_logo tool, so both edit the same logo.json. The person draws shapes,
 * types text and drops in images by hand; the agent can also generate or tweak
 * the logo through chat. Every edit lands on the server and comes back through
 * the design.changed tick, so the two stay in sync.
 */
export function LogoMaker({ convId }: { convId: string | null }) {
  const tick = useApp((s) => (convId ? s.designTick[convId] || 0 : 0));
  const [tool, setTool] = useState<Tool>('select');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [drag, setDrag] = useState<Drag | null>(null);
  const dragRef = useRef<Drag | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  // The style the next shape is drawn with.
  const [newFill, setNewFill] = useState('#f2683c');
  const [newStroke, setNewStroke] = useState('#111111');
  const [brandName, setBrandName] = useState('logo');
  // Local copy of the selected item while the inspector edits it.
  const [form, setForm] = useState<LogoItem | null>(null);

  const { data } = useQuery({
    queryKey: ['design-logo-doc', convId, tick],
    queryFn: () => api.get<LogoDocData>(`/api/design/${convId}/logo/doc`),
    enabled: !!convId,
    placeholderData: (prev) => prev,
  });

  const doc = data?.doc ?? null;
  const base = data?.base ?? '';

  const mutateOps = useMutation({
    mutationFn: (ops: unknown[]) => api.put(`/api/design/${convId}/logo/doc`, { ops }),
    onError: (e: Error) => toast.error(e.message),
  });

  const saveBrand = useMutation({
    mutationFn: () => api.post<{ dir: string; files: string[]; warnings: string[] }>(`/api/design/${convId}/logo/doc/save`, { name: brandName.trim() || 'logo' }),
    onSuccess: (r) => {
      toast.success(`Saved ${r.files.length} files to ${r.dir}`);
      if (r.warnings.length) toast.warning(r.warnings[0]);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const upload = useMutation({
    mutationFn: (file: File) => toDataUrl(file).then((data) => api.post<{ path: string }>(`/api/design/${convId}/assets`, { name: file.name, data })),
    onError: (e: Error) => toast.error(e.message),
  });

  // Fit the canvas on first load and when the canvas size changes.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el || !doc) return;
    const pad = 56;
    const s = Math.min((el.clientWidth - pad * 2) / doc.width, (el.clientHeight - pad * 2) / doc.height);
    setZoom(clamp(s || 1, 0.05, 8));
  }, [doc?.width, doc?.height, convId]);

  // The selected item drives the inspector form; any server change re-syncs it.
  const selectedItem = useMemo(
    () => (doc && selectedId ? doc.items.find((i) => i.id === selectedId) ?? null : null),
    [doc, selectedId],
  );

  useEffect(() => { setForm(selectedItem ? { ...selectedItem } : null); }, [selectedItem]);

  // Debounce inspector edits into a single update op.
  useEffect(() => {
    if (!form || !selectedItem) return;
    if (JSON.stringify(form) === JSON.stringify(selectedItem)) return;
    const t = setTimeout(() => {
      const { id: _id, type: _type, ...patch } = form;
      mutateOps.mutate([{ op: 'update', id: form.id, patch }]);
    }, 400);
    return () => clearTimeout(t);
  }, [form, selectedItem]); // eslint-disable-line react-hooks/exhaustive-deps

  const toCanvas = (e: { clientX: number; clientY: number }) => {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect || !doc) return { x: 0, y: 0 };
    return {
      x: ((e.clientX - rect.left) / rect.width) * doc.width,
      y: ((e.clientY - rect.top) / rect.height) * doc.height,
    };
  };

  const onMove = (e: PointerEvent) => {
    const d = dragRef.current;
    if (!d) return;
    const p = toCanvas(e);
    if (d.kind === 'move') setDrag({ ...d, cx: p.x - d.sx + d.ox, cy: p.y - d.sy + d.oy });
    else if (d.kind === 'resize') setDrag({ ...d, cx: Math.max(1, d.ow + (p.x - d.sx)), cy: Math.max(1, d.oh + (p.y - d.sy)) });
    else setDrag({ ...d, cx: p.x, cy: p.y });
  };

  const onUp = (e: PointerEvent) => {
    const d = dragRef.current;
    if (!d) return;
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    dragRef.current = null;
    setDrag(null);
    const p = toCanvas(e);
    if (d.kind === 'move') {
      const nx = round1(p.x - d.sx + d.ox);
      const ny = round1(p.y - d.sy + d.oy);
      if (Math.abs(nx - d.ox) > 0.01 || Math.abs(ny - d.oy) > 0.01) {
        mutateOps.mutate([{ op: 'update', id: d.id, patch: { x: nx, y: ny } }]);
      }
    } else if (d.kind === 'resize') {
      mutateOps.mutate([{ op: 'update', id: d.id, patch: { w: round1(d.cx), h: round1(d.cy) } }]);
    } else if (d.kind === 'draw') {
      finishDraw(d.tool, d.sx, d.sy, p.x, p.y);
    }
  };

  const start = (d: Drag) => {
    dragRef.current = d;
    setDrag(d);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const onItemPointerDown = (e: React.PointerEvent, item: LogoItem) => {
    if (tool !== 'select') return;
    e.stopPropagation();
    if ((e.target as Element).closest('[data-handle]')) return;
    const p = toCanvas(e);
    setSelectedId(item.id);
    start({ kind: 'move', id: item.id, sx: p.x, sy: p.y, ox: item.x, oy: item.y, cx: item.x, cy: item.y });
  };

  const onCanvasPointerDown = (e: React.PointerEvent) => {
    if (tool === 'select') {
      setSelectedId(null);
      return;
    }
    const p = toCanvas(e);
    if (tool === 'text') {
      const id = uid();
      mutateOps.mutate([{
        op: 'add',
        item: {
          id, type: 'text', text: 'Text', x: round1(p.x), y: round1(p.y),
          size: Math.round(doc?.height ?? 512 / 8), fill: newFill || '#111111', font: doc?.fonts.display, weight: 600,
        },
      }]);
      setSelectedId(id);
      return;
    }
    start({ kind: 'draw', tool, sx: p.x, sy: p.y, cx: p.x, cy: p.y });
  };

  const finishDraw = (t: Tool, sx: number, sy: number, cx: number, cy: number) => {
    const x = Math.min(sx, cx);
    const y = Math.min(sy, cy);
    const w = Math.abs(cx - sx);
    const h = Math.abs(cy - sy);
    if (t === 'line' ? (w < 1 && h < 1) : (w < 2 || h < 2)) return;
    const id = uid();
    const common = { id, x: round1(x), y: round1(y), opacity: 1, rotate: 0, fill: newFill || null, stroke: newStroke || null, strokeWidth: 2 };
    const item = t === 'rect' ? { ...common, type: 'rect' as const, w: round1(w), h: round1(h), r: 0 }
      : t === 'ellipse' ? { ...common, type: 'ellipse' as const, w: round1(w), h: round1(h) }
        : { ...common, type: 'line' as const, x1: round1(sx), y1: round1(sy), x2: round1(cx), y2: round1(cy), fill: null };
    mutateOps.mutate([{ op: 'add', item }]);
    setSelectedId(id);
  };

  const onResizePointerDown = (e: React.PointerEvent) => {
    if (!selectedItem) return;
    e.stopPropagation();
    const p = toCanvas(e);
    start({ kind: 'resize', id: selectedItem.id, sx: p.x, sy: p.y, ow: selectedItem.w ?? 0, oh: selectedItem.h ?? 0, cx: selectedItem.w ?? 0, cy: selectedItem.h ?? 0 });
  };

  const onFile = async (file: File) => {
    if (!doc) return;
    const dataUrl = await toDataUrl(file);
    const dims = await imageSize(dataUrl);
    const saved = await upload.mutateAsync(file);
    const scale = Math.min(1, (doc.width * 0.6) / dims.w, (doc.height * 0.6) / dims.h);
    const w = round1(dims.w * scale);
    const h = round1(dims.h * scale);
    const id = uid();
    mutateOps.mutate([{ op: 'add', item: { id, type: 'image', href: saved.path, x: round1((doc.width - w) / 2), y: round1((doc.height - h) / 2), w, h, opacity: 1, rotate: 0 } }]);
    setSelectedId(id);
  };

  const exportSvg = () => data && download(data.svg, `${brandName.trim() || 'logo'}.svg`, 'image/svg+xml');
  const exportPng = async () => {
    if (!data) return;
    try { download(await svgToPng(data.svg, 1024), `${brandName.trim() || 'logo'}.png`, 'image/png'); }
    catch (e) { toast.error((e as Error).message); }
  };
  const exportIco = async () => {
    if (!data) return;
    try { download(pngToIco(await svgToPng(data.svg, 256), 256), 'favicon.ico', 'image/x-icon'); }
    catch (e) { toast.error((e as Error).message); }
  };

  const displayDoc = useMemo(() => {
    if (!doc) return null;
    if (!drag) return doc;
    if (drag.kind === 'move') return { ...doc, items: doc.items.map((i) => (i.id === drag.id ? { ...i, x: drag.cx, y: drag.cy } : i)) };
    if (drag.kind === 'resize') return { ...doc, items: doc.items.map((i) => (i.id === drag.id ? { ...i, w: drag.cx, h: drag.cy } : i)) };
    return doc;
  }, [doc, drag]);

  const selectedBbox = selectedItem ? bboxOf(selectedItem) : null;
  const handle = 10 / zoom;
  const drawing = drag?.kind === 'draw' ? drawPreview(drag.tool, drag.sx, drag.sy, drag.cx, drag.cy, newFill, newStroke, 2) : null;

  const patchForm = (p: Partial<LogoItem>) => setForm((f) => (f ? { ...f, ...p } : f));
  const canResize = selectedItem && (selectedItem.type === 'rect' || selectedItem.type === 'ellipse' || selectedItem.type === 'image');

  if (!convId) {
    return <div className="flex h-full items-center justify-center p-6 text-sm text-dim">Open a design conversation to draw a logo.</div>;
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-1 border-b border-line px-2 py-1.5">
        {TOOLS.map((t) => {
          const Icon = t.icon;
          return (
            <Tip key={t.id} label={t.label}>
              <button
                type="button"
                aria-label={t.label}
                aria-pressed={tool === t.id}
                onClick={() => setTool(t.id)}
                className={cn('grid size-8 place-items-center rounded-lg text-dim hover:bg-hover hover:text-fg', tool === t.id && 'bg-accent/15 text-accent')}
              >
                <Icon className="size-4" />
              </button>
            </Tip>
          );
        })}
        <span className="mx-1 h-5 w-px bg-line" />
        <Tip label="Fill colour for new shapes">
          <input type="color" value={newFill} onChange={(e) => setNewFill(e.currentTarget.value)} className="h-7 w-8 cursor-pointer rounded border border-line bg-transparent p-0.5" />
        </Tip>
        <Tip label="Stroke colour for new shapes">
          <input type="color" value={newStroke} onChange={(e) => setNewStroke(e.currentTarget.value)} className="h-7 w-8 cursor-pointer rounded border border-line bg-transparent p-0.5" />
        </Tip>
        <span className="mx-1 h-5 w-px bg-line" />
        <Tip label="Upload an image as a logo">
          <button type="button" aria-label="Upload image" onClick={() => fileRef.current?.click()} className="grid size-8 place-items-center rounded-lg text-dim hover:bg-hover hover:text-fg">
            <ImagePlus className="size-4" />
          </button>
        </Tip>
        <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml,image/avif" className="hidden" onChange={(e) => { const f = e.currentTarget.files?.[0]; if (f) void onFile(f); e.currentTarget.value = ''; }} />
        <span className="ml-auto" />
        <Tip label="Zoom out"><button type="button" aria-label="Zoom out" onClick={() => setZoom((z) => clamp(z / 1.25, 0.05, 8))} className="grid size-8 place-items-center rounded-lg text-dim hover:bg-hover hover:text-fg"><ZoomOut className="size-4" /></button></Tip>
        <span className="w-11 text-center text-xs tabular-nums text-dim">{Math.round(zoom * 100)}%</span>
        <Tip label="Zoom in"><button type="button" aria-label="Zoom in" onClick={() => setZoom((z) => clamp(z * 1.25, 0.05, 8))} className="grid size-8 place-items-center rounded-lg text-dim hover:bg-hover hover:text-fg"><ZoomIn className="size-4" /></button></Tip>
        <Tip label="Fit to window"><button type="button" aria-label="Fit" onClick={() => { const el = scrollRef.current; if (el && doc) { const pad = 56; setZoom(clamp(Math.min((el.clientWidth - pad * 2) / doc.width, (el.clientHeight - pad * 2) / doc.height), 0.05, 8)); } }} className="grid h-8 place-items-center rounded-lg px-2 text-xs text-dim hover:bg-hover hover:text-fg">Fit</button></Tip>
        <span className="mx-1 h-5 w-px bg-line" />
        <Button size="sm" onClick={exportSvg} disabled={!data}><Download className="size-3.5" /> SVG</Button>
        <Button size="sm" onClick={() => void exportPng()} disabled={!data}><Download className="size-3.5" /> PNG</Button>
        <Button size="sm" onClick={() => void exportIco()} disabled={!data}><Download className="size-3.5" /> ICO</Button>
        <Button size="sm" variant="primary" onClick={() => saveBrand.mutate()} disabled={!doc || saveBrand.isPending}><Save className="size-3.5" /> Save kit</Button>
      </div>

      {/* Canvas + inspector */}
      <div className="flex min-h-0 flex-1">
        <div ref={scrollRef} className="relative flex-1 overflow-auto [background-image:conic-gradient(#00000008_0_25%,transparent_0_50%,#00000008_0_75%,transparent_0)] [background-size:20px_20px]">
          {doc ? (
            <div className="flex min-h-full min-w-full items-center justify-center p-10">
              <svg
                ref={svgRef}
                width={doc.width * zoom}
                height={doc.height * zoom}
                viewBox={`0 0 ${doc.width} ${doc.height}`}
                className="shadow-[0_0_0_1px_var(--line-strong),0_12px_40px_-16px_rgba(0,0,0,0.4)]"
                onPointerDown={onCanvasPointerDown}
              >
                {doc.background ? <rect x={0} y={0} width={doc.width} height={doc.height} fill={doc.background} /> : <rect x={0} y={0} width={doc.width} height={doc.height} fill="#ffffff" />}
                {displayDoc?.items.map((item) => (
                  <ItemShape key={item.id} item={item} base={base} cursor={tool === 'select' ? 'move' : 'crosshair'} onPointerDown={(e) => onItemPointerDown(e, item)} />
                ))}
                {drawing && <ItemShape item={drawing} base={base} cursor="crosshair" />}
                {selectedBbox && (
                  <g>
                    <rect x={selectedBbox.x - handle / 2} y={selectedBbox.y - handle / 2} width={selectedBbox.w + handle} height={selectedBbox.h + handle} fill="none" stroke={ACCENT} strokeWidth={1.5} strokeDasharray="6 4" vectorEffect="non-scaling-stroke" pointerEvents="none" />
                    {canResize && (
                      <rect data-handle x={selectedBbox.x + selectedBbox.w - handle / 2} y={selectedBbox.y + selectedBbox.h - handle / 2} width={handle} height={handle} fill="#ffffff" stroke={ACCENT} strokeWidth={1.5} vectorEffect="non-scaling-stroke" style={{ cursor: 'nwse-resize' }} onPointerDown={onResizePointerDown} />
                    )}
                  </g>
                )}
              </svg>
            </div>
          ) : (
            <div className="flex h-full items-center justify-center text-sm text-dim">Loading canvas…</div>
          )}
        </div>

        {/* Inspector */}
        <aside className="flex w-64 shrink-0 flex-col gap-4 overflow-y-auto border-l border-line p-3">
          {selectedItem && form ? (
            <>
              <div className="flex items-center justify-between">
                <span className="text-[12.5px] font-medium text-dim">Shape</span>
                <div className="flex gap-1">
                  <Tip label="Duplicate">
                    <button type="button" onClick={() => { const c = uid(); mutateOps.mutate([{ op: 'add', item: { ...form, id: c, x: round1(form.x + 16), y: round1(form.y + 16) } }]); setSelectedId(c); }} className="grid size-7 place-items-center rounded-md text-dim hover:bg-hover hover:text-fg"><Copy className="size-3.5" /></button>
                  </Tip>
                  <Tip label="Delete">
                    <button type="button" onClick={() => { mutateOps.mutate([{ op: 'remove', id: form.id }]); setSelectedId(null); }} className="grid size-7 place-items-center rounded-md text-danger hover:bg-danger/10"><Trash2 className="size-3.5" /></button>
                  </Tip>
                </div>
              </div>

              {form.type === 'line' ? (
                <>
                  <FieldRow label="X1"><Input type="number" value={form.x1 ?? 0} onChange={(e) => patchForm({ x1: Number(e.currentTarget.value) || 0 })} /></FieldRow>
                  <FieldRow label="Y1"><Input type="number" value={form.y1 ?? 0} onChange={(e) => patchForm({ y1: Number(e.currentTarget.value) || 0 })} /></FieldRow>
                  <FieldRow label="X2"><Input type="number" value={form.x2 ?? 0} onChange={(e) => patchForm({ x2: Number(e.currentTarget.value) || 0 })} /></FieldRow>
                  <FieldRow label="Y2"><Input type="number" value={form.y2 ?? 0} onChange={(e) => patchForm({ y2: Number(e.currentTarget.value) || 0 })} /></FieldRow>
                </>
              ) : (
                <>
                  <FieldRow label="X"><Input type="number" value={form.x} onChange={(e) => patchForm({ x: Number(e.currentTarget.value) || 0 })} /></FieldRow>
                  <FieldRow label="Y"><Input type="number" value={form.y} onChange={(e) => patchForm({ y: Number(e.currentTarget.value) || 0 })} /></FieldRow>
                  {form.type !== 'text' && (
                    <>
                      <FieldRow label="W"><Input type="number" value={form.w ?? 0} onChange={(e) => patchForm({ w: Math.max(1, Number(e.currentTarget.value) || 0) })} /></FieldRow>
                      <FieldRow label="H"><Input type="number" value={form.h ?? 0} onChange={(e) => patchForm({ h: Math.max(1, Number(e.currentTarget.value) || 0) })} /></FieldRow>
                    </>
                  )}
                  {form.type === 'rect' && <FieldRow label="Radius"><Input type="number" value={form.r ?? 0} onChange={(e) => patchForm({ r: Math.max(0, Number(e.currentTarget.value) || 0) })} /></FieldRow>}
                </>
              )}

              {form.type === 'text' && (
                <>
                  <FieldRow label="Text"><Input value={form.text ?? ''} onChange={(e) => patchForm({ text: e.currentTarget.value })} /></FieldRow>
                  <FieldRow label="Size"><Input type="number" value={form.size ?? 48} onChange={(e) => patchForm({ size: Math.max(4, Number(e.currentTarget.value) || 0) })} /></FieldRow>
                  <FieldRow label="Weight">
                    <select value={form.weight ?? 400} onChange={(e) => patchForm({ weight: Number(e.currentTarget.value) })} className="h-9 w-full rounded-[10px] border border-line-strong bg-sunken px-2 text-fg outline-none">
                      {[300, 400, 500, 600, 700, 800].map((w) => <option key={w} value={w}>{w}</option>)}
                    </select>
                  </FieldRow>
                  <FieldRow label="Font">
                    <select value={form.font ?? doc?.fonts.sans} onChange={(e) => patchForm({ font: e.currentTarget.value })} className="h-9 w-full rounded-[10px] border border-line-strong bg-sunken px-2 text-fg outline-none">
                      {(doc?.fonts ? [doc.fonts.display, doc.fonts.sans, doc.fonts.mono] : ['system-ui']).map((f) => <option key={f} value={f}>{f}</option>)}
                    </select>
                  </FieldRow>
                </>
              )}

              {form.type !== 'image' && (
                <>
                  <ColorRow label="Fill" value={form.fill ?? null} onChange={(v) => patchForm({ fill: v })} />
                  <ColorRow label="Stroke" value={form.stroke ?? null} onChange={(v) => patchForm({ stroke: v })} />
                  <FieldRow label="Stroke width"><Input type="number" value={form.strokeWidth ?? 0} onChange={(e) => patchForm({ strokeWidth: Math.max(0, Number(e.currentTarget.value) || 0) })} /></FieldRow>
                </>
              )}

              <FieldRow label="Opacity">
                <input type="range" min={0} max={1} step={0.05} value={form.opacity} onChange={(e) => patchForm({ opacity: Number(e.currentTarget.value) })} className="w-full accent-[var(--accent)]" />
              </FieldRow>
              <FieldRow label="Rotate"><Input type="number" value={form.rotate} onChange={(e) => patchForm({ rotate: Number(e.currentTarget.value) || 0 })} /></FieldRow>
            </>
          ) : (
            <p className="text-xs leading-relaxed text-faint">Select a shape to edit it, or pick a tool and draw on the canvas. Upload a picture to trace or use it as the mark.</p>
          )}

          <div className="border-t border-line pt-3">
            <span className="text-[12.5px] font-medium text-dim">Canvas</span>
            <div className="mt-2 grid gap-2">
              <FieldRow label="Name"><Input value={brandName} onChange={(e) => setBrandName(e.currentTarget.value)} /></FieldRow>
              <FieldRow label="Width"><Input type="number" value={doc?.width ?? 512} onChange={(e) => mutateOps.mutate([{ op: 'set', width: clamp(Number(e.currentTarget.value) || 512, CANVAS_MIN, CANVAS_MAX) }])} /></FieldRow>
              <FieldRow label="Height"><Input type="number" value={doc?.height ?? 512} onChange={(e) => mutateOps.mutate([{ op: 'set', height: clamp(Number(e.currentTarget.value) || 512, CANVAS_MIN, CANVAS_MAX) }])} /></FieldRow>
              <div className="flex items-center gap-2">
                <input type="color" value={doc?.background || '#ffffff'} onChange={(e) => mutateOps.mutate([{ op: 'set', background: e.currentTarget.value }])} className="h-7 w-8 cursor-pointer rounded border border-line bg-transparent p-0.5" />
                <button type="button" onClick={() => mutateOps.mutate([{ op: 'set', background: null }])} className="text-xs text-dim hover:text-fg">Transparent</button>
              </div>
            </div>
          </div>

          <p className="text-xs leading-relaxed text-faint">The agent can also edit this logo through chat. Ask it to draw, refine or generate a mark and the result lands on this canvas.</p>
        </aside>
      </div>
    </div>
  );
}

function FieldRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-1">
      <Label>{label}</Label>
      {children}
    </div>
  );
}

function ColorRow({ label, value, onChange }: { label: string; value: string | null; onChange: (v: string | null) => void }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <Label>{label}</Label>
      <div className="flex items-center gap-1.5">
        <input type="color" value={value ?? '#111111'} onChange={(e) => onChange(e.currentTarget.value)} className="h-7 w-8 cursor-pointer rounded border border-line bg-transparent p-0.5" />
        <button type="button" onClick={() => onChange(null)} className={cn('rounded px-1.5 py-0.5 text-[11px]', value === null ? 'bg-accent/15 text-accent' : 'text-dim hover:text-fg')}>none</button>
      </div>
    </div>
  );
}
