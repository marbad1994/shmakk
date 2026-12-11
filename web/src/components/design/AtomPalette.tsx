import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Boxes, Plus, Search } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { designPath, isConvId } from '@/lib/designApi';
import { useDesign } from '@/store/design';
import { Input } from '@/components/ui/input';
import { saveComponent, type SavedComponent } from '@/api/componentApi';
import { resolveComponentTheme } from '../../../../src/lib/component-theme/theme-resolver';
import { themeVariables } from '../../../../src/templates/_registry';
import { useTheme } from '../../../../src/design-system/theme-provider';
import tokenSheet from '../../../../src/design-system/tokens.css?raw';
import { ATOMS, ATOM_GROUPS, type Atom } from './atoms';
import { useColorMode } from './ComponentCard';
import { ComponentDetailModal } from './ComponentDetailModal';

/** A drag payload so a drop target can recover the atom without HTML parsing. */
const ATOM_MIME = 'application/x-shmakk-atom';

/**
 * A sandboxed, script-free thumbnail of an atom's markup. The atoms are a
 * static, curated catalogue (inline styles only), but the preview still goes
 * through a locked iframe so a future atom with a stray tag can never run
 * anything. The body stays transparent so the tile's own surface shows through
 * and light atoms (white boxes, dashed guides) read against it instead of
 * disappearing into a white-on-white wash.
 */
function AtomPreview({ markup, css }: { markup: string; css: string }) {
  const doc = useMemo(
    () =>
      `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1">` +
      `<style>${css}</style>` +
      `<style>html,body{margin:0;padding:0;background:transparent;overflow:hidden}body{padding:10px;box-sizing:border-box;` +
      `zoom:.5}</style></head><body>${markup}</body></html>`,
    [markup, css],
  );
  return (
    <iframe
      title=""
      aria-hidden
      tabIndex={-1}
      loading="lazy"
      sandbox=""
      srcDoc={doc}
      className="pointer-events-none h-full w-full border-0"
    />
  );
}

/**
 * The atom library: the raw building blocks every component is made from.
 *
 * A click opens the atom in the detail view (a big render at the design's own
 * colours, with Add to design / Edit / Close). Edit customises the markup and
 * saves it as a component, so a tuned atom joins the saved library instead of
 * being lost. Dragging still drops the atom straight into the page for the
 * quick case, and the iframe canvas is on an opaque origin, so the drag falls
 * back to an insert when nothing accepts the payload.
 */
