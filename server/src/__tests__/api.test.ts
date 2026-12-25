import { afterEach, describe, expect, it } from 'vitest';
import type { AppContext } from '../app.js';
import { createApp } from '../app.js';
import type { ServerConfig } from '../config.js';
import { generateLeadInsightWithLlm, listLlmModels, normalizeOpenAiBaseUrl } from '../services/llm.js';
import { normalizeBrazilianPhone } from '../services/phone.js';
import type { ScraperProvider } from '../services/scraper.js';

const baseConfig: ServerConfig = {
  port: 0,
  host: '127.0.0.1',
  dataDir: '.',
  dbPath: ':memory:',
  appPassword: '',
  defaultLlmBaseUrl: 'http://127.0.0.1:20128/v1',
  defaultLlmApiKey: '',
  defaultLlmModel: 'gemini/gemini-2.5-flash',
  defaultPagespeedApiKey: '',
  playwrightHeadless: true,
  webDistDir: '__non_existent_dist__',
};

const contextsToClose: AppContext[] = [];

afterEach(async () => {
  while (contextsToClose.length > 0) {
    const ctx = contextsToClose.pop()!;
    ctx.queue.shutdown();
    await ctx.app.close();
    ctx.db.close();
  }
});

describe('Phone normalization & OmniRoute client', () => {
  it('normalizes Brazilian phone numbers and builds wa.me URL', () => {
    const mobile = normalizeBrazilianPhone('(18) 99777-1234');
    expect(mobile.formatted).toBe('(18) 99777-1234');
    expect(mobile.whatsappUrl).toBe('https://wa.me/5518997771234');

    const landline = normalizeBrazilianPhone('018 3222-1100');
    expect(landline.formatted).toBe('(18) 3222-1100');
    expect(landline.whatsappUrl).toBe('https://wa.me/551832221100');
  });

  it('normalizes OmniRoute base URL and lists models / generates structured JSON insight', async () => {
    expect(normalizeOpenAiBaseUrl('http://100.64.0.5:20128')).toBe('http://100.64.0.5:20128/v1');
    expect(normalizeOpenAiBaseUrl('http://100.64.0.5:20128/v1/')).toBe('http://100.64.0.5:20128/v1');

    const mockFetch: typeof fetch = async (input) => {
      const url = String(input);
      if (url.endsWith('/models')) {
        return new Response(
          JSON.stringify({ data: [{ id: 'gemini/gemini-2.5-flash' }, { id: 'openai/gpt-4o-mini' }] }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      return new Response(
        JSON.stringify({
          model: 'gemini/gemini-2.5-flash',
          choices: [
            {
              message: {
                content: '```json\n' +
                  JSON.stringify({
                    recommendedService: 'SITE',
                    recommendedServiceLabel: 'Site Profissional + WhatsApp',
                    prioritySummary: 'Clínica bem avaliada sem site próprio.',
                    painPoints: ['Usa apenas Instagram no Google Maps'],
                    opportunityHighlights: ['Nota 4.8 com 60 avaliações'],
                    pitchAngle: 'Mostrar como capturar buscas do Google direto no WhatsApp.',
                    whatsappMessage: 'Olá! Vi a clínica no Google em Presidente Prudente...',
                    inPersonScript: 'Olá, passei aqui porque vi a ótima avaliação de vocês no Google...',
                  }) +
                  '\n```',
              },
            },
          ],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    };

    const models = await listLlmModels('http://100.64.0.5:20128', '', mockFetch);
    expect(models.map((m) => m.id)).toEqual(['gemini/gemini-2.5-flash', 'openai/gpt-4o-mini']);

    const ctx = await createApp({ config: baseConfig, logger: false });
    contextsToClose.push(ctx);
    const { lead } = ctx.repo.upsertLead({
      externalKey: 'test:1',
      name: 'Clínica Teste',
      city: 'Presidente Prudente - SP',
      phone: '(18) 99111-2222',
      rating: 4.8,
      reviewsCount: 60,
    });

    const insight = await generateLeadInsightWithLlm(lead, ctx.repo.getSettings(), mockFetch);
    expect(insight.recommendedService).toBe('SITE');
    expect(insight.modelUsed).toBe('gemini/gemini-2.5-flash');
    expect(insight.whatsappMessage).toContain('Presidente Prudente');
  });
});

describe('API integration flow', () => {
  it('runs a mocked scraping job, deduplicates leads, updates CRM, exports CSV and serves stats', async () => {
    const mockScraper: ScraperProvider = {
      async scrape(_req, callbacks) {
        callbacks.onFoundCount?.(2);
        await callbacks.onBusinessScraped(
          {
            externalKey: 'gmaps:0x1:0x1',
            name: 'Odonto Prudente',
            category: 'Clínica odontológica',
            city: 'Presidente Prudente - SP',
            address: 'Av. Coronel José Soares Marcondes, 1000',
            phone: '(18) 99123-4567',
            websiteUrl: 'https://instagram.com/odontoprudente',
            mapsUrl: 'https://maps.google.com/?cid=1',
            rating: 4.8,
            reviewsCount: 75,
            reviewsSample: [
              {
                author: 'João',
                rating: 3,
                text: 'Demoram muito para responder no WhatsApp',
                dateText: 'há 1 semana',
                ownerReplied: false,
              },
            ],
          },
          1,
          2,
        );
        // Duplicate externalKey should merge without creating a second row
        await callbacks.onBusinessScraped(
          {
            externalKey: 'gmaps:0x1:0x1',
            name: 'Odonto Prudente',
            category: 'Clínica odontológica',
            city: 'Presidente Prudente - SP',
            phone: '(18) 99123-4567',
            websiteUrl: 'https://instagram.com/odontoprudente',
            rating: 4.8,
            reviewsCount: 75,
            reviewsSample: [],
          },
          2,
          2,
        );
        return 2;
      },
    };

    const ctx = await createApp({ config: baseConfig, scraper: mockScraper, logger: false });
    contextsToClose.push(ctx);

    const health = await ctx.app.inject({ method: 'GET', url: '/api/health' });
    expect(health.statusCode).toBe(200);
    expect(health.json().ok).toBe(true);

    const createJobRes = await ctx.app.inject({
      method: 'POST',
      url: '/api/jobs',
      payload: {
        query: 'Clínica odontológica',
        location: 'Presidente Prudente, SP',
        maxResults: 10,
        collectReviews: true,
        autoAudit: true,
        autoInsight: false,
      },
    });
    expect(createJobRes.statusCode).toBe(201);
    const jobId = createJobRes.json().id as number;

    // Wait briefly for the async in-process job queue to finish
    for (let i = 0; i < 30; i++) {
      const check = await ctx.app.inject({ method: 'GET', url: `/api/jobs/${jobId}` });
      if (check.json().status === 'COMPLETED') break;
      await new Promise((r) => setTimeout(r, 30));
    }

    const jobDone = await ctx.app.inject({ method: 'GET', url: `/api/jobs/${jobId}` });
    expect(jobDone.json().status).toBe('COMPLETED');

    const leadsRes = await ctx.app.inject({ method: 'GET', url: '/api/leads?minScore=50' });
    expect(leadsRes.statusCode).toBe(200);
    const body = leadsRes.json();
    expect(body.total).toBe(1); // Deduplicated!
    expect(body.items[0].websiteKind).toBe('SOCIAL_ONLY');
    expect(body.items[0].score).toBeGreaterThanOrEqual(70);

    const leadId = body.items[0].id as number;
    const patchRes = await ctx.app.inject({
      method: 'PATCH',
      url: `/api/leads/${leadId}`,
      payload: { crmStatus: 'CONTACTED', notes: 'Enviei mensagem no WhatsApp' },
    });
    expect(patchRes.statusCode).toBe(200);
    expect(patchRes.json().crmStatus).toBe('CONTACTED');

    const csvRes = await ctx.app.inject({ method: 'GET', url: '/api/leads/export.csv' });
    expect(csvRes.statusCode).toBe(200);
    expect(csvRes.headers['content-type']).toContain('text/csv');
    expect(csvRes.body).toContain('Odonto Prudente');

    const statsRes = await ctx.app.inject({ method: 'GET', url: '/api/stats' });
    expect(statsRes.statusCode).toBe(200);
    expect(statsRes.json().totalLeads).toBe(1);
    expect(statsRes.json().byCrmStatus.CONTACTED).toBe(1);
  });

  it('enforces optional APP_PASSWORD when configured', async () => {
    const ctx = await createApp({
      config: { ...baseConfig, appPassword: 'secret-tailnet-pass' },
      logger: false,
    });
    contextsToClose.push(ctx);

    const unauth = await ctx.app.inject({ method: 'GET', url: '/api/stats' });
    expect(unauth.statusCode).toBe(401);

    const login = await ctx.app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { password: 'secret-tailnet-pass' },
    });
    expect(login.statusCode).toBe(200);
    const token = login.json().token as string;

    const authed = await ctx.app.inject({
      method: 'GET',
      url: '/api/stats',
      headers: { 'x-auth-token': token },
    });
    expect(authed.statusCode).toBe(200);
  });
});
