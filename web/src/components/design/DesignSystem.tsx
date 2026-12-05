import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Check, Copy, FileDown, Plus, RefreshCcw, Save, Trash2, Wand2 } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { cn, copyText } from '@/lib/utils';
import { useDesign } from '@/store/design';
import { Button } from '@/components/ui/button';
import { Input, Label } from '@/components/ui/input';
import { ColorField } from '@/components/ui/color';
import { CodeView } from '@/components/ui/code-view';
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

const num = (v: string, d: number) => { const n = Number(v); return Number.isFinite(n) ? n : d; };

/**
 * Design system: the tokens the agent's pages are supposed to use. One editor
 * drives both the light and dark value of each colour so the pair cannot
 * drift; saving regenerates tokens.css and offers to apply it to the design.
 */
export function DesignSystem({ convId }: { convId: string | null }) {
  const setPane = useDesign((s) => s.setPane);
  const qc = useQueryClient();
  const [tokens, setTokens] = useState<Tokens | null>(null);
  const [css, setCss] = useState('');
  const [dirty, setDirty] = useState(false);

  const { data, isLoading, isFetching } = useQuery({
    queryKey: ['design-tokens', convId],
    queryFn: () => api.get<TokensResponse>(`/api/design/${convId}/tokens`),
    enabled: !!convId,
  });
  useEffect(() => {
    if (data) { setTokens(data.tokens); setCss(data.css); setDirty(false); }
  }, [data]);

  const infer = useMutation({
    mutationFn: () => api.get<{ tokens: Tokens }>(`/api/design/${convId}/tokens?infer=1`),
    onSuccess: (d) => { setTokens(d.tokens); setDirty(true); toast.success('Inferred a system from the design'); },
    onError: (e: Error) => toast.error(e.message),
  });

  const save = useMutation({
    mutationFn: () => api.put<TokensResponse>(`/api/design/${convId}/tokens`, { tokens }),
    onSuccess: (d) => { setTokens(d.tokens); setCss(d.css); setDirty(false); toast.success('Design system saved'); void qc.invalidateQueries({ queryKey: ['design', convId] }); },
    onError: (e: Error) => toast.error(e.message),
  });

  const apply = useMutation({
    mutationFn: () => api.post(`/api/design/${convId}/tokens/apply`),
    onSuccess: () => toast.success('Asked the agent to apply the system'),
    onError: (e: Error) => toast.error(e.message),
  });

  const exportZip = useMutation({
    mutationFn: (target: 'figma' | 'canva') => api.post<{ url: string; name: string }>(`/api/design/${convId}/export`, { target }),
    onSuccess: (r) => void api.download(r.url, r.name).catch((e: Error) => toast.error(e.message)),
    onError: (e: Error) => toast.error(e.message),
  });

  if (!convId) return <div className="grid h-full place-items-center bg-sunken p-8 text-center text-dim">Open a design chat first.</div>;

  const set = (patch: Partial<Tokens>) => { setTokens((t) => (t ? { ...t, ...patch } : t)); setDirty(true); };

  const setColor = (i: number, patch: Partial<TokenColor>) => set({ colors: tokens!.colors.map((c, j) => (j === i ? { ...c, ...patch } : c)) });
  const setType = (i: number, patch: Partial<TokenType>) => set({ type: tokens!.type.map((s, j) => (j === i ? { ...s, ...patch } : s)) });
  const setRadius = (i: number, patch: Partial<TokenRadius>) => set({ radius: tokens!.radius.map((r, j) => (j === i ? { ...r, ...patch } : r)) });
  const setShadow = (i: number, patch: Partial<TokenShadow>) => set({ shadows: tokens!.shadows.map((s, j) => (j === i ? { ...s, ...patch } : s)) });

  const row = 'grid grid-cols-2 items-center gap-x-2 gap-y-1 rounded-lg border border-line bg-raised px-2.5 py-2';
  const caption = 'text-[11px] uppercase tracking-wide text-faint';

  return (
    <div className="flex h-full min-h-0 flex-col bg-sunken">
      <div className="flex min-h-11 shrink-0 items-center gap-2 border-b border-line bg-panel px-2.5 py-1.5">
        <Button variant="ghost" size="sm" onClick={() => setPane('preview')}><ArrowLeft />Preview</Button>
        <div className="min-w-0 flex-1 truncate text-[13px] font-semibold">Design system</div>
        {isFetching ? <Spinner className="size-3.5" /> : null}
        <Tip label="Infer a system from the current design"><Button variant="ghost" size="sm" onClick={() => infer.mutate()} disabled={infer.isPending}><RefreshCcw />Infer</Button></Tip>
        <Tip label="Ask the agent to rewrite the design against these tokens"><Button variant="ghost" size="sm" onClick={() => apply.mutate()} disabled={apply.isPending}><Wand2 />Apply</Button></Tip>
        <DropdownMenu>
          <DropdownMenuTrigger asChild><Button variant="ghost" size="sm" disabled={exportZip.isPending}><FileDown />Export</Button></DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuLabel>Bundle for</DropdownMenuLabel>
            <DropdownMenuItem onSelect={() => exportZip.mutate('figma')}>Figma (Tokens Studio)</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => exportZip.mutate('canva')}>Canva (brand kit)</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <Button variant="primary" size="sm" onClick={() => save.mutate()} disabled={!dirty || !tokens || save.isPending}>
          {save.isPending ? <Spinner /> : dirty ? <Save /> : <Check />}{dirty ? 'Save' : 'Saved'}
        </Button>
      </div>

      {isLoading || !tokens ? (
        <div className="grid flex-1 place-items-center text-dim"><Spinner className="size-5" /></div>
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto grid max-w-[1180px] gap-6 px-4 py-5 lg:grid-cols-[minmax(0,1fr)_380px]">
            <section className="grid content-start gap-6" aria-label="Tokens">
              <div className="grid gap-1.5">
                <Label htmlFor="ds-name">System name</Label>
                <Input id="ds-name" value={tokens.name} onChange={(e) => set({ name: e.target.value })} className="max-w-64" />
              </div>

              <div className="grid gap-2">
                <div className="flex items-center justify-between">
                  <h3 className={cn('m-0', caption)}>Colours</h3>
                  <Button size="sm" variant="ghost" onClick={() => set({ colors: [...tokens.colors, { name: 'color', role: '', light: '#7c5cff', dark: '#9d84ff' }] })}><Plus />Add</Button>
                </div>
                <div className="grid gap-1.5">
                  {tokens.colors.map((c, i) => (
                    <div key={`${c.name}-${i}`} className={row}>
                      <div className="flex items-center gap-1.5">
                        <ColorField value={c.light} onChange={(v) => setColor(i, { light: v })} />
                        <Input aria-label={`${c.name} light`} value={c.light} onChange={(e) => setColor(i, { light: e.target.value })} className="h-7 font-mono text-[12px]" />
                      </div>
                      <div className="flex items-center gap-1.5">
                        <ColorField value={c.dark} onChange={(v) => setColor(i, { dark: v })} />
                        <Input aria-label={`${c.name} dark`} value={c.dark} onChange={(e) => setColor(i, { dark: e.target.value })} className="h-7 font-mono text-[12px]" />
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span className="text-[11px] text-faint">name</span>
                        <Input aria-label={`${c.name} name`} value={c.name} onChange={(e) => setColor(i, { name: e.target.value })} className="h-7 text-[12px]" />
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span className="text-[11px] text-faint">role</span>
                        <Input aria-label={`${c.name} role`} value={c.role} onChange={(e) => setColor(i, { role: e.target.value })} className="h-7 text-[12px]" />
                        <Tip label="Remove colour"><Button size="icon-sm" variant="ghost" aria-label="Remove colour" onClick={() => set({ colors: tokens.colors.filter((_, j) => j !== i) })}><Trash2 /></Button></Tip>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="grid gap-2">
                <h3 className={cn('m-0', caption)}>Type</h3>
                <div className="grid gap-1.5">
                  {tokens.type.map((t, i) => (
                    <div key={t.name} className={cn(row, 'sm:grid-cols-[120px_1fr]')}>
                      <Input aria-label={`${t.name} name`} value={t.name} onChange={(e) => setType(i, { name: e.target.value })} className="h-7 text-[12px]" />
                      <div className="flex items-center gap-1.5">
                        <Input aria-label={`${t.name} size`} type="number" value={t.size} onChange={(e) => setType(i, { size: num(e.target.value, t.size) })} className="h-7 w-16 font-mono text-[12px]" />
                        <span className="text-[11px] text-faint">/</span>
                        <Input aria-label={`${t.name} line height`} type="number" step="0.05" value={t.lineHeight} onChange={(e) => setType(i, { lineHeight: num(e.target.value, t.lineHeight) })} className="h-7 w-16 font-mono text-[12px]" />
                        <Input aria-label={`${t.name} weight`} type="number" value={t.weight} onChange={(e) => setType(i, { weight: num(e.target.value, t.weight) })} className="h-7 w-20 font-mono text-[12px]" />
                        <Input aria-label={`${t.name} tracking`} value={t.tracking} onChange={(e) => setType(i, { tracking: e.target.value })} className="h-7 w-20 font-mono text-[12px]" />
                        <span className="ml-auto min-w-0 truncate text-[13px] text-dim" style={{ fontSize: Math.min(t.size, 28), lineHeight: t.lineHeight, fontWeight: t.weight, letterSpacing: t.tracking }}>Aa</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="grid gap-2">
                <div className="flex items-center justify-between">
                  <h3 className={cn('m-0', caption)}>Spacing</h3>
                  <Button size="sm" variant="ghost" onClick={() => set({ space: [...tokens.space, 16].sort((a, b) => a - b) })}><Plus />Add</Button>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {tokens.space.map((v, i) => (
                    <span key={i} className="flex items-center gap-1 rounded-lg border border-line bg-raised px-1.5 py-1">
                      <Input aria-label={`Space ${v}`} type="number" value={v} onChange={(e) => set({ space: tokens.space.map((s, j) => (j === i ? num(e.target.value, s) : s)) })} className="h-6 w-14 font-mono text-[12px]" />
                      <button type="button" aria-label="Remove spacing" onClick={() => set({ space: tokens.space.filter((_, j) => j !== i) })} className="text-faint hover:text-danger"><Trash2 className="size-3.5" /></button>
                    </span>
                  ))}
                </div>
              </div>

              <div className="grid gap-2 sm:grid-cols-2">
                <div className="grid gap-1.5">
                  <h3 className={cn('m-0', caption)}>Radius</h3>
                  {tokens.radius.map((r, i) => (
                    <div key={r.name} className="flex items-center gap-1.5">
                      <Input aria-label={`${r.name} name`} value={r.name} onChange={(e) => setRadius(i, { name: e.target.value })} className="h-7 w-20 text-[12px]" />
                      <Input aria-label={`${r.name} value`} type="number" value={r.value} onChange={(e) => setRadius(i, { value: num(e.target.value, r.value) })} className="h-7 w-16 font-mono text-[12px]" />
                      <span className="grid h-7 w-7 place-items-center rounded-md border border-line" style={{ borderRadius: r.value }} />
                    </div>
                  ))}
                </div>
                <div className="grid gap-1.5">
                  <h3 className={cn('m-0', caption)}>Fonts</h3>
                  {(['display', 'sans', 'mono'] as const).map((k) => (
                    <div key={k} className="flex items-center gap-1.5">
                      <span className="w-14 text-[11px] text-faint">{k}</span>
                      <Input aria-label={`${k} font`} value={tokens.fonts[k]} onChange={(e) => set({ fonts: { ...tokens.fonts, [k]: e.target.value } })} className="h-7 text-[12px]" />
                    </div>
                  ))}
                </div>
              </div>

              <div className="grid gap-1.5">
                <h3 className={cn('m-0', caption)}>Shadows</h3>
                {tokens.shadows.map((s, i) => (
                  <div key={s.name} className="flex items-center gap-1.5">
                    <Input aria-label={`${s.name} name`} value={s.name} onChange={(e) => setShadow(i, { name: e.target.value })} className="h-7 w-20 text-[12px]" />
                    <Input aria-label={`${s.name} value`} value={s.value} onChange={(e) => setShadow(i, { value: e.target.value })} className="h-7 flex-1 font-mono text-[12px]" />
                  </div>
                ))}
              </div>
            </section>

            <aside className="grid content-start gap-2 lg:sticky lg:top-0 lg:max-h-[calc(100vh-var(--sat)-3rem)] lg:self-start">
              <div className="flex items-center justify-between">
                <h3 className={cn('m-0', caption)}>tokens.css</h3>
                <Tip label="Copy the CSS"><Button size="icon-sm" variant="ghost" aria-label="Copy the CSS" onClick={async () => { await copyText(css); toast.success('Copied'); }}><Copy /></Button></Tip>
              </div>
              <div className="max-h-96 overflow-hidden rounded-xl border border-line bg-raised">
                <CodeView code={css} lang="css" className="max-h-96 overflow-auto p-3 text-[12px]" />
              </div>
            </aside>
          </div>
        </div>
      )}
    </div>
  );
}
