import fs from 'node:fs';
import path from 'node:path';
import { chromium, type Browser } from 'playwright';
import {
  OPPORTUNITY_LABELS,
  WEBSITE_KIND_LABELS,
  clampDiscountPercent,
  distributeBrl,
  type AppSettings,
  type DossierFileInfo,
  type GeneratePricingInput,
  type Lead,
  type PricingDiscountScope,
  type PricingModelKind,
  type PricingModelOption,
  type PricingPlanItem,
  type PricingPositioning,
  type PricingRecommendation,
  type UpdatePricingInput,
} from '@leadhunter/shared';
import type { LeadRepository } from '../db/repository.js';
import { slugifyLeadFolder } from './dossier.js';
import { listLlmModels, normalizeOpenAiBaseUrl } from './llm.js';
import {
  renderCommercialProposalHtml,
  renderInternalPricingMarkdown,
} from './pricingTemplates.js';

export interface ProposalPdfRenderer {
  renderPdf(html: string): Promise<Buffer>;
}

export class PlaywrightProposalPdfRenderer implements ProposalPdfRenderer {
  constructor(private readonly headless = true) {}

  async renderPdf(html: string): Promise<Buffer> {
    let browser: Browser | null = null;
    try {
      browser = await chromium.launch({
        headless: this.headless,
        args: [
          '--no-sandbox',
          '--disable-setuid-sandbox',
          '--disable-dev-shm-usage',
          '--disable-gpu',
        ],
      });
      const context = await browser.newContext({
        locale: 'pt-BR',
        viewport: { width: 1240, height: 1754 },
      });
      const page = await context.newPage();
      await page.setContent(html, { waitUntil: 'load' });
      return await page.pdf({
        format: 'A4',
        printBackground: true,
        preferCSSPageSize: true,
      });
    } finally {
      if (browser) {
        await browser.close().catch(() => {});
      }
    }
  }
}

function extractJsonObject(raw: string): Record<string, unknown> {
  const trimmed = raw.trim();
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenceMatch ? fenceMatch[1].trim() : trimmed;
  try {
    return JSON.parse(candidate) as Record<string, unknown>;
  } catch {
    const first = candidate.indexOf('{');
    const last = candidate.lastIndexOf('}');
    if (first >= 0 && last > first) {
      return JSON.parse(candidate.slice(first, last + 1)) as Record<string, unknown>;
    }
    throw new Error('O modelo não retornou um JSON válido para o orçamento.');
  }
}

function num(v: unknown, fallback = 0): number {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : fallback;
}

/**
 * Ajusta os preços dos itens para que fechem com os valores do plano. Se o modelo
 * não detalhar toda cobrança do plano, descarta os itens em vez de inventar preços.
 */
function parsePlanItems(raw: unknown, setupBrl: number, monthlyBrl: number): PricingPlanItem[] {
  const parsed: PricingPlanItem[] = (Array.isArray(raw) ? raw : [])
    .map((entry) => {
      const obj = (entry && typeof entry === 'object' ? entry : {}) as Record<string, unknown>;
      return {
        name: String(obj.name ?? '').trim(),
        billing: String(obj.billing ?? '').toLowerCase().includes('mens')
          ? ('mensal' as const)
          : ('unico' as const),
        priceBrl: num(obj.priceBrl, 0),
      };
    })
    .filter((i) => i.name.length > 0 && i.priceBrl > 0)
    .slice(0, 12);

  const result: PricingPlanItem[] = [];
  for (const [billing, total] of [['unico', setupBrl], ['mensal', monthlyBrl]] as const) {
    if (total <= 0) continue;
    const group = parsed.filter((i) => i.billing === billing);
    if (group.length === 0) return [];
    const prices = distributeBrl(total, group.map((i) => i.priceBrl));
    result.push(...group.map((i, idx) => ({ ...i, priceBrl: prices[idx] })));
  }
  return result;
}

const VALID_KINDS = new Set<PricingModelKind>(['ONE_TIME', 'SUBSCRIPTION', 'HYBRID', 'ENTRY_DOOR']);

