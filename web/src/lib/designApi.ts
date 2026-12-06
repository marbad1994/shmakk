/**
 * One place for the design endpoints and the conversation-id guard.
 *
 * Every design request is scoped to a conversation id (`c_<base36 time><hex>`,
 * see `newId` in src/webui/store.js, and `safeId` which validates it server
 * side). The UI hands these components `string | null`: the active chat may not
 * be picked yet, and a pane can stay mounted while the person switches away.
 *
 * The paths here are relative on purpose. The app is served by the same origin
 * that answers `/api` (vite proxies it in dev), so nothing here carries a host
 * or a second `/api` prefix.
 */

/** Mirrors `safeId` in src/webui/store.js: a one-letter prefix, underscore, then 6-40 word chars. */
export const CONV_ID_RE = /^[a-z]_[a-z0-9]{6,40}$/i;

/** True only for a real conversation id: not null, not '', not 'new', not a temp key. */
export function isConvId(id: string | null | undefined): id is string {
  return typeof id === 'string' && CONV_ID_RE.test(id);
}

/**
 * Builder for `/api/design/<id><suffix>`.
 *
 * Throws for an invalid id instead of returning a path: a request to
 * `/api/design/null/...` is always a bug, and a thrown error surfaces in the
 * pane (or the mutation's onError) rather than as a 404 in the console.
 */
export function designPath(convId: string | null | undefined, suffix = ''): string {
  if (!isConvId(convId)) throw new Error('Open a design conversation first');
  return `/api/design/${encodeURIComponent(convId)}${suffix}`;
}

/** `GET` the design's files and versions. */
export const designPathRoot = (convId: string | null | undefined) => designPath(convId);

/** `GET` every page the design owns. */
export const designPagesPath = (convId: string | null | undefined) => designPath(convId, '/pages');

/** `GET` / `PUT` the logo document. */
export const designLogoDocPath = (convId: string | null | undefined) => designPath(convId, '/logo/doc');

/** `POST` to re-derive the light/dark/grayscale logo, icon and wordmark family. */
export const designLogoVariantsPath = (convId: string | null | undefined) => designPath(convId, '/logo/variants');

/** `POST` the logo document as files. */
export const designLogoDocSavePath = (convId: string | null | undefined) => designPath(convId, '/logo/doc/save');

/** `GET` one file out of the working copy or a version. */
export const designFilePath = (convId: string | null | undefined, path: string) =>
  `${designPath(convId, '/file')}?path=${encodeURIComponent(path)}`;

/**
 * Compare pane paths: `load`, `save`, `file`, `files` or `clear` (DELETE).
 * Panes are the literal sides `a` and `b`, matching `/compare/:pane/<action>`
 * in src/webui/api.js.
 */
export function designComparePath(convId: string | null | undefined, pane: 'a' | 'b', action: 'load' | 'save' | 'file' | 'files'): string {
  return designPath(convId, `/compare/${pane}/${action}`);
}

/** Global capture sessions, not scoped to one design. */
export const DESIGN_SESSIONS_PATH = '/api/design-sessions';

/** Open a site in the shared live browser, to sign in and walk a flow in. */
export const captureBrowsePath = () => '/api/design-capture-browse';

/** Capture whatever the shared live browser is on, into `convId` or a new design. */
export const LIVE_CAPTURE_PATH = '/api/design-capture';

/**
 * Walk the site the shared browser is on and capture every screen it reaches.
 * POSTs a body and answers with server-sent events, so it is read by
 * `streamCrawl` in src/lib/crawlStream.ts rather than by `api.post`.
 */
export const CRAWL_PATH = '/api/design-capture-crawl';

/** Every captured screen as one composed image; the tile order rides in its headers. */
export const crawlSheetPath = (convId: string) =>
  `/api/design-capture-crawl/sheet?convId=${encodeURIComponent(convId)}`;

/** Forget the cookies stored for one host. */
export const designSessionPath = (host: string) => `${DESIGN_SESSIONS_PATH}/${encodeURIComponent(host)}`;
