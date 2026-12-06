/**
 * The saved-components data source, and the writes that keep it honest.
 *
 * The list lives on the server (`/api/components`, one file per component), so
 * the browser reads it through React Query under the same `['components']` key
 * the components pane uses. Opening the drawer, the pane or a detail view is
 * then one request, not three, and a save made in any of them refreshes all of
 * them.
 *
 * React Query holds the raw response; `normalizeSavedComponents` runs in
 * `select`, so the cache is never rewritten with the cleaned-up shape and a
 * second consumer cannot see a half-fixed list.
 */

import { useCallback, useMemo } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  deleteComponent,
  listComponents,
  saveComponent,
  type SavedComponent,
} from '@/api/componentApi';
import {
  filterSavedComponents,
  normalizeSavedComponents,
  type SavedComponentEntry,
} from './types';

/** Shared with the components pane and the detail modal: one cache entry. */
export const SAVED_COMPONENTS_KEY = ['components'] as const;

export interface UseSavedComponentsResult {
  /** Newest first, filtered by `query` when one is given. */
  entries: SavedComponentEntry[];
  /** Every saved category, plus the ones the entries themselves use. */
  categories: string[];
  /** How many stored entries could not be rendered (bad or older data). */
  skipped: number;
  isLoading: boolean;
  error: Error | null;
  /** True when the list loaded and holds nothing, which is not a failure. */
  isEmpty: boolean;
  refetch(): void;
}

export function useSavedComponents(query = ''): UseSavedComponentsResult {
  const result = useQuery({
    queryKey: SAVED_COMPONENTS_KEY,
    queryFn: listComponents,
    // A saved list is small and changes only when this app writes it, so a
    // short stale window avoids a request per drawer open without going stale.
    staleTime: 15_000,
    select: normalizeSavedComponents,
  });

  const entries = useMemo(
    () => filterSavedComponents(result.data?.entries ?? [], query),
    [result.data, query],
  );

  const refetch = useCallback(() => {
    void result.refetch();
  }, [result]);

  return {
    entries,
    categories: result.data?.categories ?? [],
    skipped: result.data?.skipped.length ?? 0,
    isLoading: result.isLoading,
    error: (result.error as Error | null) ?? null,
    isEmpty: !result.isLoading && !result.error && (result.data?.entries.length ?? 0) === 0,
    refetch,
  };
}

const toInput = (component: SavedComponent) => ({
  id: component.id,
  name: component.name.trim() || 'Untitled component',
  category: component.category,
  description: component.description,
  tags: component.tags,
  markup: component.markup,
});

/**
 * Write a component back, in place. Resolves with what the server stored so the
 * caller can keep showing the saved version instead of the draft.
 */
export function useSaveSavedComponent() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (component: SavedComponent) => {
      const { component: stored } = await saveComponent(toInput(component));
      return stored;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: SAVED_COMPONENTS_KEY });
    },
  });
}

export function useDeleteSavedComponent() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (id: string) => {
      await deleteComponent(id);
      return id;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: SAVED_COMPONENTS_KEY });
    },
  });
}
