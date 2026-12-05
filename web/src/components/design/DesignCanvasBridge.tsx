import { useCallback, useEffect, useRef } from 'react';
import type { RefObject } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { designPath } from '@/lib/designApi';
import { useCanvasHistory } from '@/components/canvas/useCanvasHistory';

/**
 * Wires the design preview to an undo stack, without rendering anything.
 *
 * The canvas is an iframe on an opaque origin: the app cannot read its DOM, so
 * everything crosses as messages. The inspector inside the frame posts the
 * saved markup after each committed change (move, resize, nudge, property edit,
 * insert, delete) and this component turns that into history steps. Undo and
 * redo write the snapshot back to the file and reload the frame, which is the
 * only way to put a whole document back through a sandbox.
 *
 * Two directions are covered on purpose. The keys are bound here, for the case
 * where focus is in the app, and the frame also posts `undo` / `redo` when the
 * keys are pressed inside it, which is where focus sits right after clicking a
 * component.
 */

export interface DesignCanvasBridgeProps {
  convId: string | null;
  /** The file being edited. Changing it starts a clean history. */
  path: string | null;
  /** True while the canvas editor is open. */
  enabled: boolean;
  frameRef: RefObject<HTMLIFrameElement | null>;
  /** Send a message to the inspector inside the frame. */
  postFrame: (message: Record<string, unknown>) => void;
  /** Reload the frame from the file on disk. Called after a snapshot is saved. */
  onReload: () => void;
}

interface InspectorMessage {
  source?: string;
  type?: string;
  html?: string;
  ok?: boolean;
}

/** Message types that carry the whole document after a committed change. */
const MUTATIONS = new Set(['moved', 'updated', 'inserted', 'removed']);

export function DesignCanvasBridge({
  convId,
  path,
  enabled,
  frameRef,
  postFrame,
  onReload,
}: DesignCanvasBridgeProps): null {
  const qc = useQueryClient();
  const historyKey = `design-canvas:${convId ?? ''}:${path ?? ''}`;

  // What is saved, if anything goes wrong the file keeps what it had.
  const save = useCallback(
    async (snapshot: string) => {
      if (!convId || !path) return;
      await api.put(designPath(convId, '/file'), { path, content: snapshot });
      void qc.invalidateQueries({ queryKey: ['design-file', convId] });
    },
    [convId, path, qc],
  );

  // Undo can be pressed faster than a file is written. Snapshots are saved one
  // after another and the frame reloads once, at the end of the burst.
  const reloadRef = useRef(onReload);
  reloadRef.current = onReload;
  const queue = useRef<Promise<void>>(Promise.resolve());

  const onApply = useCallback(
    (snapshot: string) => {
      queue.current = queue.current
        .then(() => save(snapshot))
        .catch(() => {
          // A failed write leaves the file alone; the next step still applies.
        })
        .then(() => {
          reloadRef.current();
        });
    },
    [save],
  );

  const history = useCanvasHistory({ key: historyKey, enabled, onApply });

  // The stack starts from whatever the frame is showing. Only the first
  // snapshot after opening a canvas seeds it: the frame posts another one every
  // time it reloads, and that one is already the present.
  const seeded = useRef<string | null>(null);
  useEffect(() => {
    seeded.current = null;
  }, [historyKey]);

  const historyRef = useRef(history);
  historyRef.current = history;
  const postRef = useRef(postFrame);
  postRef.current = postFrame;

  useEffect(() => {
    if (!enabled) return undefined;

    const onMessage = (event: MessageEvent) => {
      const frame = frameRef.current;
      if (!frame || event.source !== frame.contentWindow) return;
      const data = event.data as InspectorMessage | null;
      if (!data || data.source !== 'shmakk-inspector') return;

      if (data.type === 'html') {
        // The starting point. Without it the first edit of a session would be
        // the bottom of the stack, and undo would have nowhere to go.
        if (seeded.current === historyKey) return;
        seeded.current = historyKey;
        if (typeof data.html === 'string') historyRef.current.reset(data.html);
        return;
      }

      if (data.type === 'ready' || data.type === 'mode') {
        postRef.current({ type: 'snapshot' });
        return;
      }

      // Keys pressed while the frame had focus arrive here, because the app
      // cannot listen to a sandboxed document.
      if (data.type === 'undo') {
        historyRef.current.undo();
        return;
      }
      if (data.type === 'redo') {
        historyRef.current.redo();
        return;
      }

      if (data.type && MUTATIONS.has(data.type)) {
        if (data.ok === false || typeof data.html !== 'string') return;
        // A frame that reloaded before it was seeded still hands over a usable
        // present; reset rather than push so undo does not point at nothing.
        if (seeded.current !== historyKey) {
          seeded.current = historyKey;
          historyRef.current.reset(data.html);
          return;
        }
        historyRef.current.push(data.html, data.type);
      }
    };

    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [enabled, frameRef, historyKey]);

  // The frame may already be loaded when the editor opens, in which case the
  // `ready` message has come and gone.
  useEffect(() => {
    if (!enabled) return;
    postRef.current({ type: 'snapshot' });
  }, [enabled, historyKey]);

  return null;
}
