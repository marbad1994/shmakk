import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft, ChevronDown, Circle, Copy, Download, Eye, EyeOff, Image as ImageIcon, ImagePlus,
  Layers, LayoutGrid, Lock, LockOpen, Minus, MousePointer2, Redo2, Save, Sparkles, Square, Trash2, Type, Undo2, X, ZoomIn, ZoomOut,
} from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { designLogoDocPath, designLogoDocSavePath, designLogoVariantsPath, isConvId } from '@/lib/designApi';
import { cn } from '@/lib/utils';
import { boxesIntersect, diffOps, translatePatch, unionOfBoxes, type Box } from '@/lib/logoGeometry';
import { Button } from '@/components/ui/button';
import { Input, Label } from '@/components/ui/input';
import { Tip } from '@/components/ui/tooltip';
import { useApp } from '@/store/app';
import { StartDesign } from '@/components/design/StartDesign';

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
  label?: string;
  hidden?: boolean;
  locked?: boolean;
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

type LogoTheme = 'light' | 'dark' | 'grayscale';
type LogoKind = 'logo' | 'icon' | 'wordmark';

interface LogoVariant {
  id: string;
  name: string;
  kind: LogoKind;
  theme: LogoTheme;
  width: number;
  height: number;
  background: string | null;
  items: LogoItem[];
  svg: string;
}

interface LogoDocData {
  base: string;
  doc: LogoDoc;
  svg: string;
  variants: LogoVariant[];
  assets: { path: string; size: number; mimeType: string }[];
}

type Tool = 'select' | 'rect' | 'ellipse' | 'line' | 'text';

type ResizeDir = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';
type AlignEdge = 'left' | 'hcenter' | 'right' | 'top' | 'vcenter' | 'bottom';

// One gesture can move a whole selection, so a move carries every target.
type Drag =
  | { kind: 'move'; ids: string[]; sx: number; sy: number; dx: number; dy: number }
  | { kind: 'resize'; id: string; dir: ResizeDir; sx: number; sy: number; x0: number; y0: number; w0: number; h0: number; box: Box; ratio: boolean }
  | { kind: 'draw'; tool: Tool; sx: number; sy: number; cx: number; cy: number }
  | { kind: 'marquee'; sx: number; sy: number; cx: number; cy: number; mode: 'replace' | 'add' | 'subtract'; base: string[] };

type ResizeDrag = Extract<Drag, { kind: 'resize' }>;

const CANVAS_MIN = 64;
const CANVAS_MAX = 4096;
// Below this, a drag on empty canvas counts as a click and clears the selection.
const MARQUEE_MIN = 3;

const RESIZE_HANDLES: { dir: ResizeDir; fx: 0 | 0.5 | 1; fy: 0 | 0.5 | 1; cursor: string }[] = [
  { dir: 'nw', fx: 0, fy: 0, cursor: 'nwse-resize' },
  { dir: 'n', fx: 0.5, fy: 0, cursor: 'ns-resize' },
  { dir: 'ne', fx: 1, fy: 0, cursor: 'nesw-resize' },
  { dir: 'e', fx: 1, fy: 0.5, cursor: 'ew-resize' },
  { dir: 'se', fx: 1, fy: 1, cursor: 'nwse-resize' },
  { dir: 's', fx: 0.5, fy: 1, cursor: 'ns-resize' },
  { dir: 'sw', fx: 0, fy: 1, cursor: 'nesw-resize' },
  { dir: 'w', fx: 0, fy: 0.5, cursor: 'ew-resize' },
];

const svgUrl = (svg: string) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;

// Give the raster a real size when the SVG only has a viewBox.
function sized(svg: string, width: number, height: number): string {
  const withW = /<svg\b[^>]*\swidth\s*=/.test(svg) ? svg : svg.replace(/<svg\b/, `<svg width="${width}"`);
  return /<svg\b[^>]*\sheight\s*=/.test(withW) ? withW : withW.replace(/<svg\b/, `<svg height="${height}"`);
}

async function rasterize(svg: string, width: number, height: number): Promise<Uint8Array> {
  const img = new Image();
  img.decoding = 'async';
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error('Could not rasterise the SVG'));
    img.src = svgUrl(sized(svg, width, height));
  });
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('No canvas 2D context');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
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

function bboxOf(it: LogoItem): Box {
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

// The same markup the server renderer produces, used only for export selection.
function itemMarkup(it: LogoItem, base: string): string {
  const esc = (s: unknown) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
  const attr = (o: Record<string, unknown>) => Object.entries(o)
    .filter(([, v]) => v !== null && v !== undefined && v !== '' && v !== false)
    .map(([k, v]) => `${k}="${esc(v)}"`)
    .join(' ');
  const paint = { fill: it.fill ?? undefined, stroke: it.stroke ?? undefined, 'stroke-width': it.strokeWidth || undefined };
  const opacity = it.opacity === 1 ? undefined : it.opacity;
  const transform = transformOf(it);
  switch (it.type) {
    case 'rect':
      return `<rect ${attr({ x: it.x, y: it.y, width: it.w, height: it.h, rx: it.r || undefined, ...paint, opacity, transform })} />`;
    case 'ellipse':
      return `<ellipse ${attr({ cx: it.x + (it.w || 0) / 2, cy: it.y + (it.h || 0) / 2, rx: (it.w || 0) / 2, ry: (it.h || 0) / 2, ...paint, opacity, transform })} />`;
    case 'line':
      return `<line ${attr({ x1: it.x1, y1: it.y1, x2: it.x2, y2: it.y2, stroke: it.stroke, 'stroke-width': it.strokeWidth, 'stroke-linecap': 'round', opacity, transform })} />`;
    case 'path':
      return `<path ${attr({ d: it.d, transform: `translate(${it.x} ${it.y})${it.rotate ? ` rotate(${it.rotate} ${(it.w || 0) / 2} ${(it.h || 0) / 2})` : ''}`, ...paint, opacity })} />`;
    case 'text':
      return `<text ${attr({ x: it.x, y: it.y, fill: it.fill, 'font-family': it.font, 'font-size': it.size, 'font-weight': it.weight, 'letter-spacing': it.tracking || undefined, 'text-anchor': it.anchor === 'start' ? undefined : it.anchor, 'dominant-baseline': 'text-before-edge', opacity, transform })}>${esc(it.text ?? '')}</text>`;
    case 'image':
      return `<image ${attr({ href: `${base}${it.href}`, x: it.x, y: it.y, width: it.w, height: it.h, opacity, transform })} />`;
    default:
      return '';
  }
}

function resizeBox(d: ResizeDrag, px: number, py: number): Box {
  const dx = px - d.sx;
  const dy = py - d.sy;
  let { x, y, w, h } = { x: d.x0, y: d.y0, w: d.w0, h: d.h0 };
  if (d.dir.includes('e')) w = d.w0 + dx;
  if (d.dir.includes('s')) h = d.h0 + dy;
  if (d.dir.includes('w')) { w = d.w0 - dx; x = d.x0 + dx; }
  if (d.dir.includes('n')) { h = d.h0 - dy; y = d.y0 + dy; }
  w = Math.max(1, w);
  h = Math.max(1, h);
  if (d.ratio && d.dir.length === 2) {
    const aspect = d.w0 / Math.max(1, d.h0);
    if (Math.abs((w - d.w0) / Math.max(1, d.w0)) > Math.abs((h - d.h0) / Math.max(1, d.h0))) h = w / aspect;
    else w = h * aspect;
    if (d.dir.includes('w')) x = d.x0 + d.w0 - w;
    if (d.dir.includes('n')) y = d.y0 + d.h0 - h;
  }
  return { x: round1(x), y: round1(y), w: round1(w), h: round1(h) };
}

const TOOLS: { id: Tool; icon: typeof MousePointer2; label: string }[] = [
  { id: 'select', icon: MousePointer2, label: 'Select and move' },
  { id: 'rect', icon: Square, label: 'Rectangle' },
  { id: 'ellipse', icon: Circle, label: 'Ellipse' },
  { id: 'line', icon: Minus, label: 'Line' },
  { id: 'text', icon: Type, label: 'Text' },
];

function layerLabel(it: LogoItem): string {
  if (it.label) return it.label;
  if (it.type === 'text') return (it.text || 'Text').slice(0, 24);
  return it.type.charAt(0).toUpperCase() + it.type.slice(1);
}

function TypeIcon({ type }: { type: ItemType }) {
  if (type === 'rect') return <Square className="size-3.5" />;
  if (type === 'ellipse') return <Circle className="size-3.5" />;
  if (type === 'line') return <Minus className="size-3.5" />;
  if (type === 'text') return <Type className="size-3.5" />;
  if (type === 'image') return <ImageIcon className="size-3.5" />;
  return (
    <svg viewBox="0 0 16 16" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
      <path d="M3 12 Q8 3 13 12" />
    </svg>
  );
}

// Small alignment glyphs, drawn here so the icon set stays predictable.
function AlignGlyph({ edge }: { edge: AlignEdge }) {
  const line = { stroke: 'currentColor', strokeWidth: 1.3, strokeLinecap: 'round' as const };
  const box = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.3 };
  return (
    <svg viewBox="0 0 16 16" className="size-3.5">
      {edge === 'left' && <><line x1="2.5" y1="2.5" x2="2.5" y2="13.5" {...line} /><rect x="5.5" y="5" width="8" height="6" rx="1" {...box} /></>}
      {edge === 'hcenter' && <><line x1="8" y1="2.5" x2="8" y2="13.5" {...line} /><rect x="4" y="5" width="8" height="6" rx="1" {...box} /></>}
      {edge === 'right' && <><line x1="13.5" y1="2.5" x2="13.5" y2="13.5" {...line} /><rect x="2.5" y="5" width="8" height="6" rx="1" {...box} /></>}
      {edge === 'top' && <><line x1="2.5" y1="2.5" x2="13.5" y2="2.5" {...line} /><rect x="5" y="5.5" width="6" height="8" rx="1" {...box} /></>}
      {edge === 'vcenter' && <><line x1="2.5" y1="8" x2="13.5" y2="8" {...line} /><rect x="5" y="4" width="6" height="8" rx="1" {...box} /></>}
      {edge === 'bottom' && <><line x1="2.5" y1="13.5" x2="13.5" y2="13.5" {...line} /><rect x="5" y="2.5" width="6" height="8" rx="1" {...box} /></>}
    </svg>
  );
}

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
 * design_logo tool, so both edit the same logo.json. The person builds a mark
 * with a layers stack, a selection quick menu, eight resize handles and an
 * inspector for geometry, fill, stroke, opacity and export; the agent can also
 * generate or tweak the same logo through chat. Every edit lands on the server
 * and comes back through the design.changed tick, so the two stay in sync.
 */
