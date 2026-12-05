import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Check, Copy, Download, ImageIcon, Loader2, Save, Shapes, Sparkles, Wand2 } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { cn, copyText } from '@/lib/utils';
import { useDesign } from '@/store/design';
import { Button } from '@/components/ui/button';
import { Input, Label, Textarea } from '@/components/ui/input';
import { Segmented, Spinner } from '@/components/ui/misc';
import { Tip } from '@/components/ui/tooltip';

interface Variant { id: string; name: string; rationale: string; mark: string; full: string }
interface SavedLogo { id: string; name: string; createdAt: number; files: string[]; mark: string; full: string }
interface SaveResult { id: string; dir: string; files: string[]; warnings: string[] }

const STYLES = ['Minimal', 'Geometric', 'Editorial', 'Playful', 'Technical'];
const SIZES = ['1024x1024', '1792x1024', '1024x1792'] as const;

const svgUrl = (svg: string) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;

/**
 * Logo maker: the model draws SVG lockups, and saving one writes every version
 * a brand actually needs (full, mark, light, dark, favicons, PWA icons).
 *
 * The artwork is only ever shown through an <img> data URL, so a stray script
 * in generated SVG cannot run in the app window.
 */
export function LogoMaker({ convId }: { convId: string | null }) {
  const setPane = useDesign((s) => s.setPane);
  const qc = useQueryClient();
  const [brand, setBrand] = useState('');
  const [prompt, setPrompt] = useState('');
  const [style, setStyle] = useState(STYLES[0]);
  const [count, setCount] = useState('4');
  const [variants, setVariants] = useState<Variant[]>([]);
  const [saved, setSaved] = useState<SaveResult | null>(null);
  // Illustration side of the tool: a raster image from the image model.
  const [artPrompt, setArtPrompt] = useState('');
  const [artSize, setArtSize] = useState<(typeof SIZES)[number]>(SIZES[0]);
  const [art, setArt] = useState<{ path: string; revisedPrompt: string } | null>(null);

  const logos = useQuery({
    queryKey: ['design-logos', convId],
    queryFn: () => api.get<{ logos: SavedLogo[] }>(`/api/design/${convId}/logo`),
    enabled: !!convId,
  });
  // Files are served through the signed artifact base, not the JSON file route.
  const meta = useQuery({
    queryKey: ['design-meta', convId],
    queryFn: () => api.get<{ base: string }>(`/api/design/${convId}`),
    enabled: !!convId,
  });

  const generate = useMutation({
    mutationFn: () => api.post<{ variants: Variant[] }>(`/api/design/${convId}/logo`, {
      brand: brand.trim(), prompt: prompt.trim(), style, count: Number(count),
    }),
    onSuccess: (r) => { setVariants(r.variants); setSaved(null); },
    onError: (e: Error) => toast.error(e.message),
  });

  const save = useMutation({
    mutationFn: (v: Variant) => api.post<SaveResult>(`/api/design/${convId}/logo/save`, { name: brand.trim() || v.name, mark: v.mark, full: v.full }),
    onSuccess: (r) => {
      setSaved(r);
      toast.success(`Saved ${r.files.length} files to ${r.dir}`);
      if (r.warnings.length) toast.warning(r.warnings[0]);
      void qc.invalidateQueries({ queryKey: ['design-logos', convId] });
      void qc.invalidateQueries({ queryKey: ['design', convId] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const makeArt = useMutation({
    mutationFn: () => api.post<{ path: string; revisedPrompt: string }>(`/api/design/${convId}/logo/image`, {
      prompt: artPrompt.trim(), size: artSize, name: brand.trim() || 'illustration',
    }),
    onSuccess: (r) => { setArt(r); void qc.invalidateQueries({ queryKey: ['design', convId] }); toast.success('Image saved into the design folder'); },
    onError: (e: Error) => toast.error(e.message),
  });

  const place = useMutation({
    mutationFn: (dir: string) => api.post(`/api/design/${convId}/ai`, {
      prompt: `Use the saved logo in ${dir} in the design`,
      file: 'index.html',
    }),
    onSuccess: () => toast.success('Asked the agent to place the logo'),
    onError: (e: Error) => toast.error(e.message),
  });

  if (!convId) {
    return <div className="grid h-full place-items-center bg-sunken p-8 text-center text-dim">Open a design chat first.</div>;
  }

  return (
    <div className="flex h-full min-h-0 flex-col bg-sunken">
      <div className="flex min-h-11 shrink-0 items-center gap-2 border-b border-line bg-panel px-2.5 py-1.5">
        <Button variant="ghost" size="sm" onClick={() => setPane('preview')}><ArrowLeft />Preview</Button>
        <div className="min-w-0 flex-1 truncate text-[13px] font-semibold">Logo maker</div>
        <span className="hidden text-xs text-faint sm:block">SVG lockups, then every size on save</span>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto grid max-w-[1180px] gap-6 px-4 py-5 lg:grid-cols-[340px_1fr]">
          <section className="grid content-start gap-3.5" aria-label="Brief">
            <div className="grid gap-1.5">
              <Label htmlFor="logo-brand">Brand name</Label>
              <Input id="logo-brand" value={brand} onChange={(e) => setBrand(e.target.value)} placeholder="Acme" autoComplete="off" />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="logo-prompt">What it is</Label>
              <Textarea
                id="logo-prompt"
                rows={3}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="A scheduling tool for small clinics. Calm, trustworthy, a bit human."
              />
            </div>
            <div className="grid gap-1.5">
              <Label>Direction</Label>
              <div className="flex flex-wrap gap-1.5">
                {STYLES.map((s) => (
                  <button
                    key={s}
                    type="button"
                    aria-pressed={style === s}
                    onClick={() => setStyle(s)}
                    className={cn('rounded-full border border-line px-2.5 py-1 text-xs text-dim hover:text-fg', style === s && 'border-accent/50 bg-accent/10 text-accent')}
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-faint">Options</span>
              <Segmented label="Number of options" value={count} onChange={setCount} options={['3', '4', '6'].map((v) => ({ value: v, label: v }))} />
            </div>
            <Button
              variant="primary"
              disabled={!prompt.trim() || generate.isPending}
              onClick={() => generate.mutate()}
            >
              {generate.isPending ? <Loader2 className="animate-spin" /> : <Wand2 />}
              {generate.isPending ? 'Drawing…' : 'Generate logos'}
            </Button>

            <div className="mt-2 rounded-2xl border border-line bg-raised p-3">
              <div className="mb-2 flex items-center gap-2 text-[13px] font-semibold"><ImageIcon className="size-4 text-dim" />Image or illustration</div>
              <p className="mb-2 text-xs text-dim">A raster image from the image model, saved straight into the design folder.</p>
              <Textarea rows={2} value={artPrompt} onChange={(e) => setArtPrompt(e.target.value)} placeholder="A soft isometric illustration of a calendar with a stethoscope" />
              <div className="mt-2 flex items-center gap-2">
                <select
                  aria-label="Image size"
                  value={artSize}
                  onChange={(e) => setArtSize(e.target.value as (typeof SIZES)[number])}
                  className="h-8 flex-1 rounded-lg border border-line bg-panel px-2 text-xs text-fg"
                >
                  {SIZES.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
                <Button size="sm" disabled={!artPrompt.trim() || makeArt.isPending} onClick={() => makeArt.mutate()}>
                  {makeArt.isPending ? <Loader2 className="animate-spin" /> : <Sparkles />}Generate
                </Button>
              </div>
              {art ? (
                <div className="mt-2.5 grid gap-1">
                  <img src={`${meta.data?.base || ''}${art.path}`} alt={art.revisedPrompt} className="w-full rounded-lg border border-line" />
                  <span className="truncate text-[11px] text-faint">{art.path}</span>
                </div>
              ) : null}
            </div>
          </section>

          <section className="grid content-start gap-4" aria-label="Logo options">
            {generate.isPending ? (
              <div className="grid place-content-center justify-items-center gap-3 rounded-2xl border border-dashed border-line-strong p-10 text-dim">
                <Spinner className="size-6" />
                <strong className="font-semibold text-fg">Drawing SVG lockups</strong>
                <p className="m-0 max-w-sm text-center text-[13px]">Each option comes as an icon on its own and as a full lockup.</p>
              </div>
            ) : variants.length === 0 ? (
              <div className="grid place-content-center justify-items-center gap-2 rounded-2xl border border-dashed border-line-strong p-10 text-center text-dim">
                <Shapes className="size-7 text-violet" />
                <strong className="font-semibold text-fg">No options yet</strong>
                <p className="m-0 max-w-sm text-[13px]">Describe the brand and generate. Saving an option gives you the full set: full logo, mark, light and dark versions, favicons and PWA icons.</p>
              </div>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                {variants.map((v) => (
                  <article key={v.id} className="rounded-2xl border border-line bg-raised p-3">
                    <div className="grid grid-cols-2 gap-2">
                      <div className="grid h-24 place-items-center rounded-xl bg-white p-3">
                        <img src={svgUrl(v.mark)} alt={`${v.name} on light`} className="max-h-full max-w-full" />
                      </div>
                      <div className="grid h-24 place-items-center rounded-xl bg-[#0f0d17] p-3">
                        <img src={svgUrl(v.mark)} alt={`${v.name} on dark`} className="max-h-full max-w-full" />
                      </div>
                    </div>
                    <div className="mt-2 grid h-14 place-items-center rounded-xl border border-line bg-panel p-2">
                      <img src={svgUrl(v.full)} alt={`${v.name} lockup`} className="max-h-full max-w-full" />
                    </div>
                    <div className="mt-2.5 min-h-8">
                      <div className="text-[13px] font-semibold">{v.name}</div>
                      {v.rationale ? <p className="m-0 text-xs leading-snug text-dim">{v.rationale}</p> : null}
                    </div>
                    <div className="mt-2 flex items-center gap-1.5">
                      <Button size="sm" variant="primary" disabled={save.isPending} onClick={() => save.mutate(v)}>
                        {save.isPending && save.variables?.id === v.id ? <Loader2 className="animate-spin" /> : <Save />}Save
                      </Button>
                      <Tip label="Copy the full lockup as SVG">
                        <Button size="sm" onClick={async () => { await copyText(v.full); toast.success('SVG copied'); }}><Copy />SVG</Button>
                      </Tip>
                    </div>
                  </article>
                ))}
              </div>
            )}

            {saved ? (
              <div className="rounded-2xl border border-accent/40 bg-accent/10 p-3">
                <div className="mb-1.5 flex items-center gap-2 text-[13px] font-semibold text-accent"><Check className="size-4" />Saved to {saved.dir}</div>
                <div className="flex flex-wrap gap-1">
                  {saved.files.map((f) => <span key={f} className="rounded bg-raised px-1.5 py-0.5 text-[11px] text-dim ring-1 ring-line">{f.split('/').pop()}</span>)}
                </div>
                <div className="mt-2 flex gap-1.5">
                  <Button size="sm" onClick={() => place.mutate(saved.dir)} disabled={place.isPending}><Sparkles />Place in the design</Button>
                </div>
              </div>
            ) : null}

            {logos.data && logos.data.logos.length ? (
              <div className="grid gap-2">
                <h3 className="m-0 text-[13px] font-semibold text-dim">Saved logos</h3>
                <div className="grid gap-2 sm:grid-cols-2">
                  {logos.data.logos.map((l) => (
                    <div key={l.id} className="flex items-center gap-3 rounded-xl border border-line bg-raised p-2">
                      <div className="grid size-10 shrink-0 place-items-center rounded-lg bg-white p-1">
                        {l.mark ? <img src={svgUrl(l.mark)} alt="" className="max-h-full max-w-full" /> : null}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[13px] font-medium">{l.name}</div>
                        <div className="text-[11px] text-faint">brand/{l.id} · {l.files.length} files</div>
                      </div>
                      <Tip label="Ask the agent to place it">
                        <Button size="icon-sm" variant="ghost" aria-label="Ask the agent to place it" onClick={() => place.mutate(`brand/${l.id}`)}><Download /></Button>
                      </Tip>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
          </section>
        </div>
      </div>
    </div>
  );
}
