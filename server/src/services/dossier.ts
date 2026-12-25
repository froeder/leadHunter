import fs from 'node:fs';
import path from 'node:path';
import { chromium, type Browser } from 'playwright';
import {
  OPPORTUNITY_LABELS,
  WEBSITE_KIND_LABELS,
  type AppSettings,
  type DossierFileInfo,
  type DossierPlan,
  type DossierSiteBlueprint,
  type GenerateDossierInput,
  type Lead,
  type LeadDossier,
} from '@leadhunter/shared';
import type { LeadRepository } from '../db/repository.js';
import {
  renderAutomationFlowHtml,
  renderDiagnosticReportHtml,
  renderKitMarkdown,
  renderSitePreviewHtml,
} from './dossierTemplates.js';
import { listLlmModels, normalizeOpenAiBaseUrl } from './llm.js';

export interface DossierRenderArtifacts {
  pdfBuffer: Buffer | null;
  desktopScreenshot: Buffer | null;
  mobileScreenshot: Buffer | null;
}

export interface DossierRenderAdapter {
  render(input: {
    sitePreviewHtml: string | null;
    diagnosticHtmlBuilder: (shots: {
      desktopBase64: string | null;
      mobileBase64: string | null;
    }) => string;
  }): Promise<{
    diagnosticHtml: string;
    artifacts: DossierRenderArtifacts;
  }>;
}

export class PlaywrightDossierRenderer implements DossierRenderAdapter {
  constructor(private readonly headless = true) {}

  async render(input: {
    sitePreviewHtml: string | null;
    diagnosticHtmlBuilder: (shots: {
      desktopBase64: string | null;
      mobileBase64: string | null;
    }) => string;
  }): Promise<{ diagnosticHtml: string; artifacts: DossierRenderArtifacts }> {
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
        viewport: { width: 1280, height: 820 },
      });
      const page = await context.newPage();

      let desktopScreenshot: Buffer | null = null;
      let mobileScreenshot: Buffer | null = null;

      if (input.sitePreviewHtml) {
        await page.setViewportSize({ width: 1280, height: 820 });
        await page.setContent(input.sitePreviewHtml, { waitUntil: 'load' });
        desktopScreenshot = await page.screenshot({ type: 'png', fullPage: false });

        await page.setViewportSize({ width: 390, height: 844 });
        await page.setContent(input.sitePreviewHtml, { waitUntil: 'load' });
        mobileScreenshot = await page.screenshot({ type: 'png', fullPage: false });
      }

      const diagnosticHtml = input.diagnosticHtmlBuilder({
        desktopBase64: desktopScreenshot ? desktopScreenshot.toString('base64') : null,
        mobileBase64: mobileScreenshot ? mobileScreenshot.toString('base64') : null,
      });

      await page.setViewportSize({ width: 1240, height: 1754 });
      await page.setContent(diagnosticHtml, { waitUntil: 'load' });
      const pdfBuffer = await page.pdf({
        format: 'A4',
        printBackground: true,
        preferCSSPageSize: true,
      });

      return {
        diagnosticHtml,
        artifacts: {
          pdfBuffer,
          desktopScreenshot,
          mobileScreenshot,
        },
      };
    } finally {
      if (browser) {
        await browser.close().catch(() => {});
      }
    }
  }
}

export function slugifyLeadFolder(leadId: number, name: string): string {
  const slug = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return `${leadId}-${slug || 'lead'}`;
}

