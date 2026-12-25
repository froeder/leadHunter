import {
  WEBSITE_KIND_LABELS,
  type DossierPlan,
  type DossierSiteBlueprint,
  type Lead,
} from '@leadhunter/shared';

function esc(value: string | null | undefined): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

interface PaletteTokens {
  primary: string;
  primaryDark: string;
  softBg: string;
  accent: string;
  heroBg: string;
  heroText: string;
  chipBg: string;
  chipText: string;
}

const PALETTES: Record<DossierSiteBlueprint['palette'], PaletteTokens> = {
  rose: {
    primary: '#be185d',
    primaryDark: '#9d174d',
    softBg: '#fff5f7',
    accent: '#d97706',
    heroBg: 'linear-gradient(135deg, #2b1220 0%, #5b1d3d 60%, #831843 100%)',
    heroText: '#fff5f7',
    chipBg: 'rgba(255,255,255,0.14)',
    chipText: '#fce7f3',
  },
  teal: {
    primary: '#0f766e',
    primaryDark: '#115e59',
    softBg: '#f0fdfa',
    accent: '#0284c7',
    heroBg: 'linear-gradient(135deg, #0b2b2c 0%, #115e59 60%, #0f766e 100%)',
    heroText: '#f0fdfa',
    chipBg: 'rgba(255,255,255,0.14)',
    chipText: '#ccfbf1',
  },
  amber: {
    primary: '#d97706',
    primaryDark: '#b45309',
    softBg: '#fffbeb',
    accent: '#0f172a',
    heroBg: 'linear-gradient(135deg, #0f172a 0%, #1e293b 65%, #334155 100%)',
    heroText: '#f8fafc',
    chipBg: 'rgba(251,191,36,0.18)',
    chipText: '#fde68a',
  },
  terracotta: {
    primary: '#c2410c',
    primaryDark: '#9a3412',
    softBg: '#fff7ed',
    accent: '#b45309',
    heroBg: 'linear-gradient(135deg, #2c130a 0%, #7c2d12 60%, #9a3412 100%)',
    heroText: '#fff7ed',
    chipBg: 'rgba(255,255,255,0.15)',
    chipText: '#ffedd5',
  },
  navy: {
    primary: '#1d4ed8',
    primaryDark: '#1e3a8a',
    softBg: '#eff6ff',
    accent: '#ca8a04',
    heroBg: 'linear-gradient(135deg, #0b1630 0%, #172554 60%, #1e3a8a 100%)',
    heroText: '#f8fafc',
    chipBg: 'rgba(255,255,255,0.14)',
    chipText: '#dbeafe',
  },
  indigo: {
    primary: '#4f46e5',
    primaryDark: '#3730a3',
    softBg: '#eef2ff',
    accent: '#10b981',
    heroBg: 'linear-gradient(135deg, #0f172a 0%, #312e81 60%, #4338ca 100%)',
    heroText: '#f8fafc',
    chipBg: 'rgba(255,255,255,0.14)',
    chipText: '#e0e7ff',
  },
};