export async function generatePricingWithLlm(
  lead: Lead,
  positioning: PricingPositioning,
  customScope: string | undefined,
  settings: AppSettings,
  fetchFn: typeof fetch = fetch,
): Promise<{ recommendation: PricingRecommendation; modelUsed: string }> {
  const baseUrl = normalizeOpenAiBaseUrl(settings.llmBaseUrl);
  let model = settings.llmModel.trim();
  if (!model) {
    const models = await listLlmModels(baseUrl, settings.llmApiKey, fetchFn);
    if (models.length === 0) {
      throw new Error('Nenhum modelo configurado no OmniRoute.');
    }
    model = models[0].id;
  }

  const positioningGuide: Record<PricingPositioning, string> = {
    ENTRY:
      'ECONÔMICO / INÍCIO DE PORTFÓLIO: valores bem competitivos para destravar os primeiros fechamentos na cidade sem queimar o mercado (aprox. 20-30% abaixo da média de agências locais).',
    MARKET:
      'MERCADO REGIONAL (EQUILIBRADO): valores realistas e justos praticados por profissionais/freelancers sêniores e pequenas agências naquela cidade/região do Brasil.',
    PREMIUM:
      'ALTO VALOR / CONSULTIVO: valores mais elevados justificados por acompanhamento próximo, estratégia completa e alto ticket médio do nicho.',
  };

  const region = lead.city || settings.sellerProfile.cityBase || 'Interior de SP';

  const systemPrompt = `Você é um consultor especialista em precificação B2B para serviços digitais (criação de sites/landing pages, otimização de Google Meu Negócio e automações de WhatsApp/agendamento) para comércios locais no Brasil.

SUA MISSÃO:
Estimar e recomendar valores REALISTAS em Reais (BRL) baseados:
1. Na REGIÃO/CIDADE do cliente (${region}) — calibre para a realidade econômica local (ex.: cidade polo do interior paulista como Presidente Prudente tem valores menores que São Paulo capital, mas superiores a municípios muito pequenos).
2. No NICHO e ticket médio estimado do negócio (${lead.category || 'comércio local'}) — clínicas, odontologia, estética, advocacia e imobiliárias suportam tickets mais altos que comércios de margem baixa.
3. No POSICIONAMENTO escolhido pelo vendedor: ${positioningGuide[positioning]}
4. No ESCOPO real proposto para este lead (alinhado ao insight, dossiê e mensagem do WhatsApp).

IMPORTANTE:
- Forneça EXATAMENTE 4 opções de modelos comerciais em "models":
  1) "ONE_TIME": Produto Preço Cheio (projeto fechado, pagamento único, sem mensalidade obrigatória)
  2) "SUBSCRIPTION": Serviço por Mensalidade (modelo assinatura / "Site + Gestão como Serviço", sem taxa de entrada alta ou entrada zero, com recorrência mensal e permanência sugerida)
  3) "HYBRID": Híbrido (implantação + mensalidade acessível de manutenção/Google/automação — normalmente o mais equilibrado)
  4) "ENTRY_DOOR": Porta de Entrada (pacote enxuto de baixo atrito caso o cliente ache os pacotes principais caros)
- Em cada opção, "items" detalha o preço de cada item do plano: a soma dos itens "unico" deve ser igual a setupPriceBrl e a soma dos itens "mensal" igual a monthlyPriceBrl.
- Marque apenas UMA opção como "recommended": true (a mais inteligente para este lead específico).
- Todos os valores numéricos em reais inteiros (ex: 1200, 197, 450). Sem símbolos nos campos numéricos.
- NÃO inclua nome/telefone/agência pessoal na proposta.

Responda EXCLUSIVAMENTE em JSON válido seguindo exatamente este schema:
{
  "regionLabel": "nome da cidade/região e perfil econômico resumido",
  "marketContext": "2-3 frases explicando a faixa cobrada nessa região e o potencial financeiro desse nicho específico",
  "estimatedClientTicket": "ex: R$ 250 a R$ 1.500 por cliente/procedimento",
  "roiArgument": "1-2 frases prontas provando quantos clientes extras por mês pagam o serviço",
  "models": [
    {
      "kind": "ONE_TIME" | "SUBSCRIPTION" | "HYBRID" | "ENTRY_DOOR",
      "name": "nome claro da opção",
      "badge": "etiqueta curta (ex: Preço Cheio, Assinatura Mensal, Implantação + Mensal, Porta de Entrada)",
      "recommended": true | false,
      "setupPriceBrl": 0,
      "monthlyPriceBrl": 0,
      "suggestedRangeText": "ex: R$ 1.200 a R$ 1.800 na região",
      "paymentTerms": "ex: 50% entrada + 50% na entrega, ou 3x sem juros / 5% off no Pix",
      "minimumTermMonths": null | 6 | 12,
      "deliverables": ["3 a 5 entregáveis objetivos inclusos nesta modalidade"],
      "items": [
        { "name": "item incluso neste plano", "billing": "unico" | "mensal", "priceBrl": 0 }
      ],
      "prosForSeller": "por que esta opção é boa (ou ponto de atenção) para você",
      "bestWhen": "quando apresentar esta opção ao cliente"
    }
  ],
  "itemizedBreakdown": [
    {
      "item": "nome do serviço/item",
      "billing": "unico" | "mensal",
      "regionalMinBrl": 0,
      "regionalMaxBrl": 0,
      "suggestedBrl": 0,
      "rationale": "breve justificativa do valor na região"
    }
  ],
  "objectionHandlers": [
    { "objection": "objeção comum do dono de comércio local", "response": "resposta curta, consultiva e convincente" }
  ],
  "proposalWhatsappMessage": "mensagem natural (4-5 linhas) para apresentar as opções de valor no WhatsApp sem soar robotizado",
  "negotiationTips": ["2 a 4 dicas táticas para fechar este cliente específico"]
}`;

  const payload = {
    posicionamento: positioning,
    escopoAdicionalDoUsuario: customScope?.trim() || null,
    comercio: {
      nome: lead.name,
      categoria: lead.category,
      cidade: region,
      endereco: lead.address,
      siteAtual: lead.websiteUrl,
      tipoSite: WEBSITE_KIND_LABELS[lead.websiteKind],
      nota: lead.rating,
      avaliacoes: lead.reviewsCount,
      score: lead.score,
      oportunidadePrincipal: OPPORTUNITY_LABELS[lead.insight?.recommendedService ?? lead.primaryOpportunity],
    },
    auditoria: lead.audit
      ? {
          usaAnunciosOuPixel: lead.audit.analyticsTools,
          problemas: lead.audit.issues,
          doresReviews: lead.audit.reviewPainSignals,
        }
      : null,
    insight: lead.insight
      ? {
          ofertaSugerida: lead.insight.recommendedServiceLabel,
          dores: lead.insight.painPoints,
          mensagemWhatsapp: lead.insight.whatsappMessage,
        }
      : null,
    dossie: lead.dossier
      ? {
          mensagemAncora: lead.dossier.anchorWhatsappMessage,
          incluiSite: lead.dossier.includeSitePreview,
          incluiAutomacao: lead.dossier.includeAutomationFlow,
          incluiGoogleReviews: lead.dossier.includeReviewReplies,
          planoDeAcao: lead.dossier.plan.actionPlan.map((a) => a.title),
        }
      : null,
  };

  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (settings.llmApiKey.trim()) {
    headers.Authorization = `Bearer ${settings.llmApiKey.trim()}`;
  }

  const res = await fetchFn(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers,
    signal: AbortSignal.timeout(90_000),
    body: JSON.stringify({
      model,
      temperature: 0.35,
      messages: [
        { role: 'system', content: systemPrompt },
        {
          role: 'user',
          content: `Pesquise/calibre os valores de mercado para esta região e gere o estudo de precificação em JSON:\n${JSON.stringify(payload, null, 2)}`,
        },
      ],
    }),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Erro HTTP ${res.status} do OmniRoute ao gerar orçamento: ${text.slice(0, 240)}`);
  }

  const json = (await res.json()) as {
    model?: string;
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = json.choices?.[0]?.message?.content;
  if (!content) {
    throw new Error('OmniRoute retornou resposta vazia ao gerar orçamento.');
  }

  const raw = extractJsonObject(content);

  const rawModels = Array.isArray(raw.models) ? raw.models : [];
  const models: PricingModelOption[] = rawModels
    .map((m): PricingModelOption | null => {
      if (!m || typeof m !== 'object') return null;
      const obj = m as Record<string, unknown>;
      const rawKind = String(obj.kind ?? '').toUpperCase().trim() as PricingModelKind;
      const kind: PricingModelKind = VALID_KINDS.has(rawKind) ? rawKind : 'ONE_TIME';
      const deliverables = Array.isArray(obj.deliverables)
        ? obj.deliverables.map((d) => String(d ?? '').trim()).filter(Boolean).slice(0, 6)
        : [];
      const minTermRaw = obj.minimumTermMonths;
      const minimumTermMonths =
        minTermRaw === null || minTermRaw === undefined || minTermRaw === ''
          ? null
          : Math.max(1, Math.round(Number(minTermRaw))) || null;

      return {
        kind,
        name: String(obj.name ?? '').trim() || 'Proposta Comercial',
        badge: String(obj.badge ?? '').trim() || kind,
        recommended: Boolean(obj.recommended),
        setupPriceBrl: num(obj.setupPriceBrl, 0),
        monthlyPriceBrl: num(obj.monthlyPriceBrl, 0),
        suggestedRangeText: String(obj.suggestedRangeText ?? '').trim() || 'Calibrado para a região',
        paymentTerms: String(obj.paymentTerms ?? '').trim() || '50% na aprovação e 50% na entrega',
        minimumTermMonths,
        deliverables: deliverables.length > 0 ? deliverables : ['Entrega personalizada conforme diagnóstico'],
        items: parsePlanItems(obj.items, num(obj.setupPriceBrl, 0), num(obj.monthlyPriceBrl, 0)),
        prosForSeller: String(obj.prosForSeller ?? '').trim(),
        bestWhen: String(obj.bestWhen ?? '').trim(),
      };
    })
    .filter((x): x is PricingModelOption => x !== null)
    .slice(0, 5);

  // Ensure at least one recommended model if none flagged
  if (models.length > 0 && !models.some((m) => m.recommended)) {
    const hybrid = models.find((m) => m.kind === 'HYBRID');
    (hybrid ?? models[0]).recommended = true;
  }

  const rawBreakdown = Array.isArray(raw.itemizedBreakdown) ? raw.itemizedBreakdown : [];
  const itemizedBreakdown = rawBreakdown
    .map((b) => {
      const obj = (b && typeof b === 'object' ? b : {}) as Record<string, unknown>;
      return {
        item: String(obj.item ?? '').trim(),
        billing: (String(obj.billing ?? '').toLowerCase().includes('mens') ? 'mensal' : 'unico') as
          | 'unico'
          | 'mensal',
        regionalMinBrl: num(obj.regionalMinBrl, 0),
        regionalMaxBrl: num(obj.regionalMaxBrl, 0),
        suggestedBrl: num(obj.suggestedBrl, 0),
        rationale: String(obj.rationale ?? '').trim(),
      };
    })
    .filter((i) => i.item.length > 0)
    .slice(0, 8);

  const rawObj = Array.isArray(raw.objectionHandlers) ? raw.objectionHandlers : [];
  const objectionHandlers = rawObj
    .map((o) => {
      const obj = (o && typeof o === 'object' ? o : {}) as Record<string, unknown>;
      return {
        objection: String(obj.objection ?? '').trim(),
        response: String(obj.response ?? '').trim(),
      };
    })
    .filter((o) => o.objection.length > 0 && o.response.length > 0)
    .slice(0, 5);

  const negotiationTips = Array.isArray(raw.negotiationTips)
    ? raw.negotiationTips.map((t) => String(t ?? '').trim()).filter(Boolean).slice(0, 5)
    : [];

  const recommendation: PricingRecommendation = {
    regionLabel: String(raw.regionLabel ?? '').trim() || region,
    marketContext:
      String(raw.marketContext ?? '').trim() ||
      `Referência calibrada para ${region} considerando comércios locais no segmento de ${lead.category || 'serviços'}.`,
    estimatedClientTicket: String(raw.estimatedClientTicket ?? '').trim() || 'Variável conforme serviço',
    roiArgument:
      String(raw.roiArgument ?? '').trim() ||
      'Com poucos novos clientes vindos pelo Google e WhatsApp por mês, o projeto já se paga e passa a gerar lucro recorrente.',
    models:
      models.length > 0
        ? models
        : [
            {
              kind: 'ONE_TIME',
              name: 'Projeto Fechado (Preço Cheio)',
              badge: 'Preço Cheio',
              recommended: false,
              setupPriceBrl: 1400,
              monthlyPriceBrl: 0,
              suggestedRangeText: 'R$ 1.200 a R$ 1.800 na região',
              paymentTerms: '50% na entrada + 50% na entrega (ou 3x no cartão)',
              minimumTermMonths: null,
              deliverables: ['Site profissional responsivo', 'Integração WhatsApp', 'Ajustes no Google Meu Negócio'],
              prosForSeller: 'Entrada de caixa imediata.',
              bestWhen: 'Cliente prefere pagar uma vez e não ter mensalidade.',
            },
            {
              kind: 'SUBSCRIPTION',
              name: 'Serviço por Mensalidade (Assinatura)',
              badge: 'Mensalidade',
              recommended: false,
              setupPriceBrl: 0,
              monthlyPriceBrl: 249,
              suggestedRangeText: 'R$ 199 a R$ 349/mês na região',
              paymentTerms: 'Mensal via Pix/Boleto recorrente (sem entrada)',
              minimumTermMonths: 12,
              deliverables: ['Site + hospedagem inclusa', 'Manutenção e atualizações', 'Gestão básica do Google Maps'],
              prosForSeller: 'Gera receita recorrente previsível (MRR) e reduz objeção inicial.',
              bestWhen: 'Cliente quer começar rápido sem desembolso inicial alto.',
            },
            {
              kind: 'HYBRID',
              name: 'Implantação + Acompanhamento Mensal',
              badge: 'Híbrido',
              recommended: true,
              setupPriceBrl: 900,
              monthlyPriceBrl: 150,
              suggestedRangeText: 'R$ 800–1.200 setup + R$ 120–200/mês',
              paymentTerms: 'Implantação em até 2x + mensalidade após publicação',
              minimumTermMonths: 6,
              deliverables: ['Site sob medida + Google Maps', 'Hospedagem, SSL e suporte', 'Ajustes mensais e automação'],
              prosForSeller: 'Combina caixa na largada com recorrência mensal estável.',
              bestWhen: 'Melhor equilíbrio para a maioria dos comércios locais.',
            },
          ],
    itemizedBreakdown,
    objectionHandlers,
    proposalWhatsappMessage:
      String(raw.proposalWhatsappMessage ?? '').trim() ||
      `Montei opções flexíveis para ${lead.name} — tanto no formato projeto fechado quanto por mensalidade sem entrada pesada. Posso te enviar o resumo com os valores para você comparar qual faz mais sentido hoje?`,
    negotiationTips,
  };

  return { recommendation, modelUsed: json.model || model };
}

export class PricingService {
  constructor(
    private readonly repo: LeadRepository,
    private readonly dataDir: string,
    private readonly pdfRenderer: ProposalPdfRenderer,
    private readonly fetchFn: typeof fetch = fetch,
  ) {}

  getLeadFolderPath(folderName: string): string {
    const dir = path.join(this.dataDir, 'dossiers', path.basename(folderName));
    fs.mkdirSync(dir, { recursive: true });
    return dir;
  }

  private async persistPricingFiles(
    lead: Lead,
    folderName: string,
    positioning: PricingPositioning,
    recommendation: PricingRecommendation,
  ): Promise<DossierFileInfo[]> {
    const folderPath = this.getLeadFolderPath(folderName);

    const proposalHtml = renderCommercialProposalHtml(lead, recommendation);
    const proposalPdf = await this.pdfRenderer.renderPdf(proposalHtml);
    const internalMd = renderInternalPricingMarkdown(lead, positioning, recommendation);

    const files: DossierFileInfo[] = [];
    const writeFile = (
      name: string,
      label: string,
      mimeType: string,
      kind: DossierFileInfo['kind'],
      content: Buffer | string,
    ) => {
      const buf = typeof content === 'string' ? Buffer.from(content, 'utf8') : content;
      fs.writeFileSync(path.join(folderPath, name), buf);
      files.push({ name, label, mimeType, sizeBytes: buf.length, kind });
    };

    writeFile(
      'proposta-valores.pdf',
      'Proposta de Valores p/ Cliente (PDF)',
      'application/pdf',
      'pdf',
      proposalPdf,
    );
    writeFile(
      'proposta-valores.html',
      'Proposta de Valores p/ Cliente (HTML)',
      'text/html; charset=utf-8',
      'html',
      proposalHtml,
    );
    writeFile(
      'orcamento-interno.md',
      'Guia Interno de Precificação & Objeções (MD)',
      'text/markdown; charset=utf-8',
      'markdown',
      internalMd,
    );

    return files;
  }

  async generateForLead(leadId: number, input: GeneratePricingInput = {}): Promise<Lead> {
    const lead = this.repo.getLeadById(leadId);
    if (!lead) {
      throw new Error('Lead não encontrado.');
    }

    const positioning: PricingPositioning = input.positioning ?? 'MARKET';
    const settings = this.repo.getSettings();

    const { recommendation, modelUsed } = await generatePricingWithLlm(
      lead,
      positioning,
      input.customScope,
      settings,
      this.fetchFn,
    );

    const folderName = lead.dossier?.folderName || slugifyLeadFolder(lead.id, lead.name);
    const files = await this.persistPricingFiles(lead, folderName, positioning, recommendation);

    this.repo.savePricing(leadId, {
      positioning,
      folderName,
      recommendation,
      files,
      modelUsed,
    });

    return this.repo.getLeadById(leadId)!;
  }

  async updateForLead(leadId: number, input: UpdatePricingInput): Promise<Lead> {
    const lead = this.repo.getLeadById(leadId);
    if (!lead) {
      throw new Error('Lead não encontrado.');
    }
    if (!lead.pricing) {
      throw new Error('Orçamento ainda não gerado para este lead.');
    }

    const current = lead.pricing.recommendation;
    const discountPercent =
      input.discountPercent !== undefined
        ? clampDiscountPercent(input.discountPercent)
        : clampDiscountPercent(current.discountPercent ?? 0);

    const rawScope = input.discountScope ?? current.discountScope ?? 'ALL';
    const discountScope: PricingDiscountScope = rawScope === 'SETUP_ONLY' ? 'SETUP_ONLY' : 'ALL';
    const discountReason =
      input.discountReason !== undefined
        ? input.discountReason.trim()
        : (current.discountReason ?? '').trim();

    const updatedRec: PricingRecommendation = {
      ...current,
      discountPercent,
      discountScope,
      discountReason: discountReason || undefined,
      proposalWhatsappMessage:
        input.proposalWhatsappMessage !== undefined
          ? input.proposalWhatsappMessage.trim() || current.proposalWhatsappMessage
          : current.proposalWhatsappMessage,
    };

    const files = await this.persistPricingFiles(
      lead,
      lead.pricing.folderName,
      lead.pricing.positioning,
      updatedRec,
    );

    this.repo.savePricing(leadId, {
      positioning: lead.pricing.positioning,
      folderName: lead.pricing.folderName,
      recommendation: updatedRec,
      files,
      modelUsed: lead.pricing.modelUsed,
    });

    return this.repo.getLeadById(leadId)!;
  }

  /** Gera na hora a proposta do cliente contendo apenas o plano escolhido. */
  async renderPlanProposal(
    leadId: number,
    planIndex: number,
  ): Promise<{ pdf: Buffer; fileName: string }> {
    const lead = this.repo.getLeadById(leadId);
    const plan = lead?.pricing?.recommendation.models[planIndex];
    if (!lead?.pricing || !plan) {
      throw new Error('Plano não encontrado.');
    }
    const html = renderCommercialProposalHtml(lead, lead.pricing.recommendation, planIndex);
    const slug =
      plan.name
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || `plano-${planIndex + 1}`;
    return {
      pdf: await this.pdfRenderer.renderPdf(html),
      fileName: `${lead.pricing.folderName}-proposta-${slug}.pdf`,
    };
  }

  deleteForLead(leadId: number): boolean {
    const lead = this.repo.getLeadById(leadId);
    if (lead?.pricing) {
      const folderPath = path.join(this.dataDir, 'dossiers', path.basename(lead.pricing.folderName));
      for (const f of lead.pricing.files) {
        const full = path.join(folderPath, path.basename(f.name));
        if (fs.existsSync(full)) fs.rmSync(full, { force: true });
      }
    }
    return this.repo.deletePricing(leadId);
  }
}
