import {
  ArrowRight,
  BellRing,
  Flame,
  FolderCheck,
  Radar,
  Search,
  Sparkles,
  Star,
} from 'lucide-react';
import {
  CRM_STATUSES,
  CRM_STATUS_LABELS,
  OPPORTUNITY_LABELS,
  OPPORTUNITY_TYPES,
  type CrmStatus,
  type DashboardStats,
  type LeadFilters,
  type OpportunityType,
} from '@leadhunter/shared';
import { JobStatusBadge, OpportunityBadge, ScoreBadge, WebsiteKindBadge } from '../components/Badges';

interface DashboardPageProps {
  stats: DashboardStats | null;
  loading: boolean;
  onOpenLead: (id: number) => void;
  onJumpToLeads: (filters: LeadFilters) => void;
  onGoToSearches: () => void;
}

export function DashboardPage({
  stats,
  loading,
  onOpenLead,
  onJumpToLeads,
  onGoToSearches,
}: DashboardPageProps) {
  if (loading || !stats) {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-24 rounded-2xl bg-white border border-slate-200 animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Visão Geral</h1>
          <p className="text-sm text-slate-500">
            Resumo das oportunidades de sites e automações mapeadas no Google Maps.
          </p>
        </div>
        <button
          onClick={onGoToSearches}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition cursor-pointer"
        >
          <Search className="h-4 w-4" /> Nova busca no Maps
        </button>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard
          title="Total de Leads"
          value={stats.totalLeads}
          sub={`${stats.auditedLeads} auditados`}
          icon={Radar}
          accent="indigo"
          onClick={() => onJumpToLeads({})}
        />
        <KpiCard
          title="Quentes sem Contato"
          value={stats.hotLeadsUncontacted}
          sub="Score 60+ (Novo/Analisado)"
          icon={Flame}
          accent="emerald"
          onClick={() => onJumpToLeads({ minScore: 60, crmStatus: 'ANALYZED' })}
        />
        <KpiCard
          title="Insights IA Prontos"
          value={stats.leadsWithInsight}
          sub="Gerados via OmniRoute"
          icon={Sparkles}
          accent="violet"
          onClick={() => onJumpToLeads({ hasInsight: true })}
        />
        <KpiCard
          title="Follow-ups Pendentes"
          value={stats.overdueFollowups}
          sub={stats.activeJobs > 0 ? `${stats.activeJobs} busca(s) ativa(s)` : 'Nenhuma busca rodando'}
          icon={BellRing}
          accent={stats.overdueFollowups > 0 ? 'amber' : 'slate'}
          onClick={() => onJumpToLeads({ crmStatus: 'CONTACTED' })}
        />
      </div>

      {/* Opportunity & Funnel breakdowns */}
      <div className="grid lg:grid-cols-2 gap-6">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900">Por tipo de oportunidade</h2>
            <span className="text-xs text-slate-400">Clique para filtrar</span>
          </div>
          <div className="space-y-2.5">
            {OPPORTUNITY_TYPES.map((opp: OpportunityType) => {
              const count = stats.byOpportunity[opp] ?? 0;
              const pct = stats.totalLeads > 0 ? Math.round((count / stats.totalLeads) * 100) : 0;
              return (
                <button
                  key={opp}
                  onClick={() => onJumpToLeads({ opportunity: opp })}
                  className="w-full text-left group cursor-pointer"
                >
                  <div className="flex items-center justify-between text-xs mb-1">
                    <span className="font-medium text-slate-700 group-hover:text-indigo-600">
                      {OPPORTUNITY_LABELS[opp]}
                    </span>
                    <span className="font-bold text-slate-900 tabular-nums">
                      {count} <span className="text-slate-400 font-normal">({pct}%)</span>
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-indigo-500 group-hover:bg-indigo-600 transition-all"
                      style={{ width: `${Math.max(pct, count > 0 ? 3 : 0)}%` }}
                    />
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900">Funil Comercial (Mini-CRM)</h2>
            <span className="text-xs text-slate-400">Clique para filtrar</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {CRM_STATUSES.map((st: CrmStatus) => (
              <button
                key={st}
                onClick={() => onJumpToLeads({ crmStatus: st })}
                className="rounded-xl border border-slate-200 hover:border-indigo-300 hover:bg-indigo-50/40 p-3 text-left transition cursor-pointer"
              >
                <div className="text-xl font-bold text-slate-900 tabular-nums">
                  {stats.byCrmStatus[st] ?? 0}
                </div>
                <div className="text-[11px] font-medium text-slate-500 mt-0.5">
                  {CRM_STATUS_LABELS[st]}
                </div>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Hot Leads + Recent Jobs */}
      <div className="grid lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900">Top oportunidades para abordar agora</h2>
            <button
              onClick={() => onJumpToLeads({ sortBy: 'score', sortDir: 'desc' })}
              className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:text-indigo-800 cursor-pointer"
            >
              Ver todos <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {stats.topHotLeads.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 py-10 text-center text-sm text-slate-500">
              Nenhum lead prospectado ainda. Rode sua primeira busca no Google Maps!
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {stats.topHotLeads.map((lead) => (
                <button
                  key={lead.id}
                  onClick={() => onOpenLead(lead.id)}
                  className="w-full py-3 flex items-center justify-between gap-3 text-left hover:bg-slate-50 px-2 -mx-2 rounded-lg transition cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-sm text-slate-900 truncate">{lead.name}</span>
                      {lead.insight && <Sparkles className="h-3.5 w-3.5 text-indigo-500 shrink-0" />}
                      {lead.dossier && <FolderCheck className="h-3.5 w-3.5 text-emerald-600 shrink-0" />}
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span>{lead.category || 'Comércio local'}</span>
                      {lead.city && <span>· {lead.city}</span>}
                      {lead.rating !== null && (
                        <span className="inline-flex items-center gap-0.5 text-amber-600 font-medium">
                          <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
                          {lead.rating.toFixed(1)} ({lead.reviewsCount})
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <WebsiteKindBadge kind={lead.websiteKind} reachable={lead.audit?.isReachable} />
                    <OpportunityBadge type={lead.primaryOpportunity} />
                    <ScoreBadge score={lead.score} />
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900">Buscas recentes</h2>
            <button
              onClick={onGoToSearches}
              className="text-xs font-semibold text-indigo-600 hover:text-indigo-800 cursor-pointer"
            >
              Gerenciar
            </button>
          </div>

          {stats.recentJobs.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">Nenhuma busca registrada.</p>
          ) : (
            <div className="space-y-3">
              {stats.recentJobs.map((job) => (
                <div
                  key={job.id}
                  className="rounded-xl border border-slate-200 p-3 space-y-2 hover:border-slate-300"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-900 truncate">{job.query}</div>
                      <div className="text-[11px] text-slate-500 truncate">{job.location}</div>
                    </div>
                    <JobStatusBadge status={job.status} />
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-slate-500">
                    <span>{job.savedCount} leads salvos</span>
                    <span>{job.auditedCount} auditados</span>
                  </div>
                  {job.status === 'RUNNING' && (
                    <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className="h-full bg-indigo-600 transition-all"
                        style={{ width: `${job.progressPercent}%` }}
                      />
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function KpiCard({
  title,
  value,
  sub,
  icon: Icon,
  accent,
  onClick,
}: {
  title: string;
  value: number;
  sub: string;
  icon: typeof Radar;
  accent: 'indigo' | 'emerald' | 'violet' | 'amber' | 'slate';
  onClick: () => void;
}) {
  const accentBg: Record<typeof accent, string> = {
    indigo: 'bg-indigo-50 text-indigo-600',
    emerald: 'bg-emerald-50 text-emerald-600',
    violet: 'bg-violet-50 text-violet-600',
    amber: 'bg-amber-50 text-amber-600',
    slate: 'bg-slate-100 text-slate-600',
  };

  return (
    <button
      onClick={onClick}
      className="rounded-2xl border border-slate-200 bg-white p-4 text-left hover:border-indigo-300 hover:shadow-sm transition cursor-pointer"
    >
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-slate-500">{title}</span>
        <span className={`rounded-lg p-2 ${accentBg[accent]}`}>
          <Icon className="h-4 w-4" />
        </span>
      </div>
      <div className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">{value}</div>
      <div className="mt-0.5 text-[11px] text-slate-400">{sub}</div>
    </button>
  );
}
