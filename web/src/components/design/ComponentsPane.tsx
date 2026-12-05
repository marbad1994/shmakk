import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowDownToLine, Blocks, Copy, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { copyText } from '@/lib/utils';
import { useDesign } from '@/store/design';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Spinner } from '@/components/ui/misc';
import { Tip } from '@/components/ui/tooltip';
import { Dialog, DialogContent, DialogHeader } from '@/components/ui/dialog';

interface SavedComponent {
  id: string;
  name: string;
  category: string;
  description: string;
  tags: string[];
  markup: string;
  createdAt: number;
  updatedAt: number;
}

const CATEGORIES = ['navigation', 'hero', 'features', 'content', 'pricing', 'forms', 'cta', 'footer', 'app'];

const CLOCK = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' });
const when = (ms: number) => {
  if (!ms) return '';
  const days = (Date.now() - ms) / 86_400_000;
  return days < 1 ? 'today' : days < 7 ? `${Math.floor(days)}d ago` : CLOCK.format(new Date(ms));
};

/** A piece of markup, rendered on its own so the card shows the real thing. */
function Thumb({ markup }: { markup: string }) {
  const doc = useMemo(
    () =>
      `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1">` +
      `<style>html,body{margin:0;padding:0;background:#fff;overflow:hidden}body{padding:10px;box-sizing:border-box;` +
      `zoom:.55;-moz-transform:scale(.55);-moz-transform-origin:0 0}</style></head><body>${markup}</body></html>`,
    [markup],
  );
  return (
    <iframe
      title=""
      aria-hidden
      tabIndex={-1}
      loading="lazy"
      sandbox=""
      srcDoc={doc}
      className="pointer-events-none h-full w-full border-0 bg-white"
    />
  );
}

function emptyDraft(): SavedComponent {
  return { id: '', name: '', category: 'content', description: '', tags: [], markup: '', createdAt: 0, updatedAt: 0 };
}

/**
 * The component library: the pieces worth keeping from earlier designs.
 *
 * The list is the person's own work, so it is a place to look at the real
 * markup, not a palette of abstractions. Anything can be dropped straight into
 * the page being designed, which switches back to the studio and lets the
 * canvas place it.
 */
export function ComponentsPane({ convId }: { convId: string | null }) {
  const qc = useQueryClient();
  const requestInsert = useDesign((s) => s.requestInsert);
  const setPane = useDesign((s) => s.setPane);
  const [q, setQ] = useState('');
  const [category, setCategory] = useState<string>('all');
  const [draft, setDraft] = useState<SavedComponent | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['components'],
    queryFn: () => api.get<{ components: SavedComponent[] }>('/api/components'),
  });
  const all = data?.components ?? [];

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
      api.post<{ component: SavedComponent }>('/api/components', {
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
    mutationFn: (id: string) => api.del(`/api/components/${encodeURIComponent(id)}`),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['components'] }),
    onError: (e: Error) => toast.error(e.message),
  });

  const insert = (c: SavedComponent) => {
    if (!convId) { toast.error('Open a design conversation first'); return; }
    requestInsert(c.markup);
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
              <li key={c.id} className="overflow-hidden rounded-xl border border-line bg-panel">
                <div className="h-32 overflow-hidden border-b border-line bg-white">
                  <Thumb markup={c.markup} />
                </div>
                <div className="flex items-start gap-2 px-2.5 py-2">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[12.5px] font-medium text-fg">{c.name}</p>
                    <p className="truncate text-[11px] text-dim">
                      {c.category}
                      {c.description ? ` · ${c.description}` : ''}
                      {c.updatedAt ? ` · ${when(c.updatedAt)}` : ''}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center">
                    <Tip label="Insert into the page">
                      <Button variant="ghost" size="icon-sm" aria-label={`Insert ${c.name}`} onClick={() => insert(c)}>
                        <ArrowDownToLine />
                      </Button>
                    </Tip>
                    <Tip label="Copy the markup">
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Copy ${c.name}`}
                        onClick={() => copyText(c.markup).then(() => toast.success('Markup copied'))}
                      >
                        <Copy />
                      </Button>
                    </Tip>
                    <Tip label="Edit">
                      <Button variant="ghost" size="icon-sm" aria-label={`Edit ${c.name}`} onClick={() => setDraft(c)}>
                        <Pencil />
                      </Button>
                    </Tip>
                    <Tip label="Delete">
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Delete ${c.name}`}
                        className="hover:text-danger"
                        onClick={() => { if (window.confirm(`Delete "${c.name}"? This cannot be undone.`)) remove.mutate(c.id); }}
                      >
                        <Trash2 />
                      </Button>
                    </Tip>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <ComponentDialog draft={draft} onChange={setDraft} onSave={(c) => save.mutate(c)} saving={save.isPending} />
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
}: {
  draft: SavedComponent | null;
  onChange(c: SavedComponent | null): void;
  onSave(c: SavedComponent): void;
  saving: boolean;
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
            <div className="h-64 overflow-hidden rounded-lg border border-line bg-white">
              {draft.markup.trim() ? <Thumb markup={draft.markup} /> : <p className="p-3 text-[11.5px] text-dim">Nothing to show yet.</p>}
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
