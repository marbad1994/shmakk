import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronDown, FileDown, Frame, Palette, Save } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { designPath, designPathRoot, isConvId } from '@/lib/designApi';
import { useApp } from '@/store/app';
import { useDesign } from '@/store/design';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Tip } from '@/components/ui/tooltip';

interface DesignFiles { dir: string; files: { path: string; size: number; previewable: boolean }[] }

/**
 * The vault is browsed by title, so a saved screen is named after what it is
 * (the conversation brief, plus the screen when there is more than one) rather
 * than `index.html`.
 */
function artefactTitle(convTitle: string | undefined, file: string, screens: number, version: number | null) {
  const screen = file.replace(/^.*\//, '').replace(/\.(html?|svg)$/i, '');
  const brief = (convTitle || '').replace(/\s+/g, ' ').trim().slice(0, 72).replace(/\s+\S*$/, '');
  const label = screens > 1 && screen && screen !== 'index' ? screen.replace(/[-_]+/g, ' ') : '';
  const base = [brief, label].filter(Boolean).join(' · ') || screen || 'Design';
  return version === null ? base : `${base} · v${version}`;
}

/**
 * Export and save, in the app header of every design pane.
 *
 * The same actions used to live in two places (the token sheet had its own
 * export menu, the preview its own save button), which meant the menu changed
 * shape as you moved around the studio. One fixed menu instead: the page on
 * screen goes into the Artefacts vault, and the token set goes out as a Figma
 * or Canva bundle. Both are design-wide, so every pane can offer them.
 */
export function DesignMenu({ convId }: { convId: string | null }) {
  const qc = useQueryClient();
  const activeFile = useDesign((s) => s.activeFile);
  const version = useDesign((s) => s.previewVersion);
  const convTitle = useApp((s) => s.convs.find((c) => c.id === convId)?.title);

  const { data } = useQuery({
    queryKey: ['design-files', convId],
    queryFn: () => api.get<DesignFiles>(designPathRoot(convId)),
    enabled: isConvId(convId),
    staleTime: 5_000,
  });

  const pages = (data?.files || []).filter((f) => f.previewable);
  const file = (activeFile && pages.some((p) => p.path === activeFile) ? activeFile : pages[0]?.path) || null;
  const prefix = version === null ? '' : `.versions/${version}/`;

  const save = useMutation({
    mutationFn: () => api.post('/api/artefacts', {
      path: `${prefix}${file}`,
      convId,
      name: artefactTitle(convTitle, file || '', pages.length, version),
      mode: 'design',
      note: `${file || 'page'}${version === null ? ' · saved from the canvas' : ` · version ${version}`}`,
    }),
    onSuccess: () => {
      toast.success('Saved to Artefacts');
      void qc.invalidateQueries({ queryKey: ['artefacts'] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const exportTokens = useMutation({
    mutationFn: (target: 'figma' | 'canva') => api.post<{ url: string; name: string }>(designPath(convId, '/export'), { target }),
    onSuccess: (r) => void api.download(r.url, r.name).catch((e: Error) => toast.error(e.message)),
    onError: (e: Error) => toast.error(e.message),
  });

  if (!isConvId(convId)) return null;

  return (
    <DropdownMenu>
      <Tip label="Export the tokens, or save this page as an artefact">
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="sm" className="shrink-0 gap-1 px-2" aria-label="Export and save">
            <FileDown />
            <span className="max-lg:hidden">Export</span>
            <ChevronDown className="size-3.5 shrink-0 text-faint" />
          </Button>
        </DropdownMenuTrigger>
      </Tip>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuLabel>This design</DropdownMenuLabel>
        <DropdownMenuItem disabled={!file || save.isPending} onSelect={() => save.mutate()}>
          <Save />
          <span className="min-w-0 flex-1 truncate">Save page as artefact</span>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuLabel>Token set</DropdownMenuLabel>
        <DropdownMenuItem disabled={exportTokens.isPending} onSelect={() => exportTokens.mutate('figma')}>
          <Frame />
          Figma (Tokens Studio)
        </DropdownMenuItem>
        <DropdownMenuItem disabled={exportTokens.isPending} onSelect={() => exportTokens.mutate('canva')}>
          <Palette />
          Canva (brand kit)
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
