import { Blocks, Frame, GitCompareArrows, Globe, History, LayoutTemplate, Package, Palette, PanelLeftOpen, Shapes } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useApp } from '@/store/app';
import { useDesign, type DesignPane } from '@/store/design';
import { Button } from '@/components/ui/button';
import { Tip } from '@/components/ui/tooltip';

/**
 * The narrow rail that replaces the sidebar in design mode.
 *
 * It deliberately carries design tools only: when someone is laying out a
 * screen they want the studio, the artefacts, the logo maker and the design
 * system within reach, not the chat history. Widening it brings the normal
 * sidebar back.
 */
export function DesignRail() {
  const view = useApp((s) => s.view);
  const setView = useApp((s) => s.setView);
  const toggleSidebar = useApp((s) => s.toggleSidebar);
  const pane = useDesign((s) => s.pane);
  const setPane = useDesign((s) => s.setPane);

  const open = (target: DesignPane) => {
    if (view !== 'chat') setView('chat');
    setPane(target);
  };
  const artefacts = view === 'artefacts';

  const item = 'grid size-10 place-items-center rounded-xl text-dim transition-colors hover:bg-hover hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 [&_svg]:size-[18px]';
  const on = 'bg-accent/12 text-accent hover:bg-accent/12 hover:text-accent';

  return (
    <aside
      aria-label="Design tools"
      className="flex h-full w-14 flex-col items-center gap-1 border-r border-line bg-panel pb-[var(--sab)] pt-[calc(12px+var(--sat))]"
    >
      <Tip label="Studio">
        <button type="button" aria-label="Studio" aria-pressed={view === 'chat' && pane === 'preview'} onClick={() => open('preview')} className={cn(item, view === 'chat' && pane === 'preview' && on)}>
          <Frame />
        </button>
      </Tip>
      <Tip label="Compare">
        <button type="button" aria-label="Compare" aria-pressed={view === 'chat' && pane === 'compare'} onClick={() => open('compare')} className={cn(item, view === 'chat' && pane === 'compare' && on)}>
          <GitCompareArrows />
        </button>
      </Tip>
      <Tip label="Version control">
        <button type="button" aria-label="Version control" aria-pressed={view === 'chat' && pane === 'history'} onClick={() => open('history')} className={cn(item, view === 'chat' && pane === 'history' && on)}>
          <History />
        </button>
      </Tip>
      <Tip label="Captured pages">
        <button type="button" aria-label="Captured pages" aria-pressed={view === 'chat' && pane === 'captures'} onClick={() => open('captures')} className={cn(item, view === 'chat' && pane === 'captures' && on)}>
          <Globe />
        </button>
      </Tip>
      <Tip label="Logo maker">
        <button type="button" aria-label="Logo maker" aria-pressed={view === 'chat' && pane === 'logo'} onClick={() => open('logo')} className={cn(item, view === 'chat' && pane === 'logo' && on)}>
          <Shapes />
        </button>
      </Tip>
      <Tip label="Components">
        <button type="button" aria-label="Components" aria-pressed={view === 'chat' && pane === 'components'} onClick={() => open('components')} className={cn(item, view === 'chat' && pane === 'components' && on)}>
          <Blocks />
        </button>
      </Tip>
      <Tip label="Design system">
        <button type="button" aria-label="Design system" aria-pressed={view === 'chat' && pane === 'system'} onClick={() => open('system')} className={cn(item, view === 'chat' && pane === 'system' && on)}>
          <Palette />
        </button>
      </Tip>
      <Tip label="Templates">
        <button type="button" aria-label="Templates" aria-pressed={view === 'chat' && pane === 'templates'} onClick={() => open('templates')} className={cn(item, view === 'chat' && pane === 'templates' && on)}>
          <LayoutTemplate />
        </button>
      </Tip>
      <Tip label="Artefacts">
        <button type="button" aria-label="Artefacts" aria-current={artefacts ? 'page' : undefined} onClick={() => setView('artefacts')} className={cn(item, artefacts && on)}>
          <Package />
        </button>
      </Tip>

      <div className="mt-auto pb-2">
        <Tip label="Show the full sidebar">
          <Button variant="ghost" size="icon" aria-label="Show the full sidebar" onClick={() => toggleSidebar(true)}>
            <PanelLeftOpen />
          </Button>
        </Tip>
      </div>
    </aside>
  );
}
