import {
  CRM_STATUS_LABELS,
  OPPORTUNITY_LABELS,
  WEBSITE_KIND_LABELS,
  type CrmStatus,
  type JobStatus,
  type OpportunityType,
  type WebsiteKind,
} from '@leadhunter/shared';

export function ScoreBadge({ score }: { score: number }) {
  const color =
    score >= 75
      ? 'bg-emerald-100 text-emerald-800 ring-emerald-600/20'
      : score >= 55
        ? 'bg-amber-100 text-amber-800 ring-amber-600/20'
        : score >= 35
          ? 'bg-sky-100 text-sky-800 ring-sky-600/20'
          : 'bg-slate-100 text-slate-600 ring-slate-500/20';

  return (
    <span
      className={`inline-flex items-center justify-center rounded-full px-2.5 py-0.5 text-xs font-bold tabular-nums ring-1 ring-inset ${color}`}
    >
      {score}
    </span>
  );
}

export function OpportunityBadge({ type }: { type: OpportunityType }) {
  const styles: Record<OpportunityType, string> = {
    SITE: 'bg-indigo-50 text-indigo-700 ring-indigo-600/20',
    REDESIGN: 'bg-orange-50 text-orange-700 ring-orange-600/20',
    AUTOMATION: 'bg-violet-50 text-violet-700 ring-violet-600/20',
    FULL_PACKAGE: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20',
    LOCAL_PRESENCE: 'bg-cyan-50 text-cyan-700 ring-cyan-600/20',
    LOW_PRIORITY: 'bg-slate-100 text-slate-600 ring-slate-500/20',
  };

  return (
    <span
      className={`inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${styles[type]}`}
    >
      {OPPORTUNITY_LABELS[type]}
    </span>
  );
}

export function WebsiteKindBadge({ kind, reachable }: { kind: WebsiteKind; reachable?: boolean }) {
  if (kind === 'NONE') {
    return (
      <span className="inline-flex items-center rounded-md bg-rose-50 px-2 py-0.5 text-xs font-medium text-rose-700 ring-1 ring-inset ring-rose-600/20">
        {WEBSITE_KIND_LABELS[kind]}
      </span>
    );
  }
  if (kind === 'SOCIAL_ONLY' || kind === 'AGGREGATOR') {
    return (
      <span className="inline-flex items-center rounded-md bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800 ring-1 ring-inset ring-amber-600/20">
        {WEBSITE_KIND_LABELS[kind]}
      </span>
    );
  }
  if (reachable === false) {
    return (
      <span className="inline-flex items-center rounded-md bg-rose-50 px-2 py-0.5 text-xs font-medium text-rose-700 ring-1 ring-inset ring-rose-600/20">
        Site fora do ar
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-md bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700 ring-1 ring-inset ring-emerald-600/20">
      {WEBSITE_KIND_LABELS[kind]}
    </span>
  );
}

export function CrmStatusBadge({ status }: { status: CrmStatus }) {
  const styles: Record<CrmStatus, string> = {
    NEW: 'bg-slate-100 text-slate-700',
    ANALYZED: 'bg-sky-100 text-sky-800',
    CONTACTED: 'bg-indigo-100 text-indigo-800',
    REPLIED: 'bg-violet-100 text-violet-800',
    MEETING: 'bg-amber-100 text-amber-800',
    PROPOSAL: 'bg-orange-100 text-orange-800',
    WON: 'bg-emerald-100 text-emerald-800',
    DISCARDED: 'bg-slate-200 text-slate-500',
  };
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${styles[status]}`}>
      {CRM_STATUS_LABELS[status]}
    </span>
  );
}

export function JobStatusBadge({ status }: { status: JobStatus }) {
  const map: Record<JobStatus, { label: string; cls: string }> = {
    QUEUED: { label: 'Na fila', cls: 'bg-slate-100 text-slate-700' },
    RUNNING: { label: 'Rodando', cls: 'bg-indigo-100 text-indigo-800 animate-pulse' },
    COMPLETED: { label: 'Concluído', cls: 'bg-emerald-100 text-emerald-800' },
    CANCELLED: { label: 'Cancelado', cls: 'bg-amber-100 text-amber-800' },
    FAILED: { label: 'Falhou', cls: 'bg-rose-100 text-rose-800' },
  };
  const cfg = map[status];
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${cfg.cls}`}>
      {cfg.label}
    </span>
  );
}