export function inferDossierFlags(
  lead: Lead,
  whatsappMessage: string,
  overrides?: GenerateDossierInput,
): {
  includeSitePreview: boolean;
  includeAutomationFlow: boolean;
  includeReviewReplies: boolean;
} {
  const msg = whatsappMessage.toLowerCase();
  const opp = lead.insight?.recommendedService ?? lead.primaryOpportunity;

  const defaultSite =
    /(site|p[aá]gina|landing|redesign|novo visual|presen[cç]a online)/i.test(msg) ||
    opp === 'SITE' ||
    opp === 'REDESIGN' ||
    opp === 'FULL_PACKAGE' ||
    lead.websiteKind === 'NONE' ||
    lead.websiteKind === 'SOCIAL_ONLY';

  const defaultAutomation =
    /(automa[cç]|whatsapp|agendament|atendimento|resposta autom|chatbot|fluxo)/i.test(msg) ||
    opp === 'AUTOMATION' ||
    opp === 'FULL_PACKAGE' ||
    (lead.audit?.reviewPainSignals.length ?? 0) > 0;

  const defaultReviews =
    /(avalia[cç]|google|maps|perfil|respostas)/i.test(msg) ||
    opp === 'LOCAL_PRESENCE' ||
    lead.audit?.ownerRepliesToReviews === false ||
    (lead.audit?.reviewsSample.some((r) => !r.ownerReplied && r.text.length > 10) ?? false);

  return {
    includeSitePreview: overrides?.includeSitePreview ?? defaultSite,
    includeAutomationFlow: overrides?.includeAutomationFlow ?? defaultAutomation,
    includeReviewReplies: overrides?.includeReviewReplies ?? defaultReviews,
  };
}

function guessPaletteFromCategory(category: string | null): DossierSiteBlueprint['palette'] {
  const c = (category ?? '').toLowerCase();
  if (/(est[eé]tica|beleza|sal[aã]o|manicure|spa|depila|sobrancelha|cabelo)/i.test(c)) return 'rose';
  if (/(odont|dentist|cl[ií]nica|m[eé]dic|sa[uú]de|fisioterap|psic[oó]log|veterin|pet|nutri)/i.test(c)) {
    return 'teal';
  }
  if (/(oficina|mec[aâ]nic|auto|funilaria|academia|crossfit|constru|eletric)/i.test(c)) return 'amber';
  if (/(restaurante|pizzaria|hamburgueria|lanchonete|caf[eé]|padaria|churrasc|gastron|doceria)/i.test(c)) {
    return 'terracotta';
  }
  if (/(advocacia|advogad|imobili[aá]ri|contabil|consultor|engenharia|arquitet)/i.test(c)) return 'navy';
  return 'indigo';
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
    throw new Error('O modelo não retornou um JSON válido para o dossiê.');
  }
}