export function renderSitePreviewHtml(lead: Lead, plan: DossierPlan): string {
  const bp: DossierSiteBlueprint = plan.siteBlueprint ?? {
    palette: 'indigo',
    tagline: lead.category || 'Atendimento especializado',
    heroTitle: lead.name,
    heroSubtitle: `Qualidade, confiança e atendimento próximo em ${lead.city || 'sua região'}.`,
    ctaLabel: 'Agendar pelo WhatsApp',
    services: [
      { title: 'Atendimento Personalizado', description: 'Avaliação individual para entender exatamente o que você precisa.' },
      { title: 'Agendamento Rápido', description: 'Marque seu horário em poucos cliques direto pelo WhatsApp.' },
      { title: 'Qualidade Comprovada', description: 'Reconhecimento e avaliações positivas de clientes da região.' },
    ],
    highlights: [
      'Atendimento ágil pelo WhatsApp',
      'Localização prática e fácil acesso',
      'Compromisso com excelência e cuidado',
    ],
    aboutText: `${lead.name} oferece atendimento dedicado em ${lead.city || 'sua cidade'}, unindo experiência prática e atenção a cada cliente.`,
  };

  const p = PALETTES[bp.palette] ?? PALETTES.indigo;
  const waHref = lead.whatsappUrl || '#contato';
  const goodReviews = (lead.audit?.reviewsSample ?? [])
    .filter((r) => (r.rating ?? 5) >= 4 && r.text.trim().length >= 18)
    .slice(0, 3);

  const ratingBadge =
    lead.rating !== null
      ? `<span class="badge">★ ${lead.rating.toFixed(1)} no Google${lead.reviewsCount > 0 ? ` · ${lead.reviewsCount} avaliações` : ''}</span>`
      : '';

  const servicesHtml = bp.services
    .slice(0, 6)
    .map(
      (s, i) => `
      <div class="card">
        <div class="card-num">0${i + 1}</div>
        <h3>${esc(s.title)}</h3>
        <p>${esc(s.description)}</p>
      </div>`,
    )
    .join('');

  const highlightsHtml = bp.highlights
    .slice(0, 4)
    .map((h) => `<li><span class="check">✓</span><span>${esc(h)}</span></li>`)
    .join('');

  const testimonialsHtml =
    goodReviews.length > 0
      ? `
      <section class="section alt">
        <div class="container">
          <div class="section-head">
            <span class="eyebrow">Avaliações reais no Google</span>
            <h2>O que clientes dizem sobre ${esc(lead.name)}</h2>
          </div>
          <div class="grid-3">
            ${goodReviews
              .map(
                (r) => `
              <div class="review-card">
                <div class="stars">${'★'.repeat(Math.max(1, Math.min(5, r.rating ?? 5)))}</div>
                <p>"${esc(r.text.slice(0, 210))}${r.text.length > 210 ? '...' : ''}"</p>
                <div class="author">— ${esc(r.author)}</div>
              </div>`,
              )
              .join('')}
          </div>
        </div>
      </section>`
      : '';

  return `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${esc(lead.name)} — Prévia Conceitual de Site</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif;
      color: #0f172a;
      background: #ffffff;
      line-height: 1.55;
    }
    .preview-ribbon {
      background: #0f172a;
      color: #e2e8f0;
      text-align: center;
      font-size: 12px;
      padding: 8px 16px;
      letter-spacing: 0.02em;
    }
    .container { max-width: 1080px; margin: 0 auto; padding: 0 24px; }
    header.nav {
      background: #ffffff;
      border-bottom: 1px solid #e2e8f0;
      padding: 16px 0;
    }
    .nav-inner {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
    }
    .brand {
      font-weight: 800;
      font-size: 18px;
      color: #0f172a;
      letter-spacing: -0.02em;
    }
    .brand small {
      display: block;
      font-size: 11px;
      font-weight: 500;
      color: #64748b;
    }
    .nav-cta {
      background: ${p.primary};
      color: #ffffff;
      text-decoration: none;
      padding: 10px 18px;
      border-radius: 999px;
      font-size: 13px;
      font-weight: 700;
      white-space: nowrap;
    }
    .hero {
      background: ${p.heroBg};
      color: ${p.heroText};
      padding: 64px 0 72px;
    }
    .hero-grid {
      display: grid;
      grid-template-columns: 1.25fr 0.75fr;
      gap: 36px;
      align-items: center;
    }
    .badges { display: flex; flex-wrap: wrap; gap: 10px; margin-bottom: 18px; }
    .badge {
      display: inline-block;
      background: ${p.chipBg};
      color: ${p.chipText};
      border: 1px solid rgba(255,255,255,0.2);
      padding: 6px 14px;
      border-radius: 999px;
      font-size: 12px;
      font-weight: 600;
    }
    .hero h1 {
      font-size: clamp(28px, 4vw, 44px);
      line-height: 1.12;
      letter-spacing: -0.03em;
      margin-bottom: 16px;
      font-weight: 800;
    }
    .hero p.lead {
      font-size: 17px;
      opacity: 0.92;
      margin-bottom: 28px;
      max-width: 580px;
    }
    .hero-actions { display: flex; flex-wrap: wrap; gap: 12px; align-items: center; }
    .btn-wa {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      background: #16a34a;
      color: #ffffff;
      text-decoration: none;
      padding: 14px 24px;
      border-radius: 12px;
      font-weight: 700;
      font-size: 15px;
      box-shadow: 0 10px 25px rgba(22, 163, 74, 0.35);
    }
    .btn-ghost {
      display: inline-flex;
      align-items: center;
      color: #ffffff;
      text-decoration: none;
      padding: 13px 20px;
      border-radius: 12px;
      border: 1px solid rgba(255,255,255,0.3);
      font-weight: 600;
      font-size: 14px;
    }
    .hero-card {
      background: rgba(255,255,255,0.08);
      border: 1px solid rgba(255,255,255,0.18);
      border-radius: 20px;
      padding: 24px;
      backdrop-filter: blur(8px);
    }
    .hero-card h3 { font-size: 15px; margin-bottom: 14px; font-weight: 700; }
    .hero-card ul { list-style: none; display: grid; gap: 10px; }
    .hero-card li { display: flex; gap: 10px; font-size: 14px; align-items: flex-start; }
    .hero-card .check {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 20px;
      height: 20px;
      border-radius: 50%;
      background: #22c55e;
      color: #052e16;
      font-weight: 800;
      font-size: 12px;
      flex-shrink: 0;
      margin-top: 2px;
    }
    .section { padding: 56px 0; }
    .section.alt { background: ${p.softBg}; }
    .section-head { margin-bottom: 32px; max-width: 640px; }
    .eyebrow {
      display: inline-block;
      color: ${p.primary};
      font-size: 12px;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      margin-bottom: 6px;
    }
    .section h2 { font-size: 28px; letter-spacing: -0.02em; color: #0f172a; }
    .grid-3 {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 20px;
    }
    .card {
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 16px;
      padding: 22px;
      box-shadow: 0 2px 10px rgba(15, 23, 42, 0.04);
    }
    .card-num {
      font-size: 12px;
      font-weight: 800;
      color: ${p.primary};
      margin-bottom: 8px;
    }
    .card h3 { font-size: 16px; margin-bottom: 8px; color: #0f172a; }
    .card p { font-size: 14px; color: #475569; }
    .review-card {
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 16px;
      padding: 22px;
    }
    .stars { color: #f59e0b; font-size: 15px; margin-bottom: 10px; letter-spacing: 2px; }
    .review-card p { font-size: 14px; color: #334155; font-style: italic; margin-bottom: 12px; }
    .review-card .author { font-size: 13px; font-weight: 700; color: #0f172a; }
    .contact-box {
      background: #0f172a;
      color: #f8fafc;
      border-radius: 22px;
      padding: 36px;
      display: grid;
      grid-template-columns: 1.2fr 0.8fr;
      gap: 24px;
      align-items: center;
    }
    .contact-box h2 { color: #ffffff; font-size: 24px; margin-bottom: 10px; }
    .contact-box p { color: #cbd5e1; font-size: 14px; margin-bottom: 8px; }
    .info-line { font-size: 13px; color: #e2e8f0; margin-top: 6px; }
    footer {
      text-align: center;
      padding: 24px;
      font-size: 12px;
      color: #64748b;
      border-top: 1px solid #e2e8f0;
    }
    @media (max-width: 760px) {
      .hero { padding: 40px 0 48px; }
      .hero-grid, .grid-3, .contact-box { grid-template-columns: 1fr; }
      .nav-cta { padding: 8px 14px; font-size: 12px; }
      .section { padding: 40px 0; }
    }
  </style>
</head>
<body>
  <div class="preview-ribbon">Prévia ilustrativa de layout criada sob medida para ${esc(lead.name)}</div>

  <header class="nav">
    <div class="container nav-inner">
      <div class="brand">
        ${esc(lead.name)}
        <small>${esc(bp.tagline)}${lead.city ? ` · ${esc(lead.city)}` : ''}</small>
      </div>
      <a class="nav-cta" href="${esc(waHref)}">${esc(bp.ctaLabel)}</a>
    </div>
  </header>

  <section class="hero">
    <div class="container hero-grid">
      <div>
        <div class="badges">
          ${ratingBadge}
          ${lead.city ? `<span class="badge">📍 ${esc(lead.city)}</span>` : ''}
        </div>
        <h1>${esc(bp.heroTitle)}</h1>
        <p class="lead">${esc(bp.heroSubtitle)}</p>
        <div class="hero-actions">
          <a class="btn-wa" href="${esc(waHref)}">💬 ${esc(bp.ctaLabel)}</a>
          <a class="btn-ghost" href="#servicos">Conhecer serviços</a>
        </div>
      </div>
      <div class="hero-card">
        <h3>Diferenciais no atendimento</h3>
        <ul>${highlightsHtml}</ul>
      </div>
    </div>
  </section>

  <section class="section" id="servicos">
    <div class="container">
      <div class="section-head">
        <span class="eyebrow">Serviços & Soluções</span>
        <h2>Como podemos ajudar você</h2>
      </div>
      <div class="grid-3">${servicesHtml}</div>
    </div>
  </section>

  ${testimonialsHtml}

  <section class="section" id="contato">
    <div class="container">
      <div class="contact-box">
        <div>
          <h2>Fale direto com ${esc(lead.name)}</h2>
          <p>${esc(bp.aboutText)}</p>
          ${lead.address ? `<div class="info-line"><strong>Endereço:</strong> ${esc(lead.address)}</div>` : ''}
          ${lead.phone ? `<div class="info-line"><strong>Telefone / WhatsApp:</strong> ${esc(lead.phone)}</div>` : ''}
        </div>
        <div style="text-align: right;">
          <a class="btn-wa" href="${esc(waHref)}">💬 ${esc(bp.ctaLabel)}</a>
        </div>
      </div>
    </div>
  </section>

  <footer>
    ${esc(lead.name)} ${lead.city ? `· ${esc(lead.city)}` : ''} — Prévia conceitual para apresentação.
  </footer>
</body>
</html>`;
}

