/**
 * Saved components, as the browser needs them.
 *
 * The server list is data that has been on disk for a while: an entry saved by
 * an older build may be missing a tag list, a timestamp, or its name. This
 * module is the one place that turns that raw list into something the cards can
 * render, so a single malformed component makes one row disappear instead of
 * taking the whole browser down.
 *
 * Two rules keep the list trustworthy:
 *   1. An entry needs an id and some markup, the two things every action needs.
 *      Anything else is filled with a sane default.
 *   2. Ids are unique. A duplicate (two files claiming one id) keeps the most
 *      recently updated copy, because React keys and the edit action both
 *      address entries by id.
 */

import type { SavedComponent } from '@/api/componentApi';

/** What a card can do with a saved component: look at it, or open it to change it. */
export type SavedComponentMode = 'preview' | 'edit';

/**
 * One saved component, ready to render.
 *
 * It is a `SavedComponent` plus a pre-built search haystack, so typing in the
 * drawer's search box does not rebuild the same strings for every keystroke.
 */
export interface SavedComponentEntry extends SavedComponent {
  /** Lowercased name, description, category and tags, joined once. */
  haystack: string;
}

/** An entry that could not be shown, and why. The browser reports the count. */
export interface SkippedComponent {
  index: number;
  reason: string;
}

export interface NormalizedComponents {
  entries: SavedComponentEntry[];
  /** Category ids the saved list already uses, for the editor's dropdown. */
  categories: string[];
  skipped: SkippedComponent[];
}

const asString = (value: unknown, fallback = ''): string =>
  typeof value === 'string' ? value : typeof value === 'number' ? String(value) : fallback;

/** Timestamps are epoch milliseconds; a stored ISO string is read the same way. */
const asTime = (value: unknown): number => {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string') {
    const parsed = Date.parse(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return 0;
};

const asTags = (value: unknown): string[] => {
  if (Array.isArray(value)) return value.map((tag) => asString(tag).trim()).filter(Boolean);
  // Older saves stored tags as one comma separated line.
  if (typeof value === 'string') return value.split(',').map((tag) => tag.trim()).filter(Boolean);
  return [];
};

/** The string a search term is matched against. */
export function savedComponentHaystack(entry: Omit<SavedComponentEntry, 'haystack'>): string {
  return [entry.name, entry.description, entry.category, ...entry.tags].join(' ').toLowerCase();
}

/**
 * One raw entry, or null when it cannot be rendered at all.
 *
 * `index` only exists so the skipped report can say which entry was bad; it is
 * never used as an identity.
 */
export function normalizeSavedComponent(raw: unknown): SavedComponentEntry | null {
  if (!raw || typeof raw !== 'object') return null;
  const record = raw as Record<string, unknown>;

  const id = asString(record.id).trim();
  const markup = asString(record.markup);
  if (!id) return null;
  if (!markup.trim()) return null;

  const createdAt = asTime(record.createdAt);
  const updatedAt = asTime(record.updatedAt) || createdAt;
  const base = {
    id,
    name: asString(record.name).trim() || 'Untitled component',
    description: asString(record.description).trim(),
    category: asString(record.category).trim() || 'content',
    tags: asTags(record.tags),
    markup,
    createdAt,
    updatedAt,
  };

  return { ...base, haystack: savedComponentHaystack(base) };
}

/**
 * A whole response, from either an array or the `{ components }` envelope.
 *
 * The list is deduplicated by id, keeping the newest copy, and sorted newest
 * first, because "what did I just save" is the question this list answers.
 */
export function normalizeSavedComponents(raw: unknown): NormalizedComponents {
  const list: unknown[] = Array.isArray(raw)
    ? raw
    : Array.isArray((raw as { components?: unknown })?.components)
      ? ((raw as { components: unknown[] }).components)
      : [];

  const skipped: SkippedComponent[] = [];
  const byId = new Map<string, SavedComponentEntry>();

  list.forEach((item, index) => {
    const entry = normalizeSavedComponent(item);
    if (!entry) {
      skipped.push({ index, reason: 'Needs an id and some markup' });
      return;
    }
    const seen = byId.get(entry.id);
    if (!seen || entry.updatedAt > seen.updatedAt) byId.set(entry.id, entry);
  });

  const entries = sortSavedComponents([...byId.values()]);
  const declared = Array.isArray((raw as { categories?: unknown })?.categories)
    ? ((raw as { categories: unknown[] }).categories).map((c) => asString(c).trim()).filter(Boolean)
    : [];
  const categories = [...new Set([...declared, ...entries.map((entry) => entry.category)])];

  return { entries, categories, skipped };
}

/** Newest change first; never mutates the input, so a cached list stays intact. */
export function sortSavedComponents(entries: SavedComponentEntry[]): SavedComponentEntry[] {
  return [...entries].sort((a, b) => (b.updatedAt || b.createdAt) - (a.updatedAt || a.createdAt) || a.name.localeCompare(b.name));
}

/** Filter by name, description, category and tags. Terms are AND-ed. */
export function filterSavedComponents(entries: SavedComponentEntry[], query: string): SavedComponentEntry[] {
  const terms = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  if (!terms.length) return entries;
  return entries.filter((entry) => terms.every((term) => entry.haystack.includes(term)));
}
