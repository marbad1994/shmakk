import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowDownToLine, ChevronDown, Copy, FileDown, Loader2, RefreshCcw } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { copyText } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/misc';
import { Tip } from '@/components/ui/tooltip';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';

interface TokenColor { name: string; role: string; light: string; dark: string }
interface TokenType { name: string; size: number; lineHeight: number; weight: number; tracking: string }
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

/**
 * Design system, shown as a token reference sheet: the colour palettes, the type
 * scale and the spacing steps the agent's pages use. Import reads the values off
 * the current design; Sync to code writes tokens.css and asks the agent to use
 * it. Values are grouped by their role so a palette cannot drift.
 */
export function DesignSystem({ convId }: { convId: string | null }) {
  const qc = useQueryClient();
  const [tokens, setTokens] = useState<Tokens | null>(null);

  const { data, isLoading, isFetching } = useQuery({
    queryKey: ['design-tokens', convId],
    queryFn: () => api.get<TokensResponse>(`/api/design/${convId}/tokens`),
    enabled: !!convId,
  });
  useEffect(() => { if (data) setTokens(data.tokens); }, [data]);

  const importTokens = useMutation({
    mutationFn: async () => {
      const inferred = await api.get<{ tokens: Tokens }>(`/api/design/${convId}/tokens?infer=1`);
      const saved = await api.put<TokensResponse>(`/api/design/${convId}/tokens`, { tokens: inferred.tokens });
      return saved;
    },
    onSuccess: (saved) => {
      setTokens(saved.tokens);
      toast.success('Imported the system from the design');
      void qc.invalidateQueries({ queryKey: ['design-tokens', convId] });
      void qc.invalidateQueries({ queryKey: ['design', convId] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const sync = useMutation({
    mutationFn: async () => {
      if (tokens) await api.put<TokensResponse>(`/api/design/${convId}/tokens`, { tokens });
      await api.post(`/api/design/${convId}/tokens/apply`);
    },
    onSuccess: () => {
      toast.success('Synced: tokens.css is written and the agent has the brief');
      void qc.invalidateQueries({ queryKey: ['design-tokens', convId] });
      void qc.invalidateQueries({ queryKey: ['design', convId] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const exportZip = useMutation({
    mutationFn: (target: 'figma' | 'canva') => api.post<{ url: string; name: string }>(`/api/design/${convId}/export`, { target }),
    onSuccess: (r) => void api.download(r.url, r.name).catch((e: Error) => toast.error(e.message)),
    onError: (e: Error) => toast.error(e.message),
  });

  if (!convId) return <div className="grid h-full place-items-center bg-sunken p-8 text-center text-dim">Open a design chat first.</div>;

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
    return entries.length > 6 ? ([['colour', colors]] as [string, TokenColor[]][]) : entries;
  };

  const copyHex = async (hex: string) => { await copyText(hex); toast.success(`${hex} copied`); };

  return (
    <div className="flex h-full min-h-0 flex-col bg-sunken">
      <div className="flex min-h-11 shrink-0 items-center gap-2 border-b border-line bg-panel px-2.5 py-1.5">
        <div className="min-w-0 flex-1 truncate text-[13px] font-semibold">Tokens</div>
        {tokens ? (
          <span className="hidden truncate text-[12px] text-faint sm:block">
            {tokens.colors.length} colors · {tokens.type.length} type styles · {tokens.space.length} steps
          </span>
        ) : null}
        {isFetching ? <Spinner className="size-3.5" /> : null}
        <Tip label="Read the colours and type off the current design">
          <Button variant="ghost" size="sm" onClick={() => importTokens.mutate()} disabled={importTokens.isPending}>
            {importTokens.isPending ? <Loader2 className="animate-spin" /> : <ArrowDownToLine />}Import
          </Button>
        </Tip>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon-sm" aria-label="Export tokens" disabled={exportZip.isPending}><FileDown /></Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuLabel>Bundle for</DropdownMenuLabel>
            <DropdownMenuItem onSelect={() => exportZip.mutate('figma')}>Figma (Tokens Studio)</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => exportZip.mutate('canva')}>Canva (brand kit)</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <Button variant="primary" size="sm" onClick={() => sync.mutate()} disabled={!tokens || sync.isPending}>
          {sync.isPending ? <Loader2 className="animate-spin" /> : <RefreshCcw />}Sync to code
        </Button>
      </div>

      {isLoading || !tokens ? (
        <div className="grid flex-1 place-items-center text-dim"><Spinner className="size-5" /></div>
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto grid max-w-[1120px] gap-8 px-5 py-6">
            <section className="grid gap-5" aria-label="Colour palette">
              {groups(tokens.colors).map(([groupName, colors]) => (
                <div key={groupName} className="grid gap-2">
                  <h2 className="m-0 text-[11px] uppercase tracking-[0.16em] text-faint">{groupName}</h2>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-5">
                    {colors.map((c) => (
                      <button
                        key={c.name}
                        type="button"
                        onClick={() => void copyHex(c.light)}
                        title={`${c.name} · light ${c.light} · dark ${c.dark}`}
                        className="group overflow-hidden rounded-xl border border-line bg-raised text-left transition-colors hover:border-line-strong"
                      >
                        <span className="block h-16 w-full" style={{ background: c.light }} />
                        <span className="flex items-center justify-between gap-1.5 px-2.5 py-1.5">
                          <span className="min-w-0 truncate text-[12px] text-fg">{c.name}</span>
                          <span className="shrink-0 text-[11px] tabular-nums text-faint">{c.light.toUpperCase()}</span>
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </section>

            <section className="grid gap-1" aria-label="Type scale">
              <div className="mb-2 flex flex-wrap items-baseline gap-x-2">
                <h2 className="m-0 text-[11px] uppercase tracking-[0.16em] text-faint">Type scale</h2>
                <span className="text-[12px] text-faint">
                  {tokens.fonts.display} for display, {tokens.fonts.sans} elsewhere
                </span>
              </div>
              {tokens.type.map((t) => {
                const sample = SAMPLE[t.name] ?? `${tokens.name} specimen`;
                const fontFamily = /display|head/.test(t.name) ? tokens.fonts.display : tokens.fonts.sans;
                return (
                  <div key={t.name} className="grid grid-cols-[76px_minmax(0,1fr)_auto] items-baseline gap-3 border-b border-line py-3 last:border-0">
                    <span className="text-[11px] uppercase tracking-[0.12em] text-faint">{t.name}</span>
                    <span
                      className="min-w-0 truncate text-fg"
                      style={{ fontFamily, fontSize: t.size, lineHeight: t.lineHeight, fontWeight: t.weight, letterSpacing: t.tracking }}
                    >
                      {sample}
                    </span>
                    <span className="shrink-0 text-[11px] tabular-nums text-faint">
                      {t.size} / {t.lineHeight} / {t.tracking}
                    </span>
                  </div>
                );
              })}
            </section>

            <section className="grid gap-3" aria-label="Spacing and radii">
              <div className="grid gap-2">
                <h2 className="m-0 text-[11px] uppercase tracking-[0.16em] text-faint">Spacing</h2>
                <div className="flex flex-wrap items-end gap-2">
                  {tokens.space.map((s) => (
                    <div key={s} className="grid justify-items-center gap-1">
                      <span className="rounded bg-accent/20" style={{ width: Math.max(4, s), height: 22 }} />
                      <span className="text-[10px] tabular-nums text-faint">{s}</span>
                    </div>
                  ))}
                </div>
              </div>
              <div className="grid gap-2">
                <h2 className="m-0 text-[11px] uppercase tracking-[0.16em] text-faint">Radius</h2>
                <div className="flex flex-wrap gap-2">
                  {tokens.radius.map((r) => (
                    <Tip key={r.name} label={`${r.name} · ${r.value}px`}>
                      <div className="grid h-11 w-16 place-items-center border border-line bg-raised text-[11px] text-dim" style={{ borderRadius: Math.min(r.value, 22) }}>
                        {r.name}
                      </div>
                    </Tip>
                  ))}
                </div>
              </div>
            </section>

            <section className="grid gap-2" aria-label="Shadows" hidden={tokens.shadows.length === 0}>
              <h2 className="m-0 text-[11px] uppercase tracking-[0.16em] text-faint">Elevation</h2>
              <div className="flex flex-wrap gap-3">
                {tokens.shadows.map((s) => (
                  <div key={s.name} className="grid h-16 w-28 place-items-center rounded-xl border border-line bg-panel text-[11px] text-dim" style={{ boxShadow: s.value }}>
                    {s.name}
                  </div>
                ))}
              </div>
            </section>

            <details className="group rounded-2xl border border-line bg-panel">
              <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2 text-[12px] text-dim">
                <ChevronDown className="size-3.5 transition-transform group-open:rotate-180" />
                tokens.css
                <span className="ml-auto text-faint">{tokens.name}</span>
              </summary>
              <pre className="max-h-72 overflow-auto border-t border-line px-3 py-2.5 text-[11.5px] leading-relaxed text-faint">
                {data?.css || ':root { }'}
              </pre>
            </details>

            <p className="m-0 text-[11px] text-faint">
              Click a swatch to copy its hex.{' '}
              <button type="button" className="inline-flex items-center gap-1 text-dim hover:text-fg" onClick={() => { if (data?.css) { void copyText(data.css); toast.success('tokens.css copied'); } }}>
                <Copy className="size-3" />Copy the CSS
              </button>
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
