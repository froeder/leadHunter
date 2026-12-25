import {
  DEFAULT_SCORING_WEIGHTS,
  type LeadAudit,
  type OpportunityType,
  type ScoreReason,
  type ScoringWeights,
  type WebsiteKind,
} from '@leadhunter/shared';

export interface ScoreLeadInput {
  name: string;
  category: string | null;
  phone: string | null;
  websiteUrl: string | null;
  websiteKind: WebsiteKind;
  rating: number | null;
  reviewsCount: number;
  businessStatus: string | null;
}

export interface ScoreResult {
  score: number;
  reasons: ScoreReason[];
  primaryOpportunity: OpportunityType;
}

const AUTOMATION_FRIENDLY_CATEGORIES =
  /(cl[ií]nica|odont|dentist|est[eé]tica|sal[aã]o|barbearia|cabeleireir|manicure|pet\s*shop|veterin[aá]ri|oficina|mec[aâ]nic|funilaria|auto\s*el[eé]tric|pilates|academia|fisioterap|psic[oó]log|m[eé]dic|dermatolog|nutricion|restaurante|pizzaria|hamburgueria|lanchonete|a[cç]a[ií]|delivery|imobili[aá]ri|advocacia|advogad|contabilidad|despachante|hotel|pousada|lavajato|lava-jato)/i;