export async function generateDossierPlanWithLlm(
  lead: Lead,
  anchorWhatsappMessage: string,
  flags: {
    includeSitePreview: boolean;
    includeAutomationFlow: boolean;
    includeReviewReplies: boolean;
  },
  settings: AppSettings,
  fetchFn: typeof fetch = fetch,
): Promise<{ plan: DossierPlan; modelUsed: string }> {
  const baseUrl = normalizeOpenAiBaseUrl(settings.llmBaseUrl);
  let model = settings.llmModel.trim();
  if (!model) {
    const models = await listLlmModels(baseUrl, settings.llmApiKey, fetchFn);
    if (models.length === 0) {
      throw new Error('Nenhum modelo configurado no OmniRoute.');
    }
    model = models[0].id;
  }

  const unansweredReviews = (lead.audit?.reviewsSample ?? [])
    .filter((r) => !r.ownerReplied && r.text.trim().length > 8)
    .slice(0, 3);

  const systemPrompt = `Você é um consultor digital sênior criando um material de apresentação sob medida (PDF + prévia) para enviar a um comércio local brasileiro QUE ACABOU DE RESPONDER "pode mandar!" à sua primeira mensagem de WhatsApp.

REGRA DE OURO (COERÊNCIA ABSOLUTA):
- O material DEVE cumprir EXATAMENTE o que foi prometido na "MENSAGEM DE WHATSAPP ENVIADA" abaixo.
- NÃO inclua identidade pessoal, nome de agência, telefone do vendedor ou assinatura comercial sua (o cliente quer o material neutro por enquanto).
- Baseie-se apenas em dados reais fornecidos. Escreva em português claro, sem jargões técnicos pesados, focado em atrair clientes e gerar agendamentos/vendas.

Retorne EXCLUSIVAMENTE JSON válido com esta estrutura:
{
  "headline": "subtítulo forte de 1 linha alinhado à mensagem do WhatsApp",
  "executiveSummary": "parágrafo curto (3-4 linhas) resumindo o momento atual do negócio e o ganho prático das melhorias propostas",
  "currentStrengths": ["2 a 4 pontos fortes reais do comércio"],
  "missedOpportunities": [
    { "title": "problema real detectado", "businessImpact": "o que isso faz perder em clientes/agendamentos na prática" }
  ],
  "actionPlan": [
    { "title": "passo prático", "description": "o que será feito em linguagem simples", "expectedImpact": "ganho concreto para o negócio" }
  ],
  "googleTips": ["2 a 4 dicas diretas para o perfil do Google Maps deste comércio"],
  "reviewReplies": ${
    flags.includeReviewReplies
      ? '[{ "author": "nome real do avaliador", "originalSnippet": "trecho curto da avaliação real", "suggestedReply": "resposta calorosa, natural e profissional pronta para copiar e colar" }]'
      : '[]'
  },
  "siteBlueprint": ${
    flags.includeSitePreview
      ? `{
    "palette": "rose" | "teal" | "amber" | "terracotta" | "navy" | "indigo",
    "tagline": "especialidade curta",
    "heroTitle": "título envolvente para o topo do site do cliente",
    "heroSubtitle": "subtítulo persuasivo focado no cliente final da cidade",
    "ctaLabel": "texto curto do botão WhatsApp (ex: Agendar avaliação no WhatsApp)",
    "services": [{ "title": "serviço realista do nicho", "description": "descrição curta voltada a benefício" }],
    "highlights": ["3 diferenciais concretos do negócio"],
    "aboutText": "2 linhas naturais sobre o comércio"
  }`
      : 'null'
  },
  "automationFlow": ${
    flags.includeAutomationFlow
      ? `{
    "title": "título da simulação de atendimento automático",
    "subtitle": "1 linha explicando como funciona no dia a dia",
    "conversation": [
      { "sender": "client", "text": "pergunta realista de cliente deste nicho" },
      { "sender": "bot", "text": "resposta automática cordial e direta", "delayLabel": "5s" }
    ],
    "steps": [{ "step": "nome da etapa", "detail": "o que a automação faz" }]
  }`
      : 'null'
  },
  "deliveryMessage": "mensagem curta de WhatsApp (2-3 linhas) para enviar junto com o PDF quando o cliente responder que quer ver o resumo",
  "followupMessage": "mensagem leve de follow-up (2 linhas) para mandar 48h depois caso não responda"
}`;

  const payload = {
    mensagemWhatsappEnviada: anchorWhatsappMessage,
    blocosSolicitados: flags,
    comercio: {
      nome: lead.name,
      categoria: lead.category,
      cidade: lead.city,
      endereco: lead.address,
      telefone: lead.phone,
      siteAtual: lead.websiteUrl,
      tipoSite: WEBSITE_KIND_LABELS[lead.websiteKind],
      nota: lead.rating,
      totalAvaliacoes: lead.reviewsCount,
      oportunidade: OPPORTUNITY_LABELS[lead.insight?.recommendedService ?? lead.primaryOpportunity],
    },
    insightsAnteriores: lead.insight
      ? {
          oferta: lead.insight.recommendedServiceLabel,
          dores: lead.insight.painPoints,
          pontosFortes: lead.insight.opportunityHighlights,
          pitch: lead.insight.pitchAngle,
        }
      : null,
    auditoria: lead.audit
      ? {
          problemas: lead.audit.issues,
          positivos: lead.audit.positiveSignals,
          donoRespondeReviews: lead.audit.ownerRepliesToReviews,
          doresNasReviews: lead.audit.reviewPainSignals,
          avaliacoesSemResposta: unansweredReviews,
          amostraAvaliacoes: lead.audit.reviewsSample.slice(0, 5),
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
      temperature: 0.45,
      messages: [
        { role: 'system', content: systemPrompt },
        {
          role: 'user',
          content: `Gere o dossiê comercial em JSON estritamente alinhado à mensagem do WhatsApp:\n${JSON.stringify(payload, null, 2)}`,
        },
      ],
    }),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Erro HTTP ${res.status} do OmniRoute ao gerar dossiê: ${text.slice(0, 240)}`);
  }

  const json = (await res.json()) as {
    model?: string;
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = json.choices?.[0]?.message?.content;
  if (!content) {
    throw new Error('OmniRoute retornou resposta vazia ao gerar o dossiê.');
  }

  const raw = extractJsonObject(content);
  const validPalettes = new Set(['rose', 'teal', 'amber', 'terracotta', 'navy', 'indigo']);
  const defaultPalette = guessPaletteFromCategory(lead.category);

  const strArr = (v: unknown, fallback: string[]): string[] => {
    if (!Array.isArray(v)) return fallback;
    const out = v.map((x) => String(x ?? '').trim()).filter(Boolean);
    return out.length > 0 ? out : fallback;
  };

  let siteBlueprint: DossierSiteBlueprint | null = null;
  if (flags.includeSitePreview) {
    const sb = (raw.siteBlueprint && typeof raw.siteBlueprint === 'object'
      ? raw.siteBlueprint
      : {}) as Record<string, unknown>;
    const pal = String(sb.palette ?? '').toLowerCase();
    const servicesRaw = Array.isArray(sb.services) ? sb.services : [];
    const services = servicesRaw
      .map((item) => {
        const obj = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
        return {
          title: String(obj.title ?? '').trim(),
          description: String(obj.description ?? '').trim(),
        };
      })
      .filter((s) => s.title.length > 0)
      .slice(0, 6);

    siteBlueprint = {
      palette: (validPalettes.has(pal) ? pal : defaultPalette) as DossierSiteBlueprint['palette'],
      tagline: String(sb.tagline ?? '').trim() || lead.category || 'Atendimento especializado',
      heroTitle: String(sb.heroTitle ?? '').trim() || lead.name,
      heroSubtitle:
        String(sb.heroSubtitle ?? '').trim() ||
        `Cuidado, qualidade e agendamento facilitado em ${lead.city || 'sua região'}.`,
      ctaLabel: String(sb.ctaLabel ?? '').trim() || 'Agendar pelo WhatsApp',
      services:
        services.length > 0
          ? services
          : [
              {
                title: lead.category || 'Atendimento Personalizado',
                description: 'Acompanhamento dedicado para oferecer a melhor experiência desde o primeiro contato.',
              },
              {
                title: 'Agendamento Facilitado',
                description: 'Atendimento rápido direto pelo WhatsApp para tirar dúvidas e reservar horários.',
              },
              {
                title: 'Confiança Local',
                description: `Referência em ${lead.city || 'toda a região'} com foco em qualidade e resultado.`,
              },
            ],
      highlights: strArr(sb.highlights, [
        'Atendimento direto e sem burocracia',
        'Localização prática na cidade',
        'Qualidade reconhecida pelos clientes',
      ]).slice(0, 4),
      aboutText:
        String(sb.aboutText ?? '').trim() ||
        `${lead.name} combina atenção individualizada e excelência no atendimento em ${lead.city || 'sua região'}.`,
    };
  }

  let automationFlow: DossierPlan['automationFlow'] = null;
  if (flags.includeAutomationFlow) {
    const af = (raw.automationFlow && typeof raw.automationFlow === 'object'
      ? raw.automationFlow
      : {}) as Record<string, unknown>;
    const convRaw = Array.isArray(af.conversation) ? af.conversation : [];
    const conversation = convRaw
      .map((item) => {
        const obj = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
        return {
          sender: (obj.sender === 'client' ? 'client' : 'bot') as 'client' | 'bot',
          text: String(obj.text ?? '').trim(),
          delayLabel: obj.delayLabel ? String(obj.delayLabel).trim() : undefined,
        };
      })
      .filter((c) => c.text.length > 0)
      .slice(0, 6);

    const stepsRaw = Array.isArray(af.steps) ? af.steps : [];
    const steps = stepsRaw
      .map((item) => {
        const obj = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
        return {
          step: String(obj.step ?? '').trim(),
          detail: String(obj.detail ?? '').trim(),
        };
      })
      .filter((s) => s.step.length > 0)
      .slice(0, 5);

    automationFlow = {
      title: String(af.title ?? '').trim() || `Fluxo de Atendimento Automático — ${lead.name}`,
      subtitle:
        String(af.subtitle ?? '').trim() ||
        'Como responder interessados em segundos no WhatsApp e transformar mensagens em agendamentos.',
      conversation:
        conversation.length >= 2
          ? conversation
          : [
              { sender: 'client', text: 'Olá! Vi vocês no Google, como faço para agendar um horário?' },
              {
                sender: 'bot',
                delayLabel: '5s',
                text: `Olá! Que bom receber sua mensagem 😊 Para agilizar seu atendimento na ${lead.name}, qual serviço você procura e prefere manhã ou tarde?`,
              },
              { sender: 'client', text: 'Prefiro no período da tarde essa semana.' },
              {
                sender: 'bot',
                delayLabel: '3s',
                text: 'Perfeito! Temos horários disponíveis amanhã às 15h ou quinta às 16h30. Qual fica melhor para eu já reservar e enviar a confirmação?',
              },
            ],
      steps:
        steps.length > 0
          ? steps
          : [
              { step: 'Resposta imediata (24/7)', detail: 'Cliente recebe retorno cordial em segundos mesmo fora do horário comercial.' },
              { step: 'Triagem inteligente', detail: 'Coleta o serviço desejado e o melhor período antes de passar para a equipe.' },
              { step: 'Pré-agendamento e lembrete', detail: 'Confirma horário e envia lembrete automático para reduzir faltas.' },
            ],
    };
  }

  const missedRaw = Array.isArray(raw.missedOpportunities) ? raw.missedOpportunities : [];
  const missedOpportunities = missedRaw
    .map((item) => {
      const obj = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
      return {
        title: String(obj.title ?? '').trim(),
        businessImpact: String(obj.businessImpact ?? '').trim(),
      };
    })
    .filter((m) => m.title.length > 0)
    .slice(0, 4);

  const actionRaw = Array.isArray(raw.actionPlan) ? raw.actionPlan : [];
  const actionPlan = actionRaw
    .map((item) => {
      const obj = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
      return {
        title: String(obj.title ?? '').trim(),
        description: String(obj.description ?? '').trim(),
        expectedImpact: String(obj.expectedImpact ?? '').trim(),
      };
    })
    .filter((a) => a.title.length > 0)
    .slice(0, 5);

  const repliesRaw = Array.isArray(raw.reviewReplies) ? raw.reviewReplies : [];
  const reviewReplies = flags.includeReviewReplies
    ? repliesRaw
        .map((item) => {
          const obj = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
          return {
            author: String(obj.author ?? 'Cliente').trim(),
            originalSnippet: String(obj.originalSnippet ?? '').trim(),
            suggestedReply: String(obj.suggestedReply ?? '').trim(),
          };
        })
        .filter((r) => r.suggestedReply.length > 0)
        .slice(0, 3)
    : [];

  const plan: DossierPlan = {
    headline:
      String(raw.headline ?? '').trim() ||
      `Plano prático para atrair mais clientes locais para ${lead.name}`,
    executiveSummary:
      String(raw.executiveSummary ?? '').trim() ||
      `${lead.name} já construiu boa reputação local. Com ajustes objetivos na presença digital e no funil de contato, é possível converter mais buscas no Google em agendamentos reais.`,
    currentStrengths: strArr(
      raw.currentStrengths,
      lead.insight?.opportunityHighlights ??
        (lead.rating ? [`Boa avaliação no Google (${lead.rating.toFixed(1)}★ com ${lead.reviewsCount} avaliações)`] : ['Negócio ativo e com presença local']),
    ).slice(0, 4),
    missedOpportunities:
      missedOpportunities.length > 0
        ? missedOpportunities
        : (lead.audit?.issues.slice(0, 3) ?? ['Oportunidade de profissionalizar o ponto de contato online']).map(
            (issue) => ({
              title: issue,
              businessImpact: 'Reduz a conversão de pessoas que pesquisam pelo serviço na cidade.',
            }),
          ),
    actionPlan:
      actionPlan.length > 0
        ? actionPlan
        : [
            {
              title: 'Estruturar presença profissional e CTA claro',
              description: 'Criar ponto de chegada focado em quem pesquisa no Google pelo celular.',
              expectedImpact: 'Mais cliques convertidos em conversas no WhatsApp.',
            },
          ],
    googleTips: strArr(raw.googleTips, []).slice(0, 4),
    reviewReplies,
    siteBlueprint,
    automationFlow,
    deliveryMessage:
      String(raw.deliveryMessage ?? '').trim() ||
      `Prontinho! Preparei este resumo rápido em PDF específico para ${lead.name} com os pontos que comentei e uma ideia visual de como ficaria na prática. Se fizer sentido, podemos bater um papo de 10 minutos para eu te mostrar com calma.`,
    followupMessage:
      String(raw.followupMessage ?? '').trim() ||
      `Oi! Passando só para saber se conseguiu dar uma olhada no resumo que enviei para ${lead.name}. Se quiser, posso ajustar algum detalhe da ideia sem compromisso.`,
  };

  return { plan, modelUsed: json.model || model };
}

export class DossierService {
  constructor(
    private readonly repo: LeadRepository,
    private readonly dataDir: string,
    private readonly renderer: DossierRenderAdapter,
    private readonly fetchFn: typeof fetch = fetch,
  ) {}

  getDossiersRoot(): string {
    const dir = path.join(this.dataDir, 'dossiers');
    fs.mkdirSync(dir, { recursive: true });
    return dir;
  }

  getLeadFolderPath(folderName: string): string {
    const safeName = path.basename(folderName);
    return path.join(this.getDossiersRoot(), safeName);
  }

  async generateForLead(leadId: number, input: GenerateDossierInput = {}): Promise<Lead> {
    const lead = this.repo.getLeadById(leadId);
    if (!lead) {
      throw new Error('Lead não encontrado.');
    }

    const anchorMessage =
      input.whatsappMessage?.trim() ||
      lead.insight?.whatsappMessage?.trim() ||
      `Olá! Vi o perfil da ${lead.name} no Google Maps e preparei um resumo rápido com melhorias práticas para trazer mais clientes e agendamentos.`;

    // Keep insight's WhatsApp message synced if user edited it before generating
    if (input.whatsappMessage?.trim() && lead.insight && input.whatsappMessage.trim() !== lead.insight.whatsappMessage) {
      this.repo.updateInsightWhatsappMessage(leadId, input.whatsappMessage.trim());
    }

    const flags = inferDossierFlags(lead, anchorMessage, input);
    const settings = this.repo.getSettings();

    const { plan, modelUsed } = await generateDossierPlanWithLlm(
      lead,
      anchorMessage,
      flags,
      settings,
      this.fetchFn,
    );

    const folderName = lead.pricing?.folderName || slugifyLeadFolder(lead.id, lead.name);
    const folderPath = this.getLeadFolderPath(folderName);

    // Clean only previous dossier artifacts (preserve pricing files if present)
    fs.mkdirSync(folderPath, { recursive: true });
    for (const oldName of [
      'diagnostico.pdf',
      'diagnostico.html',
      'preview-site.html',
      'preview-desktop.png',
      'preview-mobile.png',
      'fluxo-automacao.html',
      'kit.md',
    ]) {
      const target = path.join(folderPath, oldName);
      if (fs.existsSync(target)) fs.rmSync(target, { force: true });
    }

    const sitePreviewHtml = flags.includeSitePreview ? renderSitePreviewHtml(lead, plan) : null;
    const automationHtml = flags.includeAutomationFlow && plan.automationFlow
      ? renderAutomationFlowHtml(lead, plan)
      : null;

    const { diagnosticHtml, artifacts } = await this.renderer.render({
      sitePreviewHtml,
      diagnosticHtmlBuilder: ({ desktopBase64, mobileBase64 }) =>
        renderDiagnosticReportHtml(lead, plan, {
          desktopScreenshotBase64: desktopBase64,
          mobileScreenshotBase64: mobileBase64,
        }),
    });

    const files: DossierFileInfo[] = [];
    const writeArtifact = (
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

    if (artifacts.pdfBuffer) {
      writeArtifact(
        'diagnostico.pdf',
        'Resumo & Plano de Ação (PDF p/ WhatsApp)',
        'application/pdf',
        'pdf',
        artifacts.pdfBuffer,
      );
    }

    writeArtifact(
      'diagnostico.html',
      'Resumo & Plano de Ação (HTML)',
      'text/html; charset=utf-8',
      'html',
      diagnosticHtml,
    );

    if (sitePreviewHtml) {
      writeArtifact(
        'preview-site.html',
        'Prévia interativa do site (HTML)',
        'text/html; charset=utf-8',
        'html',
        sitePreviewHtml,
      );
    }

    if (artifacts.desktopScreenshot) {
      writeArtifact(
        'preview-desktop.png',
        'Print da prévia (Computador)',
        'image/png',
        'image',
        artifacts.desktopScreenshot,
      );
    }

    if (artifacts.mobileScreenshot) {
      writeArtifact(
        'preview-mobile.png',
        'Print da prévia (Celular)',
        'image/png',
        'image',
        artifacts.mobileScreenshot,
      );
    }

    if (automationHtml) {
      writeArtifact(
        'fluxo-automacao.html',
        'Simulação de Automação WhatsApp (HTML)',
        'text/html; charset=utf-8',
        'html',
        automationHtml,
      );
    }

    const kitMd = renderKitMarkdown(lead, anchorMessage, plan);
    writeArtifact('kit.md', 'Resumo & Mensagens (Markdown)', 'text/markdown; charset=utf-8', 'markdown', kitMd);

    this.repo.saveDossier(leadId, {
      folderName,
      anchorWhatsappMessage: anchorMessage,
      includeSitePreview: flags.includeSitePreview,
      includeAutomationFlow: flags.includeAutomationFlow,
      includeReviewReplies: flags.includeReviewReplies,
      plan,
      files,
      modelUsed,
    });

    return this.repo.getLeadById(leadId)!;
  }

  resolveDossierFile(
    leadId: number,
    requestedFilename: string,
  ): { fullPath: string; fileInfo: DossierFileInfo; folderName: string } | null {
    const lead = this.repo.getLeadById(leadId);
    const folderName = lead?.dossier?.folderName || lead?.pricing?.folderName;
    if (!lead || !folderName) return null;

    const allFiles = [...(lead.dossier?.files ?? []), ...(lead.pricing?.files ?? [])];
    const safeFile = path.basename(requestedFilename);
    const fileInfo = allFiles.find((f) => f.name === safeFile);
    if (!fileInfo) return null;

    const fullPath = path.join(this.getLeadFolderPath(folderName), safeFile);
    if (!fs.existsSync(fullPath)) return null;

    return { fullPath, fileInfo, folderName };
  }

  readAllDossierFilesForZip(leadId: number): {
    folderName: string;
    entries: Array<{ name: string; data: Buffer }>;
  } | null {
    const lead = this.repo.getLeadById(leadId);
    const folderName = lead?.dossier?.folderName || lead?.pricing?.folderName;
    if (!lead || !folderName) return null;

    const folderPath = this.getLeadFolderPath(folderName);
    const allFiles = [...(lead.dossier?.files ?? []), ...(lead.pricing?.files ?? [])];
    const seen = new Set<string>();
    const entries: Array<{ name: string; data: Buffer }> = [];
    for (const f of allFiles) {
      const safeName = path.basename(f.name);
      if (seen.has(safeName)) continue;
      seen.add(safeName);
      const fullPath = path.join(folderPath, safeName);
      if (fs.existsSync(fullPath)) {
        entries.push({
          name: `${folderName}/${safeName}`,
          data: fs.readFileSync(fullPath),
        });
      }
    }
    if (entries.length === 0) return null;
    return { folderName, entries };
  }

  deleteForLead(leadId: number): boolean {
    const lead = this.repo.getLeadById(leadId);
    if (lead?.dossier) {
      const folderPath = this.getLeadFolderPath(lead.dossier.folderName);
      for (const f of lead.dossier.files) {
        const full = path.join(folderPath, path.basename(f.name));
        if (fs.existsSync(full)) fs.rmSync(full, { force: true });
      }
      if (!lead.pricing && fs.existsSync(folderPath)) {
        fs.rmSync(folderPath, { recursive: true, force: true });
      }
    }
    return this.repo.deleteDossier(leadId);
  }

  removeEntireLeadFolder(leadId: number): void {
    const lead = this.repo.getLeadById(leadId);
    const folderName = lead?.dossier?.folderName || lead?.pricing?.folderName;
    if (folderName) {
      const folderPath = this.getLeadFolderPath(folderName);
      fs.rmSync(folderPath, { recursive: true, force: true });
    }
  }
}
