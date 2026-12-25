import {
  OPPORTUNITY_LABELS,
  OPPORTUNITY_TYPES,
  WEBSITE_KIND_LABELS,
  type AppSettings,
  type Lead,
  type LlmModelInfo,
  type LlmTestResult,
  type OpportunityType,
} from '@leadhunter/shared';
import type { SaveInsightData } from '../db/repository.js';

export function normalizeOpenAiBaseUrl(rawBaseUrl: string): string {
  const cleaned = rawBaseUrl.trim().replace(/\/+$/, '');
  if (!cleaned) return 'http://127.0.0.1:20128/v1';
  if (/\/v1$/i.test(cleaned)) return cleaned;
  return `${cleaned}/v1`;
}

function buildHeaders(apiKey: string): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (apiKey.trim()) {
    headers.Authorization = `Bearer ${apiKey.trim()}`;
  }
  return headers;
}

export async function listLlmModels(
  baseUrl: string,
  apiKey: string,
  fetchFn: typeof fetch = fetch,
): Promise<LlmModelInfo[]> {
  const normalized = normalizeOpenAiBaseUrl(baseUrl);
  const res = await fetchFn(`${normalized}/models`, {
    method: 'GET',
    headers: buildHeaders(apiKey),
    signal: AbortSignal.timeout(12_000),
  });

  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`HTTP ${res.status} ao listar modelos (${body.slice(0, 180)})`);
  }

  const json = (await res.json()) as {
    data?: Array<{ id?: string; owned_by?: string }>;
  };

  const models = (json.data ?? [])
    .filter((m) => typeof m.id === 'string' && m.id.trim().length > 0)
    .map((m) => ({
      id: m.id!.trim(),
      ownedBy: m.owned_by,
    }))
    .sort((a, b) => a.id.localeCompare(b.id));

  return models;
}

export async function testLlmConnection(
  baseUrl: string,
  apiKey: string,
  fetchFn: typeof fetch = fetch,
): Promise<LlmTestResult> {
  const started = Date.now();
  try {
    const models = await listLlmModels(baseUrl, apiKey, fetchFn);
    const latencyMs = Date.now() - started;
    return {
      ok: true,
      latencyMs,
      modelsCount: models.length,
      sampleModels: models.slice(0, 8).map((m) => m.id),
      message:
        models.length > 0
          ? `Conectado ao OmniRoute/LLM com sucesso (${models.length} modelos disponíveis em ${latencyMs}ms).`
          : `Endpoint respondeu em ${latencyMs}ms, mas nenhum modelo foi listado em /v1/models.`,
    };
  } catch (err) {
    const latencyMs = Date.now() - started;
    const msg = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      latencyMs,
      modelsCount: 0,
      sampleModels: [],
      message: `Falha ao conectar em ${normalizeOpenAiBaseUrl(baseUrl)}: ${msg}. Verifique se o OmniRoute está acessível pela rede/Tailscale do servidor.`,
    };
  }
}

function extractJsonObject(raw: string): Record<string, unknown> {
  const trimmed = raw.trim();
  // Strip optional markdown code fences
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenceMatch ? fenceMatch[1].trim() : trimmed;

  try {
    return JSON.parse(candidate) as Record<string, unknown>;
  } catch {
    const firstBrace = candidate.indexOf('{');
    const lastBrace = candidate.lastIndexOf('}');
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      return JSON.parse(candidate.slice(firstBrace, lastBrace + 1)) as Record<string, unknown>;
    }
    throw new Error('O modelo não retornou um JSON válido.');
  }
}

function normalizeStringArray(value: unknown, fallback: string[]): string[] {
  if (!Array.isArray(value)) return fallback;
  const cleaned = value
    .map((v) => String(v ?? '').trim())
    .filter((v) => v.length > 0)
    .slice(0, 5);
  return cleaned.length > 0 ? cleaned : fallback;
}

