// Image providers: one settings blob, four wire protocols.
//
// `Settings > Image generation` stores { provider, model, apiKey, size,
// quality } in web.json, and this module turns that into a request. The ids,
// default models and base URLs must stay aligned with the presets in
// web/src/lib/config/imageGeneration.ts (that file draws the form, this one
// makes the calls).
//
//   openai      POST {base}/images/generations           data[0].b64_json | data[0].url
//   openrouter  POST {base}/images                       data[0].url | data[0].b64_json
//   replicate   POST {base}/models/{model}/predictions   output: url | [url]
//   stability   POST {base}/v2beta/stable-image/generate/core   raw image bytes
//
// render(target, { prompt, size }) returns the finished image either way, so
// the callers (design studio, image_gen tool) never see the difference.

const MAX_IMAGE_BYTES = 24 * 1024 * 1024;

const PROVIDERS = {
  openai: {
    label: 'OpenAI',
    kind: 'openai',
    baseUrl: 'https://api.openai.com/v1',
    defaultModel: 'gpt-image-1',
    keyEnv: 'SHMAKK_OPENAI_API_KEY',
  },
  openrouter: {
    label: 'OpenRouter',
    kind: 'openrouter',
    baseUrl: 'https://openrouter.ai/api/v1',
    defaultModel: 'google/gemini-2.5-flash-image',
    keyEnv: 'SHMAKK_OPENROUTER_API_KEY',
  },
  replicate: {
    label: 'Replicate',
    kind: 'replicate',
    baseUrl: 'https://api.replicate.com/v1',
    defaultModel: 'black-forest-labs/flux-schnell',
    keyEnv: 'SHMAKK_REPLICATE_API_TOKEN',
  },
  stability: {
    label: 'Stability AI',
    kind: 'stability',
    baseUrl: 'https://api.stability.ai',
    defaultModel: 'stable-image-core',
    keyEnv: 'SHMAKK_STABILITY_API_KEY',
  },
};

function ids() {
  return Object.keys(PROVIDERS);
}

function preset(id) {
  return PROVIDERS[String(id || '').trim()] || null;
}

/**
 * "1024x1024" the form sends -> an aspect ratio the providers that want one
 * accept, or null when the size is not a plain WxH we can map.
 */
function aspectFrom(size) {
  const m = /^(\d{2,5})\s*[x*]\s*(\d{2,5})$/i.exec(String(size || ''));
  if (!m) return null;
  const w = Number(m[1]);
  const h = Number(m[2]);
  if (!w || !h) return null;
  const ratio = w / h;
  for (const [a, b] of [[1, 1], [3, 2], [2, 3], [16, 9], [9, 16], [4, 3], [3, 4]]) {
    if (Math.abs(ratio - a / b) < 0.02) return `${a}:${b}`;
  }
  return null;
}

/**
 * The saved settings blob -> a callable target, or null when the provider has
 * no key here and none in the environment.
 */
function resolve(settings, env = process.env) {
  const cfg = settings && typeof settings === 'object' ? settings : {};
  const id = String(cfg.provider || '').trim();
  const p = preset(id);
  if (!p) return null;
  const apiKey = String(cfg.apiKey || '').trim() || String(env[p.keyEnv] || '').trim();
  if (!apiKey) return null;
  return {
    provider: id,
    kind: p.kind,
    label: p.label,
    baseUrl: p.baseUrl,
    model: String(cfg.model || '').trim() || p.defaultModel,
    apiKey,
    size: String(cfg.size || '1024x1024').trim(),
    quality: String(cfg.quality || 'standard').trim(),
  };
}

/** The endpoint a target talks to, for display in Settings. */
function url(target) {
  if (!target) return '';
  if (target.kind === 'replicate') return `${target.baseUrl}/models/${target.model}/predictions`;
  if (target.kind === 'stability') return `${target.baseUrl}/v2beta/stable-image/generate/core`;
  if (target.kind === 'openrouter') return `${target.baseUrl}/images`;
  return `${target.baseUrl}/images/generations`;
}

