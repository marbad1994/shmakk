import { useCallback, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronRight, GripVertical, Plus, Search, Shapes, X } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { designPath, isConvId } from '@/lib/designApi';
import { ATOMS, ATOM_GROUPS } from '@/components/design/atoms';
import { CATEGORIES, PRESET_COMPONENTS, categoryLabel, previewDoc } from '@/lib/components';
import { SavedComponentsBrowser } from '@/components/library/SavedComponentsBrowser';
import { useSavedComponents } from '@/features/component-library';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Tip } from '@/components/ui/tooltip';
import { ComponentDetailModal } from '@/components/design/ComponentDetailModal';
import { saveComponent, type SavedComponent } from '@/api/componentApi';
import { cn } from '@/lib/utils';
import { useDesign } from '@/store/design';
import { resolveComponentTheme, type ComponentThemeMode } from '../../../../src/lib/component-theme/theme-resolver';
import { drawerThemeStyle } from '../../../../src/styles/tokens';

/**
 * The component library, as a drawer beside the page being designed.
 *
 * The drawer is a flex sibling of the canvas, not something floating over it:
 * opening it narrows the canvas instead of covering it, so the page stays
 * clickable, editable and scrollable while the library is open. Closed it takes
 * no space at all: the open/close control is the compact icon button next to
 * "Edit on canvas" and "Layers" in the preview toolbar, not a rail or a wide
 * labelled toggle eating the side of the screen.
 *
 * Every item is previewed through the design's own colours, and the drawer
 * chrome does the same. The design system tokens are reduced to the nine
 * `--component-*` variables by `resolveComponentTheme`, and `src/styles/tokens`
 * maps those to the `--library-*` variables this file styles against, so the
 * panel, header, rows and hover states follow each design's palette instead of
 * a stale beige.
 */

/** The drawer may not get narrower, or the canvas stops being usable. */
export const LIBRARY_MIN_WIDTH = 320;
/** Nor wider, or the drawer starts owning the workspace. */
export const LIBRARY_MAX_WIDTH = 360;
export const LIBRARY_DEFAULT_WIDTH = 336;
/**
 * Kept for callers that still ask how much room a closed drawer takes. Closed
 * the drawer is unmounted, so that is nothing: the toolbar icon replaces the
 * old 44px rail.
 */
export const LIBRARY_RAIL_WIDTH = 0;

export const LIBRARY_OPEN_KEY = 'shmakk.previewLibraryOpen:v1';

export const clampLibraryWidth = (width: number): number =>
  Math.min(LIBRARY_MAX_WIDTH, Math.max(LIBRARY_MIN_WIDTH, Math.round(width)));

/** Remembered per browser; a private window just starts expanded. */
export function loadLibraryOpen(): boolean {
  try {
    return localStorage.getItem(LIBRARY_OPEN_KEY) !== 'false';
  } catch {
    return true;
  }
}

export function saveLibraryOpen(open: boolean): void {
  try {
    localStorage.setItem(LIBRARY_OPEN_KEY, String(open));
  } catch {
    /* private mode, or storage is full: the drawer still works this session */
  }
}

/** Where an item came from: the person's saved list, the atoms, the presets. */
export type LibraryKind = 'saved' | 'atom' | 'preset';

export interface LibraryItem {
  id: string;
  name: string;
  description: string;
  tags: string[];
  markup: string;
  kind: LibraryKind;
  /** Raw category or atom group id, used for the chip and for search. */
  category: string;
}

export interface LibraryGroup {
  id: string;
  label: string;
  items: LibraryItem[];
}

const norm = (value: string) => value.toLowerCase().trim();

/**
 * Filter by name, description, tags and the group label, the four things
 * someone actually types. Terms are AND-ed so "hero pricing" narrows instead of
 * widening, and a missing tag list is treated as empty rather than crashing.
 */
export function filterLibrary(groups: LibraryGroup[], query: string): LibraryGroup[] {
  const terms = norm(query).split(/\s+/).filter(Boolean);
  if (!terms.length) return groups;
  const out: LibraryGroup[] = [];
  for (const group of groups) {
    const label = norm(group.label);
    const items = group.items.filter((item) => {
      const hay = norm([item.name, item.description, item.category, categoryLabel(item.category), ...(item.tags ?? []), label].join(' '));
      return terms.every((term) => hay.includes(term));
    });
    if (items.length) out.push({ ...group, items });
  }
  return out;
}

