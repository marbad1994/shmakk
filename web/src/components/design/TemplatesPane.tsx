import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, LayoutTemplate, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { designPagesPath, designPath, isConvId } from '@/lib/designApi';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Tip } from '@/components/ui/tooltip';
import { useTheme } from '../../../../src/design-system/theme-provider';
import {
  templateById,
  type TemplateColors,
  type TemplateDefinition,
  type TemplateMode,
} from '../../../../src/templates/_registry';
import type { DesignTemplateDefinition } from '../../../../src/templates/design';
import { DESIGNS, designFolderFiles } from '../../../../src/templates/design';
import { pageFiles, pagesFor } from '../../../../src/templates/library';
import { StartDesign } from './StartDesign';

/**
 * Templates: the ten looks a design can wear, reachable from the design rail.
 *
 * Choosing one does two things, because a design has two halves that have to
 * agree:
 *
 *   1. It selects the template in the ThemeProvider, which writes that
 *      template's `--ds-*` variables onto the document. Every atom reads those
 *      variables, so the atom palette, the canvas and the saved component
 *      previews restyle the moment the card is clicked.
 *   2. It writes the same palette and shape into this conversation's design
 *      system (PUT /tokens), so the Design system pane shows what the design is
 *      actually wearing and the agent has the values to build against.
 *
 * It deliberately does not call /tokens/update: that asks the agent to rewrite
 * the pages, which is a separate, slower decision the person makes in the
 * Design system pane with "Update design".
 */

/** Token colour name per palette key. Mirrors COLOR_TOKEN_MAP in the registry. */
const COLOR_TOKENS: Record<keyof TemplateColors, string> = {
  surface: 'surface',
  surfaceRaised: 'surface-raised',
  surfaceMuted: 'surface-muted',
  surfaceSunken: 'surface-sunken',
  surfaceInverse: 'surface-inverse',
  text: 'text',
  textMuted: 'text-muted',
  textFaint: 'text-faint',
  textInverse: 'text-inverse',
  border: 'border',
  borderStrong: 'border-strong',
  accent: 'accent',
  accentHover: 'accent-hover',
  accentSoft: 'accent-soft',
  accentInk: 'accent-ink',
};

// The slice of the design token document a template can speak to. The types
// mirror TokenColor/TokenRadius/TokenShadow in DesignSystem.tsx; the pane only
// rewrites those, and passes type and space through untouched.
interface TokenColor { name: string; role: string; light: string; dark: string }
interface TokenRadius { name: string; value: number }
interface TokenShadow { name: string; value: string }
interface Tokens {
  name: string;
  updatedAt: number;
  colors: TokenColor[];
  fonts: { display: string; sans: string; mono: string };
  type: unknown[];
  space: number[];
  radius: TokenRadius[];
  shadows: TokenShadow[];
}

const EMPTY: Tokens = {
  name: '',
  updatedAt: 0,
  colors: [],
  fonts: { display: '', sans: '', mono: '' },
  type: [],
  space: [],
  radius: [],
  shadows: [],
};

/** Fold a template into a token document, leaving type and space alone. */
export function tokensFromTemplate(template: TemplateDefinition, current: Tokens | null): Tokens {
  const base = current ?? EMPTY;
  const palette = template.palette;

  const colors: TokenColor[] = palette
    ? (Object.keys(COLOR_TOKENS) as (keyof TemplateColors)[]).map((key) => ({
        name: COLOR_TOKENS[key],
        role: COLOR_TOKENS[key],
        light: palette.light[key],
        dark: palette.dark[key],
      }))
    : base.colors;

  const entries = Object.entries(template.tokens).filter(([, value]) => typeof value === 'string' && value.trim());

  const radius: TokenRadius[] = entries
    .filter(([name]) => name.startsWith('radius-'))
    .map(([name, value]) => ({ name: name.slice('radius-'.length), value: Number.parseFloat(String(value)) || 0 }));

  const shadows: TokenShadow[] = entries
    .filter(([name]) => name.startsWith('shadow-'))
    .map(([name, value]) => ({ name: name.slice('shadow-'.length), value: String(value) }));

  const stack = template.tokens['font-sans'];

  return {
    ...base,
    name: template.name,
    updatedAt: Date.now(),
    colors: colors.length ? colors : base.colors,
    fonts: stack ? { ...base.fonts, display: stack, sans: stack } : base.fonts,
    radius: radius.length ? radius : base.radius,
    shadows: shadows.length ? shadows : base.shadows,
  };
}

