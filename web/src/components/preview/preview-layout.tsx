import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { ComponentLibraryDrawer, LIBRARY_DEFAULT_WIDTH, loadLibraryOpen, saveLibraryOpen } from './ComponentLibraryDrawer';

/**
 * The workspace the design lives in, plus the library beside it.
 *
 * The two are flex siblings, so the library takes width from the canvas rather
 * than covering it: no overlay, no scroll lock, and the page under the pointer
 * is always the page being edited.
 *
 * The open/close control is not part of the drawer. Closed the drawer takes no
 * space at all, so the preview toolbar renders a compact icon button next to
 * "Edit on canvas" and "Layers" and toggles this state through
 * `useLibraryControl`. That keeps the whole workspace free of a permanent rail
 * or a wide labelled toggle.
 */

/** What the preview toolbar needs to offer the library without owning it. */
export interface LibraryControl {
  /** False in the panes that do not show the library, so the button hides. */
  available: boolean;
  open: boolean;
  toggle: () => void;
}

const LibraryContext = createContext<LibraryControl | null>(null);

/**
 * The library toggle for the toolbar. Safe outside a `PreviewLayout` (other
 * callers of the preview component): reports unavailable and does nothing,
 * rather than throwing and taking the toolbar down with it.
 */
export function useLibraryControl(): LibraryControl {
  const control = useContext(LibraryContext);
  return control ?? { available: false, open: false, toggle: () => {} };
}

export interface PreviewLayoutProps {
  convId: string | null;
  /** The library only earns its width next to the canvas. */
  showLibrary?: boolean;
  className?: string;
  children: ReactNode;
}

export function PreviewLayout({ convId, showLibrary = false, className, children }: PreviewLayoutProps) {
  // Remembered per browser, so the studio comes back the way it was left.
  const [libraryOpen, setLibraryOpen] = useState(loadLibraryOpen);

  const toggleLibrary = useCallback(() => {
    setLibraryOpen((current) => {
      const next = !current;
      saveLibraryOpen(next);
      return next;
    });
  }, []);

  return (
    <LibraryContext.Provider value={{ available: showLibrary, open: showLibrary && libraryOpen, toggle: toggleLibrary }}>
      <div className={cn('relative flex min-h-0 min-w-0 flex-1', className)}>
        <div className="relative flex min-h-0 min-w-0 flex-1 flex-col">{children}</div>
        {showLibrary ? (
          <ComponentLibraryDrawer
            convId={convId}
            open={libraryOpen}
            onToggle={toggleLibrary}
            width={LIBRARY_DEFAULT_WIDTH}
          />
        ) : null}
      </div>
    </LibraryContext.Provider>
  );
}
