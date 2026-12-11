import { Eye, Pencil, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Tip } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import { componentWhen } from '@/components/design/ComponentCard';
import { ComponentThumbnail } from '@/components/preview/ComponentThumbnail';
import type { SavedComponentEntry } from '@/features/component-library';
import type { ResolvedComponentTheme } from '../../../../src/lib/component-theme/theme-resolver';

/**
 * One saved component in the library drawer.
 *
 * The row is two or three affordances, never one that surprises:
 *   - the thumbnail and the name add the component to the canvas, because in a
 *     side panel beside the page the click that means "I want this" is add;
 *   - the pencil opens it in the editor; and
 *   - a plus repeats the add for people who read the row as a label.
 *
 * `onPreview` is optional on purpose: the drawer does not pass it, so no eye
 * action and no detail window compete with the page. The component page preview
 * keeps using the pane's own card.
 *
 * They are siblings inside a plain row rather than a button wrapping buttons, so
 * each one is its own tab stop and its own accessible name. Nothing here names a
 * colour: every surface, border and ink comes from the `--library-*` values,
 * which follow the app's light or dark palette.
 */

const initialsOf = (name: string): string =>
  name
    .split(/[\s-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase() ?? '')
    .join('');

const ACTION_CLASS =
  'text-[var(--library-text-muted)] hover:bg-[var(--library-hover)] hover:text-[var(--library-text)] focus-visible:ring-[var(--library-accent)]';

export interface SavedComponentCardProps {
  component: SavedComponentEntry;
  theme: ResolvedComponentTheme;
  tokensCss?: string;
  /** The design is open, so adding it has somewhere to go. */
  canAdd?: boolean;
  /** First rows mount their preview immediately; the rest wait to scroll in. */
  eager?: boolean;
  /**
   * Open the big detail view. Omitted in the drawer, where the row adds
   * instead; when absent the eye action is not rendered at all.
   */
  onPreview?(component: SavedComponentEntry): void;
  onEdit(component: SavedComponentEntry): void;
  onAdd?(component: SavedComponentEntry): void;
}

export function SavedComponentCard({
  component,
  theme,
  tokensCss = '',
  canAdd = false,
  eager = false,
  onPreview,
  onEdit,
  onAdd,
}: SavedComponentCardProps) {
  const when = componentWhen(component.updatedAt || component.createdAt);
  const meta = [component.category, when].filter(Boolean).join(' · ');
  // The row's own click. With a place to add, that is what it does; without
  // one, it falls back to the detail view the caller did provide.
  const activate = onAdd ?? onPreview;
  const activateLabel = onAdd
    ? canAdd
      ? `Add ${component.name} to the canvas`
      : `Open a design first, then add ${component.name}`
    : `Preview ${component.name}`;

  return (
    <li>
      <div className="group flex items-center gap-1 rounded-lg border border-transparent px-1 py-1 transition-colors hover:border-[var(--library-border)] hover:bg-[var(--library-hover)] focus-within:border-[var(--library-border)] focus-within:bg-[var(--library-hover)]">
        <button
          type="button"
          onClick={() => activate?.(component)}
          disabled={!activate || (onAdd ? !canAdd : false)}
          title={activateLabel}
          className="flex min-w-0 flex-1 items-center gap-2 rounded-md text-left outline-none focus-visible:ring-2 focus-visible:ring-[var(--library-accent)] disabled:cursor-not-allowed disabled:opacity-60"
        >
          <ComponentThumbnail
            markup={component.markup}
            theme={theme}
            tokensCss={tokensCss}
            eager={eager}
            fallback={initialsOf(component.name)}
            frameClassName="h-10 w-16 shrink-0"
          />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[12px] leading-tight font-medium text-[var(--library-text)]">{component.name}</span>
            <span className="block truncate text-[10.5px] leading-snug text-[var(--library-text-muted)]">
              {component.description || meta}
            </span>
          </span>
        </button>

        <span className="flex shrink-0 items-center">
          {onPreview ? (
            <Tip label="Preview">
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={`Preview ${component.name}`}
                onClick={() => onPreview(component)}
                className={ACTION_CLASS}
              >
                <Eye />
              </Button>
            </Tip>
          ) : null}
          <Tip label="Edit this component">
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={`Edit ${component.name}`}
              onClick={() => onEdit(component)}
              className={cn(ACTION_CLASS, 'text-[var(--library-text)]')}
            >
              <Pencil />
            </Button>
          </Tip>
          {onAdd ? (
            <Tip label={canAdd ? 'Add to the canvas' : 'Open a design first'}>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={`Add ${component.name} to the canvas`}
                disabled={!canAdd}
                onClick={() => onAdd(component)}
                className={ACTION_CLASS}
              >
                <Plus />
              </Button>
            </Tip>
          ) : null}
        </span>
      </div>
    </li>
  );
}
