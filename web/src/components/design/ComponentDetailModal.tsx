import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { ArrowDownToLine, Code, Pencil, RotateCcw, X } from 'lucide-react';
import { previewDoc } from '@/lib/components';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import type { SavedComponent } from '@/api/componentApi';
import {
  resolveComponentTheme,
  type ComponentThemeMode,
  type ResolvedComponentTheme,
} from '../../../../src/lib/component-theme/theme-resolver';
import { componentPreviewBaseCss, componentWhen, previewThemeCss } from './ComponentCard';

/**
 * One saved component, large.
 *
 * Clicking a card in the library opens this: a big live render at the design's
 * own colours, with the three things you can do to a component — drop it into
 * the page, change it, or leave. Edit happens inside the same window rather
 * than in a second dialog or a route of its own, so the preview never leaves
 * the screen while the markup is being changed; saving writes the component
 * and puts the preview back on the updated markup.
 *
 * The preview is an iframe with scripts off and its own document, so nothing
 * in a component's markup can reach the app or the rest of the page.
 */

const DEFAULT_CATEGORIES = ['navigation', 'hero', 'features', 'content', 'pricing', 'forms', 'cta', 'footer', 'app'];

const PREVIEW_CSS = 'html,body{overflow:auto}body{min-height:100%;padding:24px;box-sizing:border-box}';

/** Markup changes are cheap to type and not cheap to render; settle first. */
function useDebounced<T>(value: T, ms: number): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return settled;
}

function PreviewFrame({ markup, tokensCss, theme }: { markup: string; tokensCss: string; theme: ResolvedComponentTheme }) {
  const doc = useMemo(
    () => previewDoc(markup, tokensCss, `${previewThemeCss(theme)}${componentPreviewBaseCss(theme)}${PREVIEW_CSS}`),
    [markup, tokensCss, theme],
  );
  return <iframe title="Component preview" sandbox="" srcDoc={doc} className="h-full w-full border-0" />;
}

export interface ComponentDetailModalProps {
  component: SavedComponent | null;
  open: boolean;
  /**
   * The design tokens, from the same `['design-tokens', convId]` query the
   * library and the system pane read, so this view costs no extra request.
   */
  tokens?: unknown;
  /** The design's own stylesheet, for markup that uses the design's tokens. */
  tokensCss?: string;
  mode?: ComponentThemeMode;
  /** A theme already resolved by the caller; otherwise this resolves `tokens`. */
  theme?: ResolvedComponentTheme;
  /** Categories offered in the editor; defaults to the library's list. */
  categories?: string[];
  /** Open straight into the editor, which is what the card's pencil asks for. */
  startInEdit?: boolean;
  /** False while there is no design open to add the component to. */
  canAddToDesign?: boolean;
  onClose(): void;
  onAddToDesign?(component: SavedComponent): void;
  /** Write the component. Resolve with what was stored, or throw to stay open. */
  onSave?(component: SavedComponent): Promise<SavedComponent | void> | SavedComponent | void;
}