export async function generateLeadInsightWithLlm(
  lead: Lead,
  settings: AppSettings,
  fetchFn: typeof fetch = fetch,
): Promise<SaveInsightData> {
  const baseUrl = normalizeOpenAiBaseUrl(settings.llmBaseUrl);
  let model = settings.llmModel.trim();

  if (!model) {
    const models = await listLlmModels(baseUrl, settings.llmApiKey, fetchFn);
    if (models.length === 0) {
      throw new Error('Nenhum modelo configurado nas Configurações e /v1/models retornou vazio.');
    }
    model = models[0].id;
  }

  const auditSummary = lead.audit
    ? {
        tipoSite: WEBSITE_KIND_LABELS[lead.audit.websiteKind],
        plataformaSocialOuAgregador: lead.audit.socialPlatform,
        siteAcessivel: lead.audit.isReachable,
        statusHttp: lead.audit.httpStatus,
        https: lead.audit.hasSsl,
        mobileFriendly: lead.audit.isMobileFriendly,
        tempoRespostaMs: lead.audit.responseTimeMs,
        pagespeedMobile: lead.audit.pagespeedMobile,
        pagespeedSeo: lead.audit.pagespeedSeo,
        temBotaoWhatsapp: lead.audit.hasWhatsappCta,
        temFormulario: lead.audit.hasContactForm,
        temAgendamentoOnline: lead.audit.hasBookingSystem,
        provedorAgendamento: lead.audit.bookingProvider,
        usaPixelOuAnalytics: lead.audit.analyticsTools,
        temChatWidget: lead.audit.hasChatWidget,
        tecnologias: lead.audit.detectedTech,
        anoCopyright: lead.audit.copyrightYear,
        donoRespondeReviews: lead.audit.ownerRepliesToReviews,
        sinaisDorNasReviews: lead.audit.reviewPainSignals,
        problemasDetectados: lead.audit.issues,
        pontosPositivos: lead.audit.positiveSignals,
        amostraReviews: lead.audit.reviewsSample.slice(0, 6).map((r) => ({
          nota: r.rating,
          texto: r.text.slice(0, 260),
          donoRespondeu: r.ownerReplied,
        })),
      }
    : { aviso: 'Auditoria técnica ainda não executada; baseie-se nos dados do Google Maps.' };

  const seller = settings.sellerProfile;
  const systemPrompt = `Você é um estrategista comercial especialista em prospecção local B2B no Brasil para quem vende criação de sites, landing pages, otimização de Google Meu Negócio e automações (WhatsApp, agendamento, atendimento, pós-venda).

Perfil de quem vai abordar o cliente:
- Nome: ${seller.sellerName || 'Consultor Digital'}
- Marca/Agência: ${seller.agencyName || '(atuação independente)'}
- Cidade base: ${seller.cityBase || 'Brasil'}
- Serviços oferecidos: ${seller.servicesOffered}
- Tom de voz desejado: ${seller.toneOfVoice}

REGRAS CRÍTICAS:
1. Baseie-se APENAS nos fatos fornecidos no JSON do lead. Nunca invente problemas que não aparecem nos dados.
2. A mensagem de WhatsApp deve ser CURTA (3 a 5 linhas), natural, humana, respeitosa e específica sobre o negócio (sem clichês de spam como "Espero que esta mensagem o encontre bem", "revolucione seu negócio", emojis exagerados ou textão). Termine com uma pergunta leve de baixo atrito.
3. Responda EXCLUSIVAMENTE em JSON válido (sem texto antes ou depois) seguindo exatamente o schema:
{
  "recommendedService": "SITE" | "REDESIGN" | "AUTOMACAO" | "PRESENCA_LOCAL" | "PACOTE_COMPLETO",
  "recommendedServiceLabel": "nome curto e claro da oferta em PT-BR",
  "prioritySummary": "1 frase direta explicando por que esse lead vale (ou não) a abordagem",
  "painPoints": ["2 a 4 dores concretas observadas nos dados"],
  "opportunityHighlights": ["2 a 3 pontos fortes reais do negócio para elogiar/validar"],
  "pitchAngle": "melhor gancho comercial em 1-2 frases",
  "whatsappMessage": "mensagem curta pronta para enviar no WhatsApp",
  "inPersonScript": "roteiro de 2-3 frases para abordar pessoalmente ou por ligação"
}`;

  const leadPayload = {
    nome: lead.name,
    categoria: lead.category,
    cidade: lead.city,
    endereco: lead.address,
    telefone: lead.phone,
    siteCadastrado: lead.websiteUrl,
    notaMaps: lead.rating,
    totalAvaliacoes: lead.reviewsCount,
    scoreAtual: lead.score,
    oportunidadePreClassificada: OPPORTUNITY_LABELS[lead.primaryOpportunity],
    motivosScore: lead.scoreReasons.map((r) => r.label),
    auditoria: auditSummary,
  };

  const res = await fetchFn(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: buildHeaders(settings.llmApiKey),
    signal: AbortSignal.timeout(60_000),
    body: JSON.stringify({
      model,
      temperature: 0.4,
      messages: [
        { role: 'system', content: systemPrompt },
        {
          role: 'user',
          content: `Analise este comércio local e gere o diagnóstico comercial e abordagem em JSON:\n${JSON.stringify(leadPayload, null, 2)}`,
        },
      ],
    }),
  });

  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`Erro HTTP ${res.status} do OmniRoute/LLM: ${body.slice(0, 260)}`);
  }

  const data = (await res.json()) as {
    model?: string;
    choices?: Array<{ message?: { content?: string } }>;
  };

  const content = data.choices?.[0]?.message?.content;
  if (!content) {
    throw new Error('Resposta do modelo veio vazia.');
  }

  const parsed = extractJsonObject(content);

  // Map Portuguese/English enum aliases safely to OpportunityType
  const rawService = String(parsed.recommendedService ?? '').toUpperCase().trim();
  const serviceMap: Record<string, OpportunityType> = {
    SITE: 'SITE',
    REDESIGN: 'REDESIGN',
    AUTOMACAO: 'AUTOMATION',
    AUTOMATION: 'AUTOMATION',
    PRESENCA_LOCAL: 'LOCAL_PRESENCE',
    LOCAL_PRESENCE: 'LOCAL_PRESENCE',
    PACOTE_COMPLETO: 'FULL_PACKAGE',
    FULL_PACKAGE: 'FULL_PACKAGE',
    LOW_PRIORITY: 'LOW_PRIORITY',
  };
  const recommendedService: OpportunityType =
    serviceMap[rawService] ??
    (OPPORTUNITY_TYPES.includes(rawService as OpportunityType)
      ? (rawService as OpportunityType)
      : lead.primaryOpportunity);

  return {
    recommendedService,
    recommendedServiceLabel:
      String(parsed.recommendedServiceLabel ?? '').trim() || OPPORTUNITY_LABELS[recommendedService],
    prioritySummary:
      String(parsed.prioritySummary ?? '').trim() ||
      `Oportunidade identificada de ${OPPORTUNITY_LABELS[recommendedService].toLowerCase()}.`,
    painPoints: normalizeStringArray(parsed.painPoints, lead.audit?.issues.slice(0, 3) ?? []),
    opportunityHighlights: normalizeStringArray(
      parsed.opportunityHighlights,
      lead.rating ? [`Boa presença no Google Maps (${lead.rating}★ com ${lead.reviewsCount} avaliações)`] : [],
    ),
    pitchAngle:
      String(parsed.pitchAngle ?? '').trim() ||
      'Mostrar de forma prática como melhorar a captação de clientes locais pelo Google e WhatsApp.',
    whatsappMessage:
      String(parsed.whatsappMessage ?? '').trim() ||
      `Olá! Tudo bem? Vi o perfil da ${lead.name} no Google e notei uma oportunidade simples para atrair mais clientes da região. Posso te mandar um resumo rapidinho?`,
    inPersonScript:
      String(parsed.inPersonScript ?? '').trim() ||
      `Olá, sou ${seller.sellerName}. Trabalho ajudando comércios aqui da região com site e automação no WhatsApp, vi o perfil da ${lead.name} no Google e preparei 2 sugestões rápidas.`,
    modelUsed: data.model || model,
  };
}
