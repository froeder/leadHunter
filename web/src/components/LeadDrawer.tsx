import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Copy,
  ExternalLink,
  Globe,
  Loader2,
  MapPin,
  MessageCircle,
  Phone,
  RefreshCw,
  Save,
  Sparkles,
  Star,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import {
  CRM_STATUSES,
  CRM_STATUS_LABELS,
  type CrmStatus,
  type Lead,
} from '@leadhunter/shared';
import { api } from '../lib/api';
import { OpportunityBadge, ScoreBadge, WebsiteKindBadge } from './Badges';

interface LeadDrawerProps {
  leadId: number | null;
  onClose: () => void;
  onChanged: () => void;
  onNotify: (msg: string, tone?: 'ok' | 'error') => void;
}

function buildWhatsappUrl(base: string | null, text?: string): string | null {
  if (!base) return null;
  if (!text?.trim()) return base;
  return `${base}${base.includes('?') ? '&' : '?'}text=${encodeURIComponent(text.trim())}`;
}

export function LeadDrawer({ leadId, onClose, onChanged, onNotify }: LeadDrawerProps) {
  const [lead, setLead] = useState<Lead | null>(null);
  const [loading, setLoading] = useState(false);
  const [auditing, setAuditing] = useState(false);
  const [generatingAi, setGeneratingAi] = useState(false);
  const [saving, setSaving] = useState(false);

  // Editable CRM fields
  const [crmStatus, setCrmStatus] = useState<CrmStatus>('NEW');
  const [notes, setNotes] = useState('');
  const [nextFollowupAt, setNextFollowupAt] = useState('');
  const [phoneEdit, setPhoneEdit] = useState('');
  const [websiteEdit, setWebsiteEdit] = useState('');
  const [customWaMessage, setCustomWaMessage] = useState('');

  useEffect(() => {
    if (!leadId) {
      setLead(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    api
      .getLead(leadId)
      .then((data) => {
        if (cancelled) return;
        setLead(data);
        setCrmStatus(data.crmStatus);
        setNotes(data.notes || '');
        setNextFollowupAt(data.nextFollowupAt ? data.nextFollowupAt.slice(0, 16) : '');
        setPhoneEdit(data.phone || '');
        setWebsiteEdit(data.websiteUrl || '');
        setCustomWaMessage(data.insight?.whatsappMessage || '');
      })
      .catch((err) => {
        if (!cancelled) onNotify(err instanceof Error ? err.message : 'Erro ao carregar lead', 'error');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [leadId, onNotify]);

  if (!leadId) return null;

  const syncFromLead = (updated: Lead) => {
    setLead(updated);
    setCrmStatus(updated.crmStatus);
    setNotes(updated.notes || '');
    setNextFollowupAt(updated.nextFollowupAt ? updated.nextFollowupAt.slice(0, 16) : '');
    setPhoneEdit(updated.phone || '');
    setWebsiteEdit(updated.websiteUrl || '');
    if (updated.insight?.whatsappMessage) {
      setCustomWaMessage(updated.insight.whatsappMessage);
    }
  };

  const handleSaveCrm = async () => {
    if (!lead) return;
    setSaving(true);
    try {
      const updated = await api.updateLead(lead.id, {
        crmStatus,
        notes,
        nextFollowupAt: nextFollowupAt ? new Date(nextFollowupAt).toISOString() : null,
        phone: phoneEdit.trim() || null,
        websiteUrl: websiteEdit.trim() || null,
      });
      syncFromLead(updated);
      onChanged();
      onNotify('Dados do lead salvos.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao salvar', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleAudit = async () => {
    if (!lead) return;
    setAuditing(true);
    try {
      const updated = await api.auditLead(lead.id);
      syncFromLead(updated);
      onChanged();
      onNotify('Auditoria técnica atualizada.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro na auditoria', 'error');
    } finally {
      setAuditing(false);
    }
  };

  const handleGenerateInsight = async () => {
    if (!lead) return;
    setGeneratingAi(true);
    try {
      const updated = await api.generateInsight(lead.id);
      syncFromLead(updated);
      onChanged();
      onNotify('Insights gerados via OmniRoute!');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Falha ao chamar OmniRoute', 'error');
    } finally {
      setGeneratingAi(false);
    }
  };

  const handleCopyMessage = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      onNotify('Texto copiado para a área de transferência.');
    } catch {
      onNotify('Não foi possível copiar automaticamente.', 'error');
    }
  };

  const handleOpenWhatsAppAndMarkContacted = async () => {
    if (!lead) return;
    const url = buildWhatsappUrl(lead.whatsappUrl, customWaMessage);
    if (!url) {
      onNotify('Este lead não possui telefone/WhatsApp válido.', 'error');
      return;
    }
    window.open(url, '_blank', 'noopener,noreferrer');
    if (lead.crmStatus === 'NEW' || lead.crmStatus === 'ANALYZED') {
      try {
        const updated = await api.updateLead(lead.id, { crmStatus: 'CONTACTED' });
        syncFromLead(updated);
        onChanged();
        onNotify('Status atualizado para Contatado.');
      } catch {
        // non-blocking
      }
    }
  };

  const handleQuickFollowup = (days: number) => {
    const d = new Date();
    d.setDate(d.getDate() + days);
    d.setHours(10, 0, 0, 0);
    const localIso = new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
    setNextFollowupAt(localIso);
  };

  const handleDelete = async () => {
    if (!lead) return;
    if (!window.confirm(`Excluir permanentemente o lead "${lead.name}"?`)) return;
    try {
      await api.deleteLead(lead.id);
      onChanged();
      onClose();
      onNotify('Lead excluído.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao excluir', 'error');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/50 backdrop-blur-[1px]">
      <div className="absolute inset-0" onClick={onClose} />
      <div className="relative z-10 w-full max-w-2xl bg-white h-full overflow-y-auto shadow-2xl flex flex-col">
        {/* Top bar */}
        <div className="sticky top-0 z-20 flex items-start justify-between gap-3 border-b border-slate-200 bg-white/95 backdrop-blur px-5 py-4">
          <div className="min-w-0">
            {loading || !lead ? (
              <div className="h-6 w-48 animate-pulse rounded bg-slate-200" />
            ) : (
              <>
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-lg font-bold text-slate-900 truncate">{lead.name}</h2>
                  <ScoreBadge score={lead.score} />
                  <OpportunityBadge type={lead.primaryOpportunity} />
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                  {lead.category && <span>{lead.category}</span>}
                  {lead.city && (
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="h-3.5 w-3.5" />
                      {lead.city}
                    </span>
                  )}
                  {lead.rating !== null && (
                    <span className="inline-flex items-center gap-1 text-amber-600 font-medium">
                      <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                      {lead.rating.toFixed(1)} ({lead.reviewsCount})
                    </span>
                  )}
                </div>
              </>
            )}
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {loading || !lead ? (
          <div className="flex-1 flex items-center justify-center p-12 text-slate-400">
            <Loader2 className="h-6 w-6 animate-spin mr-2" /> Carregando ficha...
          </div>
        ) : (
          <div className="p-5 space-y-6">
            {/* Quick action buttons */}
            <div className="flex flex-wrap gap-2">
              {lead.whatsappUrl && (
                <a
                  href={lead.whatsappUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-white"
                >
                  <MessageCircle className="h-3.5 w-3.5" /> WhatsApp
                </a>
              )}
              {lead.websiteUrl && (
                <a
                  href={lead.websiteUrl.startsWith('http') ? lead.websiteUrl : `https://${lead.websiteUrl}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-800"
                >
                  <Globe className="h-3.5 w-3.5" /> Abrir site
                </a>
              )}
              {lead.mapsUrl && (
                <a
                  href={lead.mapsUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-800"
                >
                  <ExternalLink className="h-3.5 w-3.5" /> Google Maps
                </a>
              )}
              <button
                onClick={handleAudit}
                disabled={auditing}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-50 px-3 py-1.5 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                {auditing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
                {lead.audit ? 'Reauditar' : 'Auditar site'}
              </button>
              <button
                onClick={handleGenerateInsight}
                disabled={generatingAi}
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
              >
                {generatingAi ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                {lead.insight ? 'Regenerar IA' : 'Gerar Insights IA'}
              </button>
            </div>

            {/* Contact & Address summary */}
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-700 space-y-1.5">
              {lead.address && (
                <div className="flex items-start gap-2">
                  <MapPin className="h-3.5 w-3.5 mt-0.5 text-slate-400 shrink-0" />
                  <span>{lead.address}</span>
                </div>
              )}
              {lead.phone && (
                <div className="flex items-center gap-2">
                  <Phone className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                  <span className="font-medium">{lead.phone}</span>
                </div>
              )}
              {lead.websiteUrl && (
                <div className="flex items-center gap-2">
                  <Globe className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                  <span className="truncate">{lead.websiteUrl}</span>
                </div>
              )}
              {lead.openingHours && (
                <div className="text-slate-500 pt-1 border-t border-slate-200">{lead.openingHours}</div>
              )}
            </div>

            {/* Score Breakdown */}
            {lead.scoreReasons.length > 0 && (
              <section className="space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Composição do Score ({lead.score}/100)
                </h3>
                <div className="rounded-xl border border-slate-200 divide-y divide-slate-100">
                  {lead.scoreReasons.map((r, i) => (
                    <div key={i} className="flex items-center justify-between px-3.5 py-2 text-xs">
                      <span className="text-slate-700">{r.label}</span>
                      <span className="font-bold text-emerald-700 tabular-nums">+{r.points}</span>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* AI Insights Block */}
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold uppercase tracking-wider text-indigo-600 flex items-center gap-1.5">
                  <Sparkles className="h-3.5 w-3.5" /> Inteligência Comercial (OmniRoute)
                </h3>
                {lead.insight && (
                  <span className="text-[11px] text-slate-400 font-mono">{lead.insight.modelUsed}</span>
                )}
              </div>

              {!lead.insight ? (
                <div className="rounded-xl border border-dashed border-indigo-200 bg-indigo-50/40 p-4 text-center space-y-2">
                  <p className="text-xs text-slate-600">
                    Ainda não há diagnóstico de IA para este comércio. Clique em <strong>Gerar Insights IA</strong> para
                    receber dores, ângulo de venda e mensagem pronta para WhatsApp via OmniRoute.
                  </p>
                </div>
              ) : (
                <div className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-4 space-y-4">
                  <div>
                    <div className="text-xs font-semibold text-indigo-700">
                      Oferta recomendada: {lead.insight.recommendedServiceLabel}
                    </div>
                    <p className="mt-1 text-sm text-slate-800 font-medium">{lead.insight.prioritySummary}</p>
                  </div>

                  <div className="grid sm:grid-cols-2 gap-3">
                    <div className="rounded-lg bg-white p-3 border border-indigo-100">
                      <div className="text-[11px] font-bold uppercase text-rose-600 mb-1.5">Dores detectadas</div>
                      <ul className="space-y-1 text-xs text-slate-700 list-disc pl-4">
                        {lead.insight.painPoints.map((p, idx) => (
                          <li key={idx}>{p}</li>
                        ))}
                      </ul>
                    </div>
                    <div className="rounded-lg bg-white p-3 border border-indigo-100">
                      <div className="text-[11px] font-bold uppercase text-emerald-600 mb-1.5">
                        Pontos fortes (elogiar)
                      </div>
                      <ul className="space-y-1 text-xs text-slate-700 list-disc pl-4">
                        {lead.insight.opportunityHighlights.map((h, idx) => (
                          <li key={idx}>{h}</li>
                        ))}
                      </ul>
                    </div>
                  </div>

                  <div className="rounded-lg bg-white p-3 border border-indigo-100 text-xs text-slate-700">
                    <span className="font-bold text-slate-900">Ângulo de abordagem: </span>
                    {lead.insight.pitchAngle}
                  </div>

                  {/* Editable WhatsApp message */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-bold text-slate-800">Mensagem sugerida para WhatsApp</label>
                      <button
                        onClick={() => handleCopyMessage(customWaMessage)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:text-indigo-800 cursor-pointer"
                      >
                        <Copy className="h-3.5 w-3.5" /> Copiar
                      </button>
                    </div>
                    <textarea
                      rows={4}
                      value={customWaMessage}
                      onChange={(e) => setCustomWaMessage(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white p-2.5 text-xs text-slate-800 focus:border-indigo-500 focus:outline-none"
                    />
                    <div className="flex flex-wrap gap-2">
                      <button
                        onClick={handleOpenWhatsAppAndMarkContacted}
                        disabled={!lead.whatsappUrl}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
                      >
                        <MessageCircle className="h-3.5 w-3.5" /> Abrir no WhatsApp + Marcar Contatado
                      </button>
                    </div>
                  </div>

                  {lead.insight.inPersonScript && (
                    <div className="rounded-lg bg-white p-3 border border-indigo-100 text-xs text-slate-700 space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-slate-900">Roteiro presencial / ligação</span>
                        <button
                          onClick={() => handleCopyMessage(lead.insight!.inPersonScript)}
                          className="text-indigo-600 hover:text-indigo-800 cursor-pointer"
                        >
                          <Copy className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <p>{lead.insight.inPersonScript}</p>
                    </div>
                  )}
                </div>
              )}
            </section>

            {/* Technical Audit Section */}
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Diagnóstico Técnico & Sinais de Automação
                </h3>
                <WebsiteKindBadge kind={lead.websiteKind} reachable={lead.audit?.isReachable} />
              </div>

              {!lead.audit ? (
                <div className="rounded-xl border border-dashed border-slate-200 p-4 text-xs text-slate-500 text-center">
                  Auditoria ainda não executada. Clique em <strong>Auditar site</strong> acima.
                </div>
              ) : (
                <div className="space-y-3">
                  {lead.audit.websiteKind === 'WEBSITE' && (
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      <CheckTile label="Site no ar" ok={lead.audit.isReachable} detail={lead.audit.httpStatus ? `HTTP ${lead.audit.httpStatus}` : 'Erro'} />
                      <CheckTile label="HTTPS / SSL" ok={lead.audit.hasSsl} />
                      <CheckTile label="Mobile Friendly" ok={lead.audit.isMobileFriendly} />
                      <CheckTile label="Botão WhatsApp" ok={lead.audit.hasWhatsappCta} />
                      <CheckTile
                        label="Agendamento"
                        ok={lead.audit.hasBookingSystem}
                        detail={lead.audit.bookingProvider || undefined}
                      />
                      <CheckTile
                        label="Pixel / Analytics"
                        ok={lead.audit.hasAnalyticsOrPixel}
                        detail={lead.audit.analyticsTools.join(', ') || undefined}
                      />
                      {lead.audit.responseTimeMs !== null && (
                        <CheckTile
                          label="Resposta (TTFB)"
                          ok={lead.audit.responseTimeMs <= 2800}
                          detail={`${(lead.audit.responseTimeMs / 1000).toFixed(2)}s`}
                        />
                      )}
                      {lead.audit.pagespeedMobile !== null && (
                        <CheckTile
                          label="PageSpeed Mobile"
                          ok={lead.audit.pagespeedMobile >= 60}
                          detail={`${lead.audit.pagespeedMobile}/100`}
                        />
                      )}
                      {lead.audit.pagespeedSeo !== null && (
                        <CheckTile
                          label="PageSpeed SEO"
                          ok={lead.audit.pagespeedSeo >= 75}
                          detail={`${lead.audit.pagespeedSeo}/100`}
                        />
                      )}
                    </div>
                  )}

                  {lead.audit.issues.length > 0 && (
                    <div className="rounded-xl border border-rose-200 bg-rose-50/50 p-3 space-y-1.5">
                      <div className="text-xs font-bold text-rose-800 flex items-center gap-1.5">
                        <AlertTriangle className="h-3.5 w-3.5" /> Lacunas encontradas ({lead.audit.issues.length})
                      </div>
                      <ul className="space-y-1 text-xs text-rose-900 list-disc pl-4">
                        {lead.audit.issues.map((issue, idx) => (
                          <li key={idx}>{issue}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {lead.audit.positiveSignals.length > 0 && (
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-3 space-y-1">
                      <div className="text-xs font-bold text-emerald-800">Sinais positivos</div>
                      <ul className="space-y-0.5 text-xs text-emerald-900 list-disc pl-4">
                        {lead.audit.positiveSignals.map((sig, idx) => (
                          <li key={idx}>{sig}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {(lead.audit.detectedTech.length > 0 ||
                    lead.audit.extractedEmails.length > 0 ||
                    lead.audit.extractedSocials.length > 0) && (
                    <div className="rounded-xl border border-slate-200 p-3 text-xs text-slate-600 space-y-1.5">
                      {lead.audit.detectedTech.length > 0 && (
                        <div>
                          <strong className="text-slate-800">Tecnologias:</strong> {lead.audit.detectedTech.join(', ')}
                        </div>
                      )}
                      {lead.audit.extractedEmails.length > 0 && (
                        <div>
                          <strong className="text-slate-800">E-mails no site:</strong>{' '}
                          {lead.audit.extractedEmails.join(', ')}
                        </div>
                      )}
                      {lead.audit.extractedSocials.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 items-center">
                          <strong className="text-slate-800">Redes no site:</strong>
                          {lead.audit.extractedSocials.map((s) => (
                            <a
                              key={s}
                              href={s}
                              target="_blank"
                              rel="noreferrer"
                              className="text-indigo-600 underline truncate max-w-[200px]"
                            >
                              {s.replace(/^https?:\/\/(www\.)?/, '')}
                            </a>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Reviews sample */}
                  {lead.audit.reviewsSample.length > 0 && (
                    <div className="space-y-2">
                      <div className="text-xs font-bold text-slate-700">
                        Amostra de avaliações coletadas ({lead.audit.reviewsSample.length})
                      </div>
                      <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                        {lead.audit.reviewsSample.map((rev, idx) => (
                          <div key={idx} className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-xs">
                            <div className="flex items-center justify-between text-slate-500 mb-1">
                              <span className="font-semibold text-slate-800">{rev.author}</span>
                              <div className="flex items-center gap-2">
                                {rev.rating !== null && (
                                  <span className="text-amber-600 font-bold">{rev.rating}★</span>
                                )}
                                {rev.dateText && <span>{rev.dateText}</span>}
                                <span
                                  className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                                    rev.ownerReplied
                                      ? 'bg-emerald-100 text-emerald-700'
                                      : 'bg-slate-200 text-slate-600'
                                  }`}
                                >
                                  {rev.ownerReplied ? 'Respondida' : 'Sem resposta'}
                                </span>
                              </div>
                            </div>
                            {rev.text && <p className="text-slate-700 leading-relaxed">{rev.text}</p>}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </section>

            {/* Mini-CRM Section */}
            <section className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600">Mini-CRM & Acompanhamento</h3>

              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Status no funil</label>
                  <select
                    value={crmStatus}
                    onChange={(e) => setCrmStatus(e.target.value as CrmStatus)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-medium text-slate-800 focus:border-indigo-500 focus:outline-none"
                  >
                    {CRM_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {CRM_STATUS_LABELS[st]}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Próximo follow-up
                  </label>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="datetime-local"
                      value={nextFollowupAt}
                      onChange={(e) => setNextFollowupAt(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-800 focus:border-indigo-500 focus:outline-none"
                    />
                  </div>
                  <div className="flex gap-1.5 mt-1">
                    {[1, 3, 7].map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => handleQuickFollowup(d)}
                        className="inline-flex items-center gap-0.5 rounded bg-slate-200 hover:bg-slate-300 px-1.5 py-0.5 text-[10px] font-medium text-slate-700 cursor-pointer"
                      >
                        <Calendar className="h-2.5 w-2.5" /> +{d}d
                      </button>
                    ))}
                    {nextFollowupAt && (
                      <button
                        type="button"
                        onClick={() => setNextFollowupAt('')}
                        className="rounded bg-slate-200 hover:bg-slate-300 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 cursor-pointer"
                      >
                        Limpar
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Telefone / WhatsApp</label>
                  <input
                    type="text"
                    value={phoneEdit}
                    onChange={(e) => setPhoneEdit(e.target.value)}
                    placeholder="(18) 99999-9999"
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Site</label>
                  <input
                    type="text"
                    value={websiteEdit}
                    onChange={(e) => setWebsiteEdit(e.target.value)}
                    placeholder="https://..."
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Anotações comerciais</label>
                <textarea
                  rows={3}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Ex.: Falei com a recepcionista Ana, pedir para retornar quinta às 14h com o dono..."
                  className="w-full rounded-lg border border-slate-300 bg-white p-2.5 text-xs text-slate-800 focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-between pt-1">
                <button
                  type="button"
                  onClick={handleDelete}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-rose-600 hover:text-rose-800 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" /> Excluir lead
                </button>
                <button
                  type="button"
                  onClick={handleSaveCrm}
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-50 px-4 py-2 text-xs font-semibold text-white cursor-pointer"
                >
                  {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                  Salvar alterações
                </button>
              </div>
            </section>
          </div>
        )}
      </div>
    </div>
  );
}

function CheckTile({ label, ok, detail }: { label: string; ok: boolean; detail?: string }) {
  return (
    <div
      className={`rounded-lg border p-2.5 text-xs ${
        ok ? 'border-emerald-200 bg-emerald-50/50' : 'border-rose-200 bg-rose-50/50'
      }`}
    >
      <div className="flex items-center justify-between gap-1">
        <span className="font-medium text-slate-700 truncate">{label}</span>
        {ok ? (
          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
        ) : (
          <XCircle className="h-3.5 w-3.5 text-rose-500 shrink-0" />
        )}
      </div>
      {detail && <div className="mt-0.5 text-[11px] text-slate-500 truncate">{detail}</div>}
    </div>
  );
}