/** The colours a card draws its own preview with, fallen back to the base look. */
function swatches(template: TemplateDefinition | undefined, mode: TemplateMode) {
  const palette = template?.palette?.[mode];
  return {
    paper: palette?.surface ?? 'var(--surface)',
    raised: palette?.surfaceRaised ?? 'var(--raised)',
    ink: palette?.text ?? 'var(--fg)',
    muted: palette?.textMuted ?? 'var(--dim)',
    accent: palette?.accent ?? 'var(--accent)',
    accentInk: palette?.accentInk ?? 'var(--panel)',
  };
}

function Card({ template, active, mode, busy, onApply }: {
  template: TemplateDefinition;
  active: boolean;
  mode: TemplateMode;
  busy: boolean;
  onApply(): void;
}) {
  const c = swatches(template, mode);
  return (
    <button
      type="button"
      onClick={onApply}
      disabled={busy}
      aria-pressed={active}
      className={cn(
        'group relative flex flex-col gap-2 rounded-xl border p-2.5 text-left transition-colors',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60',
        active ? 'border-accent bg-accent/10' : 'border-line bg-panel hover:border-accent/50 hover:bg-hover',
        busy && 'opacity-60',
      )}
    >
      {/* The card is drawn with the template's own colours, so the tiles cannot
          advertise a palette the template would not actually apply. */}
      <div
        className="relative h-24 w-full overflow-hidden rounded-lg border"
        style={{ background: c.paper, borderColor: c.muted + '33' }}
      >
        <div className="absolute inset-x-2 top-2 rounded-md" style={{ background: c.raised, height: 10 }} />
        <div className="absolute inset-x-2 top-5" style={{ background: c.ink, height: 6, width: '55%', borderRadius: 3 }} />
        <div className="absolute inset-x-2 top-9" style={{ background: c.muted, height: 4, width: '72%', borderRadius: 2 }} />
        <div className="absolute inset-x-2 top-11" style={{ background: c.muted, height: 4, width: '64%', borderRadius: 2 }} />
        <div
          className="absolute bottom-2 left-2 grid h-6 place-items-center rounded-md px-2 text-[10px] font-semibold"
          style={{ background: c.accent, color: c.accentInk }}
        >
          Action
        </div>
        <div className="absolute bottom-2 right-2 grid h-6 place-items-center rounded-md border px-2 text-[10px]" style={{ borderColor: c.muted + '55', color: c.ink }}>
          Secondary
        </div>
      </div>

      <div className="flex items-start gap-1.5">
        <div className="min-w-0 flex-1">
          <p className="truncate text-[12.5px] font-semibold text-fg">{template.name}</p>
          <p className="truncate text-[11px] text-dim">{template.tagline}</p>
        </div>
        {active ? (
          <Tip label="This is the template the design is wearing">
            <span className="grid size-5 shrink-0 place-items-center rounded-full bg-accent text-panel">
              <Check className="size-3" />
            </span>
          </Tip>
        ) : null}
      </div>

      <p className="line-clamp-2 text-[11px] leading-snug text-faint">{template.description}</p>

      <div className="mt-auto flex items-center gap-1">
        {[c.paper, c.raised, c.ink, c.muted, c.accent].map((colour, i) => (
          <span key={i} className="size-3 rounded-full border border-line" style={{ background: colour }} />
        ))}
        <span className="ml-auto text-[10.5px] uppercase tracking-wider text-faint">{template.category}</span>
      </div>

      {/* What the card would actually put in the folder, so "apply" holds no
          surprise about the pages it replaces. */}
      <p className="text-[10.5px] text-faint">
        {pagesFor(template.id)
          .map((page) => page.kind)
          .join(' · ')}
      </p>
    </button>
  );
}

/**
 * A whole site, drawn as its own wireframe.
 *
 * The sketch is honest in one specific way: it is painted with the palette of the
 * colour template the design ships with, so the card cannot show a look that
 * applying it would not produce. The counts underneath are what lands in the
 * folder.
 */
