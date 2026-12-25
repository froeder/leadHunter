import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { afterEach, describe, expect, it } from 'vitest';
import type { AppContext } from '../app.js';
import { createApp } from '../app.js';
import type { ServerConfig } from '../config.js';
import { inferDossierFlags, slugifyLeadFolder, type DossierRenderAdapter } from '../services/dossier.js';
import { buildZipBuffer } from '../services/zip.js';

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

describe('Dossier helpers & native ZIP', () => {
  it('slugifies Brazilian business names safely for folder names', () => {
    expect(slugifyLeadFolder(12, 'Estética Avançada Melina Mastelini')).toBe(
      '12-estetica-avancada-melina-mastelini',
    );
  });

  it('infers dossier blocks aligned with the WhatsApp promise', () => {
    const msg =
      'Posso te mandar um resumo rápido mostrando como um site próprio e uns ajustes no Google podem trazer mais agendamentos para a clínica?';
    const flags = inferDossierFlags(
      {
        id: 1,
        externalKey: 'k',
        name: 'Estética Avançada',
        category: 'Clínica de estética',
        city: 'Presidente Prudente - SP',
        address: null,
        phone: '(18) 99999-0000',
        whatsappUrl: 'https://wa.me/5518999990000',
        websiteUrl: 'https://instagram.com/estetica',
        mapsUrl: null,
        rating: 5,
        reviewsCount: 24,
        priceLevel: null,
        businessStatus: 'OPERATIONAL',
        openingHours: null,
        websiteKind: 'SOCIAL_ONLY',
        score: 80,
        scoreReasons: [],
        primaryOpportunity: 'SITE',
        crmStatus: 'ANALYZED',
        notes: '',
        nextFollowupAt: null,
        tags: [],
        createdAt: '',
        updatedAt: '',
        audit: null,
        insight: null,
        dossier: null,
      },
      msg,
    );

    expect(flags.includeSitePreview).toBe(true);
    expect(flags.includeAutomationFlow).toBe(true);
    expect(flags.includeReviewReplies).toBe(true);
  });

  it('builds a valid PKZIP buffer that decompresses cleanly', () => {
    const content = Buffer.from('Conteúdo de teste para o dossiê do LeadHunter — Presidente Prudente!'.repeat(8), 'utf8');
    const zip = buildZipBuffer([
      { name: '1-estetica/kit.md', data: content },
      { name: '1-estetica/empty.txt', data: Buffer.alloc(0) },
    ]);

    // Check local file header and EOCD signatures
    expect(zip.readUInt32LE(0)).toBe(0x04034b50);
    expect(zip.includes(Buffer.from([0x50, 0x4b, 0x05, 0x06]))).toBe(true);

    // Manually parse first entry and verify deflate payload + CRC32
    const method = zip.readUInt16LE(8);
    const expectedCrc = zip.readUInt32LE(14);
    const compSize = zip.readUInt32LE(18);
    const nameLen = zip.readUInt16LE(26);
    const dataStart = 30 + nameLen;
    const rawPayload = zip.subarray(dataStart, dataStart + compSize);
    const decoded = method === 8 ? zlib.inflateRawSync(rawPayload) : rawPayload;

    expect(decoded.toString('utf8')).toBe(content.toString('utf8'));
    expect(zlib.crc32(decoded) >>> 0).toBe(expectedCrc);
  });
});

