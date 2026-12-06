import { useEffect, useMemo, useRef, useState } from 'react';
import { previewDoc } from '@/lib/components';
import { componentPreviewBaseCss, previewThemeCss } from '@/components/design/ComponentCard';
import { cn } from '@/lib/utils';
import type { ResolvedComponentTheme } from '../../../../src/lib/component-theme/theme-resolver';

/**
 * A saved component, rendered small.
 *
 * The thumbnail is the real markup in a script-free iframe, painted with the
 * design's own `--component-*` values, so the row shows what the component
 * would look like in this design rather than a generic swatch.
 *
 * Two things keep a list of them cheap:
 *   - the document is built once per markup and theme, not per render; and
 *   - the iframe is not created until the row scrolls into view, so a long
 *     saved list pays for the rows on screen and nothing else.
 *
 * `eager` skips the waiting for the first row or two, where a placeholder would
 * read as a broken preview.
 */

const DEFAULT_WIDTH = 720;
const DEFAULT_ZOOM = 0.34;

export interface ComponentThumbnailProps {
  markup: string;
  theme: ResolvedComponentTheme;
  /** The design's stylesheet, for markup that uses the design's own tokens. */
  tokensCss?: string;
  /** Page width the markup is drawn at before scaling, so it keeps its shape. */
  width?: number;
  /** How far it is scaled down into the box. */
  zoom?: number;
  /** Render now instead of when scrolled into view. */
  eager?: boolean;
  /** Initials shown while the iframe has not mounted yet. */
  fallback?: string;
  className?: string;
  /** The box the iframe fills; the caller sets the aspect and the border. */
  frameClassName?: string;
}

export function ComponentThumbnail({
  markup,
  theme,
  tokensCss = '',
  width = DEFAULT_WIDTH,
  zoom = DEFAULT_ZOOM,
  eager = false,
  fallback = '',
  className,
  frameClassName,
}: ComponentThumbnailProps) {
  const hostRef = useRef<HTMLSpanElement | null>(null);
  const [visible, setVisible] = useState(eager);

  useEffect(() => {
    if (eager || visible) return;
    const node = hostRef.current;
    // No observer (older browsers, jsdom) means show it: a missing preview is
    // worse than an extra iframe.
    if (!node || typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(
      (records) => {
        if (records.some((record) => record.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: '160px' },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [eager, visible]);

  const doc = useMemo(
    () =>
      previewDoc(
        markup,
        tokensCss,
        `${previewThemeCss(theme)}${componentPreviewBaseCss(theme)}
html,body{overflow:hidden}
body{width:${width}px;padding:12px;box-sizing:border-box;zoom:${zoom};-moz-transform:scale(${zoom});-moz-transform-origin:0 0}`,
      ),
    [markup, tokensCss, theme, width, zoom],
  );

  return (
    <span
      ref={hostRef}
      aria-hidden
      className={cn(
        'relative grid place-items-center overflow-hidden rounded-md border border-[var(--library-border)] bg-[var(--library-raised)]',
        frameClassName,
        className,
      )}
    >
      {visible ? (
        <iframe
          title=""
          aria-hidden
          tabIndex={-1}
          loading="lazy"
          sandbox=""
          srcDoc={doc}
          className="pointer-events-none h-full w-full border-0"
        />
      ) : (
        <span className="text-[10px] font-medium text-[var(--library-text-muted)] opacity-60">{fallback}</span>
      )}
    </span>
  );
}