/** Everything except the request itself: used by the status/hint callers. */
function buildRequest(target, { prompt, size } = {}) {
  const text = String(prompt || '').slice(0, 3800);
  const want = String(size || target.size || '1024x1024');
  const auth = { authorization: `Bearer ${target.apiKey}` };
  const json = (body) => ({
    method: 'POST',
    headers: { ...auth, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });

  if (target.kind === 'replicate') {
    const input = { prompt: text };
    const aspect = aspectFrom(want);
    if (aspect) input.aspect_ratio = aspect;
    return {
      // Prefer: wait makes Replicate hold the request until the image exists,
      // instead of answering with a prediction id we would have to poll.
      init: { ...json({ input }), headers: { ...auth, 'content-type': 'application/json', prefer: 'wait' } },
      url: url(target),
    };
  }

  if (target.kind === 'stability') {
    const form = new FormData();
    form.set('prompt', text);
    form.set('output_format', 'png');
    const aspect = aspectFrom(want);
    if (aspect) form.set('aspect_ratio', aspect);
    return {
      url: url(target),
      init: { method: 'POST', headers: { ...auth, accept: 'image/*' }, body: form },
    };
  }

  if (target.kind === 'openrouter') {
    const body = { model: target.model, prompt: text, response_format: 'url' };
    const aspect = aspectFrom(want);
    if (aspect) body.aspect_ratio = aspect;
    return { url: url(target), init: json(body) };
  }

  const body = { model: target.model, prompt: text, n: 1, size: want };
  // Only the dall-e line takes these; gpt-image-* rejects response_format.
  if (/dall-e/i.test(target.model)) {
    Object.assign(body, { quality: target.quality || 'standard', response_format: 'b64_json' });
  }
  return { url: url(target), init: json(body) };
}

function errorMessage(status, json) {
  const err = json && json.error;
  const message = (err && (err.message || err)) || (json && (json.detail || json.message)) || '';
  return `image API ${status}: ${String(message || 'failed').slice(0, 300)}`;
}

/** Response, whatever its shape, -> { bytes, revisedPrompt }. */
async function collect(res, fetchImpl = fetch) {
  const type = String((res.headers && res.headers.get && res.headers.get('content-type')) || '');
  if (!res.ok) throw new Error(errorMessage(res.status, await res.json().catch(() => null)));
  if (/^image\//.test(type)) return { bytes: Buffer.from(await res.arrayBuffer()), revisedPrompt: '' };

  const json = await res.json().catch(() => null);
  if (!json) throw new Error('the image API returned no image data');
  const first = (json.data && json.data[0]) || {};
  if (first.b64_json) return { bytes: Buffer.from(first.b64_json, 'base64'), revisedPrompt: first.revised_prompt || '' };
  if (typeof json.image === 'string') return { bytes: Buffer.from(json.image, 'base64'), revisedPrompt: '' };

  const out = json.output;
  const link = first.url
    || (typeof out === 'string' ? out : Array.isArray(out) ? out.find((v) => typeof v === 'string') : null);
  if (!link) throw new Error('no image data returned');
  const got = await fetchImpl(link);
  if (!got.ok) throw new Error(`could not download the generated image (${got.status})`);
  const bytes = Buffer.from(await got.arrayBuffer());
  if (bytes.length > MAX_IMAGE_BYTES) throw new Error('the generated image is larger than 24 MB');
  return { bytes, revisedPrompt: first.revised_prompt || '' };
}

/** Generate one image and return its bytes. */
async function render(target, { prompt, size } = {}, fetchImpl = fetch) {
  const { url: endpoint, init } = buildRequest(target, { prompt, size });
  return collect(await fetchImpl(endpoint, init), fetchImpl);
}

module.exports = {
  PROVIDERS,
  ids,
  preset,
  resolve,
  url,
  aspectFrom,
  buildRequest,
  collect,
  render,
};
