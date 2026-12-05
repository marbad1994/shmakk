import { browserStorage, type DraftStorage } from '../composerDraft';

/**
 * Image-generation configuration.
 *
 * Chat and vision models live in the endpoints registry; image generation is a
 * separate concern with its own provider, model id and key. The server owns
 * that: `settings.image` in web.json, written through PATCH /api/settings and
 * read back without the key (only `hasApiKey` and a masked tail). This module
 * holds the form copy for each provider and turns the server blob into what a
 * request needs.
 *
 * The ids, default models and base URLs mirror src/webui/image-providers.js,
 * which is the code that actually makes the calls. Keep the two in step.
 */

export type ImageProvider = 'openai' | 'openrouter' | 'replicate' | 'stability';

export interface ImageProviderPreset {
  id: ImageProvider;
  label: string;
  /** Model used when the person has not picked one. */
  defaultModel: string;
  /** Suggestions for the model input; any model id the provider accepts works. */
  models: readonly string[];
  baseUrl: string;
  /** Where a text-to-image request goes, relative to baseUrl. */
  path: string;
  keyPlaceholder: string;
  keyHint: string;
  docsUrl: string;
}

export const IMAGE_PROVIDERS: readonly ImageProviderPreset[] = [
  {
    id: 'openai',
    label: 'OpenAI',
    defaultModel: 'gpt-image-1',
    models: ['gpt-image-1', 'dall-e-3', 'dall-e-2'],
    baseUrl: 'https://api.openai.com/v1',
    path: '/images/generations',
    keyPlaceholder: 'sk-...',
    keyHint: 'Project API key with image permissions.',
    docsUrl: 'https://platform.openai.com/docs/api-reference/images',
  },
  {
    id: 'openrouter',
    label: 'OpenRouter',
    defaultModel: 'google/gemini-2.5-flash-image',
    models: [
      'google/gemini-2.5-flash-image',
      'google/gemini-3-pro-image',
      'openai/gpt-image-2',
      'bytedance-seed/seedream-4.5',
      'black-forest-labs/flux-3-image',
    ],
    baseUrl: 'https://openrouter.ai/api/v1',
    // OpenRouter's own image API, not the OpenAI-shaped one: no /generations.
    path: '/images',
    keyPlaceholder: 'sk-or-v1-...',
    keyHint: 'API key from openrouter.ai/keys. Any image model listed on openrouter.ai/models?output_modalities=image works.',
    docsUrl: 'https://openrouter.ai/docs/guides/overview/multimodal/image-generation',
  },
  {
    id: 'replicate',
    label: 'Replicate',
    defaultModel: 'black-forest-labs/flux-schnell',
    models: ['black-forest-labs/flux-schnell', 'black-forest-labs/flux-dev', 'stability-ai/sdxl'],
    baseUrl: 'https://api.replicate.com/v1',
    // The model id is part of the path: /models/<id>/predictions.
    path: '/models/{model}/predictions',
    keyPlaceholder: 'r8_...',
    keyHint: 'API token from replicate.com/account/api-tokens. The model id is owner/name.',
    docsUrl: 'https://replicate.com/docs/reference/http',
  },
  {
    id: 'stability',
    label: 'Stability AI',
    defaultModel: 'stable-image-core',
    models: ['stable-image-core', 'stable-image-ultra', 'sd3.5-large'],
    baseUrl: 'https://api.stability.ai',
    path: '/v2beta/stable-image/generate/core',
    keyPlaceholder: 'sk-...',
    keyHint: 'API key from platform.stability.ai/account/keys.',
    docsUrl: 'https://platform.stability.ai/docs/api-reference',
  },
];

export const IMAGE_PROVIDER_IDS: readonly ImageProvider[] = IMAGE_PROVIDERS.map((p) => p.id);

const FALLBACK_PROVIDER: ImageProvider = 'openai';

/** Where the pre-server version kept its config; read once, then migrated. */
export const IMAGE_GENERATION_KEY = 'shmakk:image-generation:v1';

const MAX_MODEL = 120;
const MAX_SIZE = '1024x1024';

/** `settings.image` as the server sends it: no key, just whether one is set. */
export interface ImageGenerationSettings {
  provider: ImageProvider;
  /** Legacy: name of an entry in endpoints.json. Wins when provider is unused. */
  endpoint: string;
  /** Provider-specific model id. Empty means "the provider default". */
  model: string;
  /** WxH. Mapped to an aspect ratio for the providers that want one. */
  size: string;
  quality: 'standard' | 'hd';
  hasApiKey: boolean;
  apiKeyMasked: string | null;
}

