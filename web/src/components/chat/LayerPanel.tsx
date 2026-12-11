import { useCallback, useState } from 'react';
import { ChevronDown, ChevronRight, Layers, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Tip } from '@/components/ui/tooltip';

/** One row of the page as the iframe reports it. `ref` is data-shmakk-id. */
export interface LayerNode {
  ref: string;
  tag: string;
  text: string;
  children: LayerNode[];
}

export type LayerWhere = 'before' | 'after' | 'last';

// A drop in the middle of a row nests, so only tags that legally hold children
// offer it. Everything else takes the element as a sibling, which keeps a <p>
// from ending up inside a <p>.
const CONTAINER = new Set([
  'body', 'div', 'section', 'article', 'main', 'header', 'footer', 'nav', 'aside',
  'ul', 'ol', 'li', 'dl', 'dt', 'dd', 'form', 'fieldset', 'figure', 'figcaption',
  'table', 'thead', 'tbody', 'tfoot', 'tr', 'td', 'th', 'span', 'a', 'button',
  'label', 'blockquote', 'details', 'summary', 'picture', 'svg', 'g', 'template',
]);

const count = (n: LayerNode): number => 1 + n.children.reduce((sum, c) => sum + count(c), 0);

/**
 * The page as a tree, next to the preview.
 *
 * It is not a second model of the page: every row is an element with a ref, and
 * clicking or dragging posts a message the iframe applies to the real DOM, so
 * the canvas and the panel cannot disagree about what is selected or where
 * something sits. Nesting comes from the markup, so the tree is the document.
 */
export function LayerPanel({
  nodes,
  selected,
  onSelect,
  onMove,
  onClose,
  embedded = false,
  className,
}: {
  nodes: LayerNode | null;
  selected: string | null;
  onSelect: (ref: string) => void;
  onMove: (from: string, target: string, where: LayerWhere) => void;
  onClose: () => void;
  /** Rendered inside a column someone else owns, which brings the width and border. */
  embedded?: boolean;
  /** Height, mostly: the column may split itself with the element editor. */
  className?: string;
}) {
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [drag, setDrag] = useState<string | null>(null);
  const [drop, setDrop] = useState<{ ref: string; where: LayerWhere } | null>(null);

  const toggle = useCallback((ref: string) => {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(ref)) next.delete(ref);
      else next.add(ref);
      return next;
    });
  }, []);

  const onDragOver = useCallback(
    (e: React.DragEvent<HTMLElement>, node: LayerNode) => {
      if (!drag) return;
      e.preventDefault();
      if (drag === node.ref) {
        setDrop(null);
        return;
      }
      const box = e.currentTarget.getBoundingClientRect();
      const y = (e.clientY - box.top) / Math.max(1, box.height);
      const nests = CONTAINER.has(node.tag) && y > 0.3 && y < 0.7;
      const where: LayerWhere = nests ? 'last' : y < 0.5 ? 'before' : 'after';
      setDrop((prev) => (prev && prev.ref === node.ref && prev.where === where ? prev : { ref: node.ref, where }));
    },
    [drag],
  );

  const finish = useCallback(() => {
    if (drag && drop) onMove(drag, drop.ref, drop.where);
    setDrag(null);
    setDrop(null);
  }, [drag, drop, onMove]);

  const row = (node: LayerNode, depth: number) => {
    const kids = node.children.length > 0;
    const open = kids && !collapsed.has(node.ref);
    const here = drop && drop.ref === node.ref ? drop.where : null;
    return (
      <li key={node.ref} role="none">
        <div
          role="treeitem"
          tabIndex={0}
          aria-selected={selected === node.ref}
          aria-expanded={kids ? open : undefined}
          aria-level={depth + 1}
          draggable
          onDragStart={(e) => {
            setDrag(node.ref);
            e.dataTransfer.effectAllowed = 'move';
            // Firefox refuses to start a drag without payload.
            e.dataTransfer.setData('text/plain', node.ref);
          }}
          onDragEnd={() => {
            setDrag(null);
            setDrop(null);
          }}
          onDragOver={(e) => onDragOver(e, node)}
          onDrop={(e) => {
            e.preventDefault();
            finish();
          }}
          onClick={() => onSelect(node.ref)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onSelect(node.ref);
            } else if (e.key === 'ArrowRight' && kids && !open) {
              toggle(node.ref);
            } else if (e.key === 'ArrowLeft' && kids && open) {
              toggle(node.ref);
            }
          }}
          className={cn(
            'group relative flex h-6 cursor-default select-none items-center gap-1 rounded-md pr-1.5 text-[12.5px] outline-none',
            'hover:bg-hover focus-visible:ring-2 focus-visible:ring-accent/60',
            selected === node.ref && 'bg-accent/12 text-accent hover:bg-accent/12',
            drag === node.ref && 'opacity-40',
            here === 'last' && 'ring-1 ring-inset ring-accent',
          )}
          style={{ paddingLeft: 4 + depth * 12 }}
        >
          {kids ? (
            <button
              type="button"
              aria-label={open ? 'Collapse' : 'Expand'}
              tabIndex={-1}
              onClick={(e) => {
                e.stopPropagation();
                toggle(node.ref);
              }}
              className="grid size-4 shrink-0 place-items-center rounded text-faint hover:text-fg [&_svg]:size-3"
            >
              {open ? <ChevronDown /> : <ChevronRight />}
            </button>
          ) : (
            <span className="size-4 shrink-0" />
          )}
          <span className={cn('shrink-0 font-medium', selected === node.ref ? 'text-accent' : 'text-fg')}>{node.tag}</span>
          {node.text ? <span className="min-w-0 truncate text-faint">{node.text}</span> : null}
          {kids ? <span className="ml-auto shrink-0 pl-1 text-[10px] tabular-nums text-faint">{count(node) - 1}</span> : null}
          {here === 'before' ? <span className="pointer-events-none absolute inset-x-0.5 -top-px h-0.5 rounded bg-accent" /> : null}
          {here === 'after' ? <span className="pointer-events-none absolute inset-x-0.5 -bottom-px h-0.5 rounded bg-accent" /> : null}
        </div>
        {open ? <ul role="group" className="m-0 list-none p-0">{node.children.map((c) => row(c, depth + 1))}</ul> : null}
      </li>
    );
  };

  return (
    <section
      aria-label="Layers"
      className={cn(
        'flex h-full min-h-0 flex-col bg-panel',
        embedded ? 'w-full' : 'w-[232px] shrink-0 border-r border-line max-md:hidden',
        className,
      )}
    >
      <header className="flex h-9 shrink-0 items-center gap-1.5 border-b border-line px-2.5">
        <Layers className="size-3.5 text-faint" />
        <h2 className="m-0 flex-1 text-[12px] font-semibold uppercase tracking-wide text-dim">Layers</h2>
        <Tip label="Hide layers">
          <Button variant="ghost" size="icon-sm" className="size-6" aria-label="Hide layers" onClick={onClose}>
            <X />
          </Button>
        </Tip>
      </header>
      {nodes ? (
        <ul role="tree" aria-label="Page elements" className="m-0 min-h-0 flex-1 list-none overflow-auto p-1">
          {row(nodes, 0)}
        </ul>
      ) : (
        <p className="m-0 p-3 text-[12.5px] text-faint">Reading the page…</p>
      )}
      <p className="m-0 shrink-0 border-t border-line px-2.5 py-1.5 text-[11px] text-faint">
        Drag to reorder. Middle of a box nests.
      </p>
    </section>
  );
}
