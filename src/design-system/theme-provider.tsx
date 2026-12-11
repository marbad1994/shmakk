/**
 * ThemeProvider: put a template's tokens on :root.
 *
 * The provider is the only thing in the design system that writes to the
 * document, and it does one job: when the selected template or the colour mode
 * changes, write that template's `--ds-*` variables onto `:root` as inline
 * styles, and put back whatever was there before when it stops or switches.
 *
 * Why inline styles on :root:
 *   - They outrank both the light `:root` block and the `[data-theme='dark']`
 *     block in tokens.css, so a template wins without a specificity war and
 *     without a second stylesheet per template.
 *   - Removing them restores the stylesheet's own values exactly, so leaving a
 *     template never strands a half themed document.
 *
 * Mode handling: a template carries a light and a dark palette. The provider
 * picks one, following `data-ds-theme`, then `data-theme` on `<html>`, then
 * `prefers-color-scheme`, and re-applies when any of those change. A template
 * without a palette (the base look) contributes nothing, so tokens.css keeps
 * full control of it.
 *
 * SSR and hydration: the first render is deterministic. State starts at the
 * `defaultTemplate` prop and mode `light`; storage and the DOM are read in
 * effects. Nothing is written during render, so server and client markup match.
 *
 * Persistence: the choice is stored under `shmakk:template:v1`, following the
 * project's `shmakk:<name>:v1` localStorage convention. Pass `persist={false}`
 * for a sandbox that must not remember anything.
 */

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  DEFAULT_TEMPLATE_ID,
  TEMPLATES,
  isTemplateId,
  templateById,
  themeVariables,
  type TemplateDefinition,
  type TemplateId,
  type TemplateMode,
} from '../templates/_registry';

export type ThemeMode = TemplateMode;

/** Attribute stamped on `<html>` so CSS and tests can see the active template. */
export const TEMPLATE_ATTRIBUTE = 'data-ds-template';

/** localStorage key for the selected template. */
export const TEMPLATE_STORAGE_KEY = 'shmakk:template:v1';

/** Keys the provider watches when deciding light or dark. */
const MODE_ATTRIBUTES = ['data-ds-theme', 'data-theme'] as const;

export interface ThemeContextValue {
  /** The selected template id. */
  templateId: TemplateId;
  /** The selected template, resolved. */
  template: TemplateDefinition;
  /** Every registered template, in gallery order. */
  templates: readonly TemplateDefinition[];
  /** The mode the injected palette belongs to. */
  mode: ThemeMode;
  /** Select a template. Unknown ids are ignored with a console warning. */
  setTemplate: (id: TemplateId) => void;
  /** Back to the base look. */
  reset: () => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export interface ThemeProviderProps {
  children?: ReactNode;
  /**
   * Template to render before storage is read. Keep it constant between server
   * and client; the stored choice is applied in an effect, after hydration.
   */
  defaultTemplate?: TemplateId;
  /** Force a mode instead of following the document and the OS. */
  mode?: ThemeMode;
  /** Read and write the choice in localStorage. Default true. */
  persist?: boolean;
}

/** The mode the page is currently in, read from the document, then the OS. */
export function readThemeMode(): ThemeMode {
  if (typeof document === 'undefined') return 'light';

  const root = document.documentElement;
  const explicit =
    root.getAttribute('data-ds-theme') ?? root.getAttribute('data-theme');
  if (explicit === 'dark' || explicit === 'light') return explicit;

  if (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-color-scheme: dark)').matches
  ) {
    return 'dark';
  }

  return 'light';
}

interface StyleSnapshot {
  value: string;
  priority: string;
}

const useIsomorphicLayoutEffect =
  typeof window === 'undefined' ? useEffect : useLayoutEffect;

function readStoredTemplate(): TemplateId | null {
  if (typeof window === 'undefined') return null;
  try {
    const stored = window.localStorage.getItem(TEMPLATE_STORAGE_KEY);
    return isTemplateId(stored) ? stored : null;
  } catch {
    // Private mode or a blocked origin: persistence is a nice to have, not a
    // reason to break the page.
    return null;
  }
}

function writeStoredTemplate(id: TemplateId): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(TEMPLATE_STORAGE_KEY, id);
  } catch {
    // Same as above: the selection still works for this session.
  }
}

