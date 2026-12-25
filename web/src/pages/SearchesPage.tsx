import { useState, type FormEvent } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Loader2,
  MapPin,
  Play,
  Radar,
  Search,
  Square,
  Terminal,
  Trash2,
} from 'lucide-react';
import type { SearchJob } from '@leadhunter/shared';
import { api } from '../lib/api';
import { JobStatusBadge } from '../components/Badges';

interface SearchesPageProps {
  jobs: SearchJob[];
  onRefresh: () => void;
  onViewJobLeads: (jobId: number) => void;
  onNotify: (msg: string, tone?: 'ok' | 'error') => void;
}

const QUICK_NICHES = [
  'Clínica odontológica',
  'Clínica de estética',
  'Oficina mecânica',
  'Restaurante',
  'Pet shop',
  'Academia',
  'Imobiliária',
  'Escritório de advocacia',
  'Salão de beleza',
  'Barbearia',
];

const LAST_LOCATION_KEY = 'leadhunter_last_location';

export function SearchesPage({ jobs, onRefresh, onViewJobLeads, onNotify }: SearchesPageProps) {
  const [query, setQuery] = useState('');
  const [location, setLocation] = useState(
    () => localStorage.getItem(LAST_LOCATION_KEY) || 'Presidente Prudente, SP',
  );
  const [maxResults, setMaxResults] = useState(30);
  const [collectReviews, setCollectReviews] = useState(true);
  const [autoAudit, setAutoAudit] = useState(true);
  const [autoInsight, setAutoInsight] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [expandedLogsId, setExpandedLogsId] = useState<number | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!query.trim() || !location.trim()) return;
    setSubmitting(true);
    try {
      localStorage.setItem(LAST_LOCATION_KEY, location.trim());
      const created = await api.createJob({
        query: query.trim(),
        location: location.trim(),
        maxResults,
        collectReviews,
        autoAudit,
        autoInsight,
      });
      setExpandedLogsId(created.id);
      setQuery('');
      onRefresh();
      onNotify(`Busca "${created.query}" enviada para a fila!`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao criar busca', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancel = async (id: number) => {
    try {
      await api.cancelJob(id);
      onRefresh();
      onNotify('Cancelamento solicitado.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao cancelar', 'error');
    }
  };

  const handleDelete = async (id: number) => {
    try {
      await api.deleteJob(id);
      onRefresh();
      onNotify('Registro da busca removido (os leads coletados permanecem no radar).');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao remover', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Buscas no Google Maps</h1>
        <p className="text-sm text-slate-500">
          Pesquise qualquer nicho em qualquer cidade. A fila roda 1 scraper por vez para manter a VPS leve.
        </p>
      </div>

      {/* New search form */}
      <form
        onSubmit={handleSubmit}
        className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4"
      >
        <div className="grid md:grid-cols-12 gap-4">
          <div className="md:col-span-5">
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Nicho / Palavra-chave
            </label>
            <div className="relative">
              <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                required
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Ex.: clínica odontológica, oficina mecânica..."
                className="w-full rounded-xl border border-slate-300 pl-9 pr-3 py-2.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="md:col-span-5">
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Cidade / Região / Bairro
            </label>
            <div className="relative">
              <MapPin className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                required
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="Ex.: Presidente Prudente, SP"
                className="w-full rounded-xl border border-slate-300 pl-9 pr-3 py-2.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="md:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">Limite</label>
            <select
              value={maxResults}
              onChange={(e) => setMaxResults(Number(e.target.value))}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
            >
              {[10, 20, 30, 50, 80, 120, 150].map((n) => (
                <option key={n} value={n}>
                  {n} locais
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Quick niche chips */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-medium text-slate-400 mr-1">Sugestões:</span>
          {QUICK_NICHES.map((niche) => (
            <button
              key={niche}
              type="button"
              onClick={() => setQuery(niche)}
              className="rounded-full bg-slate-100 hover:bg-indigo-100 hover:text-indigo-700 px-2.5 py-1 text-xs font-medium text-slate-600 transition cursor-pointer"
            >
              {niche}
            </button>
          ))}
        </div>

        {/* Options */}
        <div className="flex flex-wrap gap-x-6 gap-y-2 pt-2 border-t border-slate-100">
          <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={collectReviews}
              onChange={(e) => setCollectReviews(e.target.checked)}
              className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
            />
            Coletar avaliações recentes (detecta dores de atendimento/WhatsApp)
          </label>
          <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={autoAudit}
              onChange={(e) => setAutoAudit(e.target.checked)}
              className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
            />
            Auditar sites automaticamente (SSL, Mobile, WhatsApp, Pixel)
          </label>
          <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={autoInsight}
              onChange={(e) => setAutoInsight(e.target.checked)}
              className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
            />
            Gerar insights IA via OmniRoute nos leads quentes
          </label>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition cursor-pointer"
          >
            {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
            Iniciar coleta
          </button>
        </div>
      </form>

      {/* Jobs history */}
      <div className="space-y-3">
        <h2 className="text-sm font-bold text-slate-800">Fila e histórico de buscas ({jobs.length})</h2>

        {jobs.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white py-12 text-center text-sm text-slate-500">
            Nenhuma busca executada ainda. Escolha um nicho acima e clique em <strong>Iniciar coleta</strong>.
          </div>
        ) : (
          jobs.map((job) => {
            const expanded = expandedLogsId === job.id || job.status === 'RUNNING';
            return (
              <div
                key={job.id}
                className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3"
              >
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-bold text-slate-900">
                        #{job.id} · {job.query}
                      </span>
                      <span className="text-xs text-slate-500">em {job.location}</span>
                      <JobStatusBadge status={job.status} />
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5">{job.currentStep}</div>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    {job.savedCount > 0 && (
                      <button
                        onClick={() => onViewJobLeads(job.id)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 px-3 py-1.5 text-xs font-semibold text-indigo-700 cursor-pointer"
                      >
                        <Radar className="h-3.5 w-3.5" /> Ver {job.savedCount} leads
                      </button>
                    )}
                    {(job.status === 'RUNNING' || job.status === 'QUEUED') && (
                      <button
                        onClick={() => handleCancel(job.id)}
                        className="inline-flex items-center gap-1 rounded-lg bg-rose-50 hover:bg-rose-100 px-3 py-1.5 text-xs font-semibold text-rose-700 cursor-pointer"
                      >
                        <Square className="h-3.5 w-3.5" /> Cancelar
                      </button>
                    )}
                    {job.status !== 'RUNNING' && (
                      <button
                        onClick={() => handleDelete(job.id)}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-rose-600 cursor-pointer"
                        title="Remover registro do histórico"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                    <button
                      onClick={() => setExpandedLogsId(expandedLogsId === job.id ? null : job.id)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
                    >
                      <Terminal className="h-3.5 w-3.5" /> Logs
                      {expanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                    </button>
                  </div>
                </div>

                {/* Progress bar + counters */}
                <div className="space-y-1.5">
                  <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className={`h-full transition-all duration-300 ${
                        job.status === 'FAILED'
                          ? 'bg-rose-500'
                          : job.status === 'CANCELLED'
                            ? 'bg-amber-500'
                            : job.status === 'COMPLETED'
                              ? 'bg-emerald-500'
                              : 'bg-indigo-600'
                      }`}
                      style={{ width: `${job.progressPercent}%` }}
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-between text-[11px] text-slate-500 gap-2">
                    <div className="flex flex-wrap gap-3">
                      <span>Encontrados: <strong className="text-slate-700">{job.foundCount}</strong></span>
                      <span>Salvos: <strong className="text-slate-700">{job.savedCount}</strong></span>
                      <span>Auditados: <strong className="text-slate-700">{job.auditedCount}</strong></span>
                      <span>Insights IA: <strong className="text-slate-700">{job.insightCount}</strong></span>
                    </div>
                    <span>{new Date(job.createdAt).toLocaleString('pt-BR')}</span>
                  </div>
                </div>

                {job.errorMessage && (
                  <div className="rounded-lg bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-800">
                    {job.errorMessage}
                  </div>
                )}

                {expanded && job.logs.length > 0 && (
                  <div className="rounded-xl bg-slate-950 text-slate-200 p-3 font-mono text-[11px] max-h-48 overflow-y-auto space-y-1">
                    {job.logs.map((entry, idx) => (
                      <div key={idx} className="flex gap-2">
                        <span className="text-slate-500 shrink-0">
                          {new Date(entry.timestamp).toLocaleTimeString('pt-BR')}
                        </span>
                        <span
                          className={
                            entry.level === 'error'
                              ? 'text-rose-400'
                              : entry.level === 'warn'
                                ? 'text-amber-300'
                                : 'text-slate-200'
                          }
                        >
                          {entry.message}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
