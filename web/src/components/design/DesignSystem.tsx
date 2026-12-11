import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowDownToLine, ChevronDown, Copy, Loader2, RotateCcw, Save } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { designPath, isConvId } from '@/lib/designApi';
import { copyText } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/misc';
import { Tip } from '@/components/ui/tooltip';
import { StartDesign } from '@/components/design/StartDesign';

interface TokenColor { name: string; role: string; light: string; dark: string }
interface TokenType { name: string; size: number; lineHeight: number; weight: number; tracking: string; fonts?: ['display' | 'sans' | 'mono'] }
interface TokenRadius { name: string; value: number }
interface TokenShadow { name: string; value: string }
interface Tokens {
  name: string;
  updatedAt: number;
  colors: TokenColor[];
  fonts: { display: string; sans: string; mono: string };
  type: TokenType[];
  space: number[];
  radius: TokenRadius[];
  shadows: TokenShadow[];
}
interface TokensResponse { tokens: Tokens; css: string }

// A short specimen per style, so the scale reads like type, not like a table.
const SAMPLE: Record<string, string> = {
  display: 'New in the studio',
  h1: 'New in the studio',
  h2: 'Stoneware, clay glaze',
  h3: 'Stoneware, clay glaze',
  body: 'Hand thrown stoneware and weathered linen, made in small runs on the coast.',
  small: 'Made in small runs on the coast.',
  caption: 'Hand thrown stoneware',
};

const family = (name: string) => name.replace(/^--/, '').split('-')[0] || name;
const HEX = /^#?[0-9a-f]{6}$/i;

/** A hex field that lets you type, and only commits when the value is a colour. */
function HexField({ value, onCommit, label }: { value: string; onCommit(v: string): void; label: string }) {
  const [draft, setDraft] = useState(value);
  useEffect(() => { setDraft(value); }, [value]);
  return (
    <input
      aria-label={label}
      title={label}
      spellCheck={false}
      value={draft}
      onChange={(e) => {
        setDraft(e.target.value);
        const v = e.target.value.trim();
        if (HEX.test(v)) onCommit(v.startsWith('#') ? v.toLowerCase() : `#${v.toLowerCase()}`);
      }}
      onBlur={() => setDraft(value)}
      className="min-w-0 flex-1 bg-transparent text-[11px] tabular-nums text-dim outline-none focus:text-fg"
    />
  );
}

/** Colour swatch: the chip opens the system picker, the hex beside it can be typed. */
function ColorField({ label, value, onChange }: { label: string; value: string; onChange(v: string): void }) {
  return (
    <div className="flex min-w-0 items-center gap-1.5 rounded-md border border-line bg-sunken py-0.5 pl-1 pr-1.5">
      <input
        type="color"
        aria-label={`${label} colour`}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="size-4 shrink-0 cursor-pointer rounded-sm border-0 bg-transparent p-0 [&::-webkit-color-swatch-wrapper]:p-0 [&::-webkit-color-swatch]:rounded-sm [&::-webkit-color-swatch]:border-0"
      />
      <HexField label={`${label} hex`} value={value} onCommit={onChange} />
    </div>
  );
}

/** A small numeric field for sizes and weights. */
function NumField({ label, value, onChange, step = 1, width = 'w-12' }: { label: string; value: number; onChange(v: number): void; step?: number; width?: string }) {
  return (
    <input
      type="number"
      aria-label={label}
      title={label}
      step={step}
      value={value}
      onChange={(e) => { const n = Number(e.target.value); if (Number.isFinite(n)) onChange(n); }}
      className={`${width} shrink-0 rounded border border-line bg-sunken px-1 py-0.5 text-[11px] tabular-nums text-dim outline-none focus:text-fg`}
    />
  );
}

/**
 * The design system, edited in place.
 *
 * The values are the contract between the person and the agent: read them off
 * the current design with Import, adjust colours, faces and scale here, then
 * Update design and the agent rewrites the pages against the new values. There
 * is no code-side coupling yet, so nothing is written outside the design folder.
 */