export function AtomPalette({ convId }: { convId: string | null }) {
  const qc = useQueryClient();
  const requestInsert = useDesign((s) => s.requestInsert);
  const setPane = useDesign((s) => s.setPane);
  const [q, setQ] = useState('');
  const [detail, setDetail] = useState<Atom | null>(null);

  // Same query the saved library reads, so the detail view renders the atom at
  // the design's colours without a second request.
  const { data: tokenData } = useQuery({
    queryKey: ['design-tokens', convId],
    queryFn: () => api.get<{ tokens: unknown; css?: string }>(designPath(convId, '/tokens?infer=1')),
    enabled: isConvId(convId),
    staleTime: 30_000,
  });
  const mode = useColorMode();
  const theme = useMemo(() => resolveComponentTheme(tokenData?.tokens, { mode }), [tokenData, mode]);
  const tokensCss = tokenData?.css ?? '';

  // The tile iframe is a separate document, so the page's variables do not reach
  // it. Hand it the token sheet plus the active template's overrides, otherwise
  // every atom renders with unresolved var(--ds-…) and looks unstyled.
  const { templateId } = useTheme();
  const previewCss = useMemo(() => {
    const vars = themeVariables(templateId, mode);
    const body = Object.entries(vars).map(([name, value]) => `${name}:${value}`).join(';');
    return `${tokenSheet}\n:root{${body}}`;
  }, [tokenSheet, templateId, mode]);

  const needle = q.trim().toLowerCase();

  const groups = useMemo(() => {
    const shown = needle
      ? ATOMS.filter((a) => `${a.name} ${a.description} ${a.group}`.toLowerCase().includes(needle))
      : ATOMS;
    return ATOM_GROUPS.map((g) => ({ ...g, atoms: shown.filter((a) => a.group === g.id) })).filter((g) => g.atoms.length > 0);
  }, [needle]);

  const insertMarkup = (markup: string, componentId?: string) => {
    if (!convId) {
      toast.error('Open a design conversation first');
      return;
    }
    requestInsert(markup, { componentId });
    setPane('preview');
  };

  // Editing an atom writes a component: atoms are curated presets, so a change
  // becomes the person's own saved piece rather than mutating the catalogue.
  const saveAsComponent = async (c: SavedComponent) => {
    const { component } = await saveComponent({
      name: c.name,
      category: c.category,
      description: c.description,
      tags: c.tags,
      markup: c.markup,
    });
    void qc.invalidateQueries({ queryKey: ['components'] });
    toast.success(`Saved ${component.name}`);
    return component;
  };

  // The detail view speaks SavedComponent; an atom is projected onto that shape
  // with a stable, distinct id so switching atoms resets the editor cleanly.
  const detailComponent: SavedComponent | null = detail
    ? {
        id: `atom-${detail.id}`,
        name: detail.name,
        category: 'content',
        description: detail.description,
        tags: [],
        markup: detail.markup,
        createdAt: 0,
        updatedAt: 0,
      }
    : null;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="shrink-0 space-y-2 border-b border-line px-3 py-2.5">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2 top-1/2 size-3.5 -translate-y-1/2 text-dim" />
          <Input
            aria-label="Search blocks"
            placeholder="Search blocks"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            className="h-8 pl-7 text-[12px]"
          />
        </div>
        <p className="text-[11.5px] leading-snug text-dim">Click to preview, or drag a block into your page.</p>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-5">
        {groups.length === 0 ? (
          <div className="grid place-items-center gap-2 px-6 py-12 text-center">
            <Boxes className="size-6 text-dim" />
            <p className="text-[13px] font-medium text-fg">Nothing matches</p>
            <p className="max-w-[26ch] text-[12px] leading-relaxed text-dim">Try another word, or clear the search.</p>
          </div>
        ) : (
          groups.map((group) => (
            <section key={group.id} className="pt-4 first:pt-3">
              <h2 className="mb-2 flex items-baseline justify-between px-0.5">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-dim">{group.label}</span>
                <span className="text-[10.5px] tabular-nums text-faint">{group.atoms.length}</span>
              </h2>
              <ul className="grid gap-1.5" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))' }}>
                {group.atoms.map((atom) => (
                  <li key={atom.id}>
                    <button
                      type="button"
                      draggable
                      onDragStart={(e) => {
                        e.dataTransfer.effectAllowed = 'copy';
                        e.dataTransfer.setData(ATOM_MIME, JSON.stringify({ id: atom.id, markup: atom.markup }));
                        e.dataTransfer.setData('text/html', atom.markup);
                        e.dataTransfer.setData('text/plain', atom.name);
                      }}
                      onDragEnd={(e) => {
                        // A fling that nothing accepted inserts, like a quick add.
                        if (e.dataTransfer.dropEffect === 'none') insertMarkup(atom.markup, atom.id);
                      }}
                      onClick={() => setDetail(atom)}
                      aria-label={`Preview ${atom.name}`}
                      title={atom.description}
                      className="group flex w-full flex-col gap-1 rounded-lg border border-line bg-panel p-1.5 text-left transition-colors hover:border-accent/50 hover:bg-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
                    >
                      <div className="relative h-16 w-full overflow-hidden rounded-md border border-line/70 bg-[#eef1f4]">
                        <AtomPreview markup={atom.markup} css={previewCss} />
                        <span className="pointer-events-none absolute right-1 top-1 grid size-4 place-items-center rounded bg-panel/90 text-dim opacity-0 shadow-sm transition-opacity group-hover:opacity-100">
                          <Plus className="size-3" />
                        </span>
                      </div>
                      <div className="min-w-0 px-0.5">
                        <p className="truncate text-[12px] font-medium text-fg">{atom.name}</p>
                        <p className="truncate text-[10.5px] leading-snug text-dim">{atom.description}</p>
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))
        )}
      </div>

      <ComponentDetailModal
        component={detailComponent}
        open={detail !== null}
        tokens={tokenData?.tokens}
        tokensCss={tokensCss}
        mode={mode}
        theme={theme}
        canAddToDesign={Boolean(convId)}
        onClose={() => setDetail(null)}
        onAddToDesign={(c) => {
          insertMarkup(c.markup, detail?.id);
          setDetail(null);
        }}
        onSave={saveAsComponent}
      />
    </div>
  );
}
