import { useEffect, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  Cpu,
  Eye,
  EyeOff,
  Loader2,
  RefreshCw,
  Save,
  Sliders,
  UserCheck,
  XCircle,
} from 'lucide-react';
import type { AppSettings, LlmModelInfo, LlmTestResult, ScoringWeights } from '@leadhunter/shared';
import { api } from '../lib/api';

interface SettingsPageProps {
  onNotify: (msg: string, tone?: 'ok' | 'error') => void;
}

const WEIGHT_LABELS: Array<{ key: keyof ScoringWeights; label: string }> = [
  { key: 'noWebsite', label: 'Sem site cadastrado' },
  { key: 'socialOnlyWebsite', label: 'Só Instagram / Linktree / Agregador' },
  { key: 'brokenOrSlowWebsite', label: 'Site fora do ar, lento ou antigo' },
  { key: 'noSslOrMobile', label: 'Sem HTTPS ou não responsivo' },
  { key: 'automationPainInReviews', label: 'Dor de WhatsApp/agendamento nas reviews' },
  { key: 'noWhatsappOrBooking', label: 'Sem botão WhatsApp / agendamento' },
  { key: 'activeBusiness', label: 'Negócio ativo (telefone + avaliações)' },
  { key: 'goodRating', label: 'Boa reputação (4.2★+)' },
  { key: 'highReviewVolume', label: 'Alto volume de clientes (40+ reviews)' },
  { key: 'hasAdsOrPixel', label: 'Usa Meta Pixel / Analytics (já investe)' },
];

