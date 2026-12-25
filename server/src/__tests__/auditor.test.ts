import { describe, expect, it } from 'vitest';
import {
  analyzeHtmlContent,
  analyzeReviews,
  auditLeadWebsite,
  classifyWebsiteUrl,
} from '../services/auditor.js';

describe('classifyWebsiteUrl', () => {
  it('classifies empty urls as NONE', () => {
    expect(classifyWebsiteUrl(null).kind).toBe('NONE');
    expect(classifyWebsiteUrl('   ').kind).toBe('NONE');
  });

  it('detects social-only links as SOCIAL_ONLY', () => {
    const ig = classifyWebsiteUrl('https://www.instagram.com/clinica_prudente');
    expect(ig.kind).toBe('SOCIAL_ONLY');
    expect(ig.platform).toBe('Instagram');

    const lt = classifyWebsiteUrl('linktr.ee/oficinacentral');
    expect(lt.kind).toBe('SOCIAL_ONLY');
    expect(lt.platform).toBe('Linktree');
  });

  it('detects aggregators and free builders as AGGREGATOR', () => {
    const ifood = classifyWebsiteUrl('https://www.ifood.com.br/delivery/prudente/pizzaria');
    expect(ifood.kind).toBe('AGGREGATOR');
    expect(ifood.platform).toBe('iFood');

    const anota = classifyWebsiteUrl('https://pedido.anota.ai/loja/burger');
    expect(anota.kind).toBe('AGGREGATOR');
    expect(anota.platform).toBe('Anota AI');
  });

  it('detects custom domain websites as WEBSITE', () => {
    const site = classifyWebsiteUrl('clinicasorrisopp.com.br');
    expect(site.kind).toBe('WEBSITE');
    expect(site.normalizedUrl).toBe('https://clinicasorrisopp.com.br/');
  });
});

describe('analyzeHtmlContent', () => {
  it('extracts mobile, WhatsApp CTA, Pixel, booking, emails, socials and copyright year', () => {
    const html = `
      <!doctype html>
      <html>
        <head>
          <title>Clínica Exemplo - Presidente Prudente</title>
          <meta name="viewport" content="width=device-width, initial-scale=1.0" />
          <meta name="description" content="Odontologia moderna em Presidente Prudente" />
          <script src="https://connect.facebook.net/en_US/fbevents.js"></script>
          <script src="https://www.googletagmanager.com/gtag/js?id=G-123"></script>
        </head>
        <body>
          <a href="https://wa.me/5518999991234">Falar no WhatsApp</a>
          <a href="https://calendly.com/clinica-exemplo">Agendar</a>
          <a href="https://instagram.com/clinicaexemplo">Instagram</a>
          <form>
            <input name="name" type="text" />
            <input name="phone" type="tel" />
          </form>
          <footer>Contato: contato@clinicaexemplo.com.br · © 2018 Clínica Exemplo</footer>
        </body>
      </html>
    `;

    const res = analyzeHtmlContent(html, 'https://clinicaexemplo.com.br');
    expect(res.isMobileFriendly).toBe(true);
    expect(res.hasWhatsappCta).toBe(true);
    expect(res.hasContactForm).toBe(true);
    expect(res.hasBookingSystem).toBe(true);
    expect(res.bookingProvider).toBe('Calendly');
    expect(res.hasAnalyticsOrPixel).toBe(true);
    expect(res.analyticsTools).toContain('Meta Pixel');
    expect(res.analyticsTools).toContain('Google Analytics');
    expect(res.copyrightYear).toBe(2018);
    expect(res.extractedEmails).toContain('contato@clinicaexemplo.com.br');
    expect(res.extractedSocials).toContain('https://instagram.com/clinicaexemplo');
  });
});

describe('analyzeReviews', () => {
  it('detects WhatsApp and scheduling friction in Portuguese reviews', () => {
    const result = analyzeReviews([
      {
        author: 'Carlos',
        rating: 2,
        text: 'Serviço bom mas demoram demais para responder no WhatsApp e ninguém atende telefone.',
        dateText: 'há 1 mês',
        ownerReplied: false,
      },
      {
        author: 'Maria',
        rating: 3,
        text: 'Muito difícil marcar horário, agendamento super confuso.',
        dateText: 'há 2 semanas',
        ownerReplied: false,
      },
    ]);

    expect(result.ownerRepliesToReviews).toBe(false);
    expect(result.painSignals.length).toBeGreaterThanOrEqual(2);
  });
});

describe('auditLeadWebsite', () => {
  it('audits a mocked HTTP website without SSL or WhatsApp CTA', async () => {
    const mockFetch: typeof fetch = async () =>
      new Response('<html><head><title>Oficina PP</title></head><body><h1>Oficina</h1></body></html>', {
        status: 200,
        headers: { 'content-type': 'text/html; charset=utf-8' },
      });

    const audit = await auditLeadWebsite('http://oficinapp.com.br', [], { fetchFn: mockFetch });
    expect(audit.websiteKind).toBe('WEBSITE');
    expect(audit.isReachable).toBe(true);
    expect(audit.hasSsl).toBe(false);
    expect(audit.isMobileFriendly).toBe(false);
    expect(audit.hasWhatsappCta).toBe(false);
    expect(audit.issues.some((i) => i.includes('HTTPS'))).toBe(true);
    expect(audit.issues.some((i) => i.includes('WhatsApp'))).toBe(true);
  });
});
