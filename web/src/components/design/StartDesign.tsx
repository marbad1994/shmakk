import { useState } from 'react';
import { Loader2, Shapes } from 'lucide-react';
import { toast } from 'sonner';
import { useApp } from '@/store/app';
import { Button } from '@/components/ui/button';

/**
 * The studio panes keep their files in a session: the logo document, the token
 * sheet and the saved brand kit all live in that session's design folder. A
 * fresh draft has no session yet, so the pane used to be a dead end. This
 * starts one in place and the pane renders as soon as the id lands.
 */
export function StartDesign({ what }: { what: string }) {
  const ensureSession = useApp((s) => s.ensureSession);
  const [pending, setPending] = useState(false);

  const start = async () => {
    setPending(true);
    try {
      await ensureSession('design');
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setPending(false);
    }
  };

  return (
    <div className="grid h-full place-items-center bg-sunken p-8">
      <div className="grid w-full max-w-sm justify-items-center gap-3 text-center">
        <span className="grid size-11 place-items-center rounded-2xl border border-line bg-panel text-accent">
          <Shapes className="size-5" />
        </span>
        <p className="m-0 text-[13.5px] leading-relaxed text-dim">
          {what} needs a design to keep its files. Start one and draw right away, a blank canvas is fine.
        </p>
        <Button variant="primary" size="sm" disabled={pending} onClick={() => void start()}>
          {pending ? <Loader2 className="animate-spin" /> : null}
          Start a design
        </Button>
        <p className="m-0 text-[12px] text-faint">You can also just describe what you want in the chat.</p>
      </div>
    </div>
  );
}