export function renderAutomationFlowHtml(lead: Lead, plan: DossierPlan): string {
  const flow = plan.automationFlow;
  if (!flow) return '';

  const turnsHtml = flow.conversation
    .map(
      (t) => `
      <div class="bubble-row ${t.sender === 'client' ? 'client' : 'bot'}">
        <div class="bubble">
          <div class="who">${t.sender === 'client' ? 'Cliente' : esc(lead.name) + ' (Automático)'}${t.delayLabel ? ` · ${esc(t.delayLabel)}` : ''}</div>
          <div>${esc(t.text).replace(/\n/g, '<br/>')}</div>
        </div>
      </div>`,
    )
    .join('');

  const stepsHtml = flow.steps
    .map(
      (s, i) => `
      <div class="step-card">
        <div class="step-num">${i + 1}</div>
        <div>
          <h3>${esc(s.step)}</h3>
          <p>${esc(s.detail)}</p>
        </div>
      </div>`,
    )
    .join('');

  return `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Fluxo de Automação WhatsApp — ${esc(lead.name)}</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif;
      background: #f8fafc;
      color: #0f172a;
      padding: 36px 20px;
    }
    .wrap { max-width: 980px; margin: 0 auto; }
    .header { margin-bottom: 28px; }
    .eyebrow { color: #16a34a; font-size: 12px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.08em; }
    h1 { font-size: 28px; margin: 6px 0 8px; letter-spacing: -0.02em; }
    .sub { color: #475569; font-size: 15px; }
    .grid { display: grid; grid-template-columns: 380px 1fr; gap: 28px; align-items: start; }
    .phone {
      background: #0f172a;
      border-radius: 30px;
      padding: 12px;
      box-shadow: 0 20px 45px rgba(15, 23, 42, 0.16);
    }
    .wa-header {
      background: #075e54;
      color: #ffffff;
      border-radius: 20px 20px 0 0;
      padding: 14px 16px;
      font-weight: 700;
      font-size: 14px;
    }
    .wa-header small { display: block; font-size: 11px; font-weight: 400; color: #a7f3d0; }
    .wa-body {
      background: #efeae2;
      border-radius: 0 0 20px 20px;
      padding: 16px 12px;
      display: flex;
      flex-direction: column;
      gap: 10px;
      min-height: 360px;
    }
    .bubble-row { display: flex; }
    .bubble-row.client { justify-content: flex-start; }
    .bubble-row.bot { justify-content: flex-end; }
    .bubble {
      max-width: 86%;
      padding: 9px 12px;
      border-radius: 12px;
      font-size: 12.5px;
      line-height: 1.45;
      box-shadow: 0 1px 2px rgba(0,0,0,0.08);
    }
    .client .bubble { background: #ffffff; color: #0f172a; border-top-left-radius: 2px; }
    .bot .bubble { background: #d9fdd3; color: #052e16; border-top-right-radius: 2px; }
    .who { font-size: 10px; font-weight: 700; opacity: 0.65; margin-bottom: 3px; }
    .steps { display: grid; gap: 14px; }
    .step-card {
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 16px;
      padding: 18px;
      display: flex;
      gap: 14px;
      align-items: flex-start;
    }
    .step-num {
      width: 30px;
      height: 30px;
      border-radius: 10px;
      background: #dcfce7;
      color: #166534;
      font-weight: 800;
      font-size: 14px;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }
    .step-card h3 { font-size: 15px; margin-bottom: 4px; }
    .step-card p { font-size: 13.5px; color: #475569; line-height: 1.5; }
    @media (max-width: 760px) { .grid { grid-template-columns: 1fr; } }
  </style>
</head>
<body>
  <div class="wrap">
    <div class="header">
      <div class="eyebrow">Simulação de Atendimento & Agendamento</div>
      <h1>${esc(flow.title)}</h1>
      <p class="sub">${esc(flow.subtitle)}</p>
    </div>
    <div class="grid">
      <div class="phone">
        <div class="wa-header">
          ${esc(lead.name)}
          <small>online · resposta instantânea</small>
        </div>
        <div class="wa-body">${turnsHtml}</div>
      </div>
      <div class="steps">${stepsHtml}</div>
    </div>
  </div>
</body>
</html>`;
}

