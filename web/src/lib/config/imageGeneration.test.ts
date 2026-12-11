import { describe, expect, it } from 'vitest';
import {
  IMAGE_GENERATION_KEY,
  forgetLegacyImageGeneration,
  modelForProviderSwitch,
  normalizeImageGeneration,
  readLegacyImageGeneration,
  resolveImageGeneration,
} from './imageGeneration';

function fakeStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => { data.set(k, v); },
    data,
  };
}

describe('image generation config', () => {
  it('starts on OpenAI, with nothing configured', () => {
    const cfg = normalizeImageGeneration(undefined);
    expect(cfg.provider).toBe('openai');
    expect(cfg.model).toBe('');
    expect(cfg.size).toBe('1024x1024');
    expect(cfg.hasApiKey).toBe(false);
    expect(resolveImageGeneration(cfg).configured).toBe(false);
  });

  it('reads the shape the server sends back', () => {
    const cfg = normalizeImageGeneration({
      provider: 'openrouter',
      model: 'google/gemini-3-pro-image',
      size: '1792x1024',
      quality: 'hd',
      hasApiKey: true,
      apiKeyMasked: 'sk-or-…1234',
      apiKey: 'must-not-be-used',
    });
    expect(cfg.provider).toBe('openrouter');
    expect(cfg.size).toBe('1792x1024');
    expect(cfg.quality).toBe('hd');
    expect(cfg.hasApiKey).toBe(true);
    expect(cfg.apiKeyMasked).toBe('sk-or-…1234');
    // The key never round-trips through the browser.
    expect(cfg).not.toHaveProperty('apiKey');
  });

  it('falls back for corrupt or foreign values', () => {
    expect(normalizeImageGeneration(null)).toMatchObject({ provider: 'openai', model: '', size: '1024x1024' });
    expect(normalizeImageGeneration({ provider: 'nope', model: 42, size: 'huge' }))
      .toMatchObject({ provider: 'openai', model: '', size: '1024x1024' });
  });

  it('drops a model id that belongs to the provider being left behind', () => {
    expect(modelForProviderSwitch('replicate', 'dall-e-3', 'openai')).toBe('black-forest-labs/flux-schnell');
    expect(modelForProviderSwitch('replicate', 'my-finetune/step-900', 'openai')).toBe('my-finetune/step-900');
    expect(modelForProviderSwitch('openai', '', 'openai')).toBe('gpt-image-1');
  });

  it('resolves the endpoint per provider and fills the default model', () => {
    const openai = resolveImageGeneration(normalizeImageGeneration({ provider: 'openai', hasApiKey: true }));
    expect(openai.model).toBe('gpt-image-1');
    expect(openai.url).toBe('https://api.openai.com/v1/images/generations');
    expect(openai.configured).toBe(true);

    const or = resolveImageGeneration(normalizeImageGeneration({ provider: 'openrouter', model: 'x/y' }));
    expect(or.url).toBe('https://openrouter.ai/api/v1/images');
    expect(or.configured).toBe(false);

    const rep = resolveImageGeneration(normalizeImageGeneration({ provider: 'replicate', model: 'owner/name' }));
    expect(rep.url).toBe('https://api.replicate.com/v1/models/owner%2Fname/predictions');

    const stab = resolveImageGeneration(normalizeImageGeneration({ provider: 'stability' }));
    expect(stab.url).toBe('https://api.stability.ai/v2beta/stable-image/generate/core');
  });

  it('trims the model id and prefers a legacy named endpoint when one is set', () => {
    expect(normalizeImageGeneration({ model: '  dall-e-3  ' }).model).toBe('dall-e-3');
    const named = resolveImageGeneration(normalizeImageGeneration({
      provider: 'openai',
      endpoint: 'https://example.test/v1/images/generations',
    }));
    expect(named.url).toBe('https://example.test/v1/images/generations');
  });

  it('reads a key out of the pre-server localStorage blob, once', () => {
    const storage = fakeStorage({
      [IMAGE_GENERATION_KEY]: JSON.stringify({
        provider: 'replicate',
        model: 'black-forest-labs/flux-dev',
        keys: { openai: 'sk-old', replicate: 'r8_legacy' },
      }),
    });
    expect(readLegacyImageGeneration(storage)).toEqual({
      provider: 'replicate',
      model: 'black-forest-labs/flux-dev',
      apiKey: 'r8_legacy',
    });
    forgetLegacyImageGeneration(storage);
    expect(readLegacyImageGeneration(storage)).toBeNull();
  });

  it('finds nothing to migrate in an empty, keyless or corrupt blob', () => {
    expect(readLegacyImageGeneration(fakeStorage())).toBeNull();
    expect(readLegacyImageGeneration(fakeStorage({ [IMAGE_GENERATION_KEY]: 'not json' }))).toBeNull();
    expect(readLegacyImageGeneration(fakeStorage({
      [IMAGE_GENERATION_KEY]: JSON.stringify({ provider: 'openai', keys: { openai: '' } }),
    }))).toBeNull();
  });
});
