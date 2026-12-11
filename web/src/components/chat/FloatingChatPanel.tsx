import { useEffect, useRef, useState } from 'react';
import { GripHorizontal, Minimize2, PanelLeftClose } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Tip } from '@/components/ui/tooltip';

const MIN_W = 320;
const MIN_H = 240;

/**
 * A floating, draggable, resizable panel that hosts the chat when it is
 * detached from the split layout. The header is the drag grip; the bottom-right
 * corner resizes.
 */
export function FloatingChatPanel({ children, title, onDock, onHide }: {
  children: React.ReactNode;
  title: string;
  onDock: () => void;
  onHide: () => void;
}) {
  const [pos, setPos] = useState({ x: 20, y: 20 });
  const [size, setSize] = useState({ w: 420, h: 640 });
  const panelRef = useRef<HTMLDivElement>(null);
  const stopDrag = useRef<(() => void) | null>(null);

  // Drop any in-flight drag/resize listeners if the panel unmounts mid-gesture.
  useEffect(() => () => stopDrag.current?.(), []);

  const clamp = (x: number, y: number, w: number, h: number) => {
    const parent = panelRef.current?.offsetParent as HTMLElement | null;
    if (!parent) return { x, y, w, h };
    const pw = parent.clientWidth;
    const ph = parent.clientHeight;
    const cw = Math.min(Math.max(MIN_W, w), pw);
    const ch = Math.min(Math.max(MIN_H, h), ph);
    return {
      x: Math.round(Math.min(Math.max(0, x), Math.max(0, pw - cw))),
      y: Math.round(Math.min(Math.max(0, y), Math.max(0, ph - ch))),
      w: cw,
      h: ch,
    };
  };

  const startDrag = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest('button')) return;
    e.preventDefault();
    const from = { x: pos.x, y: pos.y };
    const w = size.w;
    const h = size.h;
    const startX = e.clientX;
    const startY = e.clientY;
    const move = (ev: PointerEvent) => setPos(() => { const c = clamp(from.x + ev.clientX - startX, from.y + ev.clientY - startY, w, h); return { x: c.x, y: c.y }; });
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      stopDrag.current = null;
    };
    stopDrag.current = up;
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  };

  const startResize = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const from = { w: size.w, h: size.h };
    const startX = e.clientX;
    const startY = e.clientY;
    const move = (ev: PointerEvent) => {
      const c = clamp(pos.x, pos.y, from.w + ev.clientX - startX, from.h + ev.clientY - startY);
      setSize({ w: c.w, h: c.h });
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      stopDrag.current = null;
    };
    stopDrag.current = up;
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  };

  return (
    <div
      ref={panelRef}
      style={{ left: pos.x, top: pos.y, width: size.w, height: size.h }}
      className="absolute z-40 flex flex-col overflow-hidden rounded-xl border border-line bg-panel shadow-pop"
    >
      <div
        onPointerDown={startDrag}
        className="flex shrink-0 cursor-grab touch-none select-none items-center gap-2 border-b border-line bg-panel/95 px-2.5 py-1.5 active:cursor-grabbing"
      >
        <GripHorizontal className="size-3.5 shrink-0 text-faint" />
        <span className="min-w-0 flex-1 truncate text-[12.5px] font-medium text-fg">{title}</span>
        <Tip label="Dock the chat back"><Button variant="ghost" size="icon-sm" aria-label="Dock the chat back" onClick={onDock}><Minimize2 /></Button></Tip>
        <Tip label="Hide the chat"><Button variant="ghost" size="icon-sm" aria-label="Hide the chat" onClick={onHide}><PanelLeftClose /></Button></Tip>
      </div>
      <div className="flex min-h-0 flex-1 flex-col">{children}</div>
      <div
        onPointerDown={startResize}
        title="Drag to resize"
        className="absolute bottom-0 right-0 z-10 h-4 w-4 cursor-se-resize touch-none"
      >
        <span className="absolute bottom-1 right-1 size-2 rounded-sm border-b border-r border-line-strong" />
      </div>
    </div>
  );
}
