import { AlertCircle, PackageOpen, RotateCw, SearchX } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

/**
 * What the saved list shows when it cannot show components.
 *
 * All four states are one component because they share a box, a rhythm and a
 * voice: a short line that says what happened, and one action that is the way
 * out of it. An empty library is not an error and does not look like one; the
 * error state is the only one that raises its voice, and even it says what to
 * do next.
 */

export type SavedComponentsState = 'loading' | 'error' | 'empty' | 'no-matches';

export interface SavedComponentsEmptyProps {
  state: SavedComponentsState;
  /** The search that found nothing, echoed back so the way out is obvious. */
  query?: string;
  error?: string | null;
  onRetry?(): void;
  onClearSearch?(): void;
  className?: string;
}

/** Three grey rows, roughly the height of real cards, so the list does not jump. */
function LoadingRows() {
  return (
    <ul aria-hidden className="grid gap-1 px-0.5 py-1">
      {[0, 1, 2].map((row) => (
        <li key={row} className="flex items-center gap-2 px-1 py-1">
          <span className="h-10 w-16 shrink-0 animate-pulse rounded-md bg-[var(--library-hover)]" />
          <span className="min-w-0 flex-1 space-y-1.5">
            <span className="block h-2.5 w-2/3 animate-pulse rounded bg-[var(--library-hover)]" />
            <span className="block h-2 w-1/3 animate-pulse rounded bg-[var(--library-hover)]" />
          </span>
        </li>
      ))}
    </ul>
  );
}

export function SavedComponentsEmpty({
  state,
  query = '',
  error,
  onRetry,
  onClearSearch,
  className,
}: SavedComponentsEmptyProps) {
  if (state === 'loading') {
    return (
      <div role="status" aria-live="polite" aria-label="Loading saved components" className={cn('px-1', className)}>
        <LoadingRows />
      </div>
    );
  }

  const Icon = state === 'error' ? AlertCircle : state === 'no-matches' ? SearchX : PackageOpen;
  const title =
    state === 'error'
      ? 'Could not load your saved components'
      : state === 'no-matches'
        ? `Nothing matches “${query}”`
        : 'Nothing saved yet';
  const body =
    state === 'error'
      ? error || 'The saved list did not answer. Try again in a moment.'
      : state === 'no-matches'
        ? 'Search looks at names, descriptions, categories and tags.'
        : 'Select something on the canvas and save it as a component; it will show up here to preview, edit and reuse.';

  return (
    <div
      role={state === 'error' ? 'alert' : 'status'}
      className={cn(
        'mx-0.5 my-1 rounded-lg border border-dashed border-[var(--library-border)] bg-[var(--library-surface)] px-3 py-3',
        className,
      )}
    >
      <div className="flex items-start gap-2">
        <Icon
          aria-hidden
          className={cn(
            'mt-0.5 size-4 shrink-0',
            state === 'error' ? 'text-[var(--library-accent)]' : 'text-[var(--library-text-muted)]',
          )}
        />
        <div className="min-w-0">
          <p className="text-[12px] leading-tight font-medium text-[var(--library-text)]">{title}</p>
          <p className="mt-0.5 text-[11px] leading-snug text-[var(--library-text-muted)]">{body}</p>
          {state === 'error' && onRetry ? (
            <Button
              variant="ghost"
              size="sm"
              onClick={onRetry}
              className="mt-1.5 -ml-1.5 text-[var(--library-accent)] hover:bg-[var(--library-hover)] hover:text-[var(--library-text)]"
            >
              <RotateCw />
              Try again
            </Button>
          ) : null}
          {state === 'no-matches' && onClearSearch ? (
            <Button
              variant="ghost"
              size="sm"
              onClick={onClearSearch}
              className="mt-1.5 -ml-1.5 text-[var(--library-accent)] hover:bg-[var(--library-hover)] hover:text-[var(--library-text)]"
            >
              Clear search
            </Button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
