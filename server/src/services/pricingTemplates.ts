import type { Lead, PricingPositioning, PricingRecommendation } from '@leadhunter/shared';

function esc(value: string | null | undefined): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function formatBrl(value: number): string {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    maximumFractionDigits: 0,
  }).format(Math.max(0, Math.round(value)));
}

const POSITIONING_LABELS: Record<PricingPositioning, string> = {
  ENTRY: 'Econômico (início de portfólio)',
  MARKET: 'Mercado Regional (equilibrado)',
  PREMIUM: 'Alto Valor (consultivo)',
};

/**
 * Clean client-facing proposal PDF/HTML (contains ONLY the investment options & deliverables —
 * never exposes seller-only notes, minimum floors or objection scripts).
 */
export function renderCommercialProposalHtml(
  lead: Lead,
  rec: PricingRecommendation,
): string {
  const today = new Date().toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });

  // Show the primary commercial options cleanly for the client
  const clientModels = rec.models.slice(0, 4);

  const cardsHtml = clientModels
    .map((m) => {
      const priceMain =
        m.setupPriceBrl > 0 && m.monthlyPriceBrl > 0
          ? `<div class="price-main">${formatBrl(m.setupPriceBrl)} <span class="price-sub">implantação</span></div>
             <div class="price-monthly">+ ${formatBrl(m.monthlyPriceBrl)}/mês</div>`
          : m.monthlyPriceBrl > 0
            ? `<div class="price-main">${formatBrl(m.monthlyPriceBrl)}<span class="price-sub">/mês</span></div>
               <div class="price-monthly">Sem investimento inicial alto</div>`
            : `<div class="price-main">${formatBrl(m.setupPriceBrl)} <span class="price-sub">valor único</span></div>
               <div class="price-monthly">Projeto fechado (sem mensalidade obrigatória)</div>`;

      const deliverables = m.deliverables
        .slice(0, 6)
        .map((d) => `<li><span class="ck">✓</span><span>${esc(d)}</span></li>`)
        .join('');

      return `
        <div class="option-card ${m.recommended ? 'featured' : ''}">
          <div class="opt-head">
            <span class="opt-badge">${esc(m.badge)}</span>
            ${m.recommended ? '<span class="rec-tag">Mais recomendado</span>' : ''}
          </div>
          <h3>${esc(m.name)}</h3>
          <div class="price-box">${priceMain}</div>
          <ul class="deliverables">${deliverables}</ul>
          <div class="terms">
            <div><strong>Condições:</strong> ${esc(m.paymentTerms)}</div>
            ${m.minimumTermMonths ? `<div><strong>Permanência sugerida:</strong> ${m.minimumTermMonths} meses</div>` : ''}
          </div>
        </div>`;
    })
    .join('');

  return `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <title>Proposta de Investimento — ${esc(lead.name)}</title>
  <style>
    @page { size: A4; margin: 12mm 14mm; }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif;
      color: #0f172a;
      background: #ffffff;
      font-size: 11.5px;
      line-height: 1.48;
    }
    .header {
      background: linear-gradient(135deg, #0f172a 0%, #1e293b 65%, #065f46 100%);
      color: #ffffff;
      border-radius: 16px;
      padding: 20px 24px;
      margin-bottom: 16px;
    }
    .header-top {
      display: flex;
      justify-content: space-between;
      font-size: 10px;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      color: #a7f3d0;
      margin-bottom: 8px;
    }
    .header h1 { font-size: 21px; font-weight: 800; letter-spacing: -0.02em; margin-bottom: 4px; }
    .header p { font-size: 12.5px; color: #e2e8f0; }
    .roi-box {
      background: #f0fdf4;
      border: 1px solid #bbf7d0;
      border-left: 4px solid #10b981;
      border-radius: 10px;
      padding: 12px 14px;
      margin-bottom: 16px;
      color: #064e3b;
      font-size: 11.5px;
    }
    .roi-box strong { display: block; margin-bottom: 2px; font-size: 12px; }
    .grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 12px;
      margin-bottom: 16px;
    }
    .option-card {
      border: 1px solid #cbd5e1;
      border-radius: 14px;
      padding: 14px;
      background: #ffffff;
      display: flex;
      flex-direction: column;
      page-break-inside: avoid;
    }
    .option-card.featured {
      border: 2px solid #4f46e5;
      background: #fafaff;
      box-shadow: 0 4px 14px rgba(79, 70, 229, 0.09);
    }
    .opt-head { display: flex; justify-content: space-between; align-items: center; gap: 6px; margin-bottom: 6px; }
    .opt-badge {
      font-size: 9.5px;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: #475569;
      background: #f1f5f9;
      padding: 3px 8px;
      border-radius: 999px;
    }
    .rec-tag {
      font-size: 9.5px;
      font-weight: 800;
      color: #ffffff;
      background: #4f46e5;
      padding: 3px 8px;
      border-radius: 999px;
    }
    .option-card h3 { font-size: 14px; color: #0f172a; margin-bottom: 8px; }
    .price-box {
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 10px;
      padding: 10px 12px;
      margin-bottom: 10px;
    }
    .price-main { font-size: 20px; font-weight: 800; color: #0f172a; letter-spacing: -0.02em; }
    .price-sub { font-size: 11px; font-weight: 600; color: #64748b; }
    .price-monthly { font-size: 11px; font-weight: 700; color: #059669; margin-top: 2px; }
    .deliverables { list-style: none; display: grid; gap: 5px; margin-bottom: 10px; flex: 1; }
    .deliverables li { display: flex; gap: 6px; align-items: flex-start; font-size: 11px; color: #334155; }
    .ck { color: #10b981; font-weight: 800; flex-shrink: 0; }
    .terms {
      border-top: 1px solid #e2e8f0;
      padding-top: 8px;
      font-size: 10px;
      color: #475569;
      display: grid;
      gap: 2px;
    }
    .notes {
      border: 1px solid #e2e8f0;
      border-radius: 10px;
      padding: 12px 14px;
      background: #f8fafc;
      font-size: 11px;
      color: #475569;
    }
    .notes strong { color: #0f172a; }
    .footer {
      margin-top: 16px;
      padding-top: 10px;
      border-top: 1px solid #e2e8f0;
      display: flex;
      justify-content: space-between;
      font-size: 10px;
      color: #64748b;
    }
  </style>
</head>
<body>
  <div class="header">
    <div class="header-top">
      <span>Opções de Investimento</span>
      <span>${esc(today)}</span>
    </div>
    <h1>Proposta Sob Medida — ${esc(lead.name)}</h1>
    <p>Formatos flexíveis pensados para ${esc(lead.city || rec.regionLabel)} — escolha entre projeto fechado, mensalidade ou formato híbrido.</p>
  </div>

  <div class="roi-box">
    <strong>Retorno estimado para o negócio</strong>
    ${esc(rec.roiArgument)}
  </div>

  <div class="grid">${cardsHtml}</div>

  <div class="notes">
    <strong>Observação:</strong> Os formatos acima podem ser ajustados conforme a prioridade atual de ${esc(lead.name)}.
    Validade estimada desta proposta: 15 dias a partir da emissão.
  </div>

  <div class="footer">
    <span>Proposta preparada para ${esc(lead.name)}</span>
    <span>Valores em Reais (R$)</span>
  </div>
</body>
</html>`;
}