describe('Dossier API end-to-end flow', () => {
  it('generates lead folder, serves PDF/HTML/PNG/ZIP, blocks path traversal, and cleans up on delete', async () => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lh-dossier-test-'));
    tmpDirs.push(dataDir);

    const mockRenderer: DossierRenderAdapter = {
      async render({ diagnosticHtmlBuilder }) {
        const fakePng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
        const diagnosticHtml = diagnosticHtmlBuilder({
          desktopBase64: fakePng.toString('base64'),
          mobileBase64: fakePng.toString('base64'),
        });
        return {
          diagnosticHtml,
          artifacts: {
            pdfBuffer: Buffer.from('%PDF-1.4\n%fake-pdf\n%%EOF'),
            desktopScreenshot: fakePng,
            mobileScreenshot: fakePng,
          },
        };
      },
    };

    const mockLlmFetch: typeof fetch = async () =>
      new Response(
        JSON.stringify({
          model: 'gemini/gemini-2.5-flash',
          choices: [
            {
              message: {
                content: JSON.stringify({
                  headline: 'Como transformar buscas no Google em agendamentos na clínica',
                  executiveSummary:
                    'A clínica já tem nota 5,0 e elogios excelentes. Um site próprio + ajustes no Google captam novas interessadas.',
                  currentStrengths: ['Nota 5,0 no Google Maps', 'Clientes elogiam atenção nos procedimentos'],
                  missedOpportunities: [
                    {
                      title: 'Link do Google aponta só para o Instagram',
                      businessImpact: 'Quem pesquisa no Google sem Instagram logado desiste antes de chamar.',
                    },
                  ],
                  actionPlan: [
                    {
                      title: 'Página própria focada em agendamento',
                      description: 'Site rápido no celular com procedimentos e botão direto de WhatsApp.',
                      expectedImpact: 'Mais conversas qualificadas no WhatsApp.',
                    },
                  ],
                  googleTips: ['Responder todas as avaliações usando palavras-chave dos procedimentos.'],
                  reviewReplies: [
                    {
                      author: 'Ana Paula',
                      originalSnippet: 'Excelente atendimento e procedimentos maravilhosos!',
                      suggestedReply: 'Muito obrigada pelo carinho, Ana Paula! Será sempre um prazer cuidar de você.',
                    },
                  ],
                  siteBlueprint: {
                    palette: 'rose',
                    tagline: 'Estética Avançada',
                    heroTitle: 'Realce sua beleza com cuidado personalizado',
                    heroSubtitle: 'Procedimentos modernos em Presidente Prudente com nota 5,0 no Google.',
                    ctaLabel: 'Agendar avaliação no WhatsApp',
                    services: [
                      { title: 'Harmonização Facial', description: 'Resultados naturais respeitando seus traços.' },
                      { title: 'Limpeza de Pele Profunda', description: 'Protocolo personalizado para cada pele.' },
                      { title: 'Bioestimuladores', description: 'Estímulo de colágeno com tecnologia segura.' },
                    ],
                    highlights: ['Nota 5,0 no Google', 'Atendimento humanizado', 'Protocolos atualizados'],
                    aboutText: 'Clínica dedicada a resultados naturais e experiência acolhedora.',
                  },
                  automationFlow: {
                    title: 'Pré-atendimento automático no WhatsApp',
                    subtitle: 'Responde dúvidas iniciais e direciona para o agendamento em segundos.',
                    conversation: [
                      { sender: 'client', text: 'Oi, gostaria de saber sobre limpeza de pele.' },
                      { sender: 'bot', delayLabel: '5s', text: 'Olá! Qual melhor período para você agendar sua avaliação?' },
                    ],
                    steps: [{ step: 'Resposta rápida', detail: 'Atende interessadas mesmo durante procedimentos.' }],
                  },
                  deliveryMessage: 'Oi Melina! Segue o resumo em PDF que comentei, já com uma prévia visual.',
                  followupMessage: 'Oi Melina! Conseguiu dar uma olhada no resumo que te mandei?',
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
      dossierRenderer: mockRenderer,
      dossierFetch: mockLlmFetch,
      logger: false,
    });
    contexts.push(ctx);

    const { lead } = ctx.repo.upsertLead({
      externalKey: 'gmaps:estetica-1',
      name: 'Estética Avançada Melina Mastelini',
      category: 'Clínica de estética',
      city: 'Presidente Prudente - SP',
      phone: '(18) 99123-4567',
      websiteUrl: 'https://instagram.com/melina',
      rating: 5,
      reviewsCount: 18,
      websiteKind: 'SOCIAL_ONLY',
    });

    const genRes = await ctx.app.inject({
      method: 'POST',
      url: `/api/leads/${lead.id}/dossier`,
      payload: {
        whatsappMessage:
          'Posso te mandar um resumo rápido mostrando como um site próprio e uns ajustes no Google podem trazer mais agendamentos?',
        includeSitePreview: true,
        includeAutomationFlow: true,
        includeReviewReplies: true,
      },
    });

    expect(genRes.statusCode).toBe(200);
    const updatedLead = genRes.json();
    expect(updatedLead.dossier).toBeTruthy();
    expect(updatedLead.dossier.folderName).toBe(`${lead.id}-estetica-avancada-melina-mastelini`);
    expect(updatedLead.dossier.files.map((f: { name: string }) => f.name)).toEqual(
      expect.arrayContaining([
        'diagnostico.pdf',
        'diagnostico.html',
        'preview-site.html',
        'preview-desktop.png',
        'preview-mobile.png',
        'fluxo-automacao.html',
        'kit.md',
      ]),
    );

    // Fetch generated PDF
    const pdfRes = await ctx.app.inject({
      method: 'GET',
      url: `/api/leads/${lead.id}/dossier/files/diagnostico.pdf?download=1`,
    });
    expect(pdfRes.statusCode).toBe(200);
    expect(pdfRes.headers['content-type']).toBe('application/pdf');
    expect(pdfRes.headers['content-disposition']).toContain('attachment');
    expect(pdfRes.body.startsWith('%PDF-1.4')).toBe(true);

    // Fetch generated site preview HTML (ensure neutral: no agency/phone footer)
    const htmlRes = await ctx.app.inject({
      method: 'GET',
      url: `/api/leads/${lead.id}/dossier/files/preview-site.html`,
    });
    expect(htmlRes.statusCode).toBe(200);
    expect(htmlRes.body).toContain('Estética Avançada Melina Mastelini');
    expect(htmlRes.body).toContain('Harmonização Facial');

    // Fetch ZIP of full folder
    const zipRes = await ctx.app.inject({
      method: 'GET',
      url: `/api/leads/${lead.id}/dossier/download.zip`,
    });
    expect(zipRes.statusCode).toBe(200);
    expect(zipRes.headers['content-type']).toBe('application/zip');
    expect(zipRes.rawPayload.readUInt32LE(0)).toBe(0x04034b50);

    // Path traversal attempt must return 404
    const evilRes = await ctx.app.inject({
      method: 'GET',
      url: `/api/leads/${lead.id}/dossier/files/..%2Fpackage.json`,
    });
    expect(evilRes.statusCode).toBe(404);

    // Delete dossier removes files from disk
    const folderPath = path.join(dataDir, 'dossiers', updatedLead.dossier.folderName);
    expect(fs.existsSync(folderPath)).toBe(true);

    const delRes = await ctx.app.inject({
      method: 'DELETE',
      url: `/api/leads/${lead.id}/dossier`,
    });
    expect(delRes.statusCode).toBe(200);
    expect(fs.existsSync(folderPath)).toBe(false);
  });
});
