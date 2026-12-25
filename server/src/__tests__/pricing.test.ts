import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { AppContext } from '../app.js';
import { createApp } from '../app.js';
import type { ServerConfig } from '../config.js';
import type { DossierRenderAdapter } from '../services/dossier.js';
import type { ProposalPdfRenderer } from '../services/pricing.js';

const tmpDirs: string[] = [];
const contexts: AppContext[] = [];

afterEach(async () => {
  while (contexts.length > 0) {
    const ctx = contexts.pop()!;
    ctx.queue.shutdown();
    await ctx.app.close();
    ctx.db.close();
  }
  while (tmpDirs.length > 0) {
    fs.rmSync(tmpDirs.pop()!, { recursive: true, force: true });
  }
});

describe('Regional Pricing & Commercial Proposal flow', () => {
  it('generates regional pricing models, saves files inside lead folder, keeps client PDF clean, and merges with dossier ZIP', async () => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lh-pricing-test-'));
    tmpDirs.push(dataDir);

    const mockPdfRenderer: ProposalPdfRenderer = {
      async renderPdf() {
        return Buffer.from('%PDF-1.4\n%proposal-pdf\n%%EOF');
      },
    };

    const mockDossierRenderer: DossierRenderAdapter = {
      async render({ diagnosticHtmlBuilder }) {
        const html = diagnosticHtmlBuilder({ desktopBase64: null, mobileBase64: null });
        return {
          diagnosticHtml: html,
          artifacts: {
            pdfBuffer: Buffer.from('%PDF-1.4\n%diag-pdf\n%%EOF'),
            desktopScreenshot: null,
            mobileScreenshot: null,
          },
        };
      },
    };

    const mockPricingFetch: typeof fetch = async () =>
      new Response(
        JSON.stringify({
          model: 'gemini/gemini-2.5-flash',
          choices: [
            {
              message: {
                content: JSON.stringify({
                  regionLabel: 'Presidente Prudente - SP (polo regional interior paulista)',
                  marketContext:
                    'Clínicas de estética em Presidente Prudente têm ticket médio entre R$ 250 e R$ 1.800 por procedimento.',
                  estimatedClientTicket: 'R$ 250 a R$ 1.800 por cliente',
                  roiArgument: 'Apenas 2 novas pacientes vindas do Google já pagam o investimento.',
                  models: [
                    {
                      kind: 'ONE_TIME',
                      name: 'Projeto Fechado (Site + Google)',
                      badge: 'Preço Cheio',
                      recommended: false,
                      setupPriceBrl: 1500,
                      monthlyPriceBrl: 0,
                      suggestedRangeText: 'R$ 1.200 a R$ 2.000 em Presidente Prudente',
                      paymentTerms: '50% entrada + 50% na entrega ou 3x no cartão',
                      minimumTermMonths: null,
                      deliverables: ['Landing page profissional', 'Ajustes no Google Meu Negócio', 'Botão WhatsApp'],
                      prosForSeller: 'SEGREDO_VENDEDOR: caixa rápido',
                      bestWhen: 'Cliente prefere quitar tudo de uma vez.',
                    },
                    {
                      kind: 'SUBSCRIPTION',
                      name: 'Site + Gestão como Serviço',
                      badge: 'Mensalidade',
                      recommended: false,
                      setupPriceBrl: 0,
                      monthlyPriceBrl: 249,
                      suggestedRangeText: 'R$ 199 a R$ 320/mês na região',
                      paymentTerms: 'Mensal via Pix recorrente sem taxa de entrada',
                      minimumTermMonths: 12,
                      deliverables: ['Site + hospedagem', 'Gestão mensal do Google Maps', 'Alterações ilimitadas simples'],
                      prosForSeller: 'Constrói MRR estável',
                      bestWhen: 'Cliente não quer desembolsar valor alto inicial.',
                    },
                    {
                      kind: 'HYBRID',
                      name: 'Implantação + Acompanhamento',
                      badge: 'Híbrido',
                      recommended: true,
                      setupPriceBrl: 850,
                      monthlyPriceBrl: 149,
                      suggestedRangeText: 'R$ 700–1.000 setup + R$ 120–180/mês',
                      paymentTerms: 'Entrada em 2x + mensalidade após entrega',
                      minimumTermMonths: 6,
                      deliverables: ['Site sob medida', 'Otimização Google Maps', 'Hospedagem e suporte contínuo'],
                      prosForSeller: 'Melhor equilíbrio entre caixa e recorrência',
                      bestWhen: 'Clínicas em crescimento que valorizam suporte.',
                    },
                    {
                      kind: 'ENTRY_DOOR',
                      name: 'Pacote Inicial Google + Página Express',
                      badge: 'Porta de Entrada',
                      recommended: false,
                      setupPriceBrl: 590,
                      monthlyPriceBrl: 0,
                      suggestedRangeText: 'R$ 490 a R$ 750 na região',
                      paymentTerms: 'Pix à vista ou 2x',
                      minimumTermMonths: null,
                      deliverables: ['Ajuste completo do perfil Google', 'Página link-in-bio própria'],
                      prosForSeller: 'Fecha rápido para gerar confiança',
                      bestWhen: 'Cliente tem orçamento apertado agora.',
                    },
                  ],
                  itemizedBreakdown: [
                    {
                      item: 'Landing Page Profissional',
                      billing: 'unico',
                      regionalMinBrl: 900,
                      regionalMaxBrl: 1800,
                      suggestedBrl: 1200,
                      rationale: 'Padrão para clínicas no interior de SP.',
                    },
                    {
                      item: 'Hospedagem + Suporte + Google Maps',
                      billing: 'mensal',
                      regionalMinBrl: 100,
                      regionalMaxBrl: 220,
                      suggestedBrl: 149,
                      rationale: 'Manutenção recorrente e atualização de fotos/respostas.',
                    },
                  ],
                  objectionHandlers: [
                    {
                      objection: 'OBJEÇÃO_INTERNA_ESTA_CARO',
                      response: 'Com o ticket médio da clínica, 1 a 2 clientes novas já pagam todo o projeto.',
                    },
                  ],
                  proposalWhatsappMessage:
                    'Preparei opções flexíveis para a clínica (preço fechado, mensalidade ou híbrido). Posso te enviar o PDF?',
                  negotiationTips: ['Comece apresentando o modelo Híbrido como âncora.'],
                }),
              },
            },
          ],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );

    const mockDossierFetch: typeof fetch = async () =>
      new Response(
        JSON.stringify({
          model: 'gemini/gemini-2.5-flash',
          choices: [
            {
              message: {
                content: JSON.stringify({
                  headline: 'Resumo digital',
                  executiveSummary: 'Resumo executivo',
                  currentStrengths: ['Nota 5,0'],
                  missedOpportunities: [{ title: 'Só Instagram', businessImpact: 'Perde buscas' }],
                  actionPlan: [{ title: 'Site', description: 'Criar site', expectedImpact: 'Mais agendamentos' }],
                  googleTips: ['Responder reviews'],
                  reviewReplies: [],
                  siteBlueprint: null,
                  automationFlow: null,
                  deliveryMessage: 'Segue PDF',
                  followupMessage: 'Conseguiu ver?',
                }),
              },
            },
          ],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );

    const config: ServerConfig = {
      port: 0,
      host: '127.0.0.1',
      dataDir,
      dbPath: ':memory:',
      appPassword: '',
      defaultLlmBaseUrl: 'http://127.0.0.1:20128/v1',
      defaultLlmApiKey: '',
      defaultLlmModel: 'gemini/gemini-2.5-flash',
      defaultPagespeedApiKey: '',
      playwrightHeadless: true,
      webDistDir: '__non_existent__',
    };

    const ctx = await createApp({
      config,
      dossierRenderer: mockDossierRenderer,
      dossierFetch: mockDossierFetch,
      pricingPdfRenderer: mockPdfRenderer,
      pricingFetch: mockPricingFetch,
      logger: false,
    });
    contexts.push(ctx);

    const { lead } = ctx.repo.upsertLead({
      externalKey: 'gmaps:melina-pricing',
      name: 'Estética Avançada Melina Mastelini',
      category: 'Clínica de estética',
      city: 'Presidente Prudente - SP',
      phone: '(18) 99123-4567',
      rating: 5,
      reviewsCount: 20,
      websiteKind: 'SOCIAL_ONLY',
    });

    // 1. Generate pricing first
    const pricingRes = await ctx.app.inject({
      method: 'POST',
      url: `/api/leads/${lead.id}/pricing`,
      payload: { positioning: 'MARKET' },
    });
    expect(pricingRes.statusCode).toBe(200);
    const afterPricing = pricingRes.json();
    expect(afterPricing.pricing).toBeTruthy();
    expect(afterPricing.pricing.recommendation.models).toHaveLength(4);
    expect(afterPricing.pricing.files.map((f: { name: string }) => f.name)).toEqual([
      'proposta-valores.pdf',
      'proposta-valores.html',
      'orcamento-interno.md',
    ]);

    // 2. Client proposal HTML must NOT leak seller-only notes or objections
    const propHtml = await ctx.app.inject({
      method: 'GET',
      url: `/api/leads/${lead.id}/dossier/files/proposta-valores.html`,
    });
    expect(propHtml.statusCode).toBe(200);
    expect(propHtml.body).toContain('Implantação + Acompanhamento');
    expect(propHtml.body).not.toContain('SEGREDO_VENDEDOR');
    expect(propHtml.body).not.toContain('OBJEÇÃO_INTERNA_ESTA_CARO');

    // 3. Internal markdown MUST contain seller notes and objections
    const internalMd = await ctx.app.inject({
      method: 'GET',
      url: `/api/leads/${lead.id}/dossier/files/orcamento-interno.md`,
    });
    expect(internalMd.statusCode).toBe(200);
    expect(internalMd.body).toContain('SEGREDO_VENDEDOR');
    expect(internalMd.body).toContain('OBJEÇÃO_INTERNA_ESTA_CARO');

    // 4. Generating dossier afterwards must preserve pricing files in same folder
    const dossierRes = await ctx.app.inject({
      method: 'POST',
      url: `/api/leads/${lead.id}/dossier`,
      payload: {
        includeSitePreview: false,
        includeAutomationFlow: false,
        includeReviewReplies: false,
      },
    });
    expect(dossierRes.statusCode).toBe(200);

    const propPdfAfterDossier = await ctx.app.inject({
      method: 'GET',
      url: `/api/leads/${lead.id}/dossier/files/proposta-valores.pdf?download=1`,
    });
    expect(propPdfAfterDossier.statusCode).toBe(200);
    expect(propPdfAfterDossier.headers['content-type']).toBe('application/pdf');
    expect(propPdfAfterDossier.body.startsWith('%PDF-1.4')).toBe(true);

    // 5. ZIP download includes both dossier & pricing files
    const zipRes = await ctx.app.inject({
      method: 'GET',
      url: `/api/leads/${lead.id}/dossier/download.zip`,
    });
    expect(zipRes.statusCode).toBe(200);
    expect(zipRes.rawPayload.includes(Buffer.from('diagnostico.pdf'))).toBe(true);
    expect(zipRes.rawPayload.includes(Buffer.from('proposta-valores.pdf'))).toBe(true);
    expect(zipRes.rawPayload.includes(Buffer.from('orcamento-interno.md'))).toBe(true);

    // 6. Deleting pricing removes only pricing files, keeping dossier intact
    const delPricing = await ctx.app.inject({
      method: 'DELETE',
      url: `/api/leads/${lead.id}/pricing`,
    });
    expect(delPricing.statusCode).toBe(200);

    const propGone = await ctx.app.inject({
      method: 'GET',
      url: `/api/leads/${lead.id}/dossier/files/proposta-valores.pdf`,
    });
    expect(propGone.statusCode).toBe(404);

    const diagStillThere = await ctx.app.inject({
      method: 'GET',
      url: `/api/leads/${lead.id}/dossier/files/diagnostico.pdf`,
    });
    expect(diagStillThere.statusCode).toBe(200);
  });
});
