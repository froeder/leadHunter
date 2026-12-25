import { useEffect, useState } from 'react';
import {
  Archive,
  BadgeDollarSign,
  CheckCircle2,
  Copy,
  Download,
  FileText,
  Lightbulb,
  Loader2,
  MessageCircle,
  ShieldAlert,
  Sparkles,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import type { Lead, PricingPositioning } from '@leadhunter/shared';
import { api } from '../lib/api';

interface PricingTabProps {
  lead: Lead;
  onLeadUpdated: (lead: Lead) => void;
  onNotify: (msg: string, tone?: 'ok' | 'error') => void;
  onOpenWhatsApp: (text: string) => void;
}

const POSITIONING_OPTIONS: Array<{
  id: PricingPositioning;
  title: string;
  desc: string;
}> = [
  {
    id: 'ENTRY',
    title: 'Econômico',
    desc: 'Início de portfólio / fechar rápido',
  },
  {
    id: 'MARKET',
    title: 'Mercado Regional',
    desc: 'Faixa equilibrada da região',
  },
  {
    id: 'PREMIUM',
    title: 'Alto Valor',
    desc: 'Consultivo / entrega completa',
  },
];

function formatBrl(value: number): string {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    maximumFractionDigits: 0,
  }).format(Math.max(0, Math.round(value)));
}