/** A tiny, script-free render of the real markup, on this design's colours. */
function Thumb({ markup, tokensCss, themeCss }: { markup: string; tokensCss: string; themeCss: string }) {
  const doc = useMemo(
    () =>
      previewDoc(
        markup,
        tokensCss,
        `${themeCss}html,body{overflow:hidden}body{width:320px;zoom:.18;-moz-transform:scale(.18);-moz-transform-origin:0 0;padding:0}`,
      ),
    [markup, tokensCss, themeCss],
  );
  return <iframe title="" aria-hidden tabIndex={-1} loading="lazy" sandbox="" srcDoc={doc} className="pointer-events-none h-full w-full border-0" />;
}

const ITEM_MIME = 'application/x-shmakk-component';
const ATOM_MIME = 'application/x-shmakk-atom';

export interface ComponentLibraryDrawerProps {
  convId: string | null;
  open: boolean;
  onToggle: () => void;
  /** Clamped to the 320 to 360 range; the layout owns the remembered value. */
  width?: number;
  /** Components are written for light surfaces; pass 'dark' for a dark design. */
  mode?: ComponentThemeMode;
  className?: string;
}

export function ComponentLibraryDrawer({
  convId,
  open,
  onToggle,
  width = LIBRARY_DEFAULT_WIDTH,
  mode = 'light',
  className,
}: ComponentLibraryDrawerProps) {
  const requestInsert = useDesign((s) => s.requestInsert);
  const setPane = useDesign((s) => s.setPane);
  const [query, setQuery] = useState('');
  const searchRef = useRef<HTMLInputElement>(null);
  const qc = useQueryClient();
  // The built-in atom or preset the detail view is showing, or null.
  const [detail, setDetail] = useState<LibraryItem | null>(null);

  // Same query key as the system pane, so opening either one is a cache hit
  // instead of a second round trip.
  const { data: tokenData } = useQuery({
    queryKey: ['design-tokens', convId],
    queryFn: () => api.get<{ tokens: unknown; css?: string }>(designPath(convId, '/tokens?infer=1')),
    enabled: isConvId(convId),
    staleTime: 30_000,
  });

  // Saved components come from the feature module, so the drawer's badge counts
  // the same normalized list the browser renders: one source, one answer to
  // "how many did I save".
  const { entries: savedEntries } = useSavedComponents();

  const tokensCss = tokenData?.css ?? '';

  // One theme for the whole drawer: every thumbnail and every row shares it, so
  // there is one answer to "what do components look like in this design".
  const theme = useMemo(() => resolveComponentTheme(tokenData?.tokens, { mode }), [tokenData, mode]);
  const surface = theme.variables['--component-surface'];
  // The drawer's own chrome, on the same design palette as the previews.
  const chrome = useMemo(() => drawerThemeStyle(theme), [theme]);

  const groups = useMemo<LibraryGroup[]>(() => {
    // Saved components are not rows in this list. They get the browser with a
    // preview and an edit per item, rendered above; the groups below are the
    // built-in atoms and presets, which can only be added.
    const out: LibraryGroup[] = [];

    const atoms = ATOM_GROUPS.map((group) => ({
      id: `atom-${group.id}`,
      label: `Atoms · ${group.label}`,
      items: ATOMS.filter((a) => a.group === group.id).map<LibraryItem>((a) => ({
        id: a.id,
        name: a.name,
        description: a.description,
        tags: [a.group],
        markup: a.markup,
        kind: 'atom',
        category: a.group,
      })),
    })).filter((g) => g.items.length);

    const presets = CATEGORIES.map((category) => ({
      id: `preset-${category.id}`,
      label: category.label,
      items: PRESET_COMPONENTS.filter((c) => c.category === category.id).map<LibraryItem>((c) => ({
        id: c.id,
        name: c.name,
        description: c.description,
        tags: c.tags ?? [],
        markup: c.markup,
        kind: 'preset',
        category: c.category,
      })),
    })).filter((g) => g.items.length);

    out.push(...atoms, ...presets);
    return out;
  }, []);

  const shown = useMemo(() => filterLibrary(groups, query), [groups, query]);
  const total = useMemo(
    () => groups.reduce((n, g) => n + g.items.length, 0) + savedEntries.length,
    [groups, savedEntries.length],
  );
  const matches = useMemo(
    () =>
      shown.reduce((n, g) => n + g.items.length, 0) +
      // The browser filters the saved list itself, on the same query.
      savedEntries.filter((entry) => {
        const terms = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
        return terms.length === 0 || terms.every((term) => entry.haystack.includes(term));
      }).length,
    [shown, savedEntries, query],
  );

  const insert = useCallback(
    (item: LibraryItem) => {
      if (!convId) {
        toast.error('Open a design conversation first');
        return;
      }
      // The item id becomes data-component on the element, which is what bulk
      // replacement looks for later.
      requestInsert(item.markup, { componentId: item.id });
      setPane('preview');
    },
    [convId, requestInsert, setPane],
  );

  // Editing a built-in atom or preset writes the person's own component: the
  // catalogue is preset data, so a change becomes a saved piece instead.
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

  const detailComponent: SavedComponent | null = detail
    ? {
        id: `lib-${detail.kind}-${detail.id}`,
        name: detail.name,
        category: detail.category,
        description: detail.description,
        tags: detail.tags,
        markup: detail.markup,
        createdAt: 0,
        updatedAt: 0,
      }
    : null;

  // Closed the drawer is gone from the layout entirely: the compact icon
  // button in the preview toolbar (next to Layers and Edit on canvas) is the
  // only open/close control, so nothing is left taking up the screen.
  if (!open) return null;

  return (
    <aside
      role="complementary"
      aria-label="Component library"
      className={cn(
        'relative z-20 flex h-full shrink-0 flex-col overflow-hidden border-l border-[var(--library-border)] bg-[var(--library-surface-muted)]',
        'max-md:hidden',
        className,
      )}
      style={{ ...chrome, width: clampLibraryWidth(width) }}
    >
      <>
          <div className="flex shrink-0 items-center gap-1.5 border-b border-[var(--library-border)] px-2.5 py-1.5">
            <Shapes className="size-3.5 shrink-0 text-[var(--library-text-muted)]" />
            <h2 className="truncate text-[12px] font-semibold text-[var(--library-text)]">Components</h2>
            <span className="rounded-full bg-[var(--library-surface)] px-1.5 text-[10.5px] tabular-nums text-[var(--library-text-muted)] opacity-70">
              {query ? `${matches}/${total}` : total}
            </span>
            <Tip label="Collapse the library">
              <Button variant="ghost" size="icon-sm" aria-label="Collapse the component library" aria-expanded onClick={onToggle} className="ml-auto text-[var(--library-text-muted)] hover:bg-[var(--library-hover)] hover:text-[var(--library-text)]">
                <ChevronRight />
              </Button>
            </Tip>
          </div>

          <div className="shrink-0 space-y-1.5 border-b border-[var(--library-border)] px-2.5 py-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2 top-1/2 size-3.5 -translate-y-1/2 text-[var(--library-text-muted)]" />
              <Input
                ref={searchRef}
                aria-label="Search components and tags"
                placeholder="Search components, tags"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    e.stopPropagation();
                    setQuery('');
                  }
                }}
                className="h-8 border-[var(--library-border)] bg-[var(--library-surface)] pr-7 pl-7 text-[12px] text-[var(--library-text)] placeholder:text-[var(--library-text-muted)] focus:border-[var(--library-accent)] focus:ring-[var(--library-accent-soft)]"
              />
              {query ? (
                <button
                  type="button"
                  aria-label="Clear the search"
                  onClick={() => {
                    setQuery('');
                    searchRef.current?.focus();
                  }}
                  className="absolute right-1.5 top-1/2 grid size-5 -translate-y-1/2 place-items-center rounded text-[var(--library-text-muted)] hover:bg-[var(--library-hover)] hover:text-[var(--library-text)]"
                >
                  <X className="size-3.5" />
                </button>
              ) : null}
            </div>
            <p className="flex items-center gap-1.5 text-[10.5px] leading-snug text-[var(--library-text-muted)] opacity-70">
              <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ background: 'var(--library-accent)' }} />
              {theme.fromDesignSystem ? 'Previewed in this design' : 'No design colours yet, using shmakk colours'}
            </p>
          </div>

          <div id="component-library" className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pb-6">
            <SavedComponentsBrowser
              convId={convId}
              theme={theme}
              tokens={tokenData?.tokens}
              tokensCss={tokensCss}
              mode={mode}
              query={query}
              onInsert={(component) => {
                requestInsert(component.markup, { componentId: component.id });
                setPane('preview');
              }}
            />

            <section aria-label="Built-in components">
              {shown.map((group) => (
                <section key={group.id}>
                  <GroupHeader label={group.label} count={group.items.length} />
                  <ul className="grid gap-0.5">
                    {group.items.map((item) => (
                      <li key={`${group.id}:${item.id}`}>
                        <button
                          type="button"
                          draggable
                          onDragStart={(e) => {
                            e.dataTransfer.effectAllowed = 'copy';
                            e.dataTransfer.setData(ITEM_MIME, JSON.stringify({ id: item.id, markup: item.markup }));
                            if (item.kind === 'atom') e.dataTransfer.setData(ATOM_MIME, JSON.stringify({ id: item.id, markup: item.markup }));
                            e.dataTransfer.setData('text/html', item.markup);
                            e.dataTransfer.setData('text/plain', item.name);
                          }}
                          onDragEnd={(e) => {
                            // A fling that nothing accepted still adds it, the
                            // same bargain the atom palette makes.
                            if (e.dataTransfer.dropEffect === 'none') insert(item);
                          }}
                          onClick={() => setDetail(item)}
                          title={`${item.name}, click to preview, drag to place`}
                          className="group flex w-full items-center gap-2 rounded-lg border border-transparent px-1.5 py-1 text-left transition-colors hover:border-[var(--library-border)] hover:bg-[var(--library-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--library-accent)]"
                        >
                          <span
                            aria-hidden
                            className="h-9 w-14 shrink-0 overflow-hidden rounded-md border border-[var(--library-border)]"
                            style={{ background: surface }}
                          >
                            <Thumb markup={item.markup} tokensCss={tokensCss} themeCss={theme.cssText} />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-[12px] leading-tight font-medium text-[var(--library-text)]">{item.name}</span>
                            <span className="block truncate text-[10.5px] leading-snug text-[var(--library-text-muted)]">
                              {item.description || categoryLabel(item.category)}
                            </span>
                          </span>
                          <GripVertical aria-hidden className="size-3 shrink-0 text-[var(--library-text-muted)] opacity-0 transition-opacity group-hover:opacity-100" />
                          <Plus aria-hidden className="size-3 shrink-0 text-[var(--library-text-muted)] opacity-0 transition-opacity group-hover:opacity-100" />
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
              ))}

              {!shown.length ? (
                <div className="grid justify-items-center gap-1.5 px-4 py-10 text-center">
                  <Shapes className="size-5 text-[var(--library-text-muted)]" />
                  <p className="text-[12px] font-medium text-[var(--library-text)]">Nothing matches</p>
                  <p className="text-[11px] leading-snug text-[var(--library-text-muted)]">Try another word, or clear the search.</p>
                  {query ? (
                    <Button variant="ghost" size="sm" onClick={() => setQuery('')}>
                      Clear search
                    </Button>
                  ) : null}
                </div>
              ) : null}
            </section>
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
              if (!convId) {
                toast.error('Open a design conversation first');
                return;
              }
              requestInsert(c.markup, { componentId: detail?.id });
              setPane('preview');
              setDetail(null);
            }}
            onSave={saveAsComponent}
          />
      </>
    </aside>
  );
}

/** Sticky inside the scroll container, so the category stays named while it scrolls. */
function GroupHeader({ label, count }: { label: string; count: number }) {
  return (
    <h3 className="sticky top-0 z-10 -mx-2 flex items-baseline justify-between border-b border-[var(--library-border)] bg-[var(--library-surface-muted)] px-3.5 py-1.5">
      <span className="truncate text-[10.5px] font-semibold tracking-wider text-[var(--library-text-muted)] uppercase">{label}</span>
      <span className="shrink-0 pl-2 text-[10px] tabular-nums text-[var(--library-text-muted)] opacity-70">{count}</span>
    </h3>
  );
}
