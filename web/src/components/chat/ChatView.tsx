import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowDown, PanelLeftClose, PanelLeftOpen, PictureInPicture2 } from 'lucide-react';
import type { Item } from '@/lib/types';
import { useApp } from '@/store/app';
import { cn } from '@/lib/utils';
import { useVoice } from '@/hooks/useVoice';
import { Spinner } from '@/components/ui/misc';
import { Button } from '@/components/ui/button';
import { TranscriptItem } from './Items';
import { Composer } from './Composer';
import { Welcome } from './Welcome';
import { RepoBar } from './RepoBar';
import { DesignPreview } from './DesignPreview';
import { CompareView } from './CompareView';
import { VersionHistory } from './VersionHistory';
import { FloatingChatPanel } from './FloatingChatPanel';
import { LogoMaker } from '@/components/design/LogoMaker';
import { DesignSystem } from '@/components/design/DesignSystem';
import { useIsMobile } from '@/hooks/useMobile';
import { Segmented } from '@/components/ui/misc';
import { Tip } from '@/components/ui/tooltip';
import { SPLIT_DEFAULT, SPLIT_MAX, SPLIT_MIN, useDesign } from '@/store/design';

const EMPTY: Item[] = [];

export function ChatView() {
  const activeId = useApp((s) => s.activeId);
  const conv = useApp((s) => s.convs.find((c) => c.id === s.activeId));
  const items = useApp((s) => (s.activeId ? s.items[s.activeId] : undefined)) ?? EMPTY;
  const activity = useApp((s) => (s.activeId ? s.runs[s.activeId] : undefined)) ?? null;
  const loading = useApp((s) => s.loading);
  const settings = useApp((s) => s.settings);
  const send = useApp((s) => s.send);
  const running = activity !== null;
  const mode = useApp((s) => conv?.mode ?? s.mode);
  const mobile = useIsMobile();
  const [mobileTab, setMobileTab] = useState<'chat' | 'workspace'>('chat');
  const splitBox = useRef<HTMLDivElement>(null);
  const split = useDesign((s) => s.split);
  const setSplit = useDesign((s) => s.setSplit);
  const chatHidden = useDesign((s) => s.chatHidden);
  const setChatHidden = useDesign((s) => s.setChatHidden);
  const chatDetached = useDesign((s) => s.chatDetached);
  const setChatDetached = useDesign((s) => s.setChatDetached);
  const pane = useDesign((s) => s.pane);
  const tick = useApp((s) => (s.activeId ? s.designTick[s.activeId] || 0 : 0));
  // On a phone, jump to the preview the first time a design gets files.
  useEffect(() => { if (mode === 'design' && mobile && tick === 1) setMobileTab('workspace'); }, [tick]); // eslint-disable-line react-hooks/exhaustive-deps

  const voice = useVoice();
  const scroller = useRef<HTMLDivElement>(null);
  const pinned = useRef(true);
  const [showJump, setShowJump] = useState(false);

  // Stick to the bottom while new content streams in — unless the reader
  // has scrolled up to look at something.
  const onScroll = () => {
    const el = scroller.current;
    if (!el) return;
    const near = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    pinned.current = near;
    setShowJump(!near);
  };
  const toBottom = useCallback((smooth = false) => {
    const el = scroller.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: smooth ? 'smooth' : 'auto' });
  }, []);
  useLayoutEffect(() => { if (pinned.current) toBottom(); }, [items, toBottom]);
  useEffect(() => { pinned.current = true; setShowJump(false); toBottom(); }, [activeId, toBottom]);

  // Voice input → send. In hands-free mode the mic re-arms after each reply.
  const onMic = useCallback(async () => {
    const text = await voice.listen();
    if (text) void send(text, 'ask');
  }, [voice, send]);

  // Read the final reply aloud when a run finishes (--tts), then listen again (--sts).
  const wasRunning = useRef(false);
  useEffect(() => {
    if (wasRunning.current && !running) {
      const last = [...items].reverse().find((i) => i.type === 'assistant' && !i.interim);
      const speakIt = settings.ttsAuto && last && last.type === 'assistant' && last.text;
      void (async () => {
        if (speakIt) await voice.speak(last.text);
        if (settings.voiceHandsFree && useApp.getState().view === 'chat') void onMic();
      })();
    }
    wasRunning.current = running;
  }, [running]); // eslint-disable-line react-hooks/exhaustive-deps

  const design = mode === 'design';

  // Drag the divider to resize the chat column, which resizes the preview. The
  // width is persisted on release only, so a drag does not hammer localStorage.
  const onDividerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const box = splitBox.current;
    if (!box || e.button !== 0) return;
    e.preventDefault();
    const handle = e.currentTarget;
    const left = box.getBoundingClientRect().left;
    handle.setPointerCapture(e.pointerId);
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
    const move = (ev: PointerEvent) => setSplit(ev.clientX - left, { total: box.clientWidth });
    const done = () => {
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', done);
      handle.removeEventListener('pointercancel', done);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      setSplit(useDesign.getState().split, { persist: true, total: box.clientWidth });
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', done);
    handle.addEventListener('pointercancel', done);
  };
  const nudgeSplit = (dx: number) => setSplit(useDesign.getState().split + dx, { persist: true, total: splitBox.current?.clientWidth });

  const chatBody = (
    <>
      {conv?.repo ? <RepoBar conv={conv} running={running} /> : null}
      <div ref={scroller} onScroll={onScroll} className="scroll-touch min-h-0 flex-1 overflow-y-auto [overflow-anchor:none]">
        {loading ? (
          <div className="grid h-full place-items-center"><Spinner className="size-5" /></div>
        ) : items.length === 0 ? (
          <Welcome />
        ) : (
          <div className="mx-auto flex max-w-[780px] flex-col gap-3.5 px-5.5 pb-7 pt-4.5 max-md:px-3.5" role="log" aria-label="Conversation">
            {items.map((item) => <TranscriptItem key={item.id} item={item} onSpeak={voice.speak} />)}
          </div>
        )}
      </div>
      {showJump ? (
        <button
          type="button"
          aria-label="Jump to latest"
          onClick={() => toBottom(true)}
          className="absolute bottom-40 left-1/2 max-md:bottom-36 touch:size-10 z-10 grid size-[34px] -translate-x-1/2 place-items-center rounded-full border border-line-strong bg-raised text-dim shadow-pop hover:text-fg"
        >
          <ArrowDown className="size-4" />
        </button>
      ) : null}
      <Composer mode={mode} running={running} activity={activity} mic={voice.mic} speaking={voice.speaking} onMic={onMic} onStopSpeaking={voice.stopSpeaking} />
    </>
  );

  const chat = (
    <div className={cn('relative flex min-h-0 flex-col', design ? 'min-w-0 shrink-0 max-md:w-full max-md:flex-1' : 'flex-1', design && (chatHidden || (mobile && mobileTab !== 'chat')) && 'hidden')}
      style={design && !mobile ? { width: split } : undefined}>
      {design && !mobile && !chatDetached ? (
        <div className="flex shrink-0 items-center justify-end gap-0.5 border-b border-line px-1.5 py-1">
          <Tip label="Float the chat">
            <Button variant="ghost" size="icon-sm" aria-label="Float the chat" onClick={() => setChatDetached(true)}><PictureInPicture2 /></Button>
          </Tip>
          <Tip label="Hide the chat">
            <Button variant="ghost" size="icon-sm" aria-label="Hide the chat" onClick={() => setChatHidden(true)}><PanelLeftClose /></Button>
          </Tip>
        </div>
      ) : null}
      {chatBody}
    </div>
  );
  if (!design) return chat;

  // Design mode: chat on the left, the studio on the right (tabs on a phone).
  // Hiding the chat gives the preview the whole window; the divider is the
  // only affordance that needs to stay, and it goes with the chat.
  const workspace = (
    <div className={cn('relative min-h-0 min-w-0 flex-1', mobile && mobileTab !== 'workspace' && 'hidden')}>
      {pane === 'logo' ? <LogoMaker convId={activeId} /> : pane === 'system' ? <DesignSystem convId={activeId} /> : pane === 'history' ? <VersionHistory convId={activeId} running={running} /> : pane === 'compare' ? <CompareView convId={activeId} running={running} /> : <DesignPreview convId={activeId} running={running} />}
      {chatHidden && !mobile ? (
        <Tip label="Show the chat">
          <button
            type="button"
            aria-label="Show the chat"
            onClick={() => setChatHidden(false)}
            className="absolute left-2 top-2 z-20 grid size-8 place-items-center rounded-lg border border-line bg-raised text-dim shadow-pop hover:text-fg [&_svg]:size-4"
          >
            <PanelLeftOpen />
          </button>
        </Tip>
      ) : null}
    </div>
  );

  return (
    <div ref={splitBox} className="relative flex min-h-0 min-w-0 flex-1 max-md:flex-col">
      {mobile ? (
        <div className="flex shrink-0 justify-center border-b border-line bg-panel/60 py-1.5">
          <Segmented
            label="Pane"
            value={mobileTab}
            onChange={setMobileTab}
            options={[{ value: 'chat', label: 'chat' }, { value: 'workspace', label: pane === 'preview' ? 'preview' : pane === 'logo' ? 'logo' : pane === 'compare' ? 'compare' : pane === 'history' ? 'history' : 'system' }]}
          />
        </div>
      ) : null}
      {chatDetached ? null : chat}
      {chatDetached ? null : (
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize the chat column"
          aria-valuenow={split}
          aria-valuemin={SPLIT_MIN}
          aria-valuemax={SPLIT_MAX}
          tabIndex={chatHidden ? -1 : 0}
          onPointerDown={onDividerDown}
          onDoubleClick={() => setSplit(SPLIT_DEFAULT, { persist: true })}
          onKeyDown={(e) => {
            if (e.key === 'ArrowLeft') { e.preventDefault(); nudgeSplit(e.shiftKey ? -48 : -16); }
            else if (e.key === 'ArrowRight') { e.preventDefault(); nudgeSplit(e.shiftKey ? 48 : 16); }
            else if (e.key === 'Home') { e.preventDefault(); setSplit(SPLIT_DEFAULT, { persist: true }); }
          }}
          className={cn('group relative z-10 -ml-1 w-2 shrink-0 cursor-col-resize touch-none focus-visible:outline-none max-md:hidden', chatHidden && 'hidden')}
        >
          <span className="absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-line transition-colors group-hover:bg-accent group-focus-visible:bg-accent" />
        </div>
      )}
      {workspace}
      {chatDetached && !chatHidden && !mobile ? (
        <FloatingChatPanel title={conv?.title || 'Chat'} onDock={() => setChatDetached(false)} onHide={() => setChatHidden(true)}>
          {chatBody}
        </FloatingChatPanel>
      ) : null}
    </div>
  );
}
