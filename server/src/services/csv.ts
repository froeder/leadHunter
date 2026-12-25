import {
  CRM_STATUS_LABELS,
  OPPORTUNITY_LABELS,
  WEBSITE_KIND_LABELS,
  type Lead,
} from '@leadhunter/shared';

function escapeCsvCell(value: unknown): string {
  const str = value === null || value === undefined ? '' : String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function leadsToCsv(leads: Lead[]): string {
  const headers = [
    'ID',
    'Nome',
    'Categoria',
    'Cidade',
    'Endereço',
    'Telefone',
    'WhatsApp',
    'Site',
    'Tipo de Site',
    'Nota',
    'Avaliações',
    'Score',
    'Oportunidade Principal',
    'Status CRM',
    'Próximo Follow-up',
    'HTTPS',
    'Mobile',
    'PageSpeed Mobile',
    'Botão WhatsApp no Site',
    'Pixel/Analytics',
    'Problemas Detectados',
    'Serviço Sugerido (IA)',
    'Resumo IA',
    'Mensagem WhatsApp (IA)',
    'Google Maps',
    'Notas',
  ];

  const rows = leads.map((l) => [
    l.id,
    l.name,
    l.category ?? '',
    l.city ?? '',
    l.address ?? '',
    l.phone ?? '',
    l.whatsappUrl ?? '',
    l.websiteUrl ?? '',
    WEBSITE_KIND_LABELS[l.websiteKind],
    l.rating ?? '',
    l.reviewsCount,
    l.score,
    OPPORTUNITY_LABELS[l.primaryOpportunity],
    CRM_STATUS_LABELS[l.crmStatus],
    l.nextFollowupAt ?? '',
    l.audit ? (l.audit.hasSsl ? 'Sim' : 'Não') : '',
    l.audit ? (l.audit.isMobileFriendly ? 'Sim' : 'Não') : '',
    l.audit?.pagespeedMobile ?? '',
    l.audit ? (l.audit.hasWhatsappCta ? 'Sim' : 'Não') : '',
    l.audit?.analyticsTools.join(' | ') ?? '',
    l.audit?.issues.join(' | ') ?? '',
    l.insight?.recommendedServiceLabel ?? '',
    l.insight?.prioritySummary ?? '',
    l.insight?.whatsappMessage ?? '',
    l.mapsUrl ?? '',
    l.notes,
  ]);

  const lines = [headers, ...rows].map((row) => row.map(escapeCsvCell).join(','));
  // UTF-8 BOM ensures Excel opens accented PT-BR characters cleanly
  return `\uFEFF${lines.join('\r\n')}`;
}