export function DesignSystem({ convId, running }: { convId: string | null; running: boolean }) {
  const qc = useQueryClient();
  const [tokens, setTokens] = useState<Tokens | null>(null);
  const [dirty, setDirty] = useState(false);

  // The design is the truth, not a file saved on the side: opening the system
  // reads the colours and type straight off the design, so an old chat shows
  // the values it was built with. The save file only matters until the design
  // has custom properties of its own.
  const { data, isLoading } = useQuery({
    queryKey: ['design-tokens', convId],
    queryFn: () => api.get<TokensResponse>(designPath(convId, '/tokens?infer=1')),
    enabled: isConvId(convId),
  });
  useEffect(() => { if (data) { setTokens(data.tokens); setDirty(false); } }, [data]);

  const edit = (fn: (t: Tokens) => void) => {
    setTokens((prev) => {
      if (!prev) return prev;
      const next = structuredClone(prev);
      fn(next);
      return next;
    });
    setDirty(true);
  };

  // Read the colours and type off the design again. This is a read, not a save:
  // nothing is written until "Update design" pushes the system back into the
  // pages. Import and update are the two directions of the back and forth.
  const importTokens = useMutation({
    mutationFn: async () => {
      const inferred = await api.get<{ tokens: Tokens }>(designPath(convId, '/tokens?infer=1'));
      return inferred.tokens;
    },
    onSuccess: (tokens) => {
      setTokens(tokens);
      setDirty(false);
      toast.success('Read the colours and type from the design');
    },
    onError: (e: Error) => toast.error(e.message),
  });

  // Save what is on screen, then have the agent bring the pages in line with it.
  const apply = useMutation({
    mutationFn: async () => {
      if (!tokens) throw new Error('nothing to update');
      await api.put<TokensResponse>(designPath(convId, '/tokens'), { tokens });
      await api.post(designPath(convId, '/tokens/update'));
    },
    onSuccess: () => {
      setDirty(false);
      toast.success('Design system saved, the design is being updated');
      void qc.invalidateQueries({ queryKey: ['design-tokens', convId] });
      void qc.invalidateQueries({ queryKey: ['design', convId] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (!isConvId(convId)) return <StartDesign what="The design system" />;

  // Group by role; a system with many one-off roles would make a messy sheet,
  // so fall back to a single palette in that case.
  const groups = (colors: TokenColor[]) => {
    const map = new Map<string, TokenColor[]>();
    for (const c of colors) {
      const key = (c.role || family(c.name)).trim().toLowerCase() || 'colour';
      const arr = map.get(key);
      if (arr) arr.push(c);
      else map.set(key, [c]);
    }
    const entries = [...map.entries()];
    return entries.length > 6 ? ([['palette', colors]] as [string, TokenColor[]][]) : entries;
  };

  const setColor = (name: string, part: 'light' | 'dark', value: string) =>
    edit((t) => { const c = t.colors.find((x) => x.name === name); if (c) c[part] = value; });

  const busy = apply.isPending || importTokens.isPending;

  return (
    <div className="flex h-full min-h-0 flex-col bg-sunken">
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto grid max-w-[1120px] gap-8 px-5 pb-10 pt-4">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="m-0 min-w-0 flex-1 truncate text-[13px] font-semibold text-fg">
              {tokens ? `${tokens.colors.length} colours · ${tokens.type.length} type styles · ${tokens.space.length} steps` : 'Design system'}
            </h1>
            {dirty ? <span className="shrink-0 rounded-full bg-warn/15 px-2 py-0.5 text-[11.5px] text-warn">Unsaved changes</span> : null}
            {dirty ? (
              <Tip label="Throw away the edits and reload the saved system">
                <Button variant="ghost" size="sm" disabled={busy} onClick={() => { if (data) { setTokens(data.tokens); setDirty(false); } }}>
                  <RotateCcw />Revert
                </Button>
              </Tip>
            ) : null}
            <Tip label="Read the colours and type off the current design. This replaces what is here.">
              <Button variant="ghost" size="sm" disabled={busy} onClick={() => importTokens.mutate()}>
                {importTokens.isPending ? <Loader2 className="animate-spin" /> : <ArrowDownToLine />}Import
              </Button>
            </Tip>
            <Tip label={running ? 'Wait for the current run to finish' : 'Save the values and have the design rewritten to use them'}>
              <Button variant="primary" size="sm" disabled={!tokens || dirty === false || busy || running} onClick={() => apply.mutate()}>
                {apply.isPending ? <Loader2 className="animate-spin" /> : <Save />}Update design
              </Button>
            </Tip>
          </div>

          {isLoading || !tokens ? (
            <div className="grid place-items-center py-16 text-dim"><Spinner className="size-5" /></div>
          ) : (
            <>
              <section className="grid gap-2" aria-label="Typefaces">
                <h2 className="m-0 text-[11px] uppercase tracking-[0.16em] text-faint">Typefaces</h2>
                <div className="grid gap-2 sm:grid-cols-3">
                  {(['display', 'sans', 'mono'] as const).map((role) => (
                    <label key={role} className="grid gap-1">
                      <span className="text-[11px] uppercase tracking-[0.12em] text-faint">{role}</span>
                      <input
                        value={tokens.fonts[role]}
                        spellCheck={false}
                        onChange={(e) => edit((t) => { t.fonts[role] = e.target.value; })}
                        className="rounded-md border border-line bg-panel px-2 py-1 text-[12.5px] text-fg outline-none focus:border-line-strong"
                        style={{ fontFamily: tokens.fonts[role] }}
                      />
                    </label>
                  ))}
                </div>
              </section>

              <section className="grid gap-5" aria-label="Colour palette">
                {groups(tokens.colors).map(([groupName, colors]) => (
                  <div key={groupName} className="grid gap-2">
                    <h2 className="m-0 text-[11px] uppercase tracking-[0.16em] text-faint">{groupName}</h2>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                      {colors.map((c) => (
                        <div key={c.name} className="grid gap-1.5 rounded-xl border border-line bg-raised p-2">
                          <div className="flex min-w-0 items-baseline gap-2">
                            <span className="min-w-0 flex-1 truncate text-[12.5px] font-medium text-fg">{c.name}</span>
                            <span className="shrink-0 text-[11px] text-faint">{c.role || family(c.name)}</span>
                          </div>
                          <div className="flex h-9 overflow-hidden rounded-lg border border-line">
                            <span className="flex-1" style={{ background: c.light }} />
                            <span className="flex-1" style={{ background: c.dark }} />
                          </div>
                          <div className="grid grid-cols-2 gap-1.5">
                            <ColorField label="light" value={c.light} onChange={(v) => setColor(c.name, 'light', v)} />
                            <ColorField label="dark" value={c.dark} onChange={(v) => setColor(c.name, 'dark', v)} />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </section>

              <section className="grid gap-1" aria-label="Type scale">
                <h2 className="m-0 mb-2 text-[11px] uppercase tracking-[0.16em] text-faint">Type scale</h2>
                <div className="hidden grid-cols-[76px_minmax(0,1fr)_auto] gap-3 pb-1 text-[10px] uppercase tracking-[0.12em] text-faint sm:grid">
                  <span>style</span>
                  <span>specimen</span>
                  <span>size · line · weight · tracking · face</span>
                </div>
                {tokens.type.map((t, i) => {
                  const usesDisplay = /display|head/.test(t.name);
                  const face = t.fonts?.[0];
                  return (
                    <div key={t.name} className="grid grid-cols-[76px_minmax(0,1fr)] items-baseline gap-3 border-b border-line py-3 last:border-0 sm:grid-cols-[76px_minmax(0,1fr)_auto]">
                      <span className="text-[11px] uppercase tracking-[0.12em] text-faint">{t.name}</span>
                      <span
                        className="min-w-0 truncate text-fg"
                        style={{
                          fontFamily: (face === 'display' ? tokens.fonts.display : face === 'mono' ? tokens.fonts.mono : tokens.fonts.sans),
                          fontSize: t.size,
                          lineHeight: t.lineHeight,
                          fontWeight: t.weight,
                          letterSpacing: t.tracking,
                        }}
                      >
                        {SAMPLE[t.name] ?? `${tokens.name} specimen`}
                      </span>
                      <div className="col-span-2 flex flex-wrap items-center gap-1 sm:col-span-1">
                        <NumField label={`${t.name} size`} value={t.size} onChange={(v) => edit((x) => { x.type[i].size = v; })} />
                        <NumField label={`${t.name} line height`} step={0.05} value={t.lineHeight} onChange={(v) => edit((x) => { x.type[i].lineHeight = v; })} />
                        <NumField label={`${t.name} weight`} step={100} value={t.weight} onChange={(v) => edit((x) => { x.type[i].weight = v; })} />
                        <input
                          aria-label={`${t.name} tracking`}
                          title="letter-spacing"
                          value={t.tracking}
                          spellCheck={false}
                          onChange={(e) => edit((x) => { x.type[i].tracking = e.target.value; })}
                          className="w-14 shrink-0 rounded border border-line bg-sunken px-1 py-0.5 text-[11px] tabular-nums text-dim outline-none focus:text-fg"
                        />
                        <select
                          aria-label={`${t.name} typeface`}
                          value={face || (usesDisplay ? 'display' : 'sans')}
                          onChange={(e) => edit((x) => { x.type[i].fonts = [e.target.value as 'display' | 'sans' | 'mono']; })}
                          className="shrink-0 rounded border border-line bg-sunken px-1 py-0.5 text-[11px] capitalize text-dim outline-none focus:text-fg"
                        >
                          <option value="display">display</option>
                          <option value="sans">sans</option>
                          <option value="mono">mono</option>
                        </select>
                      </div>
                    </div>
                  );
                })}
              </section>

              <section className="grid gap-3" aria-label="Spacing and radii">
                <div className="grid gap-2">
                  <h2 className="m-0 text-[11px] uppercase tracking-[0.16em] text-faint">Spacing</h2>
                  <div className="flex flex-wrap items-end gap-2">
                    {tokens.space.map((s, i) => (
                      <div key={`${i}-${s}`} className="grid justify-items-center gap-1">
                        <span className="rounded bg-accent/20" style={{ width: Math.max(4, s), height: 20 }} />
                        <NumField label={`space step ${i + 1}`} value={s} width="w-11" onChange={(v) => edit((x) => { x.space[i] = v; })} />
                      </div>
                    ))}
                  </div>
                </div>
                <div className="grid gap-2">
                  <h2 className="m-0 text-[11px] uppercase tracking-[0.16em] text-faint">Radius</h2>
                  <div className="flex flex-wrap gap-2">
                    {tokens.radius.map((r, i) => (
                      <div key={r.name} className="grid justify-items-center gap-1">
                        <div className="grid h-10 w-16 place-items-center border border-line bg-raised text-[11px] text-dim" style={{ borderRadius: Math.min(r.value, 20) }}>
                          {r.name}
                        </div>
                        <NumField label={`radius ${r.name}`} value={r.value} width="w-14" onChange={(v) => edit((t) => { t.radius[i].value = v; })} />
                      </div>
                    ))}
                  </div>
                </div>
                {tokens.shadows.length ? (
                  <div className="grid gap-2">
                    <h2 className="m-0 text-[11px] uppercase tracking-[0.16em] text-faint">Elevation</h2>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {tokens.shadows.map((s, i) => (
                        <div key={s.name} className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-2">
                          <div className="grid h-10 w-16 place-items-center rounded-xl border border-line bg-panel text-[11px] text-dim" style={{ boxShadow: s.value }}>
                            {s.name}
                          </div>
                          <input
                            aria-label={`shadow ${s.name}`}
                            value={s.value}
                            spellCheck={false}
                            onChange={(e) => edit((t) => { t.shadows[i].value = e.target.value; })}
                            className="min-w-0 rounded-md border border-line bg-sunken px-2 py-1 text-[11px] text-dim outline-none focus:text-fg"
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                ) : null}
              </section>

              <details className="group rounded-2xl border border-line bg-panel">
                <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2 text-[12px] text-dim">
                  <ChevronDown className="size-3.5 transition-transform group-open:rotate-180" />
                  tokens.css
                  <span className="ml-auto text-faint">saved values</span>
                </summary>
                <pre className="max-h-72 overflow-auto border-t border-line px-3 py-2.5 text-[11.5px] leading-relaxed text-faint">
                  {data?.css || ':root { }'}
                </pre>
                <div className="border-t border-line px-3 py-2">
                  <button
                    type="button"
                    className="inline-flex items-center gap-1 text-[12px] text-dim hover:text-fg"
                    onClick={() => { if (data?.css) { void copyText(data.css); toast.success('tokens.css copied'); } }}
                  >
                    <Copy className="size-3" />Copy the CSS
                  </button>
                </div>
              </details>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