export interface DiagnosticReportRenderOptions {
  desktopScreenshotBase64?: string | null;
  mobileScreenshotBase64?: string | null;
}

export function renderDiagnosticReportHtml(
  lead: Lead,
  plan: DossierPlan,
  options: DiagnosticReportRenderOptions = {},
): string {
  const today = new Date().toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });

  const strengthsHtml = plan.currentStrengths
    .map((s) => `<li><span class="dot ok"></span><span>${esc(s)}</span></li>`)
    .join('');

  const gapsHtml = plan.missedOpportunities
    .map(
      (g) => `
      <div class="gap-item">
        <div class="gap-title">${esc(g.title)}</div>
        <div class="gap-impact">${esc(g.businessImpact)}</div>
      </div>`,
    )
    .join('');

  const planHtml = plan.actionPlan
    .map(
      (step, idx) => `
      <div class="plan-card">
        <div class="plan-num">0${idx + 1}</div>
        <div class="plan-body">
          <h3>${esc(step.title)}</h3>
          <p>${esc(step.description)}</p>
          <div class="impact-pill">Resultado esperado: ${esc(step.expectedImpact)}</div>
        </div>
      </div>`,
    )
    .join('');

  const siteMockupSection =
    options.desktopScreenshotBase64 || options.mobileScreenshotBase64
      ? `
      <section class="block break-before">
        <div class="block-eyebrow">Prévia visual sob medida</div>
        <h2>Como ficaria a página própria de ${esc(lead.name)}</h2>
        <p class="muted">
          Exemplo inicial pensado para transformar buscas no Google em contatos e agendamentos direto no WhatsApp — já adaptado para celular e computador.
        </p>
        <div class="mockup-grid">
          ${
            options.desktopScreenshotBase64
              ? `
            <div class="browser-frame">
              <div class="browser-bar"><span></span><span></span><span></span><small>Versão Computador</small></div>
              <img src="data:image/png;base64,${options.desktopScreenshotBase64}" alt="Prévia Desktop" />
            </div>`
              : ''
          }
          ${
            options.mobileScreenshotBase64
              ? `
            <div class="mobile-frame">
              <div class="mobile-bar"><small>Celular</small></div>
              <img src="data:image/png;base64,${options.mobileScreenshotBase64}" alt="Prévia Mobile" />
            </div>`
              : ''
          }
        </div>
      </section>`
      : '';

  const automationSection = plan.automationFlow
    ? `
      <section class="block avoid-break">
        <div class="block-eyebrow">Automação de Atendimento & Agendamento</div>
        <h2>${esc(plan.automationFlow.title)}</h2>
        <p class="muted">${esc(plan.automationFlow.subtitle)}</p>
        <div class="auto-grid">
          <div class="mini-wa">
            <div class="mini-wa-head">${esc(lead.name)} · WhatsApp Automático</div>
            <div class="mini-wa-body">
              ${plan.automationFlow.conversation
                .slice(0, 6)
                .map(
                  (t) => `
                <div class="wa-msg ${t.sender}">
                  <div class="wa-who">${t.sender === 'client' ? 'Cliente' : 'Resposta automática'}${t.delayLabel ? ` (${esc(t.delayLabel)})` : ''}</div>
                  <div>${esc(t.text).replace(/\n/g, '<br/>')}</div>
                </div>`,
                )
                .join('')}
            </div>
          </div>
          <div class="auto-steps">
            ${plan.automationFlow.steps
              .slice(0, 5)
              .map(
                (st, i) => `
              <div class="auto-step">
                <strong>${i + 1}. ${esc(st.step)}</strong>
                <div>${esc(st.detail)}</div>
              </div>`,
              )
              .join('')}
          </div>
        </div>
      </section>`
    : '';

  const googleSection =
    plan.reviewReplies.length > 0 || plan.googleTips.length > 0
      ? `
      <section class="block avoid-break">
        <div class="block-eyebrow">Google Meu Negócio</div>
        <h2>Ajustes rápidos no Google${plan.reviewReplies.length > 0 ? ' + Respostas prontas para avaliações' : ''}</h2>
        ${
          plan.googleTips.length > 0
            ? `<ul class="tips-list">${plan.googleTips.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>`
            : ''
        }
        ${
          plan.reviewReplies.length > 0
            ? `
          <div class="replies-grid">
            ${plan.reviewReplies
              .slice(0, 3)
              .map(
                (r) => `
              <div class="reply-card">
                <div class="reply-orig"><strong>Avaliação de ${esc(r.author)}:</strong> "${esc(r.originalSnippet)}"</div>
                <div class="reply-sug"><strong>Sugestão pronta para responder:</strong> ${esc(r.suggestedReply)}</div>
              </div>`,
              )
              .join('')}
          </div>`
            : ''
        }
      </section>`
      : '';

  return `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <title>Diagnóstico Digital — ${esc(lead.name)}</title>
  <style>
    @page { size: A4; margin: 12mm 14mm; }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif;
      color: #0f172a;
      background: #ffffff;
      font-size: 12px;
      line-height: 1.5;
    }
    .cover-bar {
      background: linear-gradient(135deg, #0f172a 0%, #1e293b 65%, #312e81 100%);
      color: #ffffff;
      border-radius: 16px;
      padding: 22px 24px;
      margin-bottom: 18px;
    }
    .cover-top {
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-size: 10px;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      color: #c7d2fe;
      margin-bottom: 10px;
    }
    .cover-bar h1 {
      font-size: 22px;
      line-height: 1.2;
      font-weight: 800;
      letter-spacing: -0.02em;
      margin-bottom: 6px;
    }
    .cover-sub { font-size: 13px; color: #e2e8f0; margin-bottom: 14px; }
    .meta-pills { display: flex; flex-wrap: wrap; gap: 8px; }
    .pill {
      background: rgba(255,255,255,0.12);
      border: 1px solid rgba(255,255,255,0.2);
      padding: 4px 10px;
      border-radius: 999px;
      font-size: 10.5px;
      color: #f8fafc;
      font-weight: 600;
    }
    .summary-box {
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-left: 4px solid #4f46e5;
      border-radius: 10px;
      padding: 14px 16px;
      margin-bottom: 18px;
      font-size: 12.5px;
      color: #1e293b;
    }
    .two-col {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 14px;
      margin-bottom: 18px;
    }
    .panel {
      border: 1px solid #e2e8f0;
      border-radius: 12px;
      padding: 14px;
      background: #ffffff;
    }
    .panel.good { border-top: 3px solid #10b981; }
    .panel.warn { border-top: 3px solid #f43f5e; }
    .panel h3 {
      font-size: 12px;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      margin-bottom: 10px;
      color: #334155;
    }
    .clean-list { list-style: none; display: grid; gap: 8px; }
    .clean-list li { display: flex; gap: 8px; align-items: flex-start; font-size: 11.5px; color: #334155; }
    .dot { width: 7px; height: 7px; border-radius: 50%; margin-top: 5px; flex-shrink: 0; }
    .dot.ok { background: #10b981; }
    .gap-item { margin-bottom: 9px; }
    .gap-item:last-child { margin-bottom: 0; }
    .gap-title { font-weight: 700; color: #9f1239; font-size: 11.5px; }
    .gap-impact { color: #475569; font-size: 11px; margin-top: 1px; }
    .block { margin-bottom: 18px; }
    .break-before { page-break-before: always; break-before: page; }
    .avoid-break { page-break-inside: avoid; break-inside: avoid; }
    .block-eyebrow {
      font-size: 10px;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      color: #4f46e5;
      margin-bottom: 3px;
    }
    h2 { font-size: 16px; color: #0f172a; margin-bottom: 8px; letter-spacing: -0.01em; }
    .muted { color: #475569; font-size: 11.5px; margin-bottom: 12px; }
    .plan-grid { display: grid; gap: 10px; }
    .plan-card {
      display: flex;
      gap: 12px;
      border: 1px solid #e2e8f0;
      border-radius: 12px;
      padding: 12px 14px;
      background: #ffffff;
      page-break-inside: avoid;
    }
    .plan-num {
      width: 28px;
      height: 28px;
      border-radius: 8px;
      background: #eef2ff;
      color: #4338ca;
      font-weight: 800;
      font-size: 12px;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }
    .plan-body h3 { font-size: 13px; color: #0f172a; margin-bottom: 3px; }
    .plan-body p { font-size: 11.5px; color: #475569; margin-bottom: 6px; }
    .impact-pill {
      display: inline-block;
      background: #ecfdf5;
      color: #065f46;
      border: 1px solid #a7f3d0;
      border-radius: 6px;
      padding: 2px 8px;
      font-size: 10.5px;
      font-weight: 600;
    }
    .mockup-grid {
      display: grid;
      grid-template-columns: 1.65fr 0.72fr;
      gap: 14px;
      align-items: start;
    }
    .browser-frame, .mobile-frame {
      border: 1px solid #cbd5e1;
      border-radius: 12px;
      overflow: hidden;
      background: #f8fafc;
      box-shadow: 0 4px 14px rgba(15, 23, 42, 0.08);
    }
    .browser-bar, .mobile-bar {
      background: #1e293b;
      color: #cbd5e1;
      padding: 6px 10px;
      display: flex;
      align-items: center;
      gap: 5px;
      font-size: 10px;
    }
    .browser-bar span { width: 7px; height: 7px; border-radius: 50%; background: #64748b; display: inline-block; }
    .browser-bar small, .mobile-bar small { margin-left: auto; font-size: 10px; }
    .browser-frame img, .mobile-frame img { display: block; width: 100%; height: auto; }
    .auto-grid { display: grid; grid-template-columns: 1.05fr 0.95fr; gap: 14px; align-items: start; }
    .mini-wa { border: 1px solid #cbd5e1; border-radius: 12px; overflow: hidden; }
    .mini-wa-head { background: #075e54; color: #ffffff; padding: 8px 12px; font-weight: 700; font-size: 11px; }
    .mini-wa-body { background: #efeae2; padding: 10px; display: flex; flex-direction: column; gap: 7px; }
    .wa-msg { max-width: 88%; padding: 7px 9px; border-radius: 9px; font-size: 10.5px; line-height: 1.38; }
    .wa-msg.client { align-self: flex-start; background: #ffffff; color: #0f172a; }
    .wa-msg.bot { align-self: flex-end; background: #d9fdd3; color: #052e16; }
    .wa-who { font-size: 9px; font-weight: 700; opacity: 0.65; margin-bottom: 2px; }
    .auto-steps { display: grid; gap: 8px; }
    .auto-step {
      border: 1px solid #e2e8f0;
      border-radius: 10px;
      padding: 9px 11px;
      background: #f8fafc;
      font-size: 11px;
      color: #334155;
    }
    .auto-step strong { display: block; color: #0f172a; margin-bottom: 2px; font-size: 11.5px; }
    .tips-list { margin: 0 0 12px 18px; display: grid; gap: 4px; font-size: 11.5px; color: #334155; }
    .replies-grid { display: grid; gap: 8px; }
    .reply-card {
      border: 1px solid #e2e8f0;
      border-radius: 10px;
      padding: 10px 12px;
      background: #f8fafc;
      font-size: 11px;
    }
    .reply-orig { color: #64748b; margin-bottom: 5px; }
    .reply-sug { color: #0f172a; background: #ffffff; border-left: 3px solid #10b981; padding: 6px 8px; border-radius: 4px; }
    .doc-footer {
      margin-top: 20px;
      padding-top: 10px;
      border-top: 1px solid #e2e8f0;
      font-size: 10px;
      color: #64748b;
      display: flex;
      justify-content: space-between;
    }
  </style>
</head>
<body>
  <div class="cover-bar">
    <div class="cover-top">
      <span>Resumo Digital & Plano de Ação</span>
      <span>${esc(today)}</span>
    </div>
    <h1>${esc(lead.name)}</h1>
    <div class="cover-sub">${esc(plan.headline)}</div>
    <div class="meta-pills">
      ${lead.category ? `<span class="pill">${esc(lead.category)}</span>` : ''}
      ${lead.city ? `<span class="pill">📍 ${esc(lead.city)}</span>` : ''}
      ${lead.rating !== null ? `<span class="pill">★ ${lead.rating.toFixed(1)} (${lead.reviewsCount} avaliações)</span>` : ''}
      <span class="pill">Presença web atual: ${esc(WEBSITE_KIND_LABELS[lead.websiteKind])}</span>
    </div>
  </div>

  <div class="summary-box">${esc(plan.executiveSummary)}</div>

  <div class="two-col">
    <div class="panel good">
      <h3>Pontos fortes já conquistados</h3>
      <ul class="clean-list">${strengthsHtml}</ul>
    </div>
    <div class="panel warn">
      <h3>Onde hoje existem oportunidades perdidas</h3>
      ${gapsHtml}
    </div>
  </div>

  <section class="block">
    <div class="block-eyebrow">Passo a passo recomendado</div>
    <h2>Plano prático de melhoria</h2>
    <div class="plan-grid">${planHtml}</div>
  </section>

  ${siteMockupSection}
  ${automationSection}
  ${googleSection}

  <div class="doc-footer">
    <span>Resumo preparado sob medida para ${esc(lead.name)}</span>
    <span>Baseado em informações públicas do Google Maps e análise técnica</span>
  </div>
</body>
</html>`;
}