function restoreProperty(root: HTMLElement, name: string, snapshot: StyleSnapshot): void {
  if (snapshot.value) root.style.setProperty(name, snapshot.value, snapshot.priority);
  else root.style.removeProperty(name);
}

export function ThemeProvider({
  children,
  defaultTemplate = DEFAULT_TEMPLATE_ID,
  mode: forcedMode,
  persist = true,
}: ThemeProviderProps) {
  const [templateId, setTemplateId] = useState<TemplateId>(defaultTemplate);
  // Deterministic first render. The real mode arrives in an effect below, and
  // useLayoutEffect re-renders before paint, so there is no light flash.
  const [detectedMode, setDetectedMode] = useState<ThemeMode>('light');

  const mode = forcedMode ?? detectedMode;
  const variables = useMemo(() => themeVariables(templateId, mode), [templateId, mode]);
  const applied = useRef(new Map<string, StyleSnapshot>());

  // Follow the document's mode attributes and the OS setting.
  useEffect(() => {
    if (forcedMode) return;
    if (typeof document === 'undefined') return;

    const sync = () => setDetectedMode(readThemeMode());
    sync();

    const observer = new MutationObserver(sync);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: [...MODE_ATTRIBUTES],
    });

    const query =
      typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-color-scheme: dark)')
        : null;
    query?.addEventListener('change', sync);

    return () => {
      observer.disconnect();
      query?.removeEventListener('change', sync);
    };
  }, [forcedMode]);

  // Adopt a stored choice, and follow changes made in another tab.
  useEffect(() => {
    if (!persist) return;

    const stored = readStoredTemplate();
    if (stored) setTemplateId((current) => (stored === current ? current : stored));

    if (typeof window === 'undefined') return;
    const onStorage = (event: StorageEvent) => {
      if (event.key !== TEMPLATE_STORAGE_KEY) return;
      if (isTemplateId(event.newValue)) setTemplateId(event.newValue);
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [persist]);

  // Write the tokens, then put back exactly what was there before.
  useIsomorphicLayoutEffect(() => {
    if (typeof document === 'undefined') return;

    const root = document.documentElement;
    const snapshots = applied.current;
    const previousAttribute = root.getAttribute(TEMPLATE_ATTRIBUTE);

    // Drop variables this template no longer declares before adding new ones.
    for (const [name, snapshot] of snapshots) {
      if (name in variables) continue;
      restoreProperty(root, name, snapshot);
      snapshots.delete(name);
    }

    for (const [name, value] of Object.entries(variables)) {
      if (!snapshots.has(name)) {
        snapshots.set(name, {
          value: root.style.getPropertyValue(name),
          priority: root.style.getPropertyPriority(name),
        });
      }
      root.style.setProperty(name, value);
    }

    root.setAttribute(TEMPLATE_ATTRIBUTE, templateId);

    return () => {
      for (const [name, snapshot] of snapshots) restoreProperty(root, name, snapshot);
      snapshots.clear();

      if (previousAttribute === null) root.removeAttribute(TEMPLATE_ATTRIBUTE);
      else root.setAttribute(TEMPLATE_ATTRIBUTE, previousAttribute);
    };
  }, [variables, templateId]);

  const select = useCallback(
    (id: TemplateId) => {
      if (!isTemplateId(id)) {
        if (typeof console !== 'undefined') {
          console.warn(`[theme] unknown template "${String(id)}", keeping "${templateId}"`);
        }
        return;
      }
      setTemplateId(id);
      if (persist) writeStoredTemplate(id);
    },
    [persist, templateId],
  );

  const reset = useCallback(() => select(DEFAULT_TEMPLATE_ID), [select]);

  const value = useMemo<ThemeContextValue>(() => {
    const template = templateById(templateId) ?? (TEMPLATES[0] as TemplateDefinition);
    return {
      templateId,
      template,
      templates: TEMPLATES,
      mode,
      setTemplate: select,
      reset,
    };
  }, [templateId, mode, select, reset]);

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

/** The theme context. Throws outside a provider, which is a wiring bug. */
export function useTheme(): ThemeContextValue {
  const value = useContext(ThemeContext);
  if (!value) throw new Error('useTheme must be used inside <ThemeProvider>');
  return value;
}

/** The same context, but null outside a provider. For optional surfaces. */
export function useOptionalTheme(): ThemeContextValue | null {
  return useContext(ThemeContext);
}