export function ComponentDetailModal({
  component,
  open,
  tokens,
  tokensCss = '',
  mode = 'light',
  theme,
  categories = DEFAULT_CATEGORIES,
  startInEdit = false,
  canAddToDesign = false,
  onClose,
  onAddToDesign,
  onSave,
}: ComponentDetailModalProps) {
  const resolved = useMemo(() => theme ?? resolveComponentTheme(tokens, { mode }), [theme, tokens, mode]);
  const ids = useId();

  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<SavedComponent | null>(null);
  const [tagsText, setTagsText] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Reset only when the person opens a different component. Watching the whole
  // object would discard a half-written draft whenever the list refetched.
  const resetKey = `${open ? 'open' : 'closed'}:${component?.id ?? ''}:${startInEdit ? 'edit' : 'view'}`;
  const lastKey = useRef('');
  useEffect(() => {
    if (lastKey.current === resetKey) return;
    lastKey.current = resetKey;
    const beginInEditor = Boolean(open && component && startInEdit);
    setEditing(beginInEditor);
    setDraft(beginInEditor && component ? { ...component } : null);
    setTagsText(component ? component.tags.join(', ') : '');
    setError(null);
    setSaving(false);
  }, [resetKey, open, component, startInEdit]);

  const live = editing && draft ? draft : component;
  const liveMarkup = useDebounced(live?.markup ?? '', editing ? 250 : 0);

  const dirty = Boolean(editing && draft && component && (draft.name !== component.name || draft.markup !== component.markup || draft.description !== component.description || draft.category !== component.category || draft.tags.join(',') !== component.tags.join(',')));
  const valid = Boolean(draft && draft.name.trim() && draft.markup.trim());

  const close = () => {
    if (dirty && !window.confirm('Discard the changes to this component?')) return;
    setEditing(false);
    setDraft(null);
    setError(null);
    onClose();
  };

  const beginEdit = () => {
    if (!component) return;
    setDraft({ ...component, tags: [...component.tags] });
    setTagsText(component.tags.join(', '));
    setError(null);
    setEditing(true);
  };

  const cancelEdit = () => {
    setEditing(false);
    setDraft(null);
    setError(null);
  };

  const patch = (next: Partial<SavedComponent>) => setDraft((d) => (d ? { ...d, ...next } : d));

  const save = async () => {
    if (!draft || !onSave || !valid) return;
    setSaving(true);
    setError(null);
    try {
      await onSave({ ...draft, name: draft.name.trim() });
      // Back to the preview on the saved markup. The caller owns the list, so
      // the next render already shows what the server wrote.
      setEditing(false);
      setDraft(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save this component');
    } finally {
      setSaving(false);
    }
  };

  const addToDesign = () => {
    if (!live || !onAddToDesign || !canAddToDesign) return;
    onAddToDesign(live);
  };

  if (!component) return null;

  const categoriesFor = categories.includes(component.category) ? categories : [component.category, ...categories];
  const surface = resolved.variables['--component-surface'] ?? '#ffffff';
  const updated = componentWhen(component.updatedAt || component.createdAt);

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) close(); }}>
      <DialogContent className="w-[min(1120px,94vw)] max-h-[90vh]">
        <DialogHeader>
          <DialogTitle className="pr-8">{editing ? `Editing ${draft?.name || component.name}` : component.name}</DialogTitle>
          <p className="text-[11.5px] text-dim">
            {editing
              ? 'Changes stay in this window until you save.'
              : [component.category, component.description, updated && `changed ${updated}`].filter(Boolean).join(' · ')}
          </p>
        </DialogHeader>

        {editing && draft ? (
          <>
            <div className="grid min-h-0 flex-1 gap-3 overflow-y-auto p-4 lg:grid-cols-[minmax(0,220px)_minmax(0,1fr)] xl:grid-cols-[minmax(0,220px)_minmax(0,1fr)_minmax(0,1.05fr)]">
              <div className="grid content-start gap-2.5">
                <label className="grid gap-1 text-[11.5px] text-dim" htmlFor={`${ids}-name`}>
                  Name
                  <Input id={`${ids}-name`} value={draft.name} onChange={(e) => patch({ name: e.target.value })} placeholder="Price card" />
                </label>
                <label className="grid gap-1 text-[11.5px] text-dim" htmlFor={`${ids}-category`}>
                  Category
                  <select
                    id={`${ids}-category`}
                    value={draft.category}
                    onChange={(e) => patch({ category: e.target.value })}
                    className="h-9 rounded-lg border border-line bg-sunken px-2 text-[13px] capitalize text-fg outline-none focus:border-accent/50"
                  >
                    {categoriesFor.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="grid gap-1 text-[11.5px] text-dim" htmlFor={`${ids}-note`}>
                  Note for later
                  <Input
                    id={`${ids}-note`}
                    value={draft.description}
                    onChange={(e) => patch({ description: e.target.value })}
                    placeholder="Three plans, middle one highlighted"
                  />
                </label>
                <label className="grid gap-1 text-[11.5px] text-dim" htmlFor={`${ids}-tags`}>
                  Tags, comma separated
                  <Input
                    id={`${ids}-tags`}
                    value={tagsText}
                    onChange={(e) => {
                      setTagsText(e.target.value);
                      patch({ tags: e.target.value.split(',').map((t) => t.trim()).filter(Boolean) });
                    }}
                    placeholder="pricing, card"
                  />
                </label>
                {dirty ? (
                  <Button variant="ghost" size="sm" className="justify-start" onClick={() => { setDraft({ ...component, tags: [...component.tags] }); setTagsText(component.tags.join(', ')); }}>
                    <RotateCcw />
                    Reset changes
                  </Button>
                ) : null}
              </div>

              <label className="grid min-h-[220px] grid-rows-[auto_minmax(0,1fr)] gap-1 text-[11.5px] text-dim">
                <span className="flex items-center gap-1.5">
                  <Code className="size-3.5" />
                  Markup
                </span>
                <textarea
                  spellCheck={false}
                  value={draft.markup}
                  onChange={(e) => patch({ markup: e.target.value })}
                  aria-label="Component markup"
                  className="min-h-[200px] resize-none rounded-lg border border-line bg-sunken p-2.5 font-mono text-[11.5px] leading-relaxed text-fg outline-none focus:border-accent/50"
                />
              </label>

              <div className="grid grid-rows-[auto_minmax(220px,1fr)] gap-1 lg:col-span-2 xl:col-span-1">
                <p className="text-[11.5px] text-dim">Live preview</p>
                <div className="min-h-[220px] overflow-hidden rounded-lg border border-line" style={{ background: surface }}>
                  {liveMarkup.trim() ? (
                    <PreviewFrame markup={liveMarkup} tokensCss={tokensCss} theme={resolved} />
                  ) : (
                    <p className="p-3 text-[11.5px] text-dim">Nothing to show yet.</p>
                  )}
                </div>
              </div>
            </div>

            <div className="flex shrink-0 items-center justify-between gap-2 border-t border-line px-4 py-2.5 max-md:flex-col-reverse max-md:items-stretch">
              <p role={error ? 'alert' : undefined} className={`min-w-0 truncate text-[11.5px] ${error ? 'text-danger' : 'text-dim'}`}>
                {error ?? (valid ? 'Saves in place, without leaving this window.' : 'A name and some markup are required.')}
              </p>
              <div className="flex items-center justify-end gap-2 max-md:[&>button]:flex-1">
                <Button variant="ghost" size="sm" onClick={cancelEdit} disabled={saving}>
                  Cancel
                </Button>
                <Button size="sm" variant="primary" onClick={() => void save()} disabled={!valid || saving || !dirty}>
                  {saving ? 'Saving…' : 'Save'}
                </Button>
              </div>
            </div>
          </>
        ) : (
          <>
            <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4">
              <div
                className="h-[min(62vh,660px)] min-h-[220px] overflow-hidden rounded-xl border border-line"
                style={{ background: surface }}
              >
                <PreviewFrame markup={liveMarkup} tokensCss={tokensCss} theme={resolved} />
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="rounded-full border border-line px-2 py-0.5 text-[11px] capitalize text-dim">{component.category}</span>
                {component.tags.map((tag) => (
                  <span key={tag} className="rounded-full border border-line px-2 py-0.5 text-[11px] text-dim">
                    {tag}
                  </span>
                ))}
              </div>
            </div>

            <div className="flex shrink-0 items-center justify-between gap-2 border-t border-line px-4 py-2.5 max-md:flex-col-reverse max-md:items-stretch">
              <p className="min-w-0 truncate text-[11.5px] text-dim">
                {canAddToDesign ? 'Adds it to the page you are designing.' : 'Open a design to add this component to it.'}
              </p>
              <div className="flex items-center justify-end gap-2 max-md:[&>button]:flex-1">
                <Button variant="ghost" size="sm" onClick={close}>
                  <X />
                  Close
                </Button>
                <Button variant="default" size="sm" onClick={beginEdit}>
                  <Pencil />
                  Edit
                </Button>
                <Button variant="primary" size="sm" onClick={addToDesign} disabled={!canAddToDesign || !onAddToDesign}>
                  <ArrowDownToLine />
                  Add to design
                </Button>
              </div>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