export function SettingsPage({ onNotify }: SettingsPageProps) {
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [showKey, setShowKey] = useState(false);

  const [testingLlm, setTestingLlm] = useState(false);
  const [testResult, setTestResult] = useState<LlmTestResult | null>(null);
  const [loadingModels, setLoadingModels] = useState(false);
  const [models, setModels] = useState<LlmModelInfo[]>([]);

  useEffect(() => {
    api
      .getSettings()
      .then((s) => setSettings(s))
      .catch((err) => onNotify(err instanceof Error ? err.message : 'Erro ao carregar configurações', 'error'))
      .finally(() => setLoading(false));
  }, [onNotify]);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    setSaving(true);
    try {
      const updated = await api.saveSettings(settings);
      setSettings(updated);
      onNotify('Configurações salvas e scores recalculados!');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao salvar', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleTestOmniroute = async () => {
    if (!settings) return;
    setTestingLlm(true);
    setTestResult(null);
    try {
      const res = await api.testLlm(settings.llmBaseUrl, settings.llmApiKey);
      setTestResult(res);
      if (res.ok && res.sampleModels.length > 0 && models.length === 0) {
        setModels(res.sampleModels.map((id) => ({ id })));
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao testar conexão', 'error');
    } finally {
      setTestingLlm(false);
    }
  };

  const handleLoadModels = async () => {
    if (!settings) return;
    setLoadingModels(true);
    try {
      const res = await api.listLlmModels(settings.llmBaseUrl, settings.llmApiKey);
      setModels(res.models);
      if (res.models.length > 0 && !settings.llmModel) {
        setSettings({ ...settings, llmModel: res.models[0].id });
      }
      onNotify(`${res.models.length} modelo(s) carregado(s) do OmniRoute.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Não foi possível buscar modelos do OmniRoute', 'error');
    } finally {
      setLoadingModels(false);
    }
  };

  if (loading || !settings) {
    return (
      <div className="py-12 text-center text-slate-400">
        <Loader2 className="h-5 w-5 animate-spin inline mr-2" /> Carregando configurações...
      </div>
    );
  }

  return (
    <form onSubmit={handleSave} className="space-y-6 max-w-4xl">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Configurações</h1>
          <p className="text-sm text-slate-500">
            Configure o OmniRoute local, seu perfil comercial para os prompts e os pesos do Score.
          </p>
        </div>
        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 px-5 py-2.5 text-sm font-semibold text-white shadow-sm cursor-pointer"
        >
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
          Salvar tudo
        </button>
      </div>

      {/* OmniRoute / LLM */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Cpu className="h-4 w-4 text-indigo-600" />
          <h2 className="text-sm font-bold text-slate-900">OmniRoute / Provedor de IA (OpenAI-Compatible)</h2>
        </div>

        <p className="text-xs text-slate-500">
          Aponte para o endereço do seu <strong>OmniRoute</strong> (ex.: IP Tailscale do servidor de casa{' '}
          <code className="rounded bg-slate-100 px-1.5 py-0.5 text-slate-700">http://100.x.x.x:20128/v1</code>).
          A chave API é opcional caso seu OmniRoute local não exija autenticação.
        </p>

        <div className="grid sm:grid-cols-2 gap-4 text-xs">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Base URL do OmniRoute</label>
            <input
              type="text"
              value={settings.llmBaseUrl}
              onChange={(e) => setSettings({ ...settings, llmBaseUrl: e.target.value })}
              placeholder="http://100.x.x.x:20128/v1"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-slate-900"
            />
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">API Key (opcional)</label>
            <div className="relative">
              <input
                type={showKey ? 'text' : 'password'}
                value={settings.llmApiKey}
                onChange={(e) => setSettings({ ...settings, llmApiKey: e.target.value })}
                placeholder="Deixe vazio se keyless"
                className="w-full rounded-lg border border-slate-300 pl-3 pr-9 py-2 text-slate-900"
              />
              <button
                type="button"
                onClick={() => setShowKey((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                {showKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">Modelo no OmniRoute</label>
            <div className="flex gap-2">
              <input
                type="text"
                list="omniroute-models-list"
                value={settings.llmModel}
                onChange={(e) => setSettings({ ...settings, llmModel: e.target.value })}
                placeholder="Ex.: gemini/gemini-2.5-flash ou openai/gpt-4o-mini"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-slate-900"
              />
              <datalist id="omniroute-models-list">
                {models.map((m) => (
                  <option key={m.id} value={m.id} />
                ))}
              </datalist>
            </div>
            {models.length > 0 && (
              <select
                value={settings.llmModel}
                onChange={(e) => setSettings({ ...settings, llmModel: e.target.value })}
                className="mt-1.5 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-700"
              >
                <option value="">Selecionar modelo listado ({models.length})...</option>
                {models.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.id}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Score mínimo para IA automática ({settings.llmAutoMinScore})
            </label>
            <input
              type="range"
              min={0}
              max={95}
              step={5}
              value={settings.llmAutoMinScore}
              onChange={(e) => setSettings({ ...settings, llmAutoMinScore: Number(e.target.value) })}
              className="w-full accent-indigo-600 mt-2"
            />
            <p className="text-[11px] text-slate-400">
              Usado quando você marca "Gerar insights IA" na criação da busca.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handleTestOmniroute}
            disabled={testingLlm}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 cursor-pointer"
          >
            {testingLlm ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
            Testar conexão
          </button>
          <button
            type="button"
            onClick={handleLoadModels}
            disabled={loadingModels}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
          >
            {loadingModels ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Cpu className="h-3.5 w-3.5" />}
            Carregar modelos (/v1/models)
          </button>
        </div>

        {testResult && (
          <div
            className={`rounded-xl border p-3 text-xs flex items-start gap-2 ${
              testResult.ok
                ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                : 'border-rose-200 bg-rose-50 text-rose-900'
            }`}
          >
            {testResult.ok ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
            ) : (
              <XCircle className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
            )}
            <div>
              <div className="font-semibold">{testResult.message}</div>
              {testResult.sampleModels.length > 0 && (
                <div className="mt-1 text-[11px] opacity-80">
                  Exemplos: {testResult.sampleModels.join(', ')}
                </div>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Seller profile */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
        <div className="flex items-center gap-2">
          <UserCheck className="h-4 w-4 text-indigo-600" />
          <h2 className="text-sm font-bold text-slate-900">Seu Perfil Comercial (usado nos prompts da IA)</h2>
        </div>

        <div className="grid sm:grid-cols-3 gap-3 text-xs">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Seu nome</label>
            <input
              type="text"
              value={settings.sellerProfile.sellerName}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  sellerProfile: { ...settings.sellerProfile, sellerName: e.target.value },
                })
              }
              className="w-full rounded-lg border border-slate-300 px-3 py-2"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Agência / Marca (opcional)</label>
            <input
              type="text"
              value={settings.sellerProfile.agencyName}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  sellerProfile: { ...settings.sellerProfile, agencyName: e.target.value },
                })
              }
              placeholder="Deixe vazio se independente"
              className="w-full rounded-lg border border-slate-300 px-3 py-2"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Cidade base</label>
            <input
              type="text"
              value={settings.sellerProfile.cityBase}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  sellerProfile: { ...settings.sellerProfile, cityBase: e.target.value },
                })
              }
              className="w-full rounded-lg border border-slate-300 px-3 py-2"
            />
          </div>
        </div>

        <div className="grid sm:grid-cols-2 gap-3 text-xs">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Serviços que você oferece</label>
            <textarea
              rows={3}
              value={settings.sellerProfile.servicesOffered}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  sellerProfile: { ...settings.sellerProfile, servicesOffered: e.target.value },
                })
              }
              className="w-full rounded-lg border border-slate-300 p-2.5"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Tom de voz na abordagem</label>
            <textarea
              rows={3}
              value={settings.sellerProfile.toneOfVoice}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  sellerProfile: { ...settings.sellerProfile, toneOfVoice: e.target.value },
                })
              }
              className="w-full rounded-lg border border-slate-300 p-2.5"
            />
          </div>
        </div>
      </section>

      {/* PageSpeed */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3 text-xs">
        <h2 className="text-sm font-bold text-slate-900">Google PageSpeed Insights (opcional)</h2>
        <label className="inline-flex items-center gap-2 text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={settings.enablePagespeed}
            onChange={(e) => setSettings({ ...settings, enablePagespeed: e.target.checked })}
          />
          Consultar nota real de Performance Mobile e SEO na API gratuita do Google PageSpeed durante auditorias
          (deixa a auditoria ~5–10s mais lenta por site)
        </label>
        {settings.enablePagespeed && (
          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              PageSpeed API Key (opcional — evita rate-limit em grandes lotes)
            </label>
            <input
              type="text"
              value={settings.pagespeedApiKey}
              onChange={(e) => setSettings({ ...settings, pagespeedApiKey: e.target.value })}
              placeholder="Opcional"
              className="w-full max-w-md rounded-lg border border-slate-300 px-3 py-2"
            />
          </div>
        )}
      </section>

      {/* Scoring Weights */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Sliders className="h-4 w-4 text-indigo-600" />
          <h2 className="text-sm font-bold text-slate-900">Pesos do Score de Oportunidade (0–100)</h2>
        </div>

        <div className="grid sm:grid-cols-2 gap-3 text-xs">
          {WEIGHT_LABELS.map(({ key, label }) => (
            <div key={key} className="flex items-center justify-between gap-3 rounded-lg border border-slate-100 bg-slate-50 px-3 py-2">
              <span className="text-slate-700">{label}</span>
              <input
                type="number"
                min={0}
                max={60}
                value={settings.scoringWeights[key]}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    scoringWeights: {
                      ...settings.scoringWeights,
                      [key]: Number(e.target.value),
                    },
                  })
                }
                className="w-16 rounded border border-slate-300 bg-white px-2 py-1 text-right font-bold tabular-nums"
              />
            </div>
          ))}
        </div>
      </section>
    </form>
  );
}