export function renderKitMarkdown(
  lead: Lead,
  anchorWhatsappMessage: string,
  plan: DossierPlan,
): string {
  const lines: string[] = [
    `# Dossiê Comercial — ${lead.name}`,
    '',
    `- **Categoria:** ${lead.category ?? '—'}`,
    `- **Cidade:** ${lead.city ?? '—'}`,
    `- **Telefone:** ${lead.phone ?? '—'}`,
    `- **Avaliação Google:** ${lead.rating !== null ? `${lead.rating.toFixed(1)}★ (${lead.reviewsCount} avaliações)` : '—'}`,
    `- **Site atual:** ${lead.websiteUrl ?? 'Nenhum'} (${WEBSITE_KIND_LABELS[lead.websiteKind]})`,
    '',
    '## Mensagem âncora (WhatsApp)',
    '',
    `> ${anchorWhatsappMessage.replace(/\n/g, '\n> ')}`,
    '',
    '## Mensagem de entrega (enviar junto com o PDF)',
    '',
    plan.deliveryMessage,
    '',
    '## Follow-up leve (48h depois)',
    '',
    plan.followupMessage,
    '',
    '## Resumo Executivo',
    '',
    plan.executiveSummary,
    '',
    '## Plano de Ação',
    '',
    ...plan.actionPlan.map(
      (s, i) => `${i + 1}. **${s.title}** — ${s.description} _(Impacto: ${s.expectedImpact})_`,
    ),
  ];

  if (plan.reviewReplies.length > 0) {
    lines.push('', '## Sugestões de respostas para avaliações reais', '');
    for (const r of plan.reviewReplies) {
      lines.push(`- **${r.author}:** "${r.originalSnippet}"`);
      lines.push(`  - *Resposta sugerida:* ${r.suggestedReply}`);
    }
  }

  return lines.join('\n');
}