export function calculateLeadScore(
  lead: ScoreLeadInput,
  audit: Pick<
    LeadAudit,
    | 'websiteKind'
    | 'isReachable'
    | 'hasSsl'
    | 'isMobileFriendly'
    | 'responseTimeMs'
    | 'pagespeedMobile'
    | 'hasWhatsappCta'
    | 'hasContactForm'
    | 'hasBookingSystem'
    | 'hasAnalyticsOrPixel'
    | 'hasChatWidget'
    | 'copyrightYear'
    | 'ownerRepliesToReviews'
    | 'reviewPainSignals'
  > | null,
  weights: ScoringWeights = DEFAULT_SCORING_WEIGHTS,
): ScoreResult {
  const reasons: ScoreReason[] = [];

  // Permanently closed businesses are filtered down
  if (
    lead.businessStatus &&
    /(permanently[\s_-]+closed|fechado\s+permanentemente)/i.test(lead.businessStatus)
  ) {
    return {
      score: 5,
      reasons: [
        {
          label: 'Negócio marcado como fechado permanentemente',
          points: 5,
          category: 'vitality',
        },
      ],
      primaryOpportunity: 'LOW_PRIORITY',
    };
  }

  let score = 0;
  let siteOpportunityStrength = 0;
  let redesignStrength = 0;
  let automationStrength = 0;

  // 1. Business vitality & buyer readiness
  if (lead.phone && lead.reviewsCount >= 5) {
    score += weights.activeBusiness;
    reasons.push({
      label: `Negócio ativo com telefone e ${lead.reviewsCount} avaliações`,
      points: weights.activeBusiness,
      category: 'vitality',
    });
  } else if (lead.phone) {
    const partial = Math.round(weights.activeBusiness * 0.5);
    score += partial;
    reasons.push({
      label: 'Possui telefone para contato',
      points: partial,
      category: 'vitality',
    });
  }

  if (lead.reviewsCount >= 40) {
    score += weights.highReviewVolume;
    automationStrength += 15;
    reasons.push({
      label: `Alto volume de clientes (${lead.reviewsCount} avaliações no Maps)`,
      points: weights.highReviewVolume,
      category: 'vitality',
    });
  }

  if (lead.rating !== null && lead.rating >= 4.2 && lead.reviewsCount >= 5) {
    score += weights.goodRating;
    reasons.push({
      label: `Boa reputação offline (${lead.rating.toFixed(1)}★)`,
      points: weights.goodRating,
      category: 'vitality',
    });
  }

  const websiteKind = audit?.websiteKind ?? lead.websiteKind;

  // 2. Website / Redesign gap
  if (websiteKind === 'NONE') {
    score += weights.noWebsite;
    siteOpportunityStrength += 35;
    reasons.push({
      label: 'Sem site cadastrado no Google Maps',
      points: weights.noWebsite,
      category: 'website',
    });
  } else if (websiteKind === 'SOCIAL_ONLY' || websiteKind === 'AGGREGATOR') {
    score += weights.socialOnlyWebsite;
    siteOpportunityStrength += 30;
    reasons.push({
      label:
        websiteKind === 'SOCIAL_ONLY'
          ? 'Usa apenas rede social/link de bio em vez de site próprio'
          : 'Depende de agregador/plataforma de terceiros sem site próprio',
      points: weights.socialOnlyWebsite,
      category: 'website',
    });
  } else if (audit) {
    const currentYear = new Date().getFullYear();
    const isBroken = !audit.isReachable;
    const isSlow =
      (audit.responseTimeMs !== null && audit.responseTimeMs > 2800) ||
      (audit.pagespeedMobile !== null && audit.pagespeedMobile < 55);
    const isOutdated = audit.copyrightYear !== null && audit.copyrightYear <= currentYear - 4;

    if (isBroken || isSlow || isOutdated) {
      score += weights.brokenOrSlowWebsite;
      redesignStrength += 30;
      reasons.push({
        label: isBroken
          ? 'Site cadastrado está fora do ar ou com erro'
          : isSlow
            ? 'Site lento / baixa performance no celular'
            : `Site desatualizado (rodapé © ${audit.copyrightYear})`,
        points: weights.brokenOrSlowWebsite,
        category: 'website',
      });
    }

    if (audit.isReachable && (!audit.hasSsl || !audit.isMobileFriendly)) {
      score += weights.noSslOrMobile;
      redesignStrength += 22;
      reasons.push({
        label: !audit.hasSsl && !audit.isMobileFriendly
          ? 'Site sem HTTPS e não adaptado para celular'
          : !audit.hasSsl
            ? 'Site sem certificado HTTPS'
            : 'Site não adaptado para celular',
        points: weights.noSslOrMobile,
        category: 'website',
      });
    }
  }

  // 3. Automation & conversion signals
  const isAutomationNiche = Boolean(lead.category && AUTOMATION_FRIENDLY_CATEGORIES.test(lead.category));

  if (audit) {
    if (audit.reviewPainSignals.length > 0) {
      score += weights.automationPainInReviews;
      automationStrength += 35;
      reasons.push({
        label: `Avaliações indicam dor de atendimento/agendamento (${audit.reviewPainSignals.length} sinal(is))`,
        points: weights.automationPainInReviews,
        category: 'automation',
      });
    }

    const lacksDigitalConversion =
      (websiteKind === 'WEBSITE' &&
        audit.isReachable &&
        !audit.hasWhatsappCta &&
        !audit.hasBookingSystem &&
        !audit.hasChatWidget) ||
      (websiteKind !== 'WEBSITE' && isAutomationNiche && lead.reviewsCount >= 20);

    if (lacksDigitalConversion) {
      score += weights.noWhatsappOrBooking;
      automationStrength += 22;
      reasons.push({
        label:
          websiteKind === 'WEBSITE'
            ? 'Site sem botão de WhatsApp, chat ou agendamento online'
            : 'Nicho de alta recorrência/agenda sem automação web identificada',
        points: weights.noWhatsappOrBooking,
        category: 'automation',
      });
    }

    if (audit.hasAnalyticsOrPixel) {
      score += weights.hasAdsOrPixel;
      reasons.push({
        label: 'Já usa Pixel/Analytics (sinal de investimento em marketing)',
        points: weights.hasAdsOrPixel,
        category: 'marketing',
      });
    }
  } else if (isAutomationNiche && lead.reviewsCount >= 25) {
    const partialAuto = Math.round(weights.noWhatsappOrBooking * 0.6);
    score += partialAuto;
    automationStrength += 15;
    reasons.push({
      label: 'Nicho com forte potencial para automação de WhatsApp/agendamento',
      points: partialAuto,
      category: 'automation',
    });
  }

  // Penalize ghost listings (no phone and almost no reviews)
  if (!lead.phone && lead.reviewsCount < 3) {
    score = Math.min(score, 25);
  }

  const clampedScore = Math.max(0, Math.min(100, Math.round(score)));

  // Determine primary opportunity label
  let primaryOpportunity: OpportunityType = 'LOW_PRIORITY';
  if (clampedScore < 30) {
    primaryOpportunity = 'LOW_PRIORITY';
  } else if ((siteOpportunityStrength >= 25 || redesignStrength >= 22) && automationStrength >= 25) {
    primaryOpportunity = 'FULL_PACKAGE';
  } else if (siteOpportunityStrength >= 25) {
    primaryOpportunity = 'SITE';
  } else if (redesignStrength >= 20) {
    primaryOpportunity = 'REDESIGN';
  } else if (automationStrength >= 20) {
    primaryOpportunity = 'AUTOMATION';
  } else if (audit?.ownerRepliesToReviews === false || lead.reviewsCount < 15) {
    primaryOpportunity = 'LOCAL_PRESENCE';
  } else {
    primaryOpportunity = 'AUTOMATION';
  }

  return {
    score: clampedScore,
    reasons,
    primaryOpportunity,
  };
}
