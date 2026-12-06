import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Blocks, Plus, RefreshCw, Search, Shapes } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { designPath, isConvId } from '@/lib/designApi';
import { useDesign } from '@/store/design';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Spinner } from '@/components/ui/misc';
import { Tip } from '@/components/ui/tooltip';
import { Dialog, DialogContent, DialogHeader } from '@/components/ui/dialog';
import { deleteComponent, listComponents, saveComponent, type SavedComponent } from '@/api/componentApi';
import { resolveComponentTheme, type ResolvedComponentTheme } from '../../../../src/lib/component-theme/theme-resolver';
import { AtomPalette } from './AtomPalette';
import { ComponentCard, ComponentThumb, useColorMode } from './ComponentCard';
import { ComponentDetailModal } from './ComponentDetailModal';
import { ReplaceComponents } from './ReplaceComponents';

const CATEGORIES = ['navigation', 'hero', 'features', 'content', 'pricing', 'forms', 'cta', 'footer', 'app'];

function emptyDraft(): SavedComponent {
  return { id: '', name: '', category: 'content', description: '', tags: [], markup: '', createdAt: 0, updatedAt: 0 };
}

type LibraryTab = 'atoms' | 'saved' | 'replace';

const TABS: { id: LibraryTab; label: string; icon: typeof Shapes }[] = [
  { id: 'atoms', label: 'Atoms', icon: Shapes },
  { id: 'saved', label: 'Saved', icon: Blocks },
  { id: 'replace', label: 'Replace', icon: RefreshCw },
];

/**
 * The component library pane.
 *
 * Three views share the slot: the atom palette (raw building blocks), the
 * person's saved components (pieces worth keeping), and bulk replacement (edit
 * a component once and update every instance in every design). Atoms and saved
 * components both drop straight into the page being designed.
 */
