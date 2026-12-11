import { useCallback, useMemo, useState } from 'react';
import { Bookmark, Info } from 'lucide-react';
import { toast } from 'sonner';
import type { SavedComponent } from '@/api/componentApi';
import { ComponentDetailModal } from '@/components/design/ComponentDetailModal';
import {
  useSaveSavedComponent,
  useSavedComponents,
  type SavedComponentEntry,
  type SavedComponentMode,
} from '@/features/component-library';
import { cn } from '@/lib/utils';
import { SavedComponentCard } from './SavedComponentCard';
import { SavedComponentsEmpty } from './SavedComponentsEmptyState';
import type { ComponentThemeMode, ResolvedComponentTheme } from '../../../../src/lib/component-theme/theme-resolver';

/**
 * The person's own components, inside the library drawer.
 *
 * This is the section the drawer leads with, because "where did the thing I just
 * saved go" was the question the drawer could not answer before. It reads the
 * same `/api/components` list the components pane writes, so anything saved
 * anywhere appears here, and offers the two things a saved component is for in
 * a side panel: add it to the page, or open it in the editor. The big preview
 * belongs to the component page, which is where someone looks at a component;
 * here a click adds it and leaves the drawer open.
 *
 * `previewOnClick` exists for the component page and for tests: with it off (the
 * drawer's setting) the row and its thumbnail add the component instead of
 * opening the detail view, and the eye action disappears, so nothing in the
 * drawer opens a modal behind the page being edited.
 *
 * The detail view is `ComponentDetailModal` rather than a second implementation:
 * the pane, this browser and the modal all show the same component the same way.
 */

export interface SavedComponentsBrowserProps {
  convId: string | null;
  /** Resolved once by the drawer, so every preview and row shares one palette. */
  theme: ResolvedComponentTheme;
  tokens?: unknown;
  tokensCss?: string;
  mode?: ComponentThemeMode;
  /** The drawer's search box, so one field filters saved, atoms and presets. */
  query?: string;
  /** Add the component to the page being designed. */
  onInsert?(component: SavedComponentEntry): void;
  /**
   * Does a click on the row open the detail view? Off by default: in the drawer
   * a click adds. Turn it on only where the big preview is the point.
   */
  previewOnClick?: boolean;
  className?: string;
}

interface Selection {
  component: SavedComponentEntry;
  mode: SavedComponentMode;
}

export function SavedComponentsBrowser({
  convId,
  theme,
  tokens,
  tokensCss = '',
  mode = 'light',
  query = '',
  onInsert,
  previewOnClick = false,
  className,
}: SavedComponentsBrowserProps) {
  const { entries, categories, isLoading, error, isEmpty, skipped, refetch } = useSavedComponents(query);
  const save = useSaveSavedComponent();

  const [selection, setSelection] = useState<Selection | null>(null);

  // Follow the list rather than the object captured when the row was clicked:
  // after a save the entry is replaced, and the preview should show the stored
  // markup. The snapshot is the fallback while the list is filtering it out.
  const live = useMemo(
    () => (selection ? entries.find((entry) => entry.id === selection.component.id) ?? selection.component : null),
    [entries, selection],
  );

  const openPreview = useCallback((component: SavedComponentEntry) => {
    setSelection({ component, mode: 'preview' });
  }, []);

  const openEdit = useCallback((component: SavedComponentEntry) => {
    setSelection({ component, mode: 'edit' });
  }, []);

  const close = useCallback(() => setSelection(null), []);

  const add = useCallback(
    (component: SavedComponentEntry) => {
      if (!convId) {
        toast.error('Open a design conversation first');
        return;
      }
      onInsert?.(component);
      setSelection(null);
    },
    [convId, onInsert],
  );

  const handleSave = useCallback(
    async (component: SavedComponent) => {
      const stored = await save.mutateAsync(component);
      return stored;
    },
    [save],
  );

  const total = entries.length;
  const state = isLoading
    ? 'loading'
    : error
      ? 'error'
      : isEmpty
        ? 'empty'
        : !total && query
          ? 'no-matches'
          : null;

  return (
    <section aria-label="Saved components" className={cn('pb-1', className)}>
      <h3 className="sticky top-0 z-10 -mx-2 flex items-baseline justify-between gap-2 border-b border-[var(--library-border)] bg-[var(--library-surface-muted)] px-3.5 py-1.5">
        <span className="flex min-w-0 items-center gap-1.5">
          <Bookmark aria-hidden className="size-3 shrink-0 text-[var(--library-text-muted)]" />
          <span className="truncate text-[10.5px] font-semibold tracking-wider text-[var(--library-text-muted)] uppercase">
            Saved
          </span>
        </span>
        <span className="shrink-0 text-[10px] tabular-nums text-[var(--library-text-muted)] opacity-70">{total}</span>
      </h3>

      {state ? (
        <SavedComponentsEmpty
          state={state}
          query={query}
          error={error?.message ?? null}
          onRetry={refetch}
          onClearSearch={() => {
            // The drawer owns the field, so hand focus back to it instead of
            // holding a second copy of the query here.
            document.querySelector<HTMLInputElement>('input[aria-label="Search components and tags"]')?.focus();
          }}
        />
      ) : (
        <ul className="grid gap-0.5 pt-0.5">
          {entries.map((entry, index) => (
            <SavedComponentCard
              key={entry.id}
              component={entry}
              theme={theme}
              tokensCss={tokensCss}
              canAdd={Boolean(convId) && Boolean(onInsert)}
              eager={index < 2}
              onPreview={previewOnClick ? openPreview : undefined}
              onEdit={openEdit}
              onAdd={onInsert ? add : undefined}
            />
          ))}
        </ul>
      )}

      {skipped ? (
        <p className="mt-1 flex items-start gap-1.5 px-1.5 text-[10.5px] leading-snug text-[var(--library-text-muted)]">
          <Info aria-hidden className="mt-0.5 size-3 shrink-0" />
          {skipped === 1 ? '1 stored component could not be read' : `${skipped} stored components could not be read`} and
          {skipped === 1 ? ' is' : ' are'} hidden.
        </p>
      ) : null}

      <ComponentDetailModal
        component={live}
        open={Boolean(live)}
        tokens={tokens}
        tokensCss={tokensCss}
        mode={mode}
        theme={theme}
        categories={categories}
        startInEdit={selection?.mode === 'edit'}
        canAddToDesign={Boolean(convId) && Boolean(onInsert)}
        onAddToDesign={add}
        onSave={handleSave}
        onClose={close}
      />
    </section>
  );
}