function DesignCard({ design, active, mode, busy, onApply }: {
  design: DesignTemplateDefinition;
  active: boolean;
  mode: TemplateMode;
  busy: boolean;
  onApply(): void;
}) {
  const theme = templateById(design.theme);
  const c = swatches(theme, mode);
  const pages = design.layouts.length;

  return (
    <button
      type="button"
      onClick={onApply}
      disabled={busy}
      aria-pressed={active}
      className={cn(
        'group relative flex flex-col gap-2 rounded-xl border p-2.5 text-left transition-colors',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60',
        active ? 'border-accent bg-accent/10' : 'border-line bg-panel hover:border-accent/50 hover:bg-hover',
        busy && 'opacity-60',
      )}
    >
      {/* A site, not a swatch: header, hero, a row of three cards, footer. */}
      <div
        className="relative h-32 w-full overflow-hidden rounded-lg border"
        style={{ background: c.paper, borderColor: c.muted + '33' }}
      >
        <div className="absolute inset-x-2 top-2 flex items-center gap-1.5">
          <div style={{ background: c.ink, height: 5, width: 22, borderRadius: 2 }} />
          <div className="ml-auto flex gap-1">
            {[0, 1, 2].map((i) => (
              <div key={i} style={{ background: c.muted, height: 3, width: 12, borderRadius: 2, opacity: 0.7 }} />
            ))}
          </div>
        </div>
        <div className="absolute inset-x-2 top-8" style={{ background: c.ink, height: 8, width: '62%', borderRadius: 3 }} />
        <div className="absolute inset-x-2 top-12" style={{ background: c.muted, height: 4, width: '78%', borderRadius: 2 }} />
        <div className="absolute left-2 top-16 grid h-5 place-items-center rounded px-2 text-[9px] font-semibold" style={{ background: c.accent, color: c.accentInk }}>
          Action
        </div>
        <div className="absolute inset-x-2 bottom-8 flex gap-1.5">
          {[0, 1, 2].map((i) => (
            <div key={i} className="flex-1 rounded" style={{ background: c.raised, height: 18, border: `1px solid ${c.muted}33` }} />
          ))}
        </div>
        <div className="absolute inset-x-2 bottom-2" style={{ background: c.muted, height: 3, borderRadius: 2, opacity: 0.5 }} />
      </div>

      <div className="flex items-start gap-1.5">
        <div className="min-w-0 flex-1">
          <p className="truncate text-[12.5px] font-semibold text-fg">{design.name}</p>
          <p className="truncate text-[11px] text-dim">{design.tagline}</p>
        </div>
        {active ? (
          <Tip label="This is the design template this site is built from">
            <span className="grid size-5 shrink-0 place-items-center rounded-full bg-accent text-panel">
              <Check className="size-3" />
            </span>
          </Tip>
        ) : null}
      </div>

      <p className="line-clamp-2 text-[11px] leading-snug text-faint">{design.description}</p>

      <div className="mt-auto flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10.5px] text-faint">
        <span>{design.atoms.length} atoms</span>
        <span aria-hidden>·</span>
        <span>{design.components.length} components</span>
        <span aria-hidden>·</span>
        <span>{pages} pages</span>
        <span className="ml-auto uppercase tracking-wider">{design.category}</span>
      </div>
    </button>
  );
}

