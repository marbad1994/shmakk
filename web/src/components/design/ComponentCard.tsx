import { useEffect, useMemo, useState } from 'react';
import { ArrowDownToLine, Copy, Pencil, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { copyText } from '@/lib/utils';
import { previewDoc } from '@/lib/components';
import { Button } from '@/components/ui/button';
import { Tip } from '@/components/ui/tooltip';
import type { SavedComponent } from '@/api/componentApi';
import {
  componentThemeCss,
  type ComponentThemeMode,
  type ResolvedComponentTheme,
} from '../../../../src/lib/component-theme/theme-resolver';

/**
 * A saved component, shown as the real thing at thumbnail size.
 *
 * The whole card is one button: clicking it opens the detail view, which is how
 * someone gets a bigger look, edits the component, or drops it into the page.
 * The row of actions floats over the thumbnail as siblings of that button
 * rather than inside it, because a button may not contain buttons.
 *
 * Colours come from the design system through `resolveComponentTheme`, so the
 * card shows what the component would look like in this design instead of a
 * generic palette; a design with no colours falls back to the shmakk GUI one.
 */

const CLOCK = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' });

/** Short, human "when did this change" for a card's meta line. Empty for never. */
export function componentWhen(ms: number): string {
  if (!ms) return '';
  const days = (Date.now() - ms) / 86_400_000;
  return days < 1 ? 'today' : days < 7 ? `${Math.floor(days)}d ago` : CLOCK.format(new Date(ms));
}

/**
 * Which palette to resolve for the previews: the one the app itself is in.
 *
 * `useTheme` and the slash command both stamp `data-theme` on the root element
 * and fire `shmakk:theme`, so listening for that event keeps the previews in
 * step with the GUI without threading a prop through every pane.
 */
export function useColorMode(): ComponentThemeMode {
  const read = (): ComponentThemeMode =>
    typeof document !== 'undefined' && document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';

  const [mode, setMode] = useState<ComponentThemeMode>(read);

  useEffect(() => {
    const onTheme = () => setMode(read());
    window.addEventListener('shmakk:theme', onTheme);
    return () => window.removeEventListener('shmakk:theme', onTheme);
  }, []);

  return mode;
}

/**
 * The nine `--component-*` values, scoped to the preview document's root.
 *
 * A preview renders one component in its own iframe, so `:root` cannot leak
 * into another component or into the app. Scoping to the root, rather than to
 * `.shmakk-component-theme`, means markup that was authored without the class
 * still picks the variables up.
 */
export function previewThemeCss(theme: ResolvedComponentTheme): string {
  return componentThemeCss(theme.variables, ':root');
}

/** The preview page itself, painted in the design's surface and ink colours. */
export function componentPreviewBaseCss(theme: ResolvedComponentTheme): string {
  const surface = theme.variables['--component-surface'] ?? '#ffffff';
  const text = theme.variables['--component-text'] ?? '#1a1e1b';
  return `html,body{background:${surface};color:${text}}`;
}

/** A component is drawn at desktop width and scaled down, so it keeps its shape. */
const THUMB_CSS = 'html,body{overflow:hidden}body{width:720px;padding:16px;box-sizing:border-box;zoom:.38;-moz-transform:scale(.38);-moz-transform-origin:0 0}';

export function ComponentThumb({ markup, tokensCss, theme }: { markup: string; tokensCss: string; theme: ResolvedComponentTheme }) {
  const doc = useMemo(
    () => previewDoc(markup, tokensCss, `${previewThemeCss(theme)}${componentPreviewBaseCss(theme)}${THUMB_CSS}`),
    [markup, tokensCss, theme],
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

export interface ComponentCardProps {
  component: SavedComponent;
  /** The design's resolved component theme: surface, ink, accent, border. */
  theme: ResolvedComponentTheme;
  /** The design's own stylesheet, so tokens in the markup resolve in the card. */
  tokensCss?: string;
  /** Open the detail view. */
  onOpen(component: SavedComponent): void;
  /** Drop this component into the page being designed. */
  onInsert(component: SavedComponent): void;
  /** Open the detail view straight in its editor. */
  onEdit(component: SavedComponent): void;
  /** Remove from the library, once the person confirms. */
  onDelete(component: SavedComponent): void;
}

/** One row of the saved library: a live thumbnail, its name, and its actions. */
export function ComponentCard({ component, theme, tokensCss = '', onOpen, onInsert, onEdit, onDelete }: ComponentCardProps) {
  const surface = theme.variables['--component-surface'] ?? '#ffffff';
  const updated = componentWhen(component.updatedAt || component.createdAt);
  const meta = [component.category, component.description, updated].filter(Boolean).join(' · ');

  const copy = () => {
    void copyText(component.markup).then(() => toast.success('Markup copied'));
  };

  const remove = () => {
    if (window.confirm(`Delete "${component.name}"? This cannot be undone.`)) onDelete(component);
  };

  return (
    <li className="group relative overflow-hidden rounded-xl border border-line bg-panel transition-colors hover:border-line-strong">
      <button
        type="button"
        onClick={() => onOpen(component)}
        aria-label={`Open ${component.name}`}
        className="block w-full cursor-pointer text-left outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
      >
        <span className="block h-32 overflow-hidden border-b border-line" style={{ background: surface }}>
          <ComponentThumb markup={component.markup} tokensCss={tokensCss} theme={theme} />
        </span>
        <span className="block px-2.5 py-2">
          <span className="block truncate text-[12.5px] font-medium text-fg">{component.name}</span>
          <span className="block truncate text-[11px] text-dim">{meta || 'Component'}</span>
        </span>
      </button>

      <div className="absolute right-1.5 top-1.5 flex items-center gap-0.5 rounded-lg border border-line bg-raised/95 p-0.5 shadow-sm backdrop-blur transition-opacity md:opacity-0 md:group-focus-within:opacity-100 md:group-hover:opacity-100">
        <Tip label="Insert into the page">
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={`Insert ${component.name}`}
            onClick={(e) => {
              e.stopPropagation();
              onInsert(component);
            }}
          >
            <ArrowDownToLine />
          </Button>
        </Tip>
        <Tip label="Copy the markup">
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={`Copy ${component.name}`}
            onClick={(e) => {
              e.stopPropagation();
              copy();
            }}
          >
            <Copy />
          </Button>
        </Tip>
        <Tip label="Edit">
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={`Edit ${component.name}`}
            onClick={(e) => {
              e.stopPropagation();
              onEdit(component);
            }}
          >
            <Pencil />
          </Button>
        </Tip>
        <Tip label="Delete">
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={`Delete ${component.name}`}
            className="hover:text-danger"
            onClick={(e) => {
              e.stopPropagation();
              remove();
            }}
          >
            <Trash2 />
          </Button>
        </Tip>
      </div>
    </li>
  );
}
