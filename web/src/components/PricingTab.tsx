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
  Percent,
  RotateCcw,
  Save,
  ShieldAlert,
  Sparkles,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import {
  applyDiscountBrl,
  clampDiscountPercent,
  computeDiscountedModelPrices,
  computeItemizedTotals,
  type Lead,
  type PricingDiscountScope,
  type PricingPositioning,
} from '@leadhunter/shared';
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

const DISCOUNT_PRESETS = [0, 5, 10, 15, 20, 25, 30];

function formatBrl(value: number): string {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    maximumFractionDigits: 0,
  }).format(Math.max(0, Math.round(value)));
}

function formatPct(pct: number): string {
  return pct % 1 === 0 ? `${pct}%` : `${pct.toFixed(1).replace('.', ',')}%`;
}

export function PricingTab({ lead, onLeadUpdated, onNotify, onOpenWhatsApp }: PricingTabProps) {
  const [positioning, setPositioning] = useState<PricingPositioning>(
    lead.pricing?.positioning ?? 'MARKET',
  );
  const [customScope, setCustomScope] = useState('');
  // null = todos os planos (PDF salvo na pasta do lead)
  const [pdfPlan, setPdfPlan] = useState<number | null>(null);
  const [generating, setGenerating] = useState(false);
  const [savingDiscount, setSavingDiscount] = useState(false);

  const [discountPercent, setDiscountPercent] = useState<number>(
    clampDiscountPercent(lead.pricing?.recommendation.discountPercent ?? 0),
  );
  const [discountScope, setDiscountScope] = useState<PricingDiscountScope>(
    lead.pricing?.recommendation.discountScope === 'SETUP_ONLY' ? 'SETUP_ONLY' : 'ALL',
  );
  const [discountReason, setDiscountReason] = useState<string>(
    lead.pricing?.recommendation.discountReason ?? '',
  );
  const [proposalMsgDraft, setProposalMsgDraft] = useState(
    lead.pricing?.recommendation.proposalWhatsappMessage ?? '',
  );

  useEffect(() => {
    setPositioning(lead.pricing?.positioning ?? 'MARKET');
    setDiscountPercent(clampDiscountPercent(lead.pricing?.recommendation.discountPercent ?? 0));
    setDiscountScope(
      lead.pricing?.recommendation.discountScope === 'SETUP_ONLY' ? 'SETUP_ONLY' : 'ALL',
    );
    setDiscountReason(lead.pricing?.recommendation.discountReason ?? '');
    setProposalMsgDraft(lead.pricing?.recommendation.proposalWhatsappMessage ?? '');
  }, [lead.id, lead.pricing?.createdAt]);

  useEffect(() => {
    setPdfPlan(null);
  }, [lead.id]);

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

  const handleSaveDiscount = async (overrides?: {
    discountPercent?: number;
    discountReason?: string;
  }) => {
    if (!lead.pricing) return;
    const targetPercent = clampDiscountPercent(
      overrides?.discountPercent !== undefined ? overrides.discountPercent : discountPercent,
    );
    const targetReason =
      overrides?.discountReason !== undefined ? overrides.discountReason : discountReason;
    setSavingDiscount(true);
    try {
      const updated = await api.updatePricing(lead.id, {
        discountPercent: targetPercent,
        discountScope,
        discountReason: targetReason.trim(),
        proposalWhatsappMessage: proposalMsgDraft.trim() || undefined,
      });
      onLeadUpdated(updated);
      onNotify(
        targetPercent > 0
          ? `Desconto de ${formatPct(targetPercent)} aplicado e Proposta PDF atualizada!`
          : 'Desconto removido e Proposta PDF atualizada!',
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao salvar desconto', 'error');
    } finally {
      setSavingDiscount(false);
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

  const handleAppendDiscountToMessage = () => {
    if (discountPercent <= 0) return;
    const scopeText =
      discountScope === 'SETUP_ONLY' ? ' na implantação' : '';
    const reasonText = discountReason.trim() ? ` (${discountReason.trim()})` : '';
    const snippet = `Consegui aplicar uma condição especial de ${formatPct(discountPercent)} de desconto${scopeText}${reasonText} — os valores finais já estão atualizados na proposta.`;
    setProposalMsgDraft((prev) => (prev.trim() ? `${prev.trim()}\n\n${snippet}` : snippet));
  };

  const pricing = lead.pricing;
  const rec = pricing?.recommendation;

  const savedDiscountPercent = clampDiscountPercent(rec?.discountPercent ?? 0);
  const savedDiscountScope: PricingDiscountScope =
    rec?.discountScope === 'SETUP_ONLY' ? 'SETUP_ONLY' : 'ALL';
  const savedDiscountReason = (rec?.discountReason ?? '').trim();
  const savedProposalMsg = (rec?.proposalWhatsappMessage ?? '').trim();

  const hasUnsavedChanges =
    Boolean(rec) &&
    (clampDiscountPercent(discountPercent) !== savedDiscountPercent ||
      discountScope !== savedDiscountScope ||
      discountReason.trim() !== savedDiscountReason ||
      proposalMsgDraft.trim() !== savedProposalMsg);

  const selectedPlan = pdfPlan === null ? undefined : rec?.models[pdfPlan];
  const proposalUrl = (download: boolean) =>
    selectedPlan
      ? api.planProposalUrl(lead.id, pdfPlan!, download)
      : api.dossierFileUrl(lead.id, 'proposta-valores.pdf', download, pricing?.createdAt);

  const recommendedModel = rec?.models.find((m) => m.recommended) ?? rec?.models[0] ?? null;
  const recommendedPrices = recommendedModel
    ? computeDiscountedModelPrices(recommendedModel, discountPercent, discountScope)
    : null;
  const itemizedTotals = rec
    ? computeItemizedTotals(rec.itemizedBreakdown, discountPercent, discountScope)
    : null;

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
                <div className="text-xs font-bold text-slate-900 flex items-center gap-2 flex-wrap">
                  <span>
                    Arquivos salvos na pasta{' '}
                    <span className="font-mono text-indigo-700">{pricing.folderName}/</span>
                  </span>
                  {savedDiscountPercent > 0 && (
                    <span className="rounded-full bg-emerald-100 text-emerald-800 px-2 py-0.5 text-[10px] font-bold">
                      -{formatPct(savedDiscountPercent)} no PDF
                    </span>
                  )}
                </div>
                <div className="text-[11px] text-slate-500">
                  Atualizado em {new Date(pricing.createdAt).toLocaleString('pt-BR')} ·{' '}
                  <span className="font-mono">{pricing.modelUsed}</span>
                </div>
              </div>
              {hasUnsavedChanges && (
                <span className="rounded-full bg-amber-100 text-amber-800 px-2.5 py-0.5 text-[10px] font-bold">
                  Salve abaixo para atualizar o PDF
                </span>
              )}
            </div>

            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600">
              Plano no PDF do cliente
              <select
                value={pdfPlan ?? ''}
                onChange={(e) => setPdfPlan(e.target.value === '' ? null : Number(e.target.value))}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold normal-case tracking-normal text-slate-800 focus:border-indigo-500 focus:outline-none"
              >
                <option value="">Todos os planos</option>
                {rec.models.map((m, idx) => (
                  <option key={`${m.kind}-${idx}`} value={idx}>
                    {m.name} ({m.badge})
                  </option>
                ))}
              </select>
            </label>
            {selectedPlan && !selectedPlan.items?.length && (
              <p className="text-[11px] text-amber-700">
                Este estudo não tem preço por item: o PDF sai com o valor do plano e a lista do que está incluso.
                Para detalhar, use "Recalcular Valores" (os valores podem mudar).
              </p>
            )}

            <div className="flex flex-wrap gap-2">
              <a
                href={proposalUrl(true)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 px-3.5 py-2 text-xs font-bold text-white shadow-xs"
              >
                <Download className="h-4 w-4" /> Baixar Proposta PDF (p/ Cliente)
              </a>
              <a
                href={proposalUrl(false)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-800"
              >
                <FileText className="h-3.5 w-3.5" /> Abrir Proposta PDF
              </a>
              <a
                href={api.dossierFileUrl(lead.id, 'orcamento-interno.md', false, pricing.createdAt)}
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

          {/* Discount Simulator & Applicator */}
          <div className="rounded-2xl border border-amber-200 bg-amber-50/40 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div>
                <h4 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                  <Percent className="h-4 w-4 text-amber-600" />
                  Desconto Comercial
                </h4>
                <p className="text-[11px] text-slate-600 mt-0.5">
                  Escolha a % de desconto para recalcular todos os pacotes e totais em tempo real (sempre sobre o valor original).
                </p>
              </div>
              {discountPercent > 0 && (
                <span className="rounded-full bg-emerald-600 text-white px-2.5 py-0.5 text-xs font-extrabold tabular-nums">
                  -{formatPct(discountPercent)} OFF
                </span>
              )}
            </div>

            {/* Preset % chips */}
            <div className="flex flex-wrap gap-1.5">
              {DISCOUNT_PRESETS.map((preset) => {
                const active = discountPercent === preset;
                return (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setDiscountPercent(preset)}
                    className={`rounded-lg px-2.5 py-1 text-xs font-bold transition cursor-pointer tabular-nums ${
                      active
                        ? 'bg-amber-600 text-white shadow-xs'
                        : 'bg-white border border-slate-200 text-slate-700 hover:border-amber-400 hover:bg-amber-50'
                    }`}
                  >
                    {preset === 0 ? 'Sem desconto' : `${preset}%`}
                  </button>
                );
              })}
            </div>

            {/* Slider + exact numeric input + scope toggle */}
            <div className="grid sm:grid-cols-12 gap-3 items-center">
              <div className="sm:col-span-6 flex items-center gap-3">
                <input
                  type="range"
                  min={0}
                  max={50}
                  step={1}
                  value={Math.min(50, discountPercent)}
                  onChange={(e) => setDiscountPercent(clampDiscountPercent(e.target.value))}
                  aria-label="Percentual de desconto"
                  className="flex-1 accent-amber-600 cursor-pointer"
                />
                <div className="relative w-20 shrink-0">
                  <input
                    type="number"
                    min={0}
                    max={90}
                    step={1}
                    value={discountPercent}
                    onChange={(e) => {
                      const raw = e.target.value;
                      setDiscountPercent(raw === '' ? 0 : clampDiscountPercent(raw));
                    }}
                    aria-label="Desconto em porcentagem"
                    className="w-full rounded-lg border border-slate-300 bg-white pl-2.5 pr-6 py-1.5 text-xs font-bold text-slate-900 tabular-nums focus:border-amber-500 focus:outline-none"
                  />
                  <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">
                    %
                  </span>
                </div>
              </div>

              <div className="sm:col-span-6 flex items-center gap-1.5 justify-start sm:justify-end">
                <span className="text-[11px] font-semibold text-slate-600">Aplicar em:</span>
                <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setDiscountScope('ALL')}
                    className={`rounded-md px-2 py-1 font-semibold transition cursor-pointer ${
                      discountScope === 'ALL'
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Todos os valores
                  </button>
                  <button
                    type="button"
                    onClick={() => setDiscountScope('SETUP_ONLY')}
                    className={`rounded-md px-2 py-1 font-semibold transition cursor-pointer ${
                      discountScope === 'SETUP_ONLY'
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Só entrada / único
                  </button>
                </div>
              </div>
            </div>

            {/* Optional discount reason */}
            <div>
              <input
                type="text"
                value={discountReason}
                onChange={(e) => setDiscountReason(e.target.value)}
                placeholder="Motivo do desconto exibido na proposta PDF (opcional — ex.: Pagamento no Pix ou fechamento esta semana)"
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-800 focus:border-amber-500 focus:outline-none"
              />
            </div>

            {/* Live summary for recommended option */}
            {recommendedModel && recommendedPrices && (
              <div className="rounded-xl border border-amber-200/80 bg-white px-3 py-2 text-xs flex flex-wrap items-center justify-between gap-2">
                <div className="text-slate-600">
                  <span className="font-bold text-slate-800">
                    Total ({recommendedModel.badge}):
                  </span>{' '}
                  {recommendedPrices.termMonths !== null &&
                  recommendedPrices.finalTermTotalBrl !== null &&
                  recommendedPrices.baseTermTotalBrl !== null ? (
                    <>
                      {recommendedPrices.termSavingsBrl && recommendedPrices.termSavingsBrl > 0 ? (
                        <>
                          <span className="line-through text-slate-400 mr-1.5 tabular-nums">
                            {formatBrl(recommendedPrices.baseTermTotalBrl)}
                          </span>
                          <span className="font-extrabold text-emerald-700 tabular-nums">
                            {formatBrl(recommendedPrices.finalTermTotalBrl)}
                          </span>
                          <span className="text-[11px] text-emerald-700 ml-1.5">
                            ({recommendedPrices.termMonths} meses · economia de{' '}
                            {formatBrl(recommendedPrices.termSavingsBrl)})
                          </span>
                        </>
                      ) : (
                        <span className="font-bold text-slate-900 tabular-nums">
                          {formatBrl(recommendedPrices.finalTermTotalBrl)}{' '}
                          <span className="font-normal text-slate-500">
                            ({recommendedPrices.termMonths} meses)
                          </span>
                        </span>
                      )}
                    </>
                  ) : recommendedPrices.baseSetupBrl > 0 ? (
                    <>
                      {recommendedPrices.setupDiscountApplied ? (
                        <>
                          <span className="line-through text-slate-400 mr-1.5 tabular-nums">
                            {formatBrl(recommendedPrices.baseSetupBrl)}
                          </span>
                          <span className="font-extrabold text-emerald-700 tabular-nums">
                            {formatBrl(recommendedPrices.finalSetupBrl)}
                          </span>
                          <span className="text-[11px] text-emerald-700 ml-1.5">
                            (economia de {formatBrl(recommendedPrices.setupSavingsBrl)})
                          </span>
                        </>
                      ) : (
                        <span className="font-bold text-slate-900 tabular-nums">
                          {formatBrl(recommendedPrices.finalSetupBrl)}
                        </span>
                      )}
                    </>
                  ) : (
                    <>
                      {recommendedPrices.monthlyDiscountApplied ? (
                        <>
                          <span className="line-through text-slate-400 mr-1.5 tabular-nums">
                            {formatBrl(recommendedPrices.baseMonthlyBrl)}/mês
                          </span>
                          <span className="font-extrabold text-emerald-700 tabular-nums">
                            {formatBrl(recommendedPrices.finalMonthlyBrl)}/mês
                          </span>
                        </>
                      ) : (
                        <span className="font-bold text-slate-900 tabular-nums">
                          {formatBrl(recommendedPrices.finalMonthlyBrl)}/mês
                        </span>
                      )}
                    </>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  {discountPercent > 0 && (
                    <button
                      type="button"
                      disabled={savingDiscount}
                      onClick={() => {
                        setDiscountPercent(0);
                        setDiscountReason('');
                        if (savedDiscountPercent > 0 || savedDiscountReason.length > 0) {
                          void handleSaveDiscount({ discountPercent: 0, discountReason: '' });
                        }
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 cursor-pointer"
                    >
                      <RotateCcw className="h-3 w-3" /> Zerar
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={savingDiscount || !hasUnsavedChanges}
                    onClick={() => void handleSaveDiscount()}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold text-white transition cursor-pointer disabled:opacity-50 ${
                      hasUnsavedChanges
                        ? 'bg-emerald-600 hover:bg-emerald-500 shadow-xs'
                        : 'bg-slate-400'
                    }`}
                  >
                    {savingDiscount ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        Atualizando PDF...
                      </>
                    ) : (
                      <>
                        <Save className="h-3.5 w-3.5" />
                        {hasUnsavedChanges ? 'Salvar desconto & Atualizar PDF' : 'PDF atualizado'}
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}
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
              {rec.models.map((m, idx) => {
                const p = computeDiscountedModelPrices(m, discountPercent, discountScope);
                return (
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
                        <div className="flex items-center gap-1.5">
                          {p.hasAnyDiscount && (
                            <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-extrabold text-emerald-800 tabular-nums">
                              -{formatPct(p.pct)}
                            </span>
                          )}
                          {m.recommended && (
                            <span className="rounded-full bg-indigo-600 px-2.5 py-0.5 text-[10px] font-bold text-white">
                              Recomendado
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="font-bold text-sm text-slate-900">{m.name}</div>

                      {/* Price Display */}
                      <div className="rounded-xl bg-slate-50 border border-slate-200 px-3 py-2.5">
                        {p.baseSetupBrl > 0 && p.baseMonthlyBrl > 0 ? (
                          <>
                            {p.setupDiscountApplied && (
                              <div className="text-[11px] text-slate-400 line-through tabular-nums">
                                De {formatBrl(p.baseSetupBrl)}
                              </div>
                            )}
                            <div className="text-lg font-extrabold text-slate-900 tabular-nums">
                              {formatBrl(p.finalSetupBrl)}{' '}
                              <span className="text-xs font-medium text-slate-500">implantação</span>
                            </div>
                            <div className="text-xs font-bold text-emerald-700 tabular-nums">
                              +{' '}
                              {p.monthlyDiscountApplied && (
                                <span className="line-through text-slate-400 font-medium mr-1">
                                  {formatBrl(p.baseMonthlyBrl)}
                                </span>
                              )}
                              {formatBrl(p.finalMonthlyBrl)}/mês
                            </div>
                          </>
                        ) : p.baseMonthlyBrl > 0 ? (
                          <>
                            {p.monthlyDiscountApplied && (
                              <div className="text-[11px] text-slate-400 line-through tabular-nums">
                                De {formatBrl(p.baseMonthlyBrl)}/mês
                              </div>
                            )}
                            <div className="text-lg font-extrabold text-slate-900 tabular-nums">
                              {formatBrl(p.finalMonthlyBrl)}
                              <span className="text-xs font-medium text-slate-500">/mês</span>
                            </div>
                            <div className="text-[11px] font-semibold text-emerald-700">
                              Assinatura mensal (sem entrada pesada)
                            </div>
                          </>
                        ) : (
                          <>
                            {p.setupDiscountApplied && (
                              <div className="text-[11px] text-slate-400 line-through tabular-nums">
                                De {formatBrl(p.baseSetupBrl)}
                              </div>
                            )}
                            <div className="text-lg font-extrabold text-slate-900 tabular-nums">
                              {formatBrl(p.finalSetupBrl)}{' '}
                              <span className="text-xs font-medium text-slate-500">único</span>
                            </div>
                            <div className="text-[11px] font-semibold text-slate-500">
                              Produto preço cheio · sem mensalidade
                            </div>
                          </>
                        )}

                        {/* Total / savings footer inside price box */}
                        {p.termMonths !== null && p.finalTermTotalBrl !== null && p.baseTermTotalBrl !== null ? (
                          <div className="mt-1.5 pt-1.5 border-t border-slate-200 text-[11px] text-slate-600 tabular-nums">
                            Total ({p.termMonths}m):{' '}
                            {p.termSavingsBrl && p.termSavingsBrl > 0 ? (
                              <>
                                <span className="line-through text-slate-400 mr-1">
                                  {formatBrl(p.baseTermTotalBrl)}
                                </span>
                                <strong className="text-emerald-700">
                                  {formatBrl(p.finalTermTotalBrl)}
                                </strong>{' '}
                                <span className="text-emerald-700">
                                  (-{formatBrl(p.termSavingsBrl)})
                                </span>
                              </>
                            ) : (
                              <strong className="text-slate-800">{formatBrl(p.finalTermTotalBrl)}</strong>
                            )}
                          </div>
                        ) : p.setupSavingsBrl > 0 ? (
                          <div className="mt-1.5 pt-1.5 border-t border-slate-200 text-[11px] font-semibold text-emerald-700 tabular-nums">
                            Economia de {formatBrl(p.setupSavingsBrl)} neste pacote
                          </div>
                        ) : p.monthlySavingsBrl > 0 ? (
                          <div className="mt-1.5 pt-1.5 border-t border-slate-200 text-[11px] font-semibold text-emerald-700 tabular-nums">
                            Economia de {formatBrl(p.monthlySavingsBrl)}/mês
                          </div>
                        ) : null}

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
                );
              })}
            </div>
          </section>

          {/* Itemized Regional Breakdown */}
          {rec.itemizedBreakdown.length > 0 && itemizedTotals && (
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
                      <th className="py-2 px-3 text-right">
                        {discountPercent > 0 ? 'Com desconto' : 'Sugerido'}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {rec.itemizedBreakdown.map((item, idx) => {
                      const applies =
                        discountPercent > 0 &&
                        (discountScope === 'ALL' || item.billing === 'unico');
                      const finalVal = applies
                        ? applyDiscountBrl(item.suggestedBrl, discountPercent)
                        : item.suggestedBrl;
                      const discounted = applies && finalVal < item.suggestedBrl;
                      return (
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
                            {discounted && (
                              <span className="block text-[10px] font-medium text-slate-400 line-through">
                                {formatBrl(item.suggestedBrl)}
                                {item.billing === 'mensal' ? '/mês' : ''}
                              </span>
                            )}
                            {formatBrl(finalVal)}
                            {item.billing === 'mensal' ? '/mês' : ''}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot className="border-t-2 border-slate-200 bg-slate-50/80">
                    {itemizedTotals.hasUnique && (
                      <tr>
                        <td colSpan={3} className="py-2 px-3 font-bold text-slate-800">
                          Total dos itens (pagamento único)
                        </td>
                        <td className="py-2 px-3 text-right font-extrabold text-slate-900 whitespace-nowrap tabular-nums">
                          {itemizedTotals.uniqueSavingsBrl > 0 && (
                            <span className="text-[11px] font-medium text-slate-400 line-through mr-1.5">
                              {formatBrl(itemizedTotals.baseUniqueTotalBrl)}
                            </span>
                          )}
                          <span className={itemizedTotals.uniqueSavingsBrl > 0 ? 'text-emerald-700' : ''}>
                            {formatBrl(itemizedTotals.finalUniqueTotalBrl)}
                          </span>
                        </td>
                      </tr>
                    )}
                    {itemizedTotals.hasMonthly && (
                      <tr>
                        <td colSpan={3} className="py-2 px-3 font-bold text-slate-800">
                          Total dos itens (recorrência mensal)
                        </td>
                        <td className="py-2 px-3 text-right font-extrabold text-slate-900 whitespace-nowrap tabular-nums">
                          {itemizedTotals.monthlySavingsBrl > 0 && (
                            <span className="text-[11px] font-medium text-slate-400 line-through mr-1.5">
                              {formatBrl(itemizedTotals.baseMonthlyTotalBrl)}/mês
                            </span>
                          )}
                          <span className={itemizedTotals.monthlySavingsBrl > 0 ? 'text-emerald-700' : ''}>
                            {formatBrl(itemizedTotals.finalMonthlyTotalBrl)}/mês
                          </span>
                        </td>
                      </tr>
                    )}
                  </tfoot>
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
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="text-xs font-bold text-slate-900">
                Mensagem para enviar os valores no WhatsApp
              </span>
              <div className="flex items-center gap-3">
                {discountPercent > 0 && (
                  <button
                    type="button"
                    onClick={handleAppendDiscountToMessage}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 hover:text-amber-900 cursor-pointer"
                  >
                    <Percent className="h-3.5 w-3.5" /> Incluir {formatPct(discountPercent)} no texto
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleCopy(proposalMsgDraft)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:text-indigo-800 cursor-pointer"
                >
                  <Copy className="h-3.5 w-3.5" /> Copiar
                </button>
              </div>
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
