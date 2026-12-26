import {
  applyDiscountBrl,
  clampDiscountPercent,
  computeDiscountedModelPrices,
  computeItemizedTotals,
  distributeBrl,
  type Lead,
  type PricingDiscountScope,
  type PricingPositioning,
  type PricingRecommendation,
} from '@leadhunter/shared';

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

function formatPct(pct: number): string {
  return pct % 1 === 0 ? `${pct}%` : `${pct.toFixed(1).replace('.', ',')}%`;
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
  planIndex?: number,
): string {
  const today = new Date().toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });

  const discountPct = clampDiscountPercent(rec.discountPercent ?? 0);
  const discountScope: PricingDiscountScope = rec.discountScope === 'SETUP_ONLY' ? 'SETUP_ONLY' : 'ALL';
  const discountReason = (rec.discountReason ?? '').trim();

  // Show the primary commercial options cleanly for the client
  const selected = planIndex === undefined ? undefined : rec.models[planIndex];
  const clientModels = selected ? [selected] : rec.models.slice(0, 4);

  const cardsHtml = clientModels
    .map((m) => {
      const p = computeDiscountedModelPrices(m, discountPct, discountScope);

      let priceMain: string;
      if (p.baseSetupBrl > 0 && p.baseMonthlyBrl > 0) {
        const oldSetup = p.setupDiscountApplied
          ? `<div class="price-old-row"><span class="price-old">De ${formatBrl(p.baseSetupBrl)}</span><span class="discount-pill">-${formatPct(p.pct)}</span></div>`
          : '';
        const monthlyLine = p.monthlyDiscountApplied
          ? `<div class="price-monthly">+ <span class="price-old-inline">${formatBrl(p.baseMonthlyBrl)}</span> ${formatBrl(p.finalMonthlyBrl)}/mês</div>`
          : `<div class="price-monthly">+ ${formatBrl(p.finalMonthlyBrl)}/mês</div>`;
        priceMain = `${oldSetup}<div class="price-main">${formatBrl(p.finalSetupBrl)} <span class="price-sub">implantação</span></div>${monthlyLine}`;
      } else if (p.baseMonthlyBrl > 0) {
        const oldMonthly = p.monthlyDiscountApplied
          ? `<div class="price-old-row"><span class="price-old">De ${formatBrl(p.baseMonthlyBrl)}/mês</span><span class="discount-pill">-${formatPct(p.pct)}</span></div>`
          : '';
        priceMain = `${oldMonthly}<div class="price-main">${formatBrl(p.finalMonthlyBrl)}<span class="price-sub">/mês</span></div>
               <div class="price-monthly">Sem investimento inicial alto</div>`;
      } else {
        const oldSetup = p.setupDiscountApplied
          ? `<div class="price-old-row"><span class="price-old">De ${formatBrl(p.baseSetupBrl)}</span><span class="discount-pill">-${formatPct(p.pct)}</span></div>`
          : '';
        priceMain = `${oldSetup}<div class="price-main">${formatBrl(p.finalSetupBrl)} <span class="price-sub">valor único</span></div>
               <div class="price-monthly">Projeto fechado (sem mensalidade obrigatória)</div>`;
      }

      const savingsLine =
        p.termMonths !== null && p.finalTermTotalBrl !== null && p.baseTermTotalBrl !== null
          ? p.termSavingsBrl && p.termSavingsBrl > 0
            ? `<div class="price-total">Total (${p.termMonths} meses): <span class="price-old-inline">${formatBrl(p.baseTermTotalBrl)}</span> <strong>${formatBrl(p.finalTermTotalBrl)}</strong> (economia de ${formatBrl(p.termSavingsBrl)})</div>`
            : `<div class="price-total">Total estimado (${p.termMonths} meses): <strong>${formatBrl(p.finalTermTotalBrl)}</strong></div>`
          : p.setupSavingsBrl > 0
            ? `<div class="price-total">Economia de <strong>${formatBrl(p.setupSavingsBrl)}</strong> neste pacote</div>`
            : p.monthlySavingsBrl > 0
              ? `<div class="price-total">Economia de <strong>${formatBrl(p.monthlySavingsBrl)}/mês</strong></div>`
              : '';

      const deliverables = m.deliverables
        .slice(0, 6)
        .map((d) => `<li><span class="ck">✓</span><span>${esc(d)}</span></li>`)
        .join('');

      // Na proposta de um plano só, cada item aparece com o seu preço (já com desconto).
      let detailHtml = `<ul class="deliverables">${deliverables}</ul>`;
      if (selected && m.items?.length) {
        const sections = (
          [
            ['unico', 'Pagamento único', p.finalSetupBrl, ''],
            ['mensal', 'Mensalidade', p.finalMonthlyBrl, '/mês'],
          ] as const
        )
          .map(([billing, title, total, suffix]) => {
            const group = m.items!.filter((i) => i.billing === billing);
            if (group.length === 0) return '';
            const prices = distributeBrl(total, group.map((i) => i.priceBrl));
            const rows = group
              .map((i, idx) => `<tr><td>${esc(i.name)}</td><td>${formatBrl(prices[idx])}${suffix}</td></tr>`)
              .join('');
            return `<table class="items"><thead><tr><th>${title}</th><th>Valor</th></tr></thead><tbody>${rows}</tbody><tfoot><tr><td>Total</td><td>${formatBrl(total)}${suffix}</td></tr></tfoot></table>`;
          })
          .join('');
        detailHtml = `<div class="items-wrap">${sections}</div>`;
      }

      return `
        <div class="option-card ${m.recommended && !selected ? 'featured' : ''}">
          <div class="opt-head">
            <span class="opt-badge">${esc(m.badge)}</span>
            ${m.recommended && !selected ? '<span class="rec-tag">Mais recomendado</span>' : ''}
          </div>
          <h3>${esc(m.name)}</h3>
          <div class="price-box">${priceMain}${savingsLine}</div>
          ${detailHtml}
          <div class="terms">
            <div><strong>Condições:</strong> ${esc(m.paymentTerms)}</div>
            ${m.minimumTermMonths ? `<div><strong>Permanência sugerida:</strong> ${m.minimumTermMonths} meses</div>` : ''}
          </div>
        </div>`;
    })
    .join('');

  const discountBannerHtml =
    discountPct > 0
      ? `<div class="discount-banner">
          <span class="discount-banner-pill">-${formatPct(discountPct)} OFF</span>
          <div class="discount-banner-text">
            <strong>Condição especial aplicada (${formatPct(discountPct)} de desconto${
              discountScope === 'SETUP_ONLY' ? ' na implantação / valor único' : ''
            })</strong>
            ${discountReason ? `<span>${esc(discountReason)}</span>` : '<span>Valores finais já atualizados com o desconto abaixo.</span>'}
          </div>
        </div>`
      : '';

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
      margin-bottom: 14px;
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
      margin-bottom: 14px;
      color: #064e3b;
      font-size: 11.5px;
    }
    .roi-box strong { display: block; margin-bottom: 2px; font-size: 12px; }
    .discount-banner {
      display: flex;
      align-items: center;
      gap: 10px;
      background: #ecfdf5;
      border: 1.5px solid #34d399;
      border-radius: 12px;
      padding: 10px 14px;
      margin-bottom: 14px;
    }
    .discount-banner-pill {
      background: #059669;
      color: #ffffff;
      font-size: 11px;
      font-weight: 800;
      padding: 4px 10px;
      border-radius: 999px;
      white-space: nowrap;
    }
    .discount-banner-text {
      display: flex;
      flex-direction: column;
      gap: 1px;
      color: #064e3b;
      font-size: 11px;
    }
    .discount-banner-text strong { font-size: 11.5px; }
    .grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 12px;
      margin-bottom: 16px;
    }
    .grid.single { grid-template-columns: 1fr; }
    .grid.single .option-card { page-break-inside: auto; }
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
    .price-old-row {
      display: flex;
      align-items: center;
      gap: 6px;
      margin-bottom: 2px;
    }
    .price-old {
      font-size: 11px;
      color: #94a3b8;
      text-decoration: line-through;
      font-weight: 600;
    }
    .price-old-inline {
      color: #94a3b8;
      text-decoration: line-through;
      font-weight: 500;
      margin-right: 3px;
    }
    .discount-pill {
      font-size: 9px;
      font-weight: 800;
      color: #065f46;
      background: #d1fae5;
      padding: 1px 6px;
      border-radius: 999px;
    }
    .price-main { font-size: 20px; font-weight: 800; color: #0f172a; letter-spacing: -0.02em; }
    .price-sub { font-size: 11px; font-weight: 600; color: #64748b; }
    .price-monthly { font-size: 11px; font-weight: 700; color: #059669; margin-top: 2px; }
    .price-total { font-size: 10px; color: #047857; margin-top: 4px; padding-top: 4px; border-top: 1px dashed #cbd5e1; }
    .deliverables { list-style: none; display: grid; gap: 5px; margin-bottom: 10px; flex: 1; }
    .deliverables li { display: flex; gap: 6px; align-items: flex-start; font-size: 11px; color: #334155; }
    .items-wrap { flex: 1; margin-bottom: 10px; }
    .items { width: 100%; border-collapse: collapse; margin-bottom: 10px; font-size: 11px; color: #334155; }
    .items tr { page-break-inside: avoid; }
    .items th, .items td { padding: 5px 4px; border-bottom: 1px solid #e2e8f0; text-align: left; }
    .items th:last-child, .items td:last-child { text-align: right; white-space: nowrap; }
    .items th { font-size: 9.5px; text-transform: uppercase; letter-spacing: 0.05em; color: #64748b; }
    .items tfoot td { font-weight: 800; color: #0f172a; border-bottom: none; }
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
    <p>${
      selected
        ? `Plano ${esc(selected.name)}, pensado para ${esc(lead.city || rec.regionLabel)}.`
        : `Formatos flexíveis pensados para ${esc(lead.city || rec.regionLabel)} — escolha entre projeto fechado, mensalidade ou formato híbrido.`
    }</p>
  </div>

  <div class="roi-box">
    <strong>Retorno estimado para o negócio</strong>
    ${esc(rec.roiArgument)}
  </div>

  ${discountBannerHtml}

  <div class="grid ${selected ? 'single' : ''}">${cardsHtml}</div>

  <div class="notes">
    <strong>Observação:</strong> ${selected ? 'O plano acima pode ser ajustado' : 'Os formatos acima podem ser ajustados'} conforme a prioridade atual de ${esc(lead.name)}.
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
  const discountPct = clampDiscountPercent(rec.discountPercent ?? 0);
  const discountScope: PricingDiscountScope = rec.discountScope === 'SETUP_ONLY' ? 'SETUP_ONLY' : 'ALL';
  const discountReason = (rec.discountReason ?? '').trim();

  const lines: string[] = [
    `# Guia Interno de Precificação — ${lead.name}`,
    '',
    `- **Região de referência:** ${rec.regionLabel}`,
    `- **Posicionamento escolhido:** ${POSITIONING_LABELS[positioning]}`,
    `- **Categoria:** ${lead.category ?? '—'}`,
    `- **Ticket médio estimado do cliente final:** ${rec.estimatedClientTicket}`,
  ];

  if (discountPct > 0) {
    lines.push(
      `- **Desconto ativo:** ${formatPct(discountPct)} (${
        discountScope === 'SETUP_ONLY' ? 'somente implantação / valor único' : 'todos os valores'
      })${discountReason ? ` — ${discountReason}` : ''}`,
    );
  }

  lines.push(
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
  );

  for (const m of rec.models) {
    const p = computeDiscountedModelPrices(m, discountPct, discountScope);
    const baseLabel =
      p.baseSetupBrl > 0 && p.baseMonthlyBrl > 0
        ? `${formatBrl(p.baseSetupBrl)} implantação + ${formatBrl(p.baseMonthlyBrl)}/mês`
        : p.baseMonthlyBrl > 0
          ? `${formatBrl(p.baseMonthlyBrl)}/mês (sem entrada alta)`
          : `${formatBrl(p.baseSetupBrl)} (preço cheio / único)`;

    const finalLabel =
      p.baseSetupBrl > 0 && p.baseMonthlyBrl > 0
        ? `${formatBrl(p.finalSetupBrl)} implantação + ${formatBrl(p.finalMonthlyBrl)}/mês`
        : p.baseMonthlyBrl > 0
          ? `${formatBrl(p.finalMonthlyBrl)}/mês`
          : `${formatBrl(p.finalSetupBrl)} (único)`;

    lines.push(`### ${m.name} (${m.badge})${m.recommended ? ' ⭐ RECOMENDADO' : ''}`);
    if (p.hasAnyDiscount) {
      lines.push(`- **Valor base:** ~~${baseLabel}~~`);
      lines.push(`- **Valor com ${formatPct(p.pct)} de desconto:** **${finalLabel}**`);
    } else {
      lines.push(`- **Valor sugerido:** ${baseLabel}`);
    }
    if (p.termMonths !== null && p.finalTermTotalBrl !== null) {
      if (p.termSavingsBrl && p.termSavingsBrl > 0 && p.baseTermTotalBrl !== null) {
        lines.push(
          `- **Total (${p.termMonths} meses):** ~~${formatBrl(p.baseTermTotalBrl)}~~ → **${formatBrl(p.finalTermTotalBrl)}** (economia de ${formatBrl(p.termSavingsBrl)})`,
        );
      } else {
        lines.push(`- **Total (${p.termMonths} meses):** ${formatBrl(p.finalTermTotalBrl)}`);
      }
    }
    lines.push(`- **Faixa regional:** ${m.suggestedRangeText}`);
    lines.push(`- **Condições:** ${m.paymentTerms}`);
    if (m.minimumTermMonths) lines.push(`- **Fidelidade sugerida:** ${m.minimumTermMonths} meses`);
    lines.push(`- **Entregáveis:** ${m.deliverables.join('; ')}`);
    lines.push(`- **Vantagem para você:** ${m.prosForSeller}`);
    lines.push(`- **Quando oferecer:** ${m.bestWhen}`);
    lines.push('');
  }

  if (rec.itemizedBreakdown.length > 0) {
    const totals = computeItemizedTotals(rec.itemizedBreakdown, discountPct, discountScope);
    lines.push('## Composição por Item (Referência Regional)', '');
    lines.push('| Serviço | Cobrança | Mín. Regional | Máx. Regional | Sugerido | Observação |');
    lines.push('| --- | --- | ---: | ---: | ---: | --- |');
    for (const item of rec.itemizedBreakdown) {
      const applies = discountPct > 0 && (discountScope === 'ALL' || item.billing === 'unico');
      const finalVal = applies ? applyDiscountBrl(item.suggestedBrl, discountPct) : item.suggestedBrl;
      const cell =
        applies && finalVal < item.suggestedBrl
          ? `~~${formatBrl(item.suggestedBrl)}~~ **${formatBrl(finalVal)}**`
          : `**${formatBrl(item.suggestedBrl)}**`;
      lines.push(
        `| ${item.item} | ${item.billing} | ${formatBrl(item.regionalMinBrl)} | ${formatBrl(item.regionalMaxBrl)} | ${cell} | ${item.rationale} |`,
      );
    }
    if (totals.hasUnique) {
      const cell =
        totals.uniqueSavingsBrl > 0
          ? `~~${formatBrl(totals.baseUniqueTotalBrl)}~~ **${formatBrl(totals.finalUniqueTotalBrl)}**`
          : `**${formatBrl(totals.baseUniqueTotalBrl)}**`;
      lines.push(`| **Total (itens únicos)** | unico | — | — | ${cell} | Soma dos itens de pagamento único |`);
    }
    if (totals.hasMonthly) {
      const cell =
        totals.monthlySavingsBrl > 0
          ? `~~${formatBrl(totals.baseMonthlyTotalBrl)}~~ **${formatBrl(totals.finalMonthlyTotalBrl)}/mês**`
          : `**${formatBrl(totals.baseMonthlyTotalBrl)}/mês**`;
      lines.push(`| **Total (itens mensais)** | mensal | — | — | ${cell} | Soma dos itens recorrentes |`);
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
