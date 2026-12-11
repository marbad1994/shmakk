// Saved component library feature: the data source, its types, and the
// components that browse it.
export {
  normalizeSavedComponent,
  normalizeSavedComponents,
  filterSavedComponents,
  sortSavedComponents,
  savedComponentHaystack,
  type NormalizedComponents,
  type SavedComponentEntry,
  type SavedComponentMode,
  type SkippedComponent,
} from './types';

export {
  SAVED_COMPONENTS_KEY,
  useSavedComponents,
  useSaveSavedComponent,
  useDeleteSavedComponent,
  type UseSavedComponentsResult,
} from './useSavedComponents';