export function renderInternalPricingMarkdown(
  lead: Lead,
  positioning: PricingPositioning,
  rec: PricingRecommendation,
): string {
  const lines: string[] = [
    `# Guia Interno de Precificação — ${lead.name}`,
    '',
    `- **Região de referência:** ${rec.regionLabel}`,
    `- **Posicionamento escolhido:** ${POSITIONING_LABELS[positioning]}`,
    `- **Categoria:** ${lead.category ?? '—'}`,
    `- **Ticket médio estimado do cliente final:** ${rec.estimatedClientTicket}`,
    '',
    '## Contexto de Mercado na Região',
    '',
    rec.marketContext,
    '',
    '## Argumento de ROI (usar na negociação)',
    '',
    `> ${rec.roiArgument}`,
    '',
    '## Opções de Oferta (Comparativo)',
    '',
  ];

  for (const m of rec.models) {
    const priceLabel =
      m.setupPriceBrl > 0 && m.monthlyPriceBrl > 0
        ? `${formatBrl(m.setupPriceBrl)} implantação + ${formatBrl(m.monthlyPriceBrl)}/mês`
        : m.monthlyPriceBrl > 0
          ? `${formatBrl(m.monthlyPriceBrl)}/mês (sem entrada alta)`
          : `${formatBrl(m.setupPriceBrl)} (preço cheio / único)`;

    lines.push(`### ${m.name} (${m.badge})${m.recommended ? ' ⭐ RECOMENDADO' : ''}`);
    lines.push(`- **Valor sugerido:** ${priceLabel}`);
    lines.push(`- **Faixa regional:** ${m.suggestedRangeText}`);
    lines.push(`- **Condições:** ${m.paymentTerms}`);
    if (m.minimumTermMonths) lines.push(`- **Fidelidade sugerida:** ${m.minimumTermMonths} meses`);
    lines.push(`- **Entregáveis:** ${m.deliverables.join('; ')}`);
    lines.push(`- **Vantagem para você:** ${m.prosForSeller}`);
    lines.push(`- **Quando oferecer:** ${m.bestWhen}`);
    lines.push('');
  }

  if (rec.itemizedBreakdown.length > 0) {
    lines.push('## Composição por Item (Referência Regional)', '');
    lines.push('| Serviço | Cobrança | Mín. Regional | Máx. Regional | Sugerido | Observação |');
    lines.push('| --- | --- | ---: | ---: | ---: | --- |');
    for (const item of rec.itemizedBreakdown) {
      lines.push(
        `| ${item.item} | ${item.billing} | ${formatBrl(item.regionalMinBrl)} | ${formatBrl(item.regionalMaxBrl)} | **${formatBrl(item.suggestedBrl)}** | ${item.rationale} |`,
      );
    }
    lines.push('');
  }

  if (rec.objectionHandlers.length > 0) {
    lines.push('## Quebra de Objeções Prontas', '');
    for (const o of rec.objectionHandlers) {
      lines.push(`- **Cliente diz:** "${o.objection}"`);
      lines.push(`  - **Resposta:** ${o.response}`);
    }
    lines.push('');
  }

  if (rec.negotiationTips.length > 0) {
    lines.push('## Dicas de Negociação', '');
    for (const tip of rec.negotiationTips) {
      lines.push(`- ${tip}`);
    }
    lines.push('');
  }

  lines.push('## Mensagem de WhatsApp para Apresentar Valores', '', rec.proposalWhatsappMessage);
  return lines.join('\n');
}