export function ComponentsPane({ convId }: { convId: string | null }) {
  const [tab, setTab] = useState<LibraryTab>('atoms');

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 items-center gap-1 border-b border-line px-2 py-2">
        {TABS.map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              aria-pressed={active}
              onClick={() => setTab(t.id)}
              className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg border px-2 py-1.5 text-[12px] font-medium transition-colors ${
                active ? 'border-accent/40 bg-accent/12 text-accent' : 'border-line text-dim hover:bg-hover hover:text-fg'
              }`}
            >
              <Icon className="size-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {tab === 'atoms' ? <AtomPalette convId={convId} /> : tab === 'replace' ? <ReplaceComponents convId={convId} /> : <SavedLibrary convId={convId} />}
    </div>
  );
}

/**
 * The person's own saved components, as a searchable list of real markup.
 *
 * It is a place to look at what was made before, not a palette of abstractions;
 * anything can be dropped straight into the page, which switches back to the
 * studio and lets the canvas place it.
 */
function SavedLibrary({ convId }: { convId: string | null }) {
  const qc = useQueryClient();
  const requestInsert = useDesign((s) => s.requestInsert);
  const setPane = useDesign((s) => s.setPane);
  const [q, setQ] = useState('');
  const [category, setCategory] = useState<string>('all');
  const [draft, setDraft] = useState<SavedComponent | null>(null);
  // The component the detail view is showing, or null when it is closed. The
  // card's pencil sets `startInEdit`, so edit opens straight in the editor.
  const [detail, setDetail] = useState<{ component: SavedComponent; startInEdit: boolean } | null>(null);

  const { data, isLoading } = useQuery({ queryKey: ['components'], queryFn: listComponents });
  const all = data?.components ?? [];

  // Same query key as the library drawer, so the design's colours are already
  // cached and the cards cost no extra round trip.
  const { data: tokenData } = useQuery({
    queryKey: ['design-tokens', convId],
    queryFn: () => api.get<{ tokens: unknown; css?: string }>(designPath(convId, '/tokens?infer=1')),
    enabled: isConvId(convId),
    staleTime: 30_000,
  });
  const mode = useColorMode();
  const theme = useMemo(() => resolveComponentTheme(tokenData?.tokens, { mode }), [tokenData, mode]);
  const tokensCss = tokenData?.css ?? '';

  const counts = useMemo(() => {
    const map = new Map<string, number>();
    for (const c of all) map.set(c.category, (map.get(c.category) ?? 0) + 1);
    return map;
  }, [all]);

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return all.filter((c) => {
      if (category !== 'all' && c.category !== category) return false;
      if (!needle) return true;
      return `${c.name} ${c.description} ${c.tags.join(' ')}`.toLowerCase().includes(needle);
    });
  }, [all, category, q]);

  // Editing invalidates the list, so the card order (newest first) can change
  // under the dialog; keeping the saved id makes the next save an update.
  const save = useMutation({
    mutationFn: (c: SavedComponent) =>
      saveComponent({
        id: c.id || undefined,
        name: c.name,
        category: c.category,
        description: c.description,
        tags: c.tags,
        markup: c.markup,
      }),
    onSuccess: ({ component }) => {
      setDraft(null);
      void qc.invalidateQueries({ queryKey: ['components'] });
      toast.success(`Saved ${component.name}`);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const remove = useMutation({
    mutationFn: (id: string) => deleteComponent(id),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['components'] }),
    onError: (e: Error) => toast.error(e.message),
  });

  // The detail view saves in place: the list refreshes and the modal stays open
  // on the component it just wrote, back in preview mode.
  const saveDetail = useMutation({
    mutationFn: (c: SavedComponent) =>
      saveComponent({
        id: c.id || undefined,
        name: c.name,
        category: c.category,
        description: c.description,
        tags: c.tags,
        markup: c.markup,
      }),
    onSuccess: ({ component }) => {
      void qc.invalidateQueries({ queryKey: ['components'] });
      setDetail((d) => (d ? { ...d, component } : d));
      toast.success(`Saved ${component.name}`);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const insert = (c: SavedComponent) => {
    if (!convId) { toast.error('Open a design conversation first'); return; }
    // Stamp the component id so bulk replacement can find this instance later.
    requestInsert(c.markup, { componentId: c.id });
    setPane('preview');
  };

  const chips = [{ key: 'all', label: 'All', count: all.length }, ...CATEGORIES.filter((c) => counts.has(c)).map((c) => ({ key: c, label: c, count: counts.get(c) ?? 0 }))];

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 items-center gap-2 border-b border-line px-3 py-2">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-2 top-1/2 size-3.5 -translate-y-1/2 text-dim" />
          <Input
            aria-label="Search components"
            placeholder="Search components"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            className="h-8 pl-7 text-[12px]"
          />
        </div>
        <Tip label="New component">
          <Button variant="ghost" size="icon-sm" aria-label="New component" onClick={() => setDraft(emptyDraft())}>
            <Plus />
          </Button>
        </Tip>
      </div>

      <div className="flex shrink-0 flex-wrap gap-1 px-3 py-2">
        {chips.map((c) => (
          <button
            key={c.key}
            type="button"
            aria-pressed={category === c.key}
            onClick={() => setCategory(c.key)}
            className={`rounded-full border px-2 py-0.5 text-[11px] capitalize transition-colors ${
              category === c.key ? 'border-accent/40 bg-accent/12 text-accent' : 'border-line text-dim hover:bg-hover hover:text-fg'
            }`}
          >
            {c.label} <span className="tabular-nums opacity-60">{c.count}</span>
          </button>
        ))}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-4">
        {isLoading ? (
          <div className="grid place-items-center py-10"><Spinner /></div>
        ) : shown.length === 0 ? (
          <div className="grid place-items-center gap-2 px-6 py-12 text-center">
            <Blocks className="size-6 text-dim" />
            <p className="text-[13px] font-medium text-fg">{all.length ? 'Nothing matches' : 'No components yet'}</p>
            <p className="max-w-[26ch] text-[12px] leading-relaxed text-dim">
              {all.length
                ? 'Try another word, or clear the filter.'
                : 'Save a piece you like from a design and it shows up here, ready to drop into the next page.'}
            </p>
            {all.length ? null : (
              <Button size="sm" onClick={() => setDraft(emptyDraft())}>
                <Plus /> New component
              </Button>
            )}
          </div>
        ) : (
          <ul className="grid gap-2 pt-1">
            {shown.map((c) => (
              <ComponentCard
                key={c.id}
                component={c}
                theme={theme}
                tokensCss={tokensCss}
                onOpen={(component) => setDetail({ component, startInEdit: false })}
                onEdit={(component) => setDetail({ component, startInEdit: true })}
                onInsert={insert}
                onDelete={(component) => remove.mutate(component.id)}
              />
            ))}
          </ul>
        )}
      </div>

      <ComponentDialog
        draft={draft}
        onChange={setDraft}
        onSave={(c) => save.mutate(c)}
        saving={save.isPending}
        theme={theme}
        tokensCss={tokensCss}
      />

      <ComponentDetailModal
        open={Boolean(detail)}
        component={detail?.component ?? null}
        tokens={tokenData?.tokens}
        tokensCss={tokensCss}
        mode={mode}
        theme={theme}
        categories={CATEGORIES}
        startInEdit={detail?.startInEdit ?? false}
        canAddToDesign={Boolean(convId)}
        onClose={() => setDetail(null)}
        onAddToDesign={(component) => {
          setDetail(null);
          insert(component);
        }}
        onSave={(component) => saveDetail.mutateAsync(component).then((r) => r.component)}
      />
    </div>
  );
}

/**
 * Create or edit one component.
 *
 * The live preview is the point of the dialog: markup is easy to get subtly
 * wrong, and the file is only written on Save. It is rendered with scripts off,
 * matching what the library will accept.
 */
function ComponentDialog({
  draft,
  onChange,
  onSave,
  saving,
  theme,
  tokensCss,
}: {
  draft: SavedComponent | null;
  onChange(c: SavedComponent | null): void;
  onSave(c: SavedComponent): void;
  saving: boolean;
  theme: ResolvedComponentTheme;
  tokensCss: string;
}) {
  const [tags, setTags] = useState('');
  useEffect(() => { setTags(draft ? draft.tags.join(', ') : ''); }, [draft]);

  if (!draft) return null;
  const patch = (p: Partial<SavedComponent>) => onChange({ ...draft, ...p });
  const valid = draft.name.trim().length > 0 && draft.markup.trim().length > 0;

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onChange(null); }}>
      <DialogContent className="max-h-[88vh] w-[min(760px,94vw)]">
        <DialogHeader>
          <p className="text-[13.5px] font-medium text-fg">{draft.id ? 'Edit component' : 'New component'}</p>
          <p className="text-[11.5px] text-dim">Saved on this machine, next to your designs.</p>
        </DialogHeader>
        <div className="grid min-h-0 flex-1 gap-3 overflow-y-auto p-4 md:grid-cols-2">
          <div className="grid content-start gap-3">
            <label className="grid gap-1 text-[11.5px] text-dim">
              Name
              <Input autoFocus value={draft.name} onChange={(e) => patch({ name: e.target.value })} placeholder="Price card" />
            </label>
            <label className="grid gap-1 text-[11.5px] text-dim">
              Category
              <select
                value={draft.category}
                onChange={(e) => patch({ category: e.target.value })}
                className="h-9 rounded-lg border border-line bg-sunken px-2 text-[13px] capitalize text-fg outline-none"
              >
                {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </label>
            <label className="grid gap-1 text-[11.5px] text-dim">
              Note for later
              <Input value={draft.description} onChange={(e) => patch({ description: e.target.value })} placeholder="Three plans, middle one highlighted" />
            </label>
            <label className="grid gap-1 text-[11.5px] text-dim">
              Tags, comma separated
              <Input
                value={tags}
                onChange={(e) => { setTags(e.target.value); patch({ tags: e.target.value.split(',').map((t) => t.trim()).filter(Boolean) }); }}
                placeholder="pricing, card"
              />
            </label>
            <label className="grid gap-1 text-[11.5px] text-dim">
              Markup
              <textarea
                spellCheck={false}
                value={draft.markup}
                onChange={(e) => patch({ markup: e.target.value })}
                rows={10}
                placeholder={'<section class="plans">\n  ...\n</section>'}
                className="resize-y rounded-lg border border-line bg-sunken p-2 font-mono text-[11.5px] leading-relaxed text-fg outline-none focus:border-accent/50"
              />
            </label>
          </div>
          <div className="grid content-start gap-1">
            <p className="text-[11.5px] text-dim">Preview</p>
            <div
              className="h-64 overflow-hidden rounded-lg border border-line"
              style={{ background: theme.variables['--component-surface'] ?? '#ffffff' }}
            >
              {draft.markup.trim() ? (
                <ComponentThumb markup={draft.markup} tokensCss={tokensCss} theme={theme} />
              ) : (
                <p className="p-3 text-[11.5px] text-dim">Nothing to show yet.</p>
              )}
            </div>
          </div>
        </div>
        <div className="flex shrink-0 items-center justify-end gap-2 border-t border-line px-4 py-2.5">
          <Button variant="ghost" size="sm" onClick={() => onChange(null)}>Cancel</Button>
          <Button size="sm" disabled={!valid || saving} onClick={() => onSave(draft)}>
            {saving ? 'Saving…' : 'Save'}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
