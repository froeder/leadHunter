import { describe, expect, it } from 'vitest';
import { calculateLeadScore } from '../services/scoring.js';

describe('calculateLeadScore', () => {
  it('scores an active clinic without website and with review friction as FULL_PACKAGE with high score', () => {
    const res = calculateLeadScore(
      {
        name: 'Clínica Estética Bela',
        category: 'Clínica de estética',
        phone: '(18) 99123-4567',
        websiteUrl: null,
        websiteKind: 'NONE',
        rating: 4.7,
        reviewsCount: 82,
        businessStatus: 'OPERATIONAL',
      },
      {
        websiteKind: 'NONE',
        isReachable: false,
        hasSsl: false,
        isMobileFriendly: false,
        responseTimeMs: null,
        pagespeedMobile: null,
        hasWhatsappCta: false,
        hasContactForm: false,
        hasBookingSystem: false,
        hasAnalyticsOrPixel: false,
        hasChatWidget: false,
        copyrightYear: null,
        ownerRepliesToReviews: false,
        reviewPainSignals: ['Reclamação de demora ou falta de resposta no WhatsApp'],
      },
    );

    expect(res.score).toBeGreaterThanOrEqual(80);
    expect(res.primaryOpportunity).toBe('FULL_PACKAGE');
    expect(res.reasons.length).toBeGreaterThanOrEqual(4);
  });

  it('classifies broken/non-SSL website as REDESIGN', () => {
    const res = calculateLeadScore(
      {
        name: 'Auto Center Prudente',
        category: 'Oficina mecânica',
        phone: '(18) 3222-1000',
        websiteUrl: 'http://autocenterpp.com.br',
        websiteKind: 'WEBSITE',
        rating: 4.5,
        reviewsCount: 35,
        businessStatus: 'OPERATIONAL',
      },
      {
        websiteKind: 'WEBSITE',
        isReachable: true,
        hasSsl: false,
        isMobileFriendly: false,
        responseTimeMs: 4200,
        pagespeedMobile: 38,
        hasWhatsappCta: true,
        hasContactForm: true,
        hasBookingSystem: true,
        hasAnalyticsOrPixel: true,
        hasChatWidget: false,
        copyrightYear: 2017,
        ownerRepliesToReviews: true,
        reviewPainSignals: [],
      },
    );

    expect(res.primaryOpportunity).toBe('REDESIGN');
    expect(res.score).toBeGreaterThanOrEqual(60);
  });

  it('classifies good website with WhatsApp friction in reviews as AUTOMATION', () => {
    const res = calculateLeadScore(
      {
        name: 'Pizzaria Central',
        category: 'Pizzaria',
        phone: '(18) 99888-7777',
        websiteUrl: 'https://pizzariacentralpp.com.br',
        websiteKind: 'WEBSITE',
        rating: 4.4,
        reviewsCount: 140,
        businessStatus: 'OPERATIONAL',
      },
      {
        websiteKind: 'WEBSITE',
        isReachable: true,
        hasSsl: true,
        isMobileFriendly: true,
        responseTimeMs: 450,
        pagespeedMobile: 88,
        hasWhatsappCta: false,
        hasContactForm: false,
        hasBookingSystem: false,
        hasAnalyticsOrPixel: true,
        hasChatWidget: false,
        copyrightYear: new Date().getFullYear(),
        ownerRepliesToReviews: false,
        reviewPainSignals: ['Reclamação de demora ou falta de resposta no WhatsApp'],
      },
    );

    expect(res.primaryOpportunity).toBe('AUTOMATION');
    expect(res.score).toBeGreaterThanOrEqual(70);
  });

  it('scores permanently closed businesses very low', () => {
    const res = calculateLeadScore(
      {
        name: 'Loja Fechada',
        category: 'Loja',
        phone: '(18) 3222-0000',
        websiteUrl: null,
        websiteKind: 'NONE',
        rating: 4.9,
        reviewsCount: 100,
        businessStatus: 'PERMANENTLY_CLOSED',
      },
      null,
    );

    expect(res.score).toBe(5);
    expect(res.primaryOpportunity).toBe('LOW_PRIORITY');
  });
});