export function TemplatesPane({ convId }: { convId: string | null }) {
  const qc = useQueryClient();
  const { templates, templateId, setTemplate, reset, mode } = useTheme();

  const { data, isLoading } = useQuery({
    queryKey: ['design-tokens', convId],
    queryFn: () => api.get<{ tokens: Tokens; css?: string }>(designPath(convId, '/tokens?infer=1')),
    enabled: isConvId(convId),
    staleTime: 30_000,
  });

  // Used only to know whether applying a template would replace real pages, so
  // the pane can ask first. A failure here just means no prompt.
  const { data: existing } = useQuery({
    queryKey: ['design-pages', convId],
    queryFn: () => api.get<{ pages: { file: string }[] }>(designPagesPath(convId)),
    enabled: isConvId(convId),
    staleTime: 30_000,
    retry: false,
  });

  const apply = useMutation({
    mutationFn: async (template: TemplateDefinition) => {
      // Both halves, in this order: the design system first, so the pages that
      // arrive second already have the variables they read.
      const tokens = tokensFromTemplate(template, data?.tokens ?? null);
      await api.put(designPath(convId, '/tokens'), { tokens });
      const pages = pageFiles(template.id);
      await api.post(designPagesPath(convId), { pages });
      return { template, pages: pages.map((p) => p.path) };
    },
    onMutate: (template) => {
      // Select first: the atoms restyle even if the save fails, and the error
      // then says the design system is what did not move.
      setTemplate(template.id);
    },
    onSuccess: ({ template, pages }) => {
      toast.success(`${template.name} applied: design system and ${pages.length} page${pages.length === 1 ? '' : 's'}`);
      for (const key of ['design-tokens', 'design', 'design-file', 'design-files', 'design-pages']) {
        void qc.invalidateQueries({ queryKey: [key, convId] });
      }
    },
    onError: (e: Error) => toast.error(`The template is on screen, but the design did not save: ${e.message}`),
  });

  const onPick = (template: TemplateDefinition) => {
    const count = existing?.pages.length ?? 0;
    if (count && !window.confirm(`${template.name} replaces the ${count} page${count === 1 ? '' : 's'} in this design. The current version stays in the version list, so you can restore it. Continue?`)) {
      return;
    }
    apply.mutate(template);
  };

  /**
   * Applying a whole site. It writes both halves in one go, in the order the
   * documents need them: the colour tokens first, because every page reads
   * them, then the pages and components the design ships.
   *
   * The design's own structural variables ride along inside each document
   * (`--dt-*`), so nothing has to be reconciled in the token editor.
   */
  const applyDesign = useMutation({
    mutationFn: async (design: DesignTemplateDefinition) => {
      const theme = templateById(design.theme);
      if (theme) {
        const tokens = tokensFromTemplate(theme, data?.tokens ?? null);
        await api.put(designPath(convId, '/tokens'), { tokens });
      } else {
        toast.warning(`${design.name} names a look that is not registered: ${design.theme}`);
      }
      const files = designFolderFiles(design);
      await api.post(designPagesPath(convId), { pages: files });
      return { design, files };
    },
    onMutate: (design) => {
      if (templateById(design.theme)) setTemplate(design.theme);
    },
    onSuccess: ({ design, files }) => {
      const pages = files.filter((f) => !f.path.startsWith('components/')).length;
      toast.success(`${design.name} applied: ${pages} page${pages === 1 ? '' : 's'} and ${files.length - pages} components`);
      for (const key of ['design-tokens', 'design', 'design-file', 'design-files', 'design-pages']) {
        void qc.invalidateQueries({ queryKey: [key, convId] });
      }
    },
    onError: (e: Error) => toast.error(`The design is on screen, but the folder did not receive it: ${e.message}`),
  });

  const onPickDesign = (design: DesignTemplateDefinition) => {
    const count = existing?.pages.length ?? 0;
    if (count && !window.confirm(`${design.name} replaces the ${count} page${count === 1 ? '' : 's'} in this design with its own. The current version stays in the version list, so you can restore it. Continue?`)) {
      return;
    }
    applyDesign.mutate(design);
  };

  const busy = apply.isPending || applyDesign.isPending;
  const ordered = templates;

  if (!isConvId(convId)) return <StartDesign what="Templates" />;

  return (
    <div className="flex h-full min-h-0 flex-col bg-sunken">
      <div className="flex shrink-0 items-center gap-2 border-b border-line px-4 py-2.5">
        <LayoutTemplate className="size-4 text-dim" />
        <h1 className="m-0 min-w-0 flex-1 truncate text-[13px] font-semibold text-fg">Templates</h1>
        {isLoading ? <Loader2 className="size-3.5 animate-spin text-dim" /> : null}
        {busy ? <span className="text-[11.5px] text-dim">Applying</span> : null}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-10 pt-4">
        <section className="mb-7">
          <div className="mb-2 flex items-baseline gap-2">
            <h2 className="m-0 text-[12px] font-semibold text-fg">Design templates</h2>
            <span className="text-[11px] text-faint">whole sites: atoms, components and pages together</span>
          </div>
          <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))' }}>
            {DESIGNS.map((design) => (
              <DesignCard
                key={design.id}
                design={design}
                active={templateById(design.theme)?.id === templateId}
                mode={mode}
                busy={busy}
                onApply={() => onPickDesign(design)}
              />
            ))}
          </div>
        </section>

        <section>
          <div className="mb-2 flex items-baseline gap-2">
            <h2 className="m-0 text-[12px] font-semibold text-fg">Colour templates</h2>
            <span className="text-[11px] text-faint">restyle what is already there, no new pages</span>
          </div>
          <p className="mb-3 max-w-[70ch] text-[12px] leading-relaxed text-dim">
            A colour template sets the colours, typeface, corner shape and elevation, and the pages are rebuilt
            against those variables. The palette is the only thing that changes, so it is safe to switch on a site
            you have already shaped.
          </p>

        <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))' }}>
          {ordered.map((template) => (
            <Card
              key={template.id}
              template={template}
              active={template.id === templateId}
              mode={mode}
              busy={busy}
              onApply={() => onPick(template)}
            />
          ))}
        </div>
        </section>

        <div className="mt-6 flex items-center gap-2">
          <Tip label="Back to the base look in src/design-system/tokens.css">
            <Button variant="ghost" size="sm" onClick={() => reset()} disabled={busy}>
              Reset to the base look
            </Button>
          </Tip>
        </div>
      </div>
    </div>
  );
}