export function PricingTab({ lead, onLeadUpdated, onNotify, onOpenWhatsApp }: PricingTabProps) {
  const [positioning, setPositioning] = useState<PricingPositioning>(
    lead.pricing?.positioning ?? 'MARKET',
  );
  const [customScope, setCustomScope] = useState('');
  const [generating, setGenerating] = useState(false);
  const [proposalMsgDraft, setProposalMsgDraft] = useState(
    lead.pricing?.recommendation.proposalWhatsappMessage ?? '',
  );

  useEffect(() => {
    setPositioning(lead.pricing?.positioning ?? 'MARKET');
    setProposalMsgDraft(lead.pricing?.recommendation.proposalWhatsappMessage ?? '');
  }, [lead.id, lead.pricing?.createdAt]);

  const handleGenerate = async () => {
    setGenerating(true);
    try {
      const updated = await api.generatePricing(lead.id, {
        positioning,
        customScope: customScope.trim() || undefined,
      });
      onLeadUpdated(updated);
      onNotify('Estudo de valores + Proposta PDF salvos na pasta do lead!');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao gerar orçamento', 'error');
    } finally {
      setGenerating(false);
    }
  };

  const handleDelete = async () => {
    if (!lead.pricing) return;
    if (!window.confirm('Remover o estudo de valores e a proposta PDF deste lead?')) return;
    try {
      await api.deletePricing(lead.id);
      const refreshed = await api.getLead(lead.id);
      onLeadUpdated(refreshed);
      onNotify('Estudo de valores removido.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao remover', 'error');
    }
  };

  const handleCopy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      onNotify('Copiado para a área de transferência.');
    } catch {
      onNotify('Não foi possível copiar.', 'error');
    }
  };

  const pricing = lead.pricing;
  const rec = pricing?.recommendation;

  return (
    <div className="space-y-5">
      {/* Generator Box */}
      <div className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-4 space-y-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
            <BadgeDollarSign className="h-4 w-4 text-emerald-600" />
            Orçamento Regional & Modelos de Cobrança
          </h3>
          <p className="text-xs text-slate-600 mt-0.5">
            Usa o OmniRoute para calibrar valores pela realidade de{' '}
            <strong>{lead.city || 'sua região'}</strong> e pelo nicho (
            <strong>{lead.category || 'comércio local'}</strong>), comparando{' '}
            <strong>Preço Cheio</strong>, <strong>Mensalidade</strong>, <strong>Híbrido</strong> e{' '}
            <strong>Porta de Entrada</strong> — e salva a proposta limpa em PDF na pasta do lead.
          </p>
        </div>

        <div className="grid grid-cols-3 gap-2">
          {POSITIONING_OPTIONS.map((opt) => {
            const active = positioning === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setPositioning(opt.id)}
                className={`rounded-xl border p-2.5 text-left transition cursor-pointer ${
                  active
                    ? 'border-emerald-600 bg-white ring-2 ring-emerald-500/20'
                    : 'border-slate-200 bg-white/70 hover:bg-white'
                }`}
              >
                <div className="text-xs font-bold text-slate-900">{opt.title}</div>
                <div className="text-[11px] text-slate-500 mt-0.5">{opt.desc}</div>
              </button>
            );
          })}
        </div>

        <div>
          <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1">
            Escopo adicional ou pedido específico (opcional)
          </label>
          <input
            type="text"
            value={customScope}
            onChange={(e) => setCustomScope(e.target.value)}
            placeholder="Ex.: Incluir agendamento integrado ao Google Calendar + página de procedimentos"
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 focus:border-emerald-500 focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <button
            type="button"
            onClick={handleGenerate}
            disabled={generating}
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 px-4 py-2.5 text-xs font-bold text-white shadow-sm cursor-pointer"
          >
            {generating ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Calculando valores regionais + gerando PDF...
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4" />
                {pricing ? 'Recalcular Valores & Proposta PDF' : 'Calcular Valores & Gerar Proposta'}
              </>
            )}
          </button>

          {pricing && (
            <button
              type="button"
              onClick={handleDelete}
              className="inline-flex items-center gap-1 text-xs font-medium text-rose-600 hover:text-rose-800 cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" /> Limpar valores
            </button>
          )}
        </div>
      </div>

      {pricing && rec && (
        <>
          {/* Proposal PDF & Folder actions */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div>
                <div className="text-xs font-bold text-slate-900">
                  Arquivos salvos na pasta <span className="font-mono text-indigo-700">{pricing.folderName}/</span>
                </div>
                <div className="text-[11px] text-slate-500">
                  Gerado em {new Date(pricing.createdAt).toLocaleString('pt-BR')} ·{' '}
                  <span className="font-mono">{pricing.modelUsed}</span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <a
                href={api.dossierFileUrl(lead.id, 'proposta-valores.pdf', true)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 px-3.5 py-2 text-xs font-bold text-white shadow-xs"
              >
                <Download className="h-4 w-4" /> Baixar Proposta PDF (p/ Cliente)
              </a>
              <a
                href={api.dossierFileUrl(lead.id, 'proposta-valores.pdf', false)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-800"
              >
                <FileText className="h-3.5 w-3.5" /> Abrir Proposta PDF
              </a>
              <a
                href={api.dossierFileUrl(lead.id, 'orcamento-interno.md', false)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700"
              >
                Guia Interno (.md)
              </a>
              <a
                href={api.dossierZipUrl(lead.id)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 px-3 py-2 text-xs font-semibold text-white"
              >
                <Archive className="h-3.5 w-3.5" /> Baixar Pasta (.zip)
              </a>
            </div>
            <p className="text-[11px] text-slate-500">
              A <strong>Proposta PDF</strong> mostra apenas os pacotes e condições para o cliente — seus bastidores,
              pisos de preço e quebra de objeções ficam só no painel e no <code className="font-mono">orcamento-interno.md</code>.
            </p>
          </div>

          {/* Regional Market Context & ROI */}
          <div className="grid sm:grid-cols-2 gap-3">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs space-y-1.5">
              <div className="font-bold text-slate-900 flex items-center gap-1.5">
                <TrendingUp className="h-3.5 w-3.5 text-indigo-600" />
                Contexto Regional ({rec.regionLabel})
              </div>
              <p className="text-slate-700 leading-relaxed">{rec.marketContext}</p>
              <div className="pt-1 text-[11px] text-slate-500">
                <strong className="text-slate-700">Ticket médio estimado do negócio:</strong> {rec.estimatedClientTicket}
              </div>
            </div>

            <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3.5 text-xs space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="font-bold text-emerald-900">Argumento de ROI (use na venda)</span>
                <button
                  type="button"
                  onClick={() => handleCopy(rec.roiArgument)}
                  className="text-emerald-700 hover:text-emerald-950 cursor-pointer"
                  title="Copiar argumento"
                >
                  <Copy className="h-3.5 w-3.5" />
                </button>
              </div>
              <p className="text-emerald-950 leading-relaxed">{rec.roiArgument}</p>
            </div>
          </div>

          {/* Commercial models comparison */}
          <section className="space-y-2.5">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Opções de Oferta (Preço Cheio vs. Mensalidade vs. Híbrido)
            </h4>
            <div className="grid sm:grid-cols-2 gap-3">
              {rec.models.map((m, idx) => (
                <div
                  key={`${m.kind}-${idx}`}
                  className={`rounded-2xl border p-4 flex flex-col justify-between space-y-3 ${
                    m.recommended
                      ? 'border-indigo-500 bg-indigo-50/30 ring-1 ring-indigo-500/30'
                      : 'border-slate-200 bg-white'
                  }`}
                >
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-slate-700">
                        {m.badge}
                      </span>
                      {m.recommended && (
                        <span className="rounded-full bg-indigo-600 px-2.5 py-0.5 text-[10px] font-bold text-white">
                          Recomendado
                        </span>
                      )}
                    </div>

                    <div className="font-bold text-sm text-slate-900">{m.name}</div>

                    {/* Price Display */}
                    <div className="rounded-xl bg-slate-50 border border-slate-200 px-3 py-2.5">
                      {m.setupPriceBrl > 0 && m.monthlyPriceBrl > 0 ? (
                        <>
                          <div className="text-lg font-extrabold text-slate-900 tabular-nums">
                            {formatBrl(m.setupPriceBrl)}{' '}
                            <span className="text-xs font-medium text-slate-500">implantação</span>
                          </div>
                          <div className="text-xs font-bold text-emerald-700 tabular-nums">
                            + {formatBrl(m.monthlyPriceBrl)}/mês
                          </div>
                        </>
                      ) : m.monthlyPriceBrl > 0 ? (
                        <>
                          <div className="text-lg font-extrabold text-slate-900 tabular-nums">
                            {formatBrl(m.monthlyPriceBrl)}
                            <span className="text-xs font-medium text-slate-500">/mês</span>
                          </div>
                          <div className="text-[11px] font-semibold text-emerald-700">
                            Assinatura mensal (sem entrada pesada)
                          </div>
                        </>
                      ) : (
                        <>
                          <div className="text-lg font-extrabold text-slate-900 tabular-nums">
                            {formatBrl(m.setupPriceBrl)}{' '}
                            <span className="text-xs font-medium text-slate-500">único</span>
                          </div>
                          <div className="text-[11px] font-semibold text-slate-500">
                            Produto preço cheio · sem mensalidade
                          </div>
                        </>
                      )}
                      <div className="text-[11px] text-slate-400 mt-1">Ref. regional: {m.suggestedRangeText}</div>
                    </div>

                    <ul className="space-y-1 text-xs text-slate-700">
                      {m.deliverables.map((d, i) => (
                        <li key={i} className="flex items-start gap-1.5">
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0 mt-0.5" />
                          <span>{d}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="border-t border-slate-200 pt-2.5 space-y-1 text-[11px] text-slate-600">
                    <div>
                      <strong className="text-slate-800">Pagamento:</strong> {m.paymentTerms}
                    </div>
                    {m.minimumTermMonths && (
                      <div>
                        <strong className="text-slate-800">Permanência sugerida:</strong> {m.minimumTermMonths} meses
                      </div>
                    )}
                    {m.bestWhen && (
                      <div>
                        <strong className="text-slate-800">Quando oferecer:</strong> {m.bestWhen}
                      </div>
                    )}
                    {m.prosForSeller && (
                      <div className="text-indigo-800 bg-indigo-50 rounded-md px-2 py-1 mt-1">
                        <strong>Para você:</strong> {m.prosForSeller}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Itemized Regional Breakdown */}
          {rec.itemizedBreakdown.length > 0 && (
            <section className="space-y-2">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Tabela de Referência por Item na Região
              </h4>
              <div className="rounded-xl border border-slate-200 overflow-x-auto bg-white">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-500">
                      <th className="py-2 px-3">Item</th>
                      <th className="py-2 px-2">Tipo</th>
                      <th className="py-2 px-2 text-right">Faixa regional</th>
                      <th className="py-2 px-3 text-right">Sugerido</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {rec.itemizedBreakdown.map((item, idx) => (
                      <tr key={idx}>
                        <td className="py-2.5 px-3">
                          <div className="font-semibold text-slate-800">{item.item}</div>
                          {item.rationale && <div className="text-[11px] text-slate-500">{item.rationale}</div>}
                        </td>
                        <td className="py-2.5 px-2 whitespace-nowrap">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                              item.billing === 'mensal'
                                ? 'bg-violet-100 text-violet-800'
                                : 'bg-slate-100 text-slate-700'
                            }`}
                          >
                            {item.billing === 'mensal' ? 'Mensal' : 'Único'}
                          </span>
                        </td>
                        <td className="py-2.5 px-2 text-right text-slate-500 whitespace-nowrap tabular-nums">
                          {formatBrl(item.regionalMinBrl)} – {formatBrl(item.regionalMaxBrl)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-bold text-emerald-700 whitespace-nowrap tabular-nums">
                          {formatBrl(item.suggestedBrl)}
                          {item.billing === 'mensal' ? '/mês' : ''}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* Objection Handlers */}
          {rec.objectionHandlers.length > 0 && (
            <section className="space-y-2">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                <ShieldAlert className="h-3.5 w-3.5 text-amber-600" />
                Quebra de Objeções (uso interno)
              </h4>
              <div className="space-y-2">
                {rec.objectionHandlers.map((obj, idx) => (
                  <div key={idx} className="rounded-xl border border-slate-200 bg-white p-3 text-xs space-y-1.5">
                    <div className="font-bold text-slate-800">"{obj.objection}"</div>
                    <div className="rounded-lg bg-amber-50/70 border border-amber-200 p-2 text-slate-800 flex items-start justify-between gap-2">
                      <span>{obj.response}</span>
                      <button
                        type="button"
                        onClick={() => handleCopy(obj.response)}
                        className="text-amber-700 hover:text-amber-950 shrink-0 cursor-pointer"
                        title="Copiar resposta"
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Negotiation tips */}
          {rec.negotiationTips.length > 0 && (
            <section className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-1.5 text-xs">
              <div className="font-bold text-slate-800 flex items-center gap-1.5">
                <Lightbulb className="h-3.5 w-3.5 text-indigo-600" /> Dicas táticas para fechar
              </div>
              <ul className="list-disc pl-4 space-y-1 text-slate-700">
                {rec.negotiationTips.map((tip, idx) => (
                  <li key={idx}>{tip}</li>
                ))}
              </ul>
            </section>
          )}

          {/* WhatsApp Proposal Message */}
          <section className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-900">
                Mensagem para enviar os valores no WhatsApp
              </span>
              <button
                type="button"
                onClick={() => handleCopy(proposalMsgDraft)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:text-indigo-800 cursor-pointer"
              >
                <Copy className="h-3.5 w-3.5" /> Copiar
              </button>
            </div>
            <textarea
              rows={4}
              value={proposalMsgDraft}
              onChange={(e) => setProposalMsgDraft(e.target.value)}
              className="w-full rounded-lg border border-slate-300 p-2 text-xs text-slate-800"
            />
            {lead.whatsappUrl && (
              <button
                type="button"
                onClick={() => onOpenWhatsApp(proposalMsgDraft)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
              >
                <MessageCircle className="h-3.5 w-3.5" /> Abrir no WhatsApp
              </button>
            )}
          </section>
        </>
      )}
    </div>
  );
}
