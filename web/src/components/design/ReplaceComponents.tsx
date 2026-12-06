import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { RefreshCw, Replace } from 'lucide-react';
import { toast } from 'sonner';
import { useApp } from '@/store/app';
import { listComponents, replaceComponent, type ReplaceResult } from '@/api/componentApi';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/misc';
import { ATOMS, atomById } from './atoms';

type Source = 'atom' | 'html';

/**
 * Bulk replacement: edit a component once and update every instance of it in
 * every design. The target is a saved component; the replacement is either an
 * atom from the palette or hand-pasted markup. Instances are located by the
 * `data-component` stamp the inspector writes when a component is dropped in,
 * so the walk is plain string surgery over the saved design files.
 */
export function ReplaceComponents({ convId }: { convId: string | null }) {
  const qc = useQueryClient();
  const bumpDesignTick = useApp((s) => s.bumpDesignTick);

  const { data, isLoading } = useQuery({ queryKey: ['components'], queryFn: listComponents });
  const all = data?.components ?? [];

  const [targetId, setTargetId] = useState('');
  const [source, setSource] = useState<Source>('atom');
  const [atomId, setAtomId] = useState(ATOMS[0]?.id ?? '');
  const [html, setHtml] = useState('');

  const replacementHtml = source === 'atom' ? (atomById(atomId)?.markup ?? '') : html;
  const ready = targetId.trim().length > 0 && replacementHtml.trim().length > 0;

  const replace = useMutation<ReplaceResult, Error>({
    mutationFn: () => replaceComponent(targetId, replacementHtml.trim()),
    onSuccess: (res) => {
      const instances = `${res.replaced} instance${res.replaced === 1 ? '' : 's'}`;
      const files = `${res.files.length} file${res.files.length === 1 ? '' : 's'}`;
      toast.success(`Replaced ${instances} across ${files}`);
      void qc.invalidateQueries({ queryKey: ['components'] });
      if (convId) {
        // The canvas is an iframe keyed off the design tick, so bump it to
        // reload the preview after the files changed underneath it.
        void qc.invalidateQueries({ queryKey: ['design', convId] });
        void qc.invalidateQueries({ queryKey: ['design-file', convId] });
        bumpDesignTick(convId);
      }
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const targetName = all.find((c) => c.id === targetId)?.name;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="shrink-0 border-b border-line px-3 py-2">
        <p className="m-0 text-[13px] font-medium text-fg">Replace everywhere</p>
        <p className="m-0 text-[11.5px] leading-relaxed text-dim">
          Edit a component once and every instance in every design is rewritten in place.
        </p>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-3 py-3">
        {isLoading ? (
          <div className="grid place-items-center py-10"><Spinner /></div>
        ) : all.length === 0 ? (
          <div className="grid place-items-center gap-2 px-6 py-12 text-center">
            <Replace className="size-6 text-dim" />
            <p className="text-[13px] font-medium text-fg">No saved components yet</p>
            <p className="max-w-[28ch] text-[12px] leading-relaxed text-dim">
              Save a piece you like from a design, or drop an atom into a page, and it shows up here to replace.
            </p>
          </div>
        ) : (
          <div className="grid gap-4">
            <label className="grid gap-1.5 text-[11.5px] text-dim">
              Component to replace
              <select
                value={targetId}
                onChange={(e) => setTargetId(e.target.value)}
                className="h-9 rounded-lg border border-line bg-sunken px-2 text-[13px] text-fg outline-none focus:border-accent/50"
              >
                <option value="" disabled>
                  Choose a saved component
                </option>
                {all.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>

            <div className="grid gap-1.5">
              <div className="flex items-center gap-2 text-[11.5px] text-dim">
                <button
                  type="button"
                  aria-pressed={source === 'atom'}
                  onClick={() => setSource('atom')}
                  className={`rounded-full border px-2.5 py-0.5 transition-colors ${
                    source === 'atom' ? 'border-accent/40 bg-accent/12 text-accent' : 'border-line text-dim hover:bg-hover hover:text-fg'
                  }`}
                >
                  Use an atom
                </button>
                <button
                  type="button"
                  aria-pressed={source === 'html'}
                  onClick={() => setSource('html')}
                  className={`rounded-full border px-2.5 py-0.5 transition-colors ${
                    source === 'html' ? 'border-accent/40 bg-accent/12 text-accent' : 'border-line text-dim hover:bg-hover hover:text-fg'
                  }`}
                >
                  Paste HTML
                </button>
              </div>

              {source === 'atom' ? (
                <select
                  aria-label="Replacement atom"
                  value={atomId}
                  onChange={(e) => setAtomId(e.target.value)}
                  className="h-9 rounded-lg border border-line bg-sunken px-2 text-[13px] text-fg outline-none focus:border-accent/50"
                >
                  {ATOMS.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              ) : (
                <textarea
                  aria-label="Replacement markup"
                  spellCheck={false}
                  value={html}
                  onChange={(e) => setHtml(e.target.value)}
                  rows={8}
                  placeholder={'<div class="card">…</div>'}
                  className="resize-y rounded-lg border border-line bg-sunken p-2 font-mono text-[11.5px] leading-relaxed text-fg outline-none focus:border-accent/50"
                />
              )}
            </div>
          </div>
        )}
      </div>

      <div className="shrink-0 border-t border-line px-3 py-2.5">
        <Button size="sm" className="w-full gap-1.5" disabled={!ready || replace.isPending} onClick={() => replace.mutate()}>
          {replace.isPending ? <RefreshCw className="size-3.5 animate-spin" /> : <Replace />}
          {targetName ? `Replace "${targetName}" everywhere` : 'Replace everywhere'}
        </Button>
      </div>
    </div>
  );
}
