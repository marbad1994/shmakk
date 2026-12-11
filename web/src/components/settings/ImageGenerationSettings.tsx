import { useCallback, useEffect, useState } from 'react';
import { Check, Eye, EyeOff, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  IMAGE_PROVIDERS,
  forgetLegacyImageGeneration,
  imageProviderPreset,
  modelForProviderSwitch,
  normalizeImageGeneration,
  readLegacyImageGeneration,
  resolveImageGeneration,
  type ImageGenerationPatch,
  type ImageGenerationSettings,
  type ImageProvider,
} from '@/lib/config/imageGeneration';
import { useApp } from '@/store/app';

type Draft = { provider: ImageProvider; model: string; size: string; apiKey: string };

function draftFrom(settings: ImageGenerationSettings): Draft {
  return {
    provider: settings.provider,
    model: settings.model || imageProviderPreset(settings.provider).defaultModel,
    size: settings.size,
    // The saved key never reaches the browser, so the input starts empty and
    // only a newly typed value is sent.
    apiKey: '',
  };
}

/**
 * Provider, model id and API key for image generation. The server owns the
 * config (`settings.image`), so a save is a PATCH /api/settings: one provider
 * and one key at a time, and nothing secret comes back the other way.
 */
export function ImageGenerationSettings() {
  const saved = normalizeImageGeneration(useApp((s) => s.settings?.image));
  const patch = useApp((s) => s.patchSettings);
  const [draft, setDraft] = useState<Draft>(() => draftFrom(saved));
  const [revealed, setRevealed] = useState(false);

  // Keep the form in step with the server, and hand over a key typed into the
  // old localStorage-only version the first time this runs.
  useEffect(() => {
    setDraft(draftFrom(saved));
  }, [saved.provider, saved.model, saved.size]);

  useEffect(() => {
    const legacy = readLegacyImageGeneration();
    if (!legacy) return;
    forgetLegacyImageGeneration();
    if (saved.hasApiKey) return;
    void patch({ image: { provider: legacy.provider, model: legacy.model, apiKey: legacy.apiKey } });
    toast.success(`Moved your ${imageProviderPreset(legacy.provider).label} image key into Settings`);
    // Deliberately once per mount: this is a migration, not a subscription.
  }, []);

  const preset = imageProviderPreset(draft.provider);
  const resolved = resolveImageGeneration({
    ...saved,
    provider: draft.provider,
    model: draft.model,
    size: draft.size,
    hasApiKey: saved.hasApiKey && draft.provider === saved.provider,
    apiKeyMasked: draft.provider === saved.provider ? saved.apiKeyMasked : null,
  });
  const dirty = draft.provider !== saved.provider
    || draft.model.trim() !== (draft.provider === saved.provider ? saved.model.trim() : '')
    || draft.size !== saved.size
    || draft.apiKey.trim() !== '';

  const save = useCallback(() => {
    const provider = draft.provider;
    const model = draft.model.trim() || imageProviderPreset(provider).defaultModel;
    const image: ImageGenerationPatch = { provider, model, size: draft.size };
    if (draft.apiKey.trim()) image.apiKey = draft.apiKey.trim();
    // Saving over a different provider drops the key that belonged to the old
    // one, so the new provider never inherits a secret it did not own.
    else if (provider !== saved.provider) image.apiKey = '';
    void patch({ image }).then(() => setRevealed(false));
    toast.success(`Image generation saved: ${imageProviderPreset(provider).label} / ${model}`);
  }, [draft, patch, saved.provider]);

  // Saved on its own: clearing the key must not submit half-edited fields.
  const clearKey = useCallback(() => {
    void patch({ image: { apiKey: '' } });
    setDraft((d) => ({ ...d, apiKey: '' }));
    toast.success(`${imageProviderPreset(draft.provider).label} image key cleared`);
  }, [draft.provider, patch]);

  return (
    <form
      className="grid min-w-0 grid-cols-2 gap-3 rounded-2xl border border-line bg-raised p-4 max-md:grid-cols-1"
      onSubmit={(e) => { e.preventDefault(); save(); }}
    >
      <Field label="Provider" htmlFor="imagegen-provider" hint="Where image requests are sent.">
        <Select
          value={draft.provider}
          onValueChange={(value) => {
            const provider = imageProviderPreset(value).id;
            setRevealed(false);
            setDraft((d) => ({
              ...d,
              provider,
              model: modelForProviderSwitch(provider, d.model, d.provider),
              apiKey: '',
            }));
          }}
        >
          <SelectTrigger id="imagegen-provider" aria-label="Image provider"><SelectValue /></SelectTrigger>
          <SelectContent>
            {IMAGE_PROVIDERS.map((p) => <SelectItem key={p.id} value={p.id}>{p.label}</SelectItem>)}
          </SelectContent>
        </Select>
      </Field>

      <Field label="Size" htmlFor="imagegen-size" hint="WxH. Providers that want a ratio get the closest one.">
        <Input
          id="imagegen-size"
          value={draft.size}
          placeholder="1024x1024"
          spellCheck={false}
          autoComplete="off"
          onChange={(e) => setDraft((d) => ({ ...d, size: e.target.value }))}
        />
      </Field>

      <Field label="Model id" htmlFor="imagegen-model" hint={`Any image model ${preset.label} exposes.`} className="col-span-full">
        <Input
          id="imagegen-model"
          list="imagegen-model-options"
          value={draft.model}
          placeholder={preset.defaultModel}
          spellCheck={false}
          autoComplete="off"
          onChange={(e) => setDraft((d) => ({ ...d, model: e.target.value }))}
        />
        <datalist id="imagegen-model-options">
          {preset.models.map((m) => <option key={m} value={m} />)}
        </datalist>
      </Field>

      <Field label="API key" htmlFor="imagegen-key" hint={preset.keyHint} className="col-span-full">
        <div className="flex min-w-0 items-center gap-2">
          <Input
            id="imagegen-key"
            type={revealed ? 'text' : 'password'}
            value={draft.apiKey}
            placeholder={resolved.configured ? resolved.apiKeyMasked ?? 'key saved' : preset.keyPlaceholder}
            spellCheck={false}
            autoComplete="off"
            aria-describedby="imagegen-key-state"
            onChange={(e) => setDraft((d) => ({ ...d, apiKey: e.target.value }))}
          />
          <Button
            variant="ghost"
            size="icon"
            aria-label={revealed ? 'Hide API key' : 'Show API key'}
            aria-pressed={revealed}
            onClick={() => setRevealed((v) => !v)}
          >
            {revealed ? <EyeOff /> : <Eye />}
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Clear saved API key"
            title="Clear the saved key for this provider"
            disabled={!saved.hasApiKey}
            onClick={clearKey}
          >
            <Trash2 />
          </Button>
        </div>
      </Field>

      <div className="col-span-full flex flex-wrap items-center gap-2 border-t border-line pt-3">
        <Button type="submit" variant="primary" size="sm" disabled={!dirty}>
          <Check />Save image settings
        </Button>
        <Badge tone={resolved.configured ? 'ok' : 'warn'}>{resolved.configured ? 'key saved' : 'no key'}</Badge>
        <span id="imagegen-key-state" role="status" aria-live="polite" className="min-w-0 break-words text-xs text-faint">
          {dirty
            ? 'Unsaved changes'
            : resolved.configured
              ? `${resolved.label} / ${resolved.model} / ${resolved.apiKeyMasked ?? 'key saved'}`
              : `${resolved.label} / ${resolved.model} / no key yet`}
        </span>
        <a
          href={preset.docsUrl}
          target="_blank"
          rel="noreferrer noopener"
          className="ml-auto text-xs text-accent underline-offset-2 hover:underline"
        >
          {preset.label} docs
        </a>
      </div>
    </form>
  );
}
