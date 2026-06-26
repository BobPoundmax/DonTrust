import { useEffect, useState } from 'react';
import type {
  AiSettingsDto,
  AiProviderStatusDto,
  ArbitrationTier,
  CuratedModelOption,
  TierArbiterModels,
  UpdateAiSettingsRequest,
} from '@dontrust/shared';
import { api } from '../api/client';

const TIERS: ArbitrationTier[] = ['compact', 'standard', 'premium'];
const ARBITER_FIELDS = ['gaston', 'german', 'clemon'] as const;
const ARBITER_LABELS: Record<(typeof ARBITER_FIELDS)[number], string> = {
  gaston: 'Gastón (OpenAI)',
  german: 'Germán (Google)',
  clemon: 'Clemón (Anthropic)',
};

function ModelSelect({
  label,
  value,
  models,
  onChange,
}: {
  label: string;
  value: string;
  models: CuratedModelOption[];
  onChange: (slug: string) => void;
}) {
  return (
    <label className="field">
      <span>{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        {models.map((m) => (
          <option key={m.slug} value={m.slug}>
            {m.label} ({m.slug})
          </option>
        ))}
      </select>
    </label>
  );
}

export function AiSettingsPanel({ token }: { token: string }) {
  const [settings, setSettings] = useState<AiSettingsDto | null>(null);
  const [models, setModels] = useState<CuratedModelOption[]>([]);
  const [status, setStatus] = useState<AiProviderStatusDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const load = async () => {
    const [ai, st] = await Promise.all([api.getAiSettings(token), api.getAiStatus(token)]);
    setSettings(ai.settings);
    setModels(ai.curatedModels);
    setStatus(st);
  };

  useEffect(() => {
    load()
      .catch((e) => setError(e instanceof Error ? e.message : 'Failed to load AI settings'))
      .finally(() => setLoading(false));
  }, [token]);

  const patch = (partial: UpdateAiSettingsRequest) => {
    if (!settings) return;
    setSettings({ ...settings, ...partial });
  };

  const patchArbiterModel = (
    tier: ArbitrationTier,
    field: (typeof ARBITER_FIELDS)[number],
    slug: string,
  ) => {
    if (!settings) return;
    const arbiterModels: TierArbiterModels = {
      ...settings.arbiterModels,
      [tier]: { ...settings.arbiterModels[tier], [field]: slug },
    };
    setSettings({ ...settings, arbiterModels });
  };

  const save = async () => {
    if (!settings) return;
    setSaving(true);
    setError(null);
    setSaved(false);
    try {
      const res = await api.patchAiSettings(token, {
        tierCompactMax: settings.tierCompactMax,
        tierStandardMax: settings.tierStandardMax,
        unanimousTolerancePercent: settings.unanimousTolerancePercent,
        summaryModel: settings.summaryModel,
        summaryPrompt: settings.summaryPrompt,
        moderationModel: settings.moderationModel,
        moderationPrompt: settings.moderationPrompt,
        deadlineModel: settings.deadlineModel,
        deadlinePrompt: settings.deadlinePrompt,
        arbiterSystemPrompt: settings.arbiterSystemPrompt,
        arbiterModels: settings.arbiterModels,
      });
      setSettings(res.settings);
      setModels(res.curatedModels);
      setSaved(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  const refreshStatus = async () => {
    const st = await api.getAiStatus(token);
    setStatus(st);
  };

  if (loading) return <p className="muted">Loading AI settings…</p>;
  if (!settings) return <p className="error-text">{error ?? 'AI settings unavailable'}</p>;

  return (
    <div className="stack">
      <h2>AI configuration</h2>
      <p className="muted">Models and prompts for chat monitoring and dispute arbiters (OpenRouter).</p>

      <div className="card">
        <strong>Provider status</strong>
        {status && (
          <p className="muted">
            Configured: {status.configured ? 'yes' : 'no'} · Healthy: {status.healthy ? 'yes' : 'no'}
            {status.lastError && <> · Last error: {status.lastError}</>}
          </p>
        )}
        <button type="button" className="btn" onClick={() => void refreshStatus()}>
          Test connection
        </button>
      </div>

      <div className="card">
        <strong>Arbitration tiers (deal amount, USDT ≈ TON)</strong>
        <label className="field">
          <span>Compact max</span>
          <input
            type="number"
            min={1}
            value={settings.tierCompactMax}
            onChange={(e) => patch({ tierCompactMax: Number(e.target.value) })}
          />
        </label>
        <label className="field">
          <span>Standard max</span>
          <input
            type="number"
            min={100}
            value={settings.tierStandardMax}
            onChange={(e) => patch({ tierStandardMax: Number(e.target.value) })}
          />
        </label>
        <label className="field">
          <span>Unanimous tolerance (%)</span>
          <input
            type="number"
            min={0}
            max={50}
            value={settings.unanimousTolerancePercent}
            onChange={(e) => patch({ unanimousTolerancePercent: Number(e.target.value) })}
          />
        </label>
      </div>

      <div className="card">
        <strong>Chat monitoring</strong>
        <ModelSelect
          label="Summary model"
          value={settings.summaryModel}
          models={models}
          onChange={(slug) => patch({ summaryModel: slug })}
        />
        <label className="field">
          <span>Summary prompt</span>
          <textarea
            rows={6}
            value={settings.summaryPrompt}
            onChange={(e) => patch({ summaryPrompt: e.target.value })}
          />
        </label>
        <ModelSelect
          label="Moderation model"
          value={settings.moderationModel}
          models={models}
          onChange={(slug) => patch({ moderationModel: slug })}
        />
        <label className="field">
          <span>Moderation prompt</span>
          <textarea
            rows={4}
            value={settings.moderationPrompt}
            onChange={(e) => patch({ moderationPrompt: e.target.value })}
          />
        </label>
        <ModelSelect
          label="Deadline detect model"
          value={settings.deadlineModel}
          models={models}
          onChange={(slug) => patch({ deadlineModel: slug })}
        />
        <label className="field">
          <span>Deadline detect prompt</span>
          <textarea
            rows={4}
            value={settings.deadlinePrompt}
            onChange={(e) => patch({ deadlinePrompt: e.target.value })}
          />
        </label>
      </div>

      <div className="card">
        <strong>Arbiter system prompt</strong>
        <p className="muted">Use {'{arbiterName}'} for Gastón / Germán / Clemón.</p>
        <textarea
          rows={10}
          value={settings.arbiterSystemPrompt}
          onChange={(e) => patch({ arbiterSystemPrompt: e.target.value })}
        />
      </div>

      {TIERS.map((tier) => (
        <div className="card" key={tier}>
          <strong>{tier.charAt(0).toUpperCase() + tier.slice(1)} tier models</strong>
          {ARBITER_FIELDS.map((field) => (
            <ModelSelect
              key={field}
              label={ARBITER_LABELS[field]}
              value={settings.arbiterModels[tier][field]}
              models={models.filter((m) =>
                field === 'gaston'
                  ? m.provider === 'openai'
                  : field === 'german'
                    ? m.provider === 'google'
                    : m.provider === 'anthropic',
              )}
              onChange={(slug) => patchArbiterModel(tier, field, slug)}
            />
          ))}
        </div>
      ))}

      {error && <p className="error-text">{error}</p>}
      {saved && <p className="success-text">AI settings saved.</p>}
      <button type="button" className="btn primary" disabled={saving} onClick={() => void save()}>
        {saving ? 'Saving…' : 'Save AI settings'}
      </button>
    </div>
  );
}