export function LogoMaker({ convId }: { convId: string | null }) {
  const tick = useApp((s) => (convId ? s.designTick[convId] || 0 : 0));
  const [tool, setTool] = useState<Tool>('select');
  // Multi-select lives in an array. Every single-item path (inspector, resize
  // handles, form sync) reads `selectedId`, which is set only when exactly one
  // layer is selected, so those paths keep working untouched.
  const [selection, setSelection] = useState<string[]>([]);
  const selectedId = selection.length === 1 ? selection[0] : null;
  const selectOnly = (id: string | null) => setSelection(id ? [id] : []);
  const toggleSelection = (id: string) => setSelection((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  // Undo and redo are snapshots of the item list, diffed into ops when used.
  const [history, setHistory] = useState<{ items: LogoItem[]; variantId: string | null }[]>([]);
  const [future, setFuture] = useState<{ items: LogoItem[]; variantId: string | null }[]>([]);
  const [zoom, setZoom] = useState(1);
  const [drag, setDrag] = useState<Drag | null>(null);
  const dragRef = useRef<Drag | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  // The style the next shape is drawn with.
  const [newFill, setNewFill] = useState('#f2683c');
  const [newStroke, setNewStroke] = useState<string>('#111111');
  const [brandName, setBrandName] = useState('logo');
  // Local copy of the selected item while the inspector edits it.
  const [form, setForm] = useState<LogoItem | null>(null);
  const [showLayers, setShowLayers] = useState(true);
  const [ratioLock, setRatioLock] = useState(false);
  const [exportScale, setExportScale] = useState(2);
  const [layerDragId, setLayerDragId] = useState<string | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState('');
  const [view, setView] = useState<'canvas' | 'variants'>('canvas');
  // null means the base canvas; a variant id edits that variation in place.
  const [activeVariantId, setActiveVariantId] = useState<string | null>(null);

  const { data } = useQuery({
    queryKey: ['design-logo-doc', convId, tick],
    queryFn: () => api.get<LogoDocData>(designLogoDocPath(convId)),
    enabled: isConvId(convId),
    placeholderData: (prev) => prev,
  });

  const rootDoc = data?.doc ?? null;
  const variants = useMemo(() => data?.variants ?? [], [data]);
  const activeVariant = activeVariantId ? variants.find((v) => v.id === activeVariantId) ?? null : null;
  // A regenerate replaces every variant id; drop back to the base canvas then.
  useEffect(() => {
    if (activeVariantId && data && !variants.some((v) => v.id === activeVariantId)) setActiveVariantId(null);
  }, [activeVariantId, data, variants]);
  // The canvas always edits one thing: the base document, or one variant.
  const doc: LogoDoc | null = activeVariant
    ? { ...(rootDoc as LogoDoc), width: activeVariant.width, height: activeVariant.height, background: activeVariant.background, items: activeVariant.items }
    : rootDoc;
  const base = data?.base ?? '';

  const mutateOps = useMutation({
    mutationFn: (v: { ops: unknown[]; variantId: string | null }) => api.put(designLogoDocPath(convId), v),
    onError: (e: Error) => toast.error(e.message),
  });

  const queryClient = useQueryClient();

  // Re-derive the whole family from the base art. A broadcast refresh follows,
  // but invalidating here makes the gallery flip even without a live socket.
  const regenerate = useMutation({
    mutationFn: () => api.post<{ ok: boolean; variants: LogoVariant[] }>(designLogoVariantsPath(convId), {}),
    onSuccess: () => {
      setActiveVariantId(null);
      toast.success('Variants regenerated from the base logo');
    },
    onError: (e: Error) => toast.error(e.message),
    onSettled: () => void queryClient.invalidateQueries({ queryKey: ['design-logo-doc', convId] }),
  });

  const saveBrand = useMutation({    mutationFn: () => api.post<{ dir: string; files: string[]; warnings: string[] }>(designLogoDocSavePath(convId), { name: brandName.trim() || 'logo' }),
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
      mutateOps.mutate({ ops: [{ op: 'update', id: form.id, patch }], variantId: activeVariantId });
    }, 400);
    return () => clearTimeout(t);
  }, [form, selectedItem, activeVariantId]); // eslint-disable-line react-hooks/exhaustive-deps

  const toCanvas = (e: { clientX: number; clientY: number }) => {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect || !doc) return { x: 0, y: 0 };
    return {
      x: ((e.clientX - rect.left) / rect.width) * doc.width,
      y: ((e.clientY - rect.top) / rect.height) * doc.height,
    };
  };

  const HISTORY_MAX = 60;
  const snapshot = () => (doc ? { items: doc.items.map((i) => ({ ...i })), variantId: activeVariantId } : null);

  // A different canvas (base or a variant) gets a fresh history.
  useEffect(() => { setHistory([]); setFuture([]); }, [activeVariantId, convId]);

  // Every mutation records where it started, so one gesture is one undo step.
  const remember = () => {
    const s = snapshot();
    if (!s) return;
    setHistory((h) => {
      const top = h[h.length - 1];
      if (top && top.variantId === s.variantId && JSON.stringify(top.items) === JSON.stringify(s.items)) return h;
      return [...h, s].slice(-HISTORY_MAX);
    });
    setFuture([]);
  };

  const commit = (ops: unknown[]) => {
    remember();
    mutateOps.mutate({ ops, variantId: activeVariantId });
  };
  const updateItem = (id: string, patch: Record<string, unknown>) => commit([{ op: 'update', id, patch }]);

  const travel = (to: { items: LogoItem[]; variantId: string | null }) => {
    if (!doc) return;
    const ops = diffOps(doc.items, to.items);
    if (ops.length) mutateOps.mutate({ ops, variantId: activeVariantId });
    setSelection((s) => s.filter((id) => to.items.some((i) => i.id === id)));
  };

  const undo = () => {
    const prev = history[history.length - 1];
    if (!prev || mutateOps.isPending) return;
    const now = snapshot();
    if (!now || now.variantId !== prev.variantId) return;
    setHistory((h) => h.slice(0, -1));
    setFuture((f) => [...f, now].slice(-HISTORY_MAX));
    travel(prev);
  };

  const redo = () => {
    const next = future[future.length - 1];
    if (!next || mutateOps.isPending) return;
    const now = snapshot();
    if (!now || now.variantId !== next.variantId) return;
    setFuture((f) => f.slice(0, -1));
    setHistory((h) => [...h, now].slice(-HISTORY_MAX));
    travel(next);
  };

  const onMove = (e: PointerEvent) => {
    const d = dragRef.current;
    if (!d) return;
    const p = toCanvas(e);
    if (d.kind === 'move') setDrag({ ...d, dx: p.x - d.sx, dy: p.y - d.sy });
    else if (d.kind === 'resize') setDrag({ ...d, box: resizeBox(d, p.x, p.y) });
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
      const dx = round1(p.x - d.sx);
      const dy = round1(p.y - d.sy);
      if (Math.abs(dx) > 0.01 || Math.abs(dy) > 0.01) {
        const items = doc?.items ?? [];
        const ops = d.ids.flatMap((id) => {
          const it = items.find((i) => i.id === id);
          return it && !it.locked ? [{ op: 'update', id, patch: translatePatch(it, dx, dy) }] : [];
        });
        if (ops.length) commit(ops);
      }
    } else if (d.kind === 'resize') {
      updateItem(d.id, { ...resizeBox(d, p.x, p.y) });
    } else if (d.kind === 'draw') {
      finishDraw(d.tool, d.sx, d.sy, p.x, p.y);
    } else {
      // Marquee: intersect on boxes, skip what cannot be edited, honour keys.
      const box = { x: Math.min(d.sx, p.x), y: Math.min(d.sy, p.y), w: Math.abs(p.x - d.sx), h: Math.abs(p.y - d.sy) };
      const tiny = box.w < MARQUEE_MIN && box.h < MARQUEE_MIN;
      const hits = tiny
        ? []
        : (doc?.items ?? []).filter((i) => !i.hidden && !i.locked && boxesIntersect(box, bboxOf(i))).map((i) => i.id);
      if (d.mode === 'add') setSelection([...d.base, ...hits.filter((id) => !d.base.includes(id))]);
      else if (d.mode === 'subtract') setSelection(d.base.filter((id) => !hits.includes(id)));
      else setSelection(hits);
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
    const additive = e.shiftKey || e.metaKey || e.ctrlKey;
    let targets: string[];
    if (additive) {
      targets = selection.includes(item.id) ? selection.filter((x) => x !== item.id) : [...selection, item.id];
      setSelection(targets);
      if (!targets.includes(item.id)) return; // toggled off, nothing to drag
    } else if (selection.length > 1 && selection.includes(item.id)) {
      targets = selection; // keep the group together and drag it as one
    } else {
      targets = [item.id];
      setSelection(targets);
    }
    if (item.locked) return;
    const items = doc?.items ?? [];
    const ids = targets.filter((id) => !items.find((i) => i.id === id)?.locked);
    if (!ids.length) return;
    const p = toCanvas(e);
    start({ kind: 'move', ids, sx: p.x, sy: p.y, dx: 0, dy: 0 });
  };

  const onCanvasPointerDown = (e: React.PointerEvent) => {
    if (tool === 'select') {
      // Empty canvas starts a marquee: shift adds, alt subtracts, a click clears.
      const p = toCanvas(e);
      const mode = e.altKey ? 'subtract' : e.shiftKey || e.metaKey || e.ctrlKey ? 'add' : 'replace';
      start({ kind: 'marquee', sx: p.x, sy: p.y, cx: p.x, cy: p.y, mode, base: selection });
      return;
    }
    const p = toCanvas(e);
    if (tool === 'text') {
      const id = uid();
      commit([{
        op: 'add',
        item: {
          id, type: 'text', text: 'Text', x: round1(p.x), y: round1(p.y),
          size: Math.round((doc?.height ?? 512) / 8), fill: newFill || '#111111', font: doc?.fonts?.display ?? 'Inter, system-ui, sans-serif', weight: 600,
        },
      }]);
      selectOnly(id);
      setTool('select');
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
    const common = { id, x: round1(x), y: round1(y), opacity: 1, rotate: 0, fill: newFill || null, stroke: newStroke || null, strokeWidth: newStroke ? 2 : 0 };
    const item = t === 'rect' ? { ...common, type: 'rect' as const, w: round1(w), h: round1(h), r: 0 }
      : t === 'ellipse' ? { ...common, type: 'ellipse' as const, w: round1(w), h: round1(h) }
        : { ...common, type: 'line' as const, x1: round1(sx), y1: round1(sy), x2: round1(cx), y2: round1(cy), fill: null };
    commit([{ op: 'add', item }]);
    selectOnly(id);
    setTool('select');
  };

  const startResize = (e: React.PointerEvent, dir: ResizeDir) => {
    const it = selectedItem;
    if (!it || it.locked) return;
    e.stopPropagation();
    e.preventDefault();
    const b = bboxOf(it);
    const p = toCanvas(e);
    start({
      kind: 'resize', id: it.id, dir, sx: p.x, sy: p.y,
      x0: b.x, y0: b.y, w0: Math.max(1, b.w), h0: Math.max(1, b.h),
      box: { ...b }, ratio: ratioLock || e.shiftKey,
    });
  };

  const duplicateSelected = () => {
    const srcs = (doc?.items ?? []).filter((i) => selection.includes(i.id));
    if (!srcs.length) return;
    const copies = srcs.map((src) => {
      const copy: LogoItem = { ...src, id: uid(), x: round1(src.x + 16), y: round1(src.y + 16), label: src.label ? `${src.label} copy` : '' };
      if (src.type === 'line') {
        copy.x1 = round1((src.x1 ?? 0) + 16);
        copy.x2 = round1((src.x2 ?? 0) + 16);
        copy.y1 = round1((src.y1 ?? 0) + 16);
        copy.y2 = round1((src.y2 ?? 0) + 16);
      }
      return copy;
    });
    commit(copies.map((item) => ({ op: 'add', item })));
    setSelection(copies.map((c) => c.id));
  };

  const removeSelected = () => {
    const items = doc?.items ?? [];
    const ids = selection.filter((id) => !items.find((i) => i.id === id)?.locked);
    if (!ids.length) return;
    commit(ids.map((id) => ({ op: 'remove', id })));
    setSelection([]);
  };

  const setSelectionFill = (fill: string) => {
    const ids = (doc?.items ?? [])
      .filter((i) => selection.includes(i.id) && !i.locked && i.type !== 'image')
      .map((i) => i.id);
    if (!ids.length) return;
    commit(ids.map((id) => ({ op: 'update', id, patch: { fill } })));
  };

  // One selected item aligns to the canvas; several align to their shared box.
  const alignSelected = (edge: AlignEdge) => {
    if (!doc) return;
    const targets = doc.items.filter((i) => selection.includes(i.id) && !i.locked);
    const box = unionOfBoxes(targets.map(bboxOf));
    if (!targets.length || !box) return;
    let x = box.x;
    let y = box.y;
    if (edge === 'left') x = 0;
    if (edge === 'hcenter') x = (doc.width - box.w) / 2;
    if (edge === 'right') x = doc.width - box.w;
    if (edge === 'top') y = 0;
    if (edge === 'vcenter') y = (doc.height - box.h) / 2;
    if (edge === 'bottom') y = doc.height - box.h;
    const dx = x - box.x;
    const dy = y - box.y;
    if (!dx && !dy) return;
    commit(targets.map((it) => ({ op: 'update', id: it.id, patch: translatePatch(it, dx, dy) })));
  };

  const centerSelected = () => {
    if (!doc) return;
    const targets = doc.items.filter((i) => selection.includes(i.id) && !i.locked);
    const box = unionOfBoxes(targets.map(bboxOf));
    if (!targets.length || !box) return;
    const dx = (doc.width - box.w) / 2 - box.x;
    const dy = (doc.height - box.h) / 2 - box.y;
    if (!dx && !dy) return;
    commit(targets.map((it) => ({ op: 'update', id: it.id, patch: translatePatch(it, dx, dy) })));
  };

  const reorder = (id: string, to: number) => commit([{ op: 'reorder', id, to }]);

  async function onFile(file: File) {
    if (!doc) return;
    const dataUrl = await toDataUrl(file);
    const dims = await imageSize(dataUrl);
    const saved = await upload.mutateAsync(file);
    const scale = Math.min(1, (doc.width * 0.6) / dims.w, (doc.height * 0.6) / dims.h);
    const w = round1(dims.w * scale);
    const h = round1(dims.h * scale);
    const id = uid();
    commit([{ op: 'add', item: { id, type: 'image', href: saved.path, x: round1((doc.width - w) / 2), y: round1((doc.height - h) / 2), w, h, opacity: 1, rotate: 0 } }]);
    selectOnly(id);
  }

  // Exports follow the canvas in view: base logo, or the variant being edited.
  const currentSvg = activeVariant?.svg ?? data?.svg ?? '';
  const exportName = `${brandName.trim() || 'logo'}${activeVariant ? `-${activeVariant.theme}` : ''}`;
  const exportSvg = () => {
    if (currentSvg) download(currentSvg, `${exportName}.svg`, 'image/svg+xml');
  };
  const exportPng = async () => {
    if (!doc || !currentSvg) return;
    try { download(await rasterize(currentSvg, doc.width * exportScale, doc.height * exportScale), `${exportName}.png`, 'image/png'); }
    catch (e) { toast.error((e as Error).message); }
  };
  const exportIco = async () => {
    if (!currentSvg) return;
    try { download(pngToIco(await rasterize(currentSvg, 256, 256), 256), 'favicon.ico', 'image/x-icon'); }
    catch (e) { toast.error((e as Error).message); }
  };
  const exportSelection = async () => {
    const it = form ?? selectedItem;
    if (!it || it.type === 'image') {
      toast.error('Export the whole canvas for placed images');
      return;
    }
    const b = bboxOf(it);
    const pad = 8;
    const vb = { x: b.x - pad, y: b.y - pad, w: Math.max(1, b.w + pad * 2), h: Math.max(1, b.h + pad * 2) };
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb.x} ${vb.y} ${vb.w} ${vb.h}" width="${Math.round(vb.w * exportScale)}" height="${Math.round(vb.h * exportScale)}">${itemMarkup(it, base)}</svg>`;
    try {
      download(await rasterize(svg, vb.w * exportScale, vb.h * exportScale), `${brandName.trim() || 'logo'}-selection.png`, 'image/png');
    } catch (e) { toast.error((e as Error).message); }
  };

  const displayDoc = useMemo(() => {
    if (!doc) return null;
    if (!drag) return doc;
    if (drag.kind === 'move') {
      const ids = new Set(drag.ids);
      return { ...doc, items: doc.items.map((i) => (ids.has(i.id) ? { ...i, ...translatePatch(i, drag.dx, drag.dy) } : i)) };
    }
    if (drag.kind === 'resize') return { ...doc, items: doc.items.map((i) => (i.id === drag.id ? { ...i, ...drag.box } : i)) };
    return doc;
  }, [doc, drag]);

  const liveSelected = displayDoc ? displayDoc.items.filter((i) => selection.includes(i.id) && !i.hidden) : [];
  const overlayBoxes = liveSelected.map(bboxOf);
  const overlayBox = unionOfBoxes(overlayBoxes);
  const multi = liveSelected.length > 1;
  const marqueeBox = drag?.kind === 'marquee'
    ? { x: Math.min(drag.sx, drag.cx), y: Math.min(drag.sy, drag.cy), w: Math.abs(drag.cx - drag.sx), h: Math.abs(drag.cy - drag.sy) }
    : null;
  const drawing = drag?.kind === 'draw' ? drawPreview(drag.tool, drag.sx, drag.sy, drag.cx, drag.cy, newFill, newStroke, newStroke ? 2 : 0) : null;

  const patchForm = (p: Partial<LogoItem>) => setForm((f) => (f ? { ...f, ...p } : f));
  const canResize = !multi && !!selectedItem && (selectedItem.type === 'rect' || selectedItem.type === 'ellipse' || selectedItem.type === 'image');
  const showOverlay = tool === 'select' && liveSelected.length > 0 && !!overlayBox;

  // Keyboard: undo/redo, select all, nudge, delete, duplicate, escape.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
      if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); return; }
      if (mod && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        setSelection((doc?.items ?? []).filter((i) => !i.hidden && !i.locked).map((i) => i.id));
        return;
      }
      if (!selection.length) return;
      if (e.key === 'Escape') { setSelection([]); return; }
      if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); removeSelected(); return; }
      if (mod && e.key.toLowerCase() === 'd') { e.preventDefault(); duplicateSelected(); return; }
      if (e.key.startsWith('Arrow')) {
        const targets = (doc?.items ?? []).filter((i) => selection.includes(i.id) && !i.locked);
        if (!targets.length) return;
        e.preventDefault();
        const step = e.shiftKey ? 10 : 1;
        const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
        const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
        commit(targets.map((it) => ({ op: 'update', id: it.id, patch: translatePatch(it, dx, dy) })));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selection, doc, history, future]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!isConvId(convId)) {
    return <StartDesign what="The logo maker" />;
  }

  const ordered = doc ? [...doc.items].map((it, i) => ({ it, i })).reverse() : [];
  const selBox = overlayBox;
  const primaryFill = liveSelected[0]?.fill ?? null;
  const zoomW = (doc?.width ?? 0) * zoom;
  const zoomH = (doc?.height ?? 0) * zoom;

  return (
    <div className="flex h-full min-h-0 flex-col bg-panel">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-1 border-b border-line px-2 py-1.5">
        <div className="flex items-center gap-0.5 rounded-[10px] border border-line-strong p-0.5">
          <button
            type="button"
            aria-pressed={view === 'canvas'}
            onClick={() => setView('canvas')}
            className={cn('flex h-7 items-center gap-1 rounded-lg px-2 text-[12px]', view === 'canvas' ? 'bg-accent/15 text-accent' : 'text-dim hover:text-fg')}
          >
            <MousePointer2 className="size-3.5" /> Canvas
          </button>
          <button
            type="button"
            aria-pressed={view === 'variants'}
            onClick={() => setView('variants')}
            className={cn('flex h-7 items-center gap-1 rounded-lg px-2 text-[12px]', view === 'variants' ? 'bg-accent/15 text-accent' : 'text-dim hover:text-fg')}
          >
            <LayoutGrid className="size-3.5" /> Variants <span className="tabular-nums text-faint">{variants.length}</span>
          </button>
        </div>
        {activeVariant ? (
          <div className="flex min-w-0 items-center gap-1 rounded-lg bg-accent/15 px-2 py-1 text-[12px] text-accent">
            <span className="truncate">{activeVariant.name}</span>
            <button
              type="button"
              aria-label="Back to the base logo"
              onClick={() => { setActiveVariantId(null); setSelection([]); }}
              className="shrink-0 rounded p-0.5 hover:bg-hover"
            >
              <ArrowLeft className="size-3.5" />
            </button>
          </div>
        ) : null}
        <span className="mx-1 h-5 w-px bg-line" />
        {view === 'canvas' ? (<>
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
        <Tip label="Undo (Ctrl+Z)">
          <button
            type="button"
            aria-label="Undo"
            onClick={undo}
            disabled={!history.length}
            className="grid size-8 place-items-center rounded-lg text-dim hover:bg-hover hover:text-fg disabled:opacity-30 disabled:hover:bg-transparent"
          >
            <Undo2 className="size-4" />
          </button>
        </Tip>
        <Tip label="Redo (Ctrl+Shift+Z)">
          <button
            type="button"
            aria-label="Redo"
            onClick={redo}
            disabled={!future.length}
            className="grid size-8 place-items-center rounded-lg text-dim hover:bg-hover hover:text-fg disabled:opacity-30 disabled:hover:bg-transparent"
          >
            <Redo2 className="size-4" />
          </button>
        </Tip>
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
        <Tip label={showLayers ? 'Hide layers' : 'Show layers'}>
          <button
            type="button"
            aria-label={showLayers ? 'Hide layers' : 'Show layers'}
            aria-pressed={showLayers}
            onClick={() => setShowLayers((v) => !v)}
            className={cn('grid size-8 place-items-center rounded-lg text-dim hover:bg-hover hover:text-fg', showLayers && 'bg-accent/15 text-accent')}
          >
            <Layers className="size-4" />
          </button>
        </Tip>
        <span className="ml-auto" />
        <Tip label="Zoom out"><button type="button" aria-label="Zoom out" onClick={() => setZoom((z) => clamp(z / 1.25, 0.05, 8))} className="grid size-8 place-items-center rounded-lg text-dim hover:bg-hover hover:text-fg"><ZoomOut className="size-4" /></button></Tip>
        <span className="w-11 text-center text-xs tabular-nums text-dim">{Math.round(zoom * 100)}%</span>
        <Tip label="Zoom in"><button type="button" aria-label="Zoom in" onClick={() => setZoom((z) => clamp(z * 1.25, 0.05, 8))} className="grid size-8 place-items-center rounded-lg text-dim hover:bg-hover hover:text-fg"><ZoomIn className="size-4" /></button></Tip>
        <Tip label="Fit to window"><button type="button" aria-label="Fit" onClick={() => { const el = scrollRef.current; if (el && doc) { const pad = 56; setZoom(clamp(Math.min((el.clientWidth - pad * 2) / doc.width, (el.clientHeight - pad * 2) / doc.height), 0.05, 8)); } }} className="grid h-8 place-items-center rounded-lg px-2 text-xs text-dim hover:bg-hover hover:text-fg">Fit</button></Tip>
        <span className="mx-1 h-5 w-px bg-line" />
        </>) : null}
        <Button className="ml-auto" size="sm" variant="primary" onClick={() => saveBrand.mutate()} disabled={!doc || saveBrand.isPending}><Save className="size-3.5" /> Save kit</Button>
      </div>

      {view === 'variants' ? (
        <VariantsGallery
          variants={variants}
          activeVariantId={activeVariantId}
          busy={regenerate.isPending}
          canRegenerate={!!rootDoc && rootDoc.items.length > 0}
          onEdit={(id) => { setActiveVariantId(id); setSelection([]); setView('canvas'); }}
          onRegenerate={() => regenerate.mutate()}
        />
      ) : (
      <div className="flex min-h-0 flex-1">
        {showLayers ? (
          <aside aria-label="Layers" className="flex w-56 shrink-0 flex-col border-r border-line">
            <div className="flex items-center justify-between px-2.5 py-2">
              <span className="flex items-center gap-1.5 text-[12.5px] font-medium text-dim"><Layers className="size-3.5" /> Layers</span>
              <span className="text-[11px] tabular-nums text-faint">{doc?.items.length ?? 0}</span>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto px-1.5 pb-2">
              {ordered.length === 0 ? (
                <p className="px-2 py-3 text-[12px] text-faint">No layers yet. Draw a shape or add text.</p>
              ) : ordered.map(({ it, i }) => {
                const active = selection.includes(it.id);
                return (
                  <div
                    key={it.id}
                    draggable
                    onDragStart={() => setLayerDragId(it.id)}
                    onDragEnd={() => setLayerDragId(null)}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => { e.preventDefault(); if (layerDragId && layerDragId !== it.id) reorder(layerDragId, i); setLayerDragId(null); }}
                    onClick={(e) => { if (e.shiftKey || e.metaKey || e.ctrlKey) toggleSelection(it.id); else selectOnly(it.id); }}
                    className={cn(
                      'group flex h-8 cursor-pointer items-center gap-1.5 rounded-md px-1.5 text-[12.5px]',
                      active ? 'bg-accent/15 text-fg' : 'text-dim hover:bg-hover hover:text-fg',
                      layerDragId === it.id && 'opacity-50',
                    )}
                  >
                    <span className={cn('shrink-0', it.hidden ? 'text-faint' : 'text-faint')}><TypeIcon type={it.type} /></span>
                    {renamingId === it.id ? (
                      <input
                        autoFocus
                        value={renameText}
                        onChange={(e) => setRenameText(e.currentTarget.value)}
                        onBlur={() => { updateItem(it.id, { label: renameText.slice(0, 40) }); setRenamingId(null); }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') { e.preventDefault(); updateItem(it.id, { label: renameText.slice(0, 40) }); setRenamingId(null); }
                          if (e.key === 'Escape') { e.preventDefault(); setRenamingId(null); }
                        }}
                        onClick={(e) => e.stopPropagation()}
                        className="min-w-0 flex-1 rounded border border-line-strong bg-sunken px-1 text-[12px] text-fg outline-none"
                      />
                    ) : (
                      <span
                        className={cn('min-w-0 flex-1 truncate', it.hidden && 'text-faint line-through')}
                        onDoubleClick={(e) => { e.stopPropagation(); setRenamingId(it.id); setRenameText(it.label || layerLabel(it)); }}
                        title="Double click to rename"
                      >
                        {layerLabel(it)}
                      </span>
                    )}
                    <button
                      type="button"
                      aria-label={it.hidden ? 'Show layer' : 'Hide layer'}
                      onClick={(e) => { e.stopPropagation(); updateItem(it.id, { hidden: !it.hidden }); }}
                      className={cn('shrink-0 rounded p-0.5 hover:bg-hover', it.hidden ? 'text-faint' : 'text-dim opacity-0 group-hover:opacity-100')}
                    >
                      {it.hidden ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
                    </button>
                    <button
                      type="button"
                      aria-label={it.locked ? 'Unlock layer' : 'Lock layer'}
                      onClick={(e) => { e.stopPropagation(); updateItem(it.id, { locked: !it.locked }); }}
                      className={cn('shrink-0 rounded p-0.5 hover:bg-hover', it.locked ? 'text-accent' : 'text-faint opacity-0 group-hover:opacity-100')}
                    >
                      {it.locked ? <Lock className="size-3.5" /> : <LockOpen className="size-3.5" />}
                    </button>
                  </div>
                );
              })}
            </div>
          </aside>
        ) : null}

        {/* Canvas */}
        <div ref={scrollRef} className="relative min-h-0 flex-1 overflow-auto [background-image:conic-gradient(#00000008_0_25%,transparent_0_50%,#00000008_0_75%,transparent_0)] [background-size:20px_20px]">
          {doc ? (
            <div className="flex min-h-full min-w-full items-center justify-center p-10">
              <div className="relative" style={{ width: zoomW, height: zoomH }}>
                <svg
                  ref={svgRef}
                  width={zoomW}
                  height={zoomH}
                  viewBox={`0 0 ${doc.width} ${doc.height}`}
                  className="block shadow-[0_0_0_1px_var(--line-strong),0_12px_40px_-16px_rgba(0,0,0,0.4)]"
                  onPointerDown={onCanvasPointerDown}
                >
                  {doc.background ? <rect x={0} y={0} width={doc.width} height={doc.height} fill={doc.background} /> : <rect x={0} y={0} width={doc.width} height={doc.height} fill="#ffffff" />}
                  {displayDoc?.items.filter((it) => !it.hidden).map((item) => (
                    <ItemShape key={item.id} item={item} base={base} cursor={tool === 'select' ? (item.locked ? 'default' : 'move') : 'crosshair'} onPointerDown={(e) => onItemPointerDown(e, item)} />
                  ))}
                  {drawing && <ItemShape item={drawing} base={base} cursor="crosshair" />}
                </svg>

                {marqueeBox ? (
                  <div
                    className="pointer-events-none absolute border border-[var(--accent)] bg-[var(--accent)]/10"
                    style={{ left: marqueeBox.x * zoom, top: marqueeBox.y * zoom, width: Math.max(1, marqueeBox.w * zoom), height: Math.max(1, marqueeBox.h * zoom) }}
                  />
                ) : null}

                {showOverlay && selBox ? (
                  <div className="pointer-events-none absolute inset-0">
                    {overlayBoxes.map((b, idx) => (
                      <div
                        key={`sel-${idx}`}
                        className="absolute border-[1.5px] border-[var(--accent)]"
                        style={{ left: b.x * zoom, top: b.y * zoom, width: Math.max(1, b.w * zoom), height: Math.max(1, b.h * zoom) }}
                      />
                    ))}
                    {multi ? (
                      <div
                        className="absolute border-[1.5px] border-dashed border-[var(--accent)]"
                        style={{ left: selBox.x * zoom, top: selBox.y * zoom, width: Math.max(1, selBox.w * zoom), height: Math.max(1, selBox.h * zoom) }}
                      />
                    ) : null}
                    {canResize && !selectedItem?.locked ? RESIZE_HANDLES.map((h) => (
                      <div
                        key={h.dir}
                        role="presentation"
                        onPointerDown={(e) => startResize(e, h.dir)}
                        className="pointer-events-auto absolute size-2.5 rounded-[2px] border border-[var(--accent)] bg-white shadow-sm"
                        style={{
                          left: (selBox.x + selBox.w * h.fx) * zoom,
                          top: (selBox.y + selBox.h * h.fy) * zoom,
                          transform: 'translate(-50%, -50%)',
                          cursor: h.cursor,
                        }}
                      />
                    )) : null}
                    <div
                      className="pointer-events-auto absolute z-10 flex items-center gap-0.5 rounded-xl border border-line bg-panel p-1 shadow-lg shadow-black/20"
                      style={{ left: (selBox.x + selBox.w / 2) * zoom, top: selBox.y * zoom - 46, transform: 'translateX(-50%)' }}
                    >
                      {(['left', 'hcenter', 'right', 'top', 'vcenter', 'bottom'] as AlignEdge[]).map((edge, idx) => (
                        <Fragment key={edge}>
                          {idx === 3 ? <span className="mx-0.5 h-4 w-px bg-line" /> : null}
                          <Tip label={`Align ${edge}`}>
                            <button
                              type="button"
                              aria-label={`Align ${edge}`}
                              onClick={() => alignSelected(edge)}
                              className="grid size-6 place-items-center rounded-md text-dim hover:bg-hover hover:text-fg"
                            >
                              <AlignGlyph edge={edge} />
                            </button>
                          </Tip>
                        </Fragment>
                      ))}
                      <span className="mx-0.5 h-4 w-px bg-line" />
                      <label title="Fill colour" className="relative grid size-6 cursor-pointer place-items-center rounded-md border border-line">
                        <span className="size-3.5 rounded-sm" style={{ background: primaryFill ?? 'transparent' }} />
                        <input
                          type="color"
                          value={/^#[0-9a-f]{6}$/i.test(primaryFill ?? '') ? primaryFill! : '#111111'}
                          onChange={(e) => setSelectionFill(e.currentTarget.value)}
                          className="absolute inset-0 cursor-pointer opacity-0"
                          aria-label="Fill colour"
                        />
                      </label>
                      <span className="mx-0.5 h-4 w-px bg-line" />
                      <Tip label="Duplicate"><button type="button" aria-label="Duplicate" onClick={duplicateSelected} className="grid size-6 place-items-center rounded-md text-dim hover:bg-hover hover:text-fg"><Copy className="size-3.5" /></button></Tip>
                      <Tip label="Delete"><button type="button" aria-label="Delete" onClick={removeSelected} className="grid size-6 place-items-center rounded-md text-danger hover:bg-danger/10"><Trash2 className="size-3.5" /></button></Tip>
                    </div>
                    <div
                      className="absolute rounded bg-[var(--accent)] px-1.5 py-0.5 text-[10px] font-medium tabular-nums text-white shadow-sm"
                      style={{ left: (selBox.x + selBox.w / 2) * zoom, top: (selBox.y + selBox.h) * zoom + 6, transform: 'translateX(-50%)' }}
                    >
                      {multi ? `${liveSelected.length} layers` : `${Math.round(selBox.w)} × ${Math.round(selBox.h)}`}
                    </div>
                  </div>
                ) : null}
              </div>
            </div>
          ) : (
            <div className="flex h-full items-center justify-center text-sm text-dim">Loading canvas…</div>
          )}
        </div>

        {/* Inspector */}
        <aside className="flex w-[268px] shrink-0 flex-col gap-2 overflow-y-auto border-l border-line p-3">
          <div className="flex items-center justify-between">
            <span className="text-[12.5px] font-medium text-dim">{selectedItem ? 'Selection' : selection.length > 1 ? `${selection.length} layers` : 'Canvas'}</span>
            {selection.length > 0 ? (
              <div className="flex items-center gap-1">
                <Tip label="Duplicate"><button type="button" aria-label="Duplicate" onClick={duplicateSelected} className="grid size-6 place-items-center rounded-md text-dim hover:bg-hover hover:text-fg"><Copy className="size-3.5" /></button></Tip>
                <Tip label="Delete"><button type="button" aria-label="Delete" onClick={removeSelected} className="grid size-6 place-items-center rounded-md text-danger hover:bg-danger/10"><Trash2 className="size-3.5" /></button></Tip>
                <Tip label="Deselect"><button type="button" aria-label="Deselect" onClick={() => setSelection([])} className="grid size-6 place-items-center rounded-md text-dim hover:bg-hover hover:text-fg"><X className="size-3.5" /></button></Tip>
              </div>
            ) : null}
          </div>

          {selectedItem && form ? (
            <>
              <Section title="Selection" action={<span className="text-[11px] text-faint">{layerLabel(form)}</span>}>
                {form.type === 'line' ? (
                  <div className="grid grid-cols-2 gap-1.5">
                    <NumField label="X1" value={form.x1 ?? 0} onChange={(n) => patchForm({ x1: n })} />
                    <NumField label="Y1" value={form.y1 ?? 0} onChange={(n) => patchForm({ y1: n })} />
                    <NumField label="X2" value={form.x2 ?? 0} onChange={(n) => patchForm({ x2: n })} />
                    <NumField label="Y2" value={form.y2 ?? 0} onChange={(n) => patchForm({ y2: n })} />
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-1.5">
                    <NumField label="X" value={form.x} onChange={(n) => patchForm({ x: n })} />
                    <NumField label="Y" value={form.y} onChange={(n) => patchForm({ y: n })} />
                    {form.type !== 'text' ? (
                      <>
                        <NumField label="W" value={form.w ?? 0} min={1} onChange={(n) => patchForm({ w: Math.max(1, n) })} />
                        <NumField label="H" value={form.h ?? 0} min={1} onChange={(n) => patchForm({ h: Math.max(1, n) })} />
                      </>
                    ) : (
                      <>
                        <NumField label="S" value={form.size ?? 48} min={4} onChange={(n) => patchForm({ size: Math.max(4, n) })} />
                        <NumField label="Wt" value={form.weight ?? 500} onChange={(n) => patchForm({ weight: clamp(n, 100, 900) })} />
                      </>
                    )}
                  </div>
                )}
                {form.type === 'rect' ? <NumField label="R" value={form.r ?? 0} min={0} onChange={(n) => patchForm({ r: Math.max(0, n) })} /> : null}
                {form.type === 'text' ? (
                  <>
                    <FieldRow label="Text"><Input value={form.text ?? ''} onChange={(e) => patchForm({ text: e.currentTarget.value })} /></FieldRow>
                    <FieldRow label="Font">
                      <select value={form.font ?? doc?.fonts?.sans} onChange={(e) => patchForm({ font: e.currentTarget.value })} className="h-8 w-full rounded-[8px] border border-line-strong bg-sunken px-2 text-[12px] text-fg outline-none">
                        {(doc?.fonts ? [doc.fonts.display, doc.fonts.sans, doc.fonts.mono] : ['system-ui']).filter((f, i, a) => a.indexOf(f) === i).map((f) => <option key={f} value={f}>{f}</option>)}
                      </select>
                    </FieldRow>
                  </>
                ) : null}
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    aria-pressed={ratioLock}
                    onClick={() => setRatioLock((v) => !v)}
                    className={cn('flex h-7 flex-1 items-center justify-center gap-1 rounded-[8px] border text-[11px]', ratioLock ? 'border-accent/50 bg-accent/15 text-accent' : 'border-line-strong text-dim hover:text-fg')}
                  >
                    <Lock className="size-3" /> Lock ratio
                  </button>
                  <button type="button" onClick={centerSelected} className="h-7 flex-1 rounded-[8px] border border-line-strong text-[11px] text-dim hover:text-fg">Center</button>
                </div>
                <div className="flex items-center gap-1">
                  {(['left', 'hcenter', 'right', 'top', 'vcenter', 'bottom'] as AlignEdge[]).map((edge) => (
                    <Tip key={edge} label={`Align ${edge}`}>
                      <button type="button" aria-label={`Align ${edge}`} onClick={() => alignSelected(edge)} className="grid size-7 flex-1 place-items-center rounded-md border border-line-strong text-dim hover:bg-hover hover:text-fg">
                        <AlignGlyph edge={edge} />
                      </button>
                    </Tip>
                  ))}
                </div>
              </Section>

              {form.type !== 'image' ? (
                <>
                  <Section title="Fill">
                    <ColorRow label="Colour" value={form.fill ?? null} onChange={(v) => patchForm({ fill: v })} />
                  </Section>
                  <Section title="Stroke">
                    <ColorRow label="Colour" value={form.stroke ?? null} onChange={(v) => patchForm({ stroke: v })} />
                    <div className="flex items-center justify-between gap-2">
                      <Label>Weight</Label>
                      <input type="number" min={0} step={0.5} value={form.strokeWidth ?? 0} onChange={(e) => patchForm({ strokeWidth: Math.max(0, Number(e.currentTarget.value) || 0) })} className="h-8 w-20 rounded-[8px] border border-line-strong bg-sunken px-2 text-right text-[12px] tabular-nums text-fg outline-none" />
                    </div>
                  </Section>
                </>
              ) : null}

              <Section title="Layer">
                <div className="flex items-center justify-between gap-2">
                  <Label>Opacity</Label>
                  <div className="flex items-center gap-2">
                    <input type="range" min={0} max={1} step={0.05} value={form.opacity} onChange={(e) => patchForm({ opacity: Number(e.currentTarget.value) })} className="w-28 accent-[var(--accent)]" />
                    <span className="w-9 text-right text-[11px] tabular-nums text-dim">{Math.round(form.opacity * 100)}%</span>
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <Label>Rotate</Label>
                  <input type="number" step={1} value={form.rotate} onChange={(e) => patchForm({ rotate: Number(e.currentTarget.value) || 0 })} className="h-8 w-20 rounded-[8px] border border-line-strong bg-sunken px-2 text-right text-[12px] tabular-nums text-fg outline-none" />
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <button type="button" aria-pressed={form.hidden} onClick={() => patchForm({ hidden: !form.hidden })} className={cn('flex h-7 items-center justify-center gap-1 rounded-[8px] border text-[11px]', form.hidden ? 'border-accent/50 bg-accent/15 text-accent' : 'border-line-strong text-dim hover:text-fg')}>
                    {form.hidden ? <EyeOff className="size-3" /> : <Eye className="size-3" />} {form.hidden ? 'Hidden' : 'Visible'}
                  </button>
                  <button type="button" aria-pressed={form.locked} onClick={() => patchForm({ locked: !form.locked })} className={cn('flex h-7 items-center justify-center gap-1 rounded-[8px] border text-[11px]', form.locked ? 'border-accent/50 bg-accent/15 text-accent' : 'border-line-strong text-dim hover:text-fg')}>
                    {form.locked ? <Lock className="size-3" /> : <LockOpen className="size-3" />} {form.locked ? 'Locked' : 'Unlocked'}
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <button type="button" onClick={() => reorder(form.id, (doc?.items.length ?? 1) - 1)} className="h-7 rounded-[8px] border border-line-strong text-[11px] text-dim hover:text-fg">Bring to front</button>
                  <button type="button" onClick={() => reorder(form.id, 0)} className="h-7 rounded-[8px] border border-line-strong text-[11px] text-dim hover:text-fg">Send to back</button>
                </div>
              </Section>
            </>
          ) : selection.length > 1 ? (
            <Section title="Selection" action={<span className="text-[11px] text-faint">{selection.length} layers</span>}>
              <div className="flex flex-col gap-1">
                {liveSelected.slice(0, 6).map((it) => (
                  <div key={it.id} className="flex items-center gap-1.5 text-[11.5px] text-dim">
                    <span className="shrink-0 text-faint"><TypeIcon type={it.type} /></span>
                    <span className="min-w-0 flex-1 truncate">{layerLabel(it)}</span>
                    {it.locked ? <Lock className="size-3 text-faint" /> : null}
                  </div>
                ))}
                {liveSelected.length > 6 ? <div className="text-[11px] text-faint">and {liveSelected.length - 6} more</div> : null}
              </div>
              <div className="flex items-center gap-1">
                {(['left', 'hcenter', 'right', 'top', 'vcenter', 'bottom'] as AlignEdge[]).map((edge) => (
                  <Tip key={edge} label={`Align ${edge}`}>
                    <button type="button" aria-label={`Align ${edge}`} onClick={() => alignSelected(edge)} className="grid size-7 flex-1 place-items-center rounded-md border border-line-strong text-dim hover:bg-hover hover:text-fg">
                      <AlignGlyph edge={edge} />
                    </button>
                  </Tip>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <button type="button" onClick={centerSelected} className="h-7 rounded-[8px] border border-line-strong text-[11px] text-dim hover:text-fg">Center all</button>
                <button type="button" onClick={removeSelected} className="h-7 rounded-[8px] border border-danger/40 text-[11px] text-danger hover:bg-danger/10">Delete all</button>
              </div>
              <p className="text-[11px] leading-relaxed text-faint">Align works inside the selection when more than one layer is picked. Drag any of them to move the set.</p>
            </Section>
          ) : null}

          <Section title="Canvas">
            <div className="grid grid-cols-2 gap-1.5">
              <NumField label="W" value={doc?.width ?? 512} min={CANVAS_MIN} onChange={(n) => commit([{ op: 'set', width: clamp(n || 512, CANVAS_MIN, CANVAS_MAX) }])} />
              <NumField label="H" value={doc?.height ?? 512} min={CANVAS_MIN} onChange={(n) => commit([{ op: 'set', height: clamp(n || 512, CANVAS_MIN, CANVAS_MAX) }])} />
            </div>
            <div className="flex items-center gap-2">
              <input type="color" value={doc?.background || '#ffffff'} onChange={(e) => commit([{ op: 'set', background: e.currentTarget.value }])} className="h-7 w-8 cursor-pointer rounded border border-line bg-transparent p-0.5" />
              <button type="button" onClick={() => commit([{ op: 'set', background: null }])} className="text-xs text-dim hover:text-fg">Transparent</button>
            </div>
            <FieldRow label="Brand name"><Input value={brandName} onChange={(e) => setBrandName(e.currentTarget.value)} /></FieldRow>
          </Section>

          <Section title="Export">
            <div className="flex items-center justify-between gap-2">
              <Label>Scale</Label>
              <select value={exportScale} onChange={(e) => setExportScale(Number(e.currentTarget.value))} className="h-8 w-20 rounded-[8px] border border-line-strong bg-sunken px-2 text-[12px] text-fg outline-none">
                {[1, 2, 3, 4].map((s) => <option key={s} value={s}>{s}×</option>)}
              </select>
            </div>
            <div className="text-[11px] text-faint">{(doc?.width ?? 0) * exportScale} × {(doc?.height ?? 0) * exportScale} px</div>
            <div className="grid grid-cols-2 gap-1.5">
              <Button size="sm" onClick={() => void exportPng()} disabled={!data}><Download className="size-3.5" /> PNG</Button>
              <Button size="sm" onClick={exportSvg} disabled={!data}><Download className="size-3.5" /> SVG</Button>
              <Button size="sm" onClick={() => void exportIco()} disabled={!data}><Download className="size-3.5" /> ICO</Button>
              <Button size="sm" onClick={() => void exportSelection()} disabled={!selectedItem}><Download className="size-3.5" /> Selection</Button>
            </div>
          </Section>

          <p className="text-xs leading-relaxed text-faint">The agent can also edit this logo through chat. Ask it to draw, refine or generate a mark and the result lands on this canvas.</p>
        </aside>
      </div>
      )}

      {/* Status bar */}
      <div className="flex items-center gap-3 border-t border-line px-3 py-1 text-[11px] tabular-nums text-faint">
        <span>{doc?.items.length ?? 0} layers</span>
        {selection.length > 1 ? <span className="text-dim">{selection.length} selected</span> : null}
        {selBox ? (
          <span className="text-dim">
            X {Math.round(selBox.x)} · Y {Math.round(selBox.y)} · {Math.round(selBox.w)} × {Math.round(selBox.h)}
          </span>
        ) : null}
        <span className="ml-auto flex items-center gap-1.5">
          <span className={cn('size-1.5 rounded-full bg-[var(--accent)]', mutateOps.isPending && 'animate-pulse')} />
          {mutateOps.isPending ? 'saving…' : 'synced'}
        </span>
        <span>{doc?.width ?? 0} × {doc?.height ?? 0}</span>
        <span>{Math.round(zoom * 100)}%</span>
      </div>
    </div>
  );
}

function Section({ title, children, action, defaultOpen = true }: { title: string; children: React.ReactNode; action?: React.ReactNode; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className="border-b border-line pb-2.5">
      <div className="flex items-center justify-between py-1">
        <button type="button" onClick={() => setOpen((o) => !o)} className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-dim hover:text-fg">
          <ChevronDown className={cn('size-3 transition-transform', !open && '-rotate-90')} />
          {title}
        </button>
        {action}
      </div>
      {open ? <div className="grid gap-2 pt-0.5">{children}</div> : null}
    </section>
  );
}

function NumField({ label, value, onChange, min, step }: { label: string; value: number; onChange: (n: number) => void; min?: number; step?: number }) {
  return (
    <label className="flex h-8 items-center gap-1 rounded-[8px] border border-line-strong bg-sunken px-1.5 focus-within:border-accent/60">
      <span className="w-4 shrink-0 text-[10px] uppercase text-faint">{label}</span>
      <input
        type="number"
        value={Number.isFinite(value) ? round1(value) : 0}
        min={min}
        step={step ?? 1}
        onChange={(e) => onChange(Number(e.currentTarget.value))}
        className="w-full bg-transparent text-[12px] tabular-nums text-fg outline-none"
      />
    </label>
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
  const [text, setText] = useState(value ?? '');
  useEffect(() => { setText(value ?? ''); }, [value]);
  const commit = () => {
    const s = text.trim();
    if (/^#[0-9a-f]{3,8}$/i.test(s)) onChange(s.toLowerCase());
    else if (/^(none|transparent)$/i.test(s)) onChange(null);
    else setText(value ?? '');
  };
  return (
    <div className="flex items-center justify-between gap-2">
      <Label>{label}</Label>
      <div className="flex items-center gap-1.5">
        <label className="relative h-7 w-7 cursor-pointer overflow-hidden rounded border border-line">
          <span className="absolute inset-0" style={{ background: value ?? 'transparent' }} />
          <input
            type="color"
            value={/^#[0-9a-f]{6}$/i.test(value ?? '') ? value! : '#111111'}
            onChange={(e) => onChange(e.currentTarget.value)}
            className="absolute inset-0 cursor-pointer opacity-0"
            aria-label={`${label} colour`}
          />
        </label>
        <input
          value={text}
          onChange={(e) => setText(e.currentTarget.value)}
          onBlur={commit}
          onKeyDown={(e) => { if (e.key === 'Enter') commit(); }}
          placeholder="none"
          aria-label={`${label} hex`}
          className="h-7 w-20 rounded border border-line-strong bg-sunken px-1.5 text-[11px] tabular-nums text-fg outline-none"
        />
        <button type="button" onClick={() => onChange(null)} className={cn('rounded px-1 py-0.5 text-[10px]', value === null ? 'bg-accent/15 text-accent' : 'text-dim hover:text-fg')}>none</button>
      </div>
    </div>
  );
}

// ── variants gallery ───────────────────────────────────────────────────────

const LOGO_KINDS: { kind: LogoKind; label: string; blurb: string }[] = [
  { kind: 'logo', label: 'Logo', blurb: 'Mark and name together' },
  { kind: 'icon', label: 'Icon', blurb: 'The mark alone, square' },
  { kind: 'wordmark', label: 'Wordmark', blurb: 'The name alone' },
];

const LOGO_THEMES: { theme: LogoTheme; label: string }[] = [
  { theme: 'light', label: 'Light' },
  { theme: 'dark', label: 'Dark' },
  { theme: 'grayscale', label: 'Grayscale' },
];

const THEME_TILE: Record<LogoTheme, string> = {
  light: 'bg-white',
  dark: 'bg-[#0b0b0c]',
  grayscale: 'bg-[linear-gradient(45deg,#f4f4f5_25%,transparent_25%,transparent_75%,#f4f4f5_75%),linear-gradient(45deg,#f4f4f5_25%,#ffffff_25%,#ffffff_75%,#f4f4f5_75%)] [background-size:16px_16px] [background-position:0_0,8px_8px]',
};

function VariantsGallery({
  variants,
  activeVariantId,
  busy,
  canRegenerate,
  onEdit,
  onRegenerate,
}: {
  variants: LogoVariant[];
  activeVariantId: string | null;
  busy: boolean;
  canRegenerate: boolean;
  onEdit: (id: string) => void;
  onRegenerate: () => void;
}) {
  return (
    <div className="min-h-0 flex-1 overflow-y-auto p-5">
      <div className="mx-auto flex max-w-4xl flex-col gap-6">
        <header className="flex flex-wrap items-start gap-3">
          <div className="min-w-0 flex-1">
            <h3 className="text-[13.5px] font-medium text-fg">Variants</h3>
            <p className="mt-0.5 max-w-xl text-[12.5px] leading-relaxed text-dim">
              Light, dark and grayscale versions of the logo, the icon and the wordmark, derived from the base canvas. Pick one to edit it in place; the kit saves all nine.
            </p>
          </div>
          <Button size="sm" onClick={onRegenerate} disabled={busy || !canRegenerate}>
            <Sparkles className="size-3.5" /> {busy ? 'Generating…' : variants.length ? 'Regenerate' : 'Generate variants'}
          </Button>
        </header>

        {variants.length === 0 ? (
          <div className="grid place-items-center rounded-xl border border-dashed border-line-strong px-6 py-12 text-center">
            <LayoutGrid className="size-6 text-faint" />
            <p className="mt-3 max-w-sm text-[13px] text-dim">
              Draw a mark on the canvas first, then generate the family: nine files, ready for light and dark UI.
            </p>
            {!canRegenerate ? <p className="mt-1 text-[12px] text-faint">The canvas is empty.</p> : null}
          </div>
        ) : LOGO_KINDS.map(({ kind, label, blurb }) => {
          const group = variants.filter((v) => v.kind === kind);
          if (!group.length) return null;
          return (
            <section key={kind} className="flex flex-col gap-2">
              <div className="flex flex-wrap items-baseline gap-2">
                <h4 className="text-[12.5px] font-medium text-fg">{label}</h4>
                <span className="text-[11.5px] text-faint">{blurb}</span>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                {LOGO_THEMES.map(({ theme, label: themeLabel }) => {
                  const v = group.find((x) => x.theme === theme);
                  if (!v) return null;
                  const active = v.id === activeVariantId;
                  return (
                    <figure key={v.id} className={cn('m-0 overflow-hidden rounded-xl border bg-panel', active ? 'border-[var(--accent)]' : 'border-line')}>
                      <div className={cn('grid aspect-[4/3] place-items-center overflow-hidden p-4', THEME_TILE[theme])}>
                        <img src={svgUrl(v.svg)} alt={`${v.name} preview`} className="max-h-full max-w-full object-contain" />
                      </div>
                      <figcaption className="flex items-center gap-1.5 border-t border-line px-2.5 py-1.5">
                        <span className="min-w-0 flex-1 truncate text-[12.5px] text-fg">{themeLabel}</span>
                        <span className="shrink-0 text-[11px] tabular-nums text-faint">{v.width}×{v.height}</span>
                        <Button size="sm" variant={active ? 'primary' : 'ghost'} onClick={() => onEdit(v.id)}>{active ? 'Editing' : 'Edit'}</Button>
                      </figcaption>
                    </figure>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