/** What the form sends back; an absent apiKey keeps the saved one. */
export interface ImageGenerationPatch {
  provider?: ImageProvider | null;
  endpoint?: string | null;
  model?: string;
  size?: string;
  quality?: 'standard' | 'hd';
  apiKey?: string;
}

export interface ResolvedImageGeneration {
  provider: ImageProvider;
  label: string;
  model: string;
  baseUrl: string;
  /** baseUrl + path, the endpoint a text-to-image request is posted to. */
  url: string;
  /** True once the server holds a key for this provider. */
  configured: boolean;
  apiKeyMasked: string | null;
}

export function imageProviderPreset(id: unknown): ImageProviderPreset {
  const known = IMAGE_PROVIDERS.find((p) => p.id === id);
  return known ?? IMAGE_PROVIDERS.find((p) => p.id === FALLBACK_PROVIDER)!;
}

function text(value: unknown, max: number): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function endpointOf(preset: ImageProviderPreset, model: string): string {
  return `${preset.baseUrl}${preset.path.replace('{model}', encodeURIComponent(model || preset.defaultModel))}`;
}

/**
 * Coerce anything that may have come back from the server (an older shape, a
 * null provider, a field a future version dropped) into a complete config.
 */
export function normalizeImageGeneration(value: unknown): ImageGenerationSettings {
  const src = value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
  const preset = imageProviderPreset(typeof src.provider === 'string' ? src.provider : null);
  const size = text(src.size, 20);
  return {
    provider: preset.id,
    endpoint: text(src.endpoint, 120),
    model: text(src.model, MAX_MODEL),
    size: /^\d{2,5}x\d{2,5}$/.test(size) ? size : MAX_SIZE,
    quality: src.quality === 'hd' ? 'hd' : 'standard',
    hasApiKey: src.hasApiKey === true,
    apiKeyMasked: typeof src.apiKeyMasked === 'string' && src.apiKeyMasked ? src.apiKeyMasked : null,
  };
}

/**
 * The model to show after switching provider: keep a custom id, but drop an id
 * that belongs to the provider being left behind.
 */
export function modelForProviderSwitch(next: ImageProvider, currentModel: string, currentProvider: ImageProvider): string {
  const model = currentModel.trim();
  if (!next || next === currentProvider) return model || imageProviderPreset(next).defaultModel;
  return imageProviderPreset(currentProvider).models.includes(model)
    ? imageProviderPreset(next).defaultModel
    : model;
}

/** What a request needs, from the server config. */
export function resolveImageGeneration(
  settings: ImageGenerationSettings = normalizeImageGeneration(null),
): ResolvedImageGeneration {
  const preset = imageProviderPreset(settings.provider);
  const model = settings.model.trim() || preset.defaultModel;
  return {
    provider: preset.id,
    label: preset.label,
    model,
    baseUrl: preset.baseUrl,
    url: settings.endpoint ? settings.endpoint : endpointOf(preset, model),
    configured: settings.hasApiKey,
    apiKeyMasked: settings.apiKeyMasked,
  };
}

/**
 * The pre-server config (provider + model + a key per provider in
 * localStorage). Read once by the form so a key typed before the server owned
 * this is handed over instead of silently dropped.
 */
export function readLegacyImageGeneration(
  storage: DraftStorage | null | undefined = browserStorage(),
): { provider: ImageProvider; model: string; apiKey: string } | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(IMAGE_GENERATION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const preset = imageProviderPreset(parsed.provider);
    const keys = parsed.keys && typeof parsed.keys === 'object' ? (parsed.keys as Record<string, unknown>) : {};
    const apiKey = text(keys[preset.id], 500);
    if (!apiKey) return null;
    return { provider: preset.id, model: text(parsed.model, MAX_MODEL), apiKey };
  } catch {
    return null;
  }
}

/** Drop the legacy blob once it has been handed to the server. */
export function forgetLegacyImageGeneration(storage: DraftStorage | null | undefined = browserStorage()): void {
  if (!storage) return;
  try {
    // DraftStorage is read/write only, so an empty value is how it forgets.
    storage.setItem(IMAGE_GENERATION_KEY, '');
  } catch {
    // Storage refusing writes only means the migration runs again next time.
  }
}
