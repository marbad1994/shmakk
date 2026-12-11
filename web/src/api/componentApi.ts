import { api } from '@/lib/api';

/**
 * The saved-component endpoints. The server keeps one component per file under
 * the state directory, so a component is data (it follows the person between
 * designs) while the atom palette in the bundle is code.
 *
 * One call shape is shared with the components pane so the UI never translates
 * between what the list returns and what the save dialog sends.
 */

export interface SavedComponent {
  id: string;
  name: string;
  category: string;
  description: string;
  tags: string[];
  markup: string;
  createdAt: number;
  updatedAt: number;
}

export interface ComponentListResponse {
  components: SavedComponent[];
  categories: string[];
}

export interface SaveComponentInput {
  /** Omit to create; a saved id turns the call into an update in place. */
  id?: string;
  name: string;
  category?: string;
  description?: string;
  tags?: string[];
  markup: string;
}

export interface ReplaceResult {
  ok: boolean;
  /** How many element instances were rewritten. */
  replaced: number;
  /** Design files (relative paths) that changed. */
  files: string[];
}

export const COMPONENTS_PATH = '/api/components';

export function listComponents() {
  return api.get<ComponentListResponse>(COMPONENTS_PATH);
}

export function saveComponent(input: SaveComponentInput) {
  return api.post<{ component: SavedComponent }>(COMPONENTS_PATH, input);
}

export function deleteComponent(id: string) {
  return api.del<{ ok: boolean }>(`${COMPONENTS_PATH}/${encodeURIComponent(id)}`);
}

/**
 * Edit a component once and bring every instance in every design up to date.
 * Instances are found by the `data-component` stamp the inspector writes when
 * the component is dropped in, so the replacement is plain markup surgery on
 * the saved HTML files.
 */
export function replaceComponent(targetComponentId: string, replacementHtml: string) {
  return api.post<ReplaceResult>(`${COMPONENTS_PATH}/replace`, {
    targetComponentId,
    replacementHtml,
  });
}
