import { useEffect, useState, type FormEvent } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  FolderCheck,
  Loader2,
  MessageCircle,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import {
  CRM_STATUSES,
  CRM_STATUS_LABELS,
  OPPORTUNITY_LABELS,
  OPPORTUNITY_TYPES,
  WEBSITE_KINDS,
  WEBSITE_KIND_LABELS,
  type CrmStatus,
  type LeadFilters,
  type OpportunityType,
  type PaginatedLeads,
  type WebsiteKind,
} from '@leadhunter/shared';
import { api } from '../lib/api';
import { OpportunityBadge, ScoreBadge, WebsiteKindBadge } from '../components/Badges';

interface LeadsPageProps {
  filters: LeadFilters;
  onChangeFilters: (next: LeadFilters) => void;
  refreshTrigger: number;
  onOpenLead: (id: number) => void;
  onNotify: (msg: string, tone?: 'ok' | 'error') => void;
}

export function LeadsPage({
  filters,
  onChangeFilters,
  refreshTrigger,
  onOpenLead,
  onNotify,
}: LeadsPageProps) {
  const [data, setData] = useState<PaginatedLeads | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [batchBusy, setBatchBusy] = useState(false);
  const [showManualModal, setShowManualModal] = useState(false);

  const [searchDraft, setSearchDraft] = useState(filters.search || '');

  useEffect(() => {
    setSearchDraft(filters.search || '');
  }, [filters.search]);

  useEffect(() => {
    const timer = setTimeout(() => {
      if ((filters.search || '') !== searchDraft) {
        onChangeFilters({ ...filters, search: searchDraft || undefined, page: 1 });
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [searchDraft]);

  const loadLeads = async () => {
    setLoading(true);
    try {
      const res = await api.listLeads(filters);
      setData(res);
      setSelectedIds((prev) => prev.filter((id) => res.items.some((i) => i.id === id)));
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao listar leads', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadLeads();
  }, [filters, refreshTrigger]);

  const toggleSelect = (id: number) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const toggleSelectAll = () => {
    if (!data) return;
    if (selectedIds.length === data.items.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(data.items.map((l) => l.id));
    }
  };

  const handleInlineStatus = async (id: number, status: CrmStatus) => {
    try {
      await api.updateLead(id, { crmStatus: status });
      void loadLeads();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao atualizar status', 'error');
    }
  };

  const handleBatchAudit = async () => {
    if (selectedIds.length === 0) return;
    setBatchBusy(true);
    try {
      const res = await api.batchAudit(selectedIds);
      onNotify(`Auditoria concluída: ${res.succeeded} ok, ${res.failed} falha(s).`);
      setSelectedIds([]);
      void loadLeads();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro no lote', 'error');
    } finally {
      setBatchBusy(false);
    }
  };

  const handleBatchInsight = async () => {
    if (selectedIds.length === 0) return;
    setBatchBusy(true);
    try {
      const res = await api.batchInsight(selectedIds);
      onNotify(`Insights IA concluídos: ${res.succeeded} gerados, ${res.failed} falha(s).`);
      setSelectedIds([]);
      void loadLeads();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao gerar insights', 'error');
    } finally {
      setBatchBusy(false);
    }
  };

  const handleBatchStatus = async (status: CrmStatus) => {
    if (selectedIds.length === 0) return;
    setBatchBusy(true);
    try {
      await api.batchStatus(selectedIds, status);
      onNotify(`${selectedIds.length} lead(s) movidos para "${CRM_STATUS_LABELS[status]}".`);
      setSelectedIds([]);
      void loadLeads();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao atualizar lote', 'error');
    } finally {
      setBatchBusy(false);
    }
  };

  const handleBatchDelete = async () => {
    if (selectedIds.length === 0) return;
    if (!window.confirm(`Excluir ${selectedIds.length} lead(s) selecionado(s)?`)) return;
    setBatchBusy(true);
    try {
      await api.batchDelete(selectedIds);
      onNotify(`${selectedIds.length} lead(s) excluídos.`);
      setSelectedIds([]);
      void loadLeads();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao excluir', 'error');
    } finally {
      setBatchBusy(false);
    }
  };

  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Radar de Leads</h1>
          <p className="text-sm text-slate-500">
            {data ? `${data.total} comércio(s) encontrado(s) com os filtros atuais.` : 'Carregando...'}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <a
            href={api.exportCsvUrl(filters)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-700"
          >
            <Download className="h-3.5 w-3.5" /> Exportar CSV
          </a>
          <button
            onClick={() => setShowManualModal(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 px-3.5 py-2 text-xs font-semibold text-white cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" /> Lead manual
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
          <div className="lg:col-span-2 relative">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchDraft}
              onChange={(e) => setSearchDraft(e.target.value)}
              placeholder="Buscar nome, categoria, endereço..."
              className="w-full rounded-lg border border-slate-300 pl-9 pr-3 py-2 text-xs text-slate-800 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <select
            value={filters.city || 'ALL'}
            onChange={(e) =>
              onChangeFilters({
                ...filters,
                city: e.target.value === 'ALL' ? undefined : e.target.value,
                page: 1,
              })
            }
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-800"
          >
            <option value="ALL">Todas as cidades</option>
            {(data?.cities ?? []).map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <select
            value={filters.websiteKind || 'ALL'}
            onChange={(e) =>
              onChangeFilters({
                ...filters,
                websiteKind: e.target.value as WebsiteKind | 'ALL',
                page: 1,
              })
            }
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-800"
          >
            <option value="ALL">Qualquer site</option>
            {WEBSITE_KINDS.map((wk) => (
              <option key={wk} value={wk}>
                {WEBSITE_KIND_LABELS[wk]}
              </option>
            ))}
          </select>

          <select
            value={filters.opportunity || 'ALL'}
            onChange={(e) =>
              onChangeFilters({
                ...filters,
                opportunity: e.target.value as OpportunityType | 'ALL',
                page: 1,
              })
            }
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-800"
          >
            <option value="ALL">Qualquer oportunidade</option>
            {OPPORTUNITY_TYPES.map((opp) => (
              <option key={opp} value={opp}>
                {OPPORTUNITY_LABELS[opp]}
              </option>
            ))}
          </select>

          <select
            value={filters.crmStatus || 'ALL'}
            onChange={(e) =>
              onChangeFilters({
                ...filters,
                crmStatus: e.target.value as CrmStatus | 'ALL',
                page: 1,
              })
            }
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-800"
          >
            <option value="ALL">Qualquer status CRM</option>
            {CRM_STATUSES.map((st) => (
              <option key={st} value={st}>
                {CRM_STATUS_LABELS[st]}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100 text-xs">
          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex items-center gap-1.5 text-slate-600">
              <span>Score mín.:</span>
              <select
                value={filters.minScore ?? 0}
                onChange={(e) =>
                  onChangeFilters({
                    ...filters,
                    minScore: Number(e.target.value) || undefined,
                    page: 1,
                  })
                }
                className="rounded border border-slate-300 bg-white px-2 py-1 text-xs"
              >
                <option value={0}>Qualquer</option>
                <option value={40}>40+</option>
                <option value={60}>60+ (Quentes)</option>
                <option value={75}>75+ (Muito quentes)</option>
              </select>
            </label>

            <label className="inline-flex items-center gap-1.5 text-slate-600 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(filters.hasPhone)}
                onChange={(e) =>
                  onChangeFilters({ ...filters, hasPhone: e.target.checked || undefined, page: 1 })
                }
              />
              Só com telefone
            </label>

            <label className="inline-flex items-center gap-1.5 text-slate-600 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(filters.hasInsight)}
                onChange={(e) =>
                  onChangeFilters({ ...filters, hasInsight: e.target.checked || undefined, page: 1 })
                }
              />
              Só com IA
            </label>

            {filters.jobId && (
              <span className="inline-flex items-center gap-1 rounded-full bg-indigo-100 text-indigo-800 px-2.5 py-0.5 font-medium">
                Busca #{filters.jobId}
                <button
                  onClick={() => onChangeFilters({ ...filters, jobId: undefined, page: 1 })}
                  className="hover:text-indigo-950 cursor-pointer"
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <span className="text-slate-500">Ordenar:</span>
            <select
              value={filters.sortBy || 'score'}
              onChange={(e) =>
                onChangeFilters({
                  ...filters,
                  sortBy: e.target.value as LeadFilters['sortBy'],
                  page: 1,
                })
              }
              className="rounded border border-slate-300 bg-white px-2 py-1 text-xs"
            >
              <option value="score">Maior Score</option>
              <option value="reviews_count">Mais avaliações</option>
              <option value="rating">Melhor nota</option>
              <option value="updated_at">Atualizado recentemente</option>
              <option value="name">Nome (A-Z)</option>
            </select>
            <button
              onClick={() => onChangeFilters({ sortBy: 'score', sortDir: 'desc', page: 1 })}
              className="text-slate-500 hover:text-indigo-600 underline cursor-pointer"
            >
              Limpar filtros
            </button>
          </div>
        </div>
      </div>

      {/* Batch action bar */}
      {selectedIds.length > 0 && (
        <div className="rounded-xl bg-slate-900 text-white px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-semibold">{selectedIds.length} selecionado(s)</span>
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={handleBatchAudit}
              disabled={batchBusy}
              className="inline-flex items-center gap-1 rounded-lg bg-slate-700 hover:bg-slate-600 disabled:opacity-50 px-2.5 py-1.5 font-medium cursor-pointer"
            >
              {batchBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
              Auditar
            </button>
            <button
              onClick={handleBatchInsight}
              disabled={batchBusy}
              className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 px-2.5 py-1.5 font-medium cursor-pointer"
            >
              <Sparkles className="h-3.5 w-3.5" /> Gerar IA
            </button>
            <select
              defaultValue=""
              disabled={batchBusy}
              onChange={(e) => {
                if (e.target.value) {
                  void handleBatchStatus(e.target.value as CrmStatus);
                  e.target.value = '';
                }
              }}
              className="rounded-lg bg-slate-800 border border-slate-700 px-2 py-1.5 text-xs text-white"
            >
              <option value="" disabled>
                Mover status...
              </option>
              {CRM_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {CRM_STATUS_LABELS[st]}
                </option>
              ))}
            </select>
            <button
              onClick={handleBatchDelete}
              disabled={batchBusy}
              className="inline-flex items-center gap-1 rounded-lg bg-rose-600 hover:bg-rose-500 disabled:opacity-50 px-2.5 py-1.5 font-medium cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" /> Excluir
            </button>
          </div>
        </div>
      )}

      {/* Table */}
      <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                <th className="py-3 pl-4 pr-2 w-9">
                  <input
                    type="checkbox"
                    checked={Boolean(data && data.items.length > 0 && selectedIds.length === data.items.length)}
                    onChange={toggleSelectAll}
                  />
                </th>
                <th className="py-3 px-2 w-16">Score</th>
                <th className="py-3 px-3">Comércio</th>
                <th className="py-3 px-3">Site / Diagnóstico</th>
                <th className="py-3 px-3">Reputação</th>
                <th className="py-3 px-3">Oportunidade</th>
                <th className="py-3 px-3">Funil CRM</th>
                <th className="py-3 pl-2 pr-4 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {loading && !data ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-slate-400">
                    <Loader2 className="h-5 w-5 animate-spin inline mr-2" /> Carregando leads...
                  </td>
                </tr>
              ) : !data || data.items.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-slate-500">
                    Nenhum lead encontrado com esses filtros.
                  </td>
                </tr>
              ) : (
                data.items.map((lead) => (
                  <tr
                    key={lead.id}
                    className="hover:bg-slate-50/90 transition-colors group"
                  >
                    <td className="py-3 pl-4 pr-2">
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(lead.id)}
                        onChange={() => toggleSelect(lead.id)}
                      />
                    </td>
                    <td className="py-3 px-2">
                      <ScoreBadge score={lead.score} />
                    </td>
                    <td className="py-3 px-3 max-w-[260px]">
                      <button
                        onClick={() => onOpenLead(lead.id)}
                        className="text-left group-hover:text-indigo-700 cursor-pointer"
                      >
                        <div className="font-bold text-slate-900 flex items-center gap-1.5">
                          <span className="truncate">{lead.name}</span>
                          {lead.insight && (
                            <Sparkles
                              className="h-3.5 w-3.5 text-indigo-500 shrink-0"
                              aria-label="Possui insight IA"
                            />
                          )}
                          {lead.dossier && (
                            <span title="Pasta / PDF pronto">
                              <FolderCheck
                                className="h-3.5 w-3.5 text-emerald-600 shrink-0"
                                aria-label="Pasta e PDF prontos"
                              />
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate mt-0.5">
                          {[lead.category, lead.city].filter(Boolean).join(' · ') || 'Sem categoria'}
                        </div>
                        {lead.phone && (
                          <div className="text-[11px] text-slate-600 font-medium mt-0.5">{lead.phone}</div>
                        )}
                      </button>
                    </td>
                    <td className="py-3 px-3">
                      <div className="space-y-1">
                        <WebsiteKindBadge kind={lead.websiteKind} reachable={lead.audit?.isReachable} />
                        {lead.audit && lead.audit.issues.length > 0 && (
                          <div className="text-[11px] text-slate-500 truncate max-w-[220px]" title={lead.audit.issues[0]}>
                            {lead.audit.issues[0]}
                          </div>
                        )}
                      </div>
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      {lead.rating !== null ? (
                        <div className="flex items-center gap-1 font-semibold text-slate-800">
                          <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                          <span>{lead.rating.toFixed(1)}</span>
                          <span className="text-slate-400 font-normal">({lead.reviewsCount})</span>
                        </div>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <OpportunityBadge type={lead.primaryOpportunity} />
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <select
                        value={lead.crmStatus}
                        onChange={(e) => handleInlineStatus(lead.id, e.target.value as CrmStatus)}
                        className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:border-slate-300"
                      >
                        {CRM_STATUSES.map((st) => (
                          <option key={st} value={st}>
                            {CRM_STATUS_LABELS[st]}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-3 pl-2 pr-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        {lead.whatsappUrl && (
                          <a
                            href={lead.whatsappUrl}
                            target="_blank"
                            rel="noreferrer"
                            title="Abrir WhatsApp"
                            className="rounded-lg p-1.5 text-emerald-600 hover:bg-emerald-50"
                          >
                            <MessageCircle className="h-4 w-4" />
                          </a>
                        )}
                        {lead.mapsUrl && (
                          <a
                            href={lead.mapsUrl}
                            target="_blank"
                            rel="noreferrer"
                            title="Abrir no Google Maps"
                            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
                          >
                            <ExternalLink className="h-4 w-4" />
                          </a>
                        )}
                        <button
                          onClick={() => onOpenLead(lead.id)}
                          className="rounded-lg bg-slate-100 hover:bg-indigo-600 hover:text-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 transition cursor-pointer"
                        >
                          Abrir
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {data && data.total > data.pageSize && (
          <div className="flex items-center justify-between border-t border-slate-200 px-4 py-3 text-xs text-slate-600">
            <span>
              Página <strong>{data.page}</strong> de <strong>{totalPages}</strong> ({data.total} leads)
            </span>
            <div className="flex items-center gap-1.5">
              <button
                disabled={data.page <= 1}
                onClick={() => onChangeFilters({ ...filters, page: data.page - 1 })}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1 disabled:opacity-40 hover:bg-slate-50 cursor-pointer"
              >
                <ChevronLeft className="h-3.5 w-3.5" /> Anterior
              </button>
              <button
                disabled={data.page >= totalPages}
                onClick={() => onChangeFilters({ ...filters, page: data.page + 1 })}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1 disabled:opacity-40 hover:bg-slate-50 cursor-pointer"
              >
                Próxima <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>

      {showManualModal && (
        <ManualLeadModal
          onClose={() => setShowManualModal(false)}
          onCreated={(leadId) => {
            setShowManualModal(false);
            void loadLeads();
            onOpenLead(leadId);
          }}
          onNotify={onNotify}
        />
      )}
    </div>
  );
}

function ManualLeadModal({
  onClose,
  onCreated,
  onNotify,
}: {
  onClose: () => void;
  onCreated: (leadId: number) => void;
  onNotify: (msg: string, tone?: 'ok' | 'error') => void;
}) {
  const [name, setName] = useState('');
  const [category, setCategory] = useState('');
  const [city, setCity] = useState('Presidente Prudente - SP');
  const [phone, setPhone] = useState('');
  const [websiteUrl, setWebsiteUrl] = useState('');
  const [notes, setNotes] = useState('');
  const [runAudit, setRunAudit] = useState(true);
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const created = await api.createManualLead({
        name,
        category: category || undefined,
        city: city || undefined,
        phone: phone || undefined,
        websiteUrl: websiteUrl || undefined,
        notes: notes || undefined,
        runAudit,
      });
      onNotify(`Lead "${created.name}" adicionado!`);
      onCreated(created.id);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao criar lead', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl space-y-3"
      >
        <div className="flex items-center justify-between">
          <h3 className="font-bold text-slate-900">Adicionar lead manualmente</h3>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-700 cursor-pointer">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-2.5 text-xs">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Nome do comércio *</label>
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ex.: Clínica Odonto Sorriso"
              className="w-full rounded-lg border border-slate-300 px-3 py-2"
            />
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Categoria</label>
              <input
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                placeholder="Ex.: Odontologia"
                className="w-full rounded-lg border border-slate-300 px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Cidade</label>
              <input
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Telefone / WhatsApp</label>
              <input
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="(18) 99999-9999"
                className="w-full rounded-lg border border-slate-300 px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Site ou Instagram</label>
              <input
                value={websiteUrl}
                onChange={(e) => setWebsiteUrl(e.target.value)}
                placeholder="https://..."
                className="w-full rounded-lg border border-slate-300 px-3 py-2"
              />
            </div>
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Observações</label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2"
            />
          </div>
          <label className="inline-flex items-center gap-2 text-slate-700 cursor-pointer">
            <input type="checkbox" checked={runAudit} onChange={(e) => setRunAudit(e.target.checked)} />
            Auditar site automaticamente ao salvar
          </label>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-300 px-3.5 py-2 text-xs font-semibold text-slate-700 cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 px-4 py-2 text-xs font-semibold text-white cursor-pointer"
          >
            {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Salvar lead
          </button>
        </div>
      </form>
    </div>
  );
}
