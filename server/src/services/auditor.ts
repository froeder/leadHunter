import * as cheerio from 'cheerio';
import type { ReviewSample, WebsiteKind } from '@leadhunter/shared';
import type { SaveAuditData } from '../db/repository.js';

export interface UrlClassification {
  kind: WebsiteKind;
  platform: string | null;
  normalizedUrl: string | null;
}

const SOCIAL_DOMAINS: Array<{ match: RegExp; name: string }> = [
  { match: /(^|\.)instagram\.com$/i, name: 'Instagram' },
  { match: /(^|\.)instagr\.am$/i, name: 'Instagram' },
  { match: /(^|\.)facebook\.com$/i, name: 'Facebook' },
  { match: /(^|\.)fb\.com$/i, name: 'Facebook' },
  { match: /(^|\.)linktr\.ee$/i, name: 'Linktree' },
  { match: /(^|\.)linktree\.com$/i, name: 'Linktree' },
  { match: /(^|\.)wa\.me$/i, name: 'WhatsApp' },
  { match: /(^|\.)whatsapp\.com$/i, name: 'WhatsApp' },
  { match: /(^|\.)beacons\.ai$/i, name: 'Beacons' },
  { match: /(^|\.)bio\.link$/i, name: 'Bio.link' },
  { match: /(^|\.)bit\.ly$/i, name: 'Bit.ly' },
  { match: /(^|\.)tiktok\.com$/i, name: 'TikTok' },
  { match: /(^|\.)youtube\.com$/i, name: 'YouTube' },
  { match: /(^|\.)youtu\.be$/i, name: 'YouTube' },
  { match: /(^|\.)threads\.net$/i, name: 'Threads' },
  { match: /(^|\.)t\.me$/i, name: 'Telegram' },
  { match: /(^|\.)linkedin\.com$/i, name: 'LinkedIn' },
];

const AGGREGATOR_DOMAINS: Array<{ match: RegExp; name: string }> = [
  { match: /(^|\.)ifood\.com\.br$/i, name: 'iFood' },
  { match: /(^|\.)anota\.ai$/i, name: 'Anota AI' },
  { match: /(^|\.)goomer\.app$/i, name: 'Goomer' },
  { match: /(^|\.)cardapioweb\.com$/i, name: 'Cardápio Web' },
  { match: /(^|\.)menudino\.com$/i, name: 'MenuDino' },
  { match: /(^|\.)ola\.click$/i, name: 'OlaClick' },
  { match: /(^|\.)canva\.site$/i, name: 'Canva Site' },
  { match: /(^|\.)sites\.google\.com$/i, name: 'Google Sites' },
  { match: /(^|\.)business\.site$/i, name: 'Google Business Site' },
  { match: /(^|\.)wixsite\.com$/i, name: 'Wix Gratuito' },
  { match: /(^|\.)blogspot\.com$/i, name: 'Blogspot' },
  { match: /(^|\.)wordpress\.com$/i, name: 'WordPress.com' },
  { match: /(^|\.)doctoralia\.com\.br$/i, name: 'Doctoralia' },
  { match: /(^|\.)trinks\.com$/i, name: 'Trinks' },
  { match: /(^|\.)booksy\.com$/i, name: 'Booksy' },
];

const BOOKING_SIGNATURES: Array<{ match: RegExp; name: string }> = [
  { match: /calendly\.com/i, name: 'Calendly' },
  { match: /doctoralia\.com/i, name: 'Doctoralia' },
  { match: /trinks\.com/i, name: 'Trinks' },
  { match: /booksy\.com/i, name: 'Booksy' },
  { match: /avec\.beauty|avecbrasil/i, name: 'Avec' },
  { match: /agendapro\.com/i, name: 'AgendaPro' },
  { match: /appbarber\.com/i, name: 'AppBarber' },
  { match: /fresha\.com/i, name: 'Fresha' },
  { match: /feegow\.com/i, name: 'Feegow' },
  { match: /clinicorp\.com/i, name: 'Clinicorp' },
  { match: /boaconsulta\.com/i, name: 'BoaConsulta' },
  { match: /cal\.com\//i, name: 'Cal.com' },
  { match: /agendar\s+(online|consulta|hor[aá]rio)/i, name: 'Agendamento Online' },
];

const ANALYTICS_SIGNATURES: Array<{ match: RegExp; name: string }> = [
  { match: /connect\.facebook\.net|fbq\s*\(/i, name: 'Meta Pixel' },
  { match: /googletagmanager\.com\/gtm\.js/i, name: 'Google Tag Manager' },
  { match: /googletagmanager\.com\/gtag\/js|gtag\s*\(|google-analytics\.com/i, name: 'Google Analytics' },
  { match: /clarity\.ms\/tag/i, name: 'Microsoft Clarity' },
  { match: /static\.hotjar\.com/i, name: 'Hotjar' },
  { match: /googleadservices\.com|AW-\d+/i, name: 'Google Ads' },
];

const CHAT_WIDGET_PATTERNS = [
  /tawk\.to/i,
  /jivochat|jivosite/i,
  /intercom\.io|widget\.intercom/i,
  /zendesk\.com\/embeddable/i,
  /typebot/i,
  /manychat/i,
  /blip\.ai|take\.blip/i,
  /rdstation\.com/i,
  /kommo\.com|amocrm/i,
  /crisp\.chat/i,
  /tidio\.co/i,
  /chatwoot/i,
];

const TECH_SIGNATURES: Array<{ match: RegExp; name: string }> = [
  { match: /wp-content|wp-includes/i, name: 'WordPress' },
  { match: /elementor/i, name: 'Elementor' },
  { match: /wix\.com|wixstatic\.com/i, name: 'Wix' },
  { match: /shopify\.com|cdn\.shopify/i, name: 'Shopify' },
  { match: /webflow\.com|website-files\.com/i, name: 'Webflow' },
  { match: /squarespace\.com/i, name: 'Squarespace' },
  { match: /_next\/static/i, name: 'Next.js' },
  { match: /nuvemshop|tiendanube/i, name: 'Nuvemshop' },
  { match: /tray\.com\.br/i, name: 'Tray' },
  { match: /rdstation/i, name: 'RD Station' },
];

const REVIEW_PAIN_PATTERNS: Array<{ match: RegExp; label: string }> = [
  {
    match: /(whatsapp|whats|zap|mensagem|mensagens).{0,40}(demor|n[aã]o respond|v[aá]cuo|ignora|dif[ií]cil|p[eé]ssim|horr[ií]vel)|(demor|n[aã]o respond|v[aá]cuo).{0,40}(whatsapp|whats|zap|mensagem)/i,
    label: 'Reclamação de demora ou falta de resposta no WhatsApp',
  },
  {
    match: /(telefone|liga[cç][aã]o|ligar|liguei).{0,40}(n[aã]o atend|ningu[eé]m atend|chama|imposs[ií]vel|dif[ií]cil)|(n[aã]o atend|ningu[eé]m atend).{0,30}(telefone|liga[cç][aã]o)/i,
    label: 'Reclamação de telefone que não atende',
  },
  {
    match: /(agend|marcar hor[aá]rio|marcar consulta).{0,40}(dif[ií]cil|demor|confus|bagun[cç]|desorganiza|cancel|erro|n[aã]o consegu)|(fila|espera|atras).{0,30}(enorme|longa|demor|horas|muito tempo)/i,
    label: 'Fricção em agendamento ou tempo de espera',
  },
  {
    match: /(hor[aá]rio.{0,20}(errado|desatualizado|fechado)|n[aã]o tem site|sem site|card[aá]pio|pre[cç]o.{0,25}(n[aã]o inform|escondid))/i,
    label: 'Falta de informações atualizadas online (horário/preço/cardápio)',
  },
  {
    match: /(atendimento.{0,30}(demor|lento|p[eé]ssim|ruim|deixou a desejar|falta de aten[cç][aã]o))/i,
    label: 'Críticas à agilidade ou organização do atendimento',
  },
];

export function classifyWebsiteUrl(rawUrl: string | null | undefined): UrlClassification {
  if (!rawUrl || !rawUrl.trim()) {
    return { kind: 'NONE', platform: null, normalizedUrl: null };
  }

  let candidate = rawUrl.trim();
  if (!/^https?:\/\//i.test(candidate)) {
    candidate = `https://${candidate}`;
  }

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return { kind: 'NONE', platform: null, normalizedUrl: null };
  }

  const host = parsed.hostname.toLowerCase();

  for (const s of SOCIAL_DOMAINS) {
    if (s.match.test(host)) {
      return { kind: 'SOCIAL_ONLY', platform: s.name, normalizedUrl: parsed.toString() };
    }
  }

  for (const a of AGGREGATOR_DOMAINS) {
    if (a.match.test(host)) {
      return { kind: 'AGGREGATOR', platform: a.name, normalizedUrl: parsed.toString() };
    }
  }

  return { kind: 'WEBSITE', platform: null, normalizedUrl: parsed.toString() };
}

export function analyzeReviews(reviews: ReviewSample[]): {
  ownerRepliesToReviews: boolean | null;
  painSignals: string[];
} {
  if (!reviews || reviews.length === 0) {
    return { ownerRepliesToReviews: null, painSignals: [] };
  }

  const ownerRepliesToReviews = reviews.some((r) => r.ownerReplied);
  const found = new Set<string>();

  for (const review of reviews) {
    if (!review.text) continue;
    for (const pattern of REVIEW_PAIN_PATTERNS) {
      if (pattern.match.test(review.text)) {
        found.add(pattern.label);
      }
    }
  }

  return {
    ownerRepliesToReviews,
    painSignals: Array.from(found),
  };
}

export function analyzeHtmlContent(html: string, finalUrl: string): {
  isMobileFriendly: boolean;
  pageTitle: string | null;
  metaDescription: string | null;
  hasWhatsappCta: boolean;
  hasContactForm: boolean;
  hasBookingSystem: boolean;
  bookingProvider: string | null;
  hasAnalyticsOrPixel: boolean;
  analyticsTools: string[];
  hasChatWidget: boolean;
  detectedTech: string[];
  copyrightYear: number | null;
  extractedEmails: string[];
  extractedSocials: string[];
} {
  const $ = cheerio.load(html);

  const viewport = $('meta[name="viewport"]').attr('content') || '';
  const isMobileFriendly = /width\s*=\s*device-width/i.test(viewport);

  const pageTitle = $('title').first().text().trim() || null;
  const metaDescription =
    $('meta[name="description"]').attr('content')?.trim() ||
    $('meta[property="og:description"]').attr('content')?.trim() ||
    null;

  const links: string[] = [];
  $('a[href]').each((_, el) => {
    const href = $(el).attr('href');
    if (href) links.push(href);
  });

  const combinedLinks = links.join('\n');
  const hasWhatsappCta =
    /wa\.me\/|api\.whatsapp\.com|web\.whatsapp\.com|whatsapp:\/\/|whatsapp/i.test(combinedLinks) ||
    /wa\.me\/|api\.whatsapp\.com|joinchat|whatsapp-widget|btn-whatsapp|floating-whatsapp/i.test(html);

  const hasContactForm =
    $('form').filter((_, el) => {
      const inputs = $(el).find('input:not([type="hidden"]):not([type="search"]), textarea');
      return inputs.length >= 2;
    }).length > 0;

  let hasBookingSystem = false;
  let bookingProvider: string | null = null;
  for (const sig of BOOKING_SIGNATURES) {
    if (sig.match.test(html)) {
      hasBookingSystem = true;
      bookingProvider = sig.name;
      break;
    }
  }

  const analyticsTools: string[] = [];
  for (const sig of ANALYTICS_SIGNATURES) {
    if (sig.match.test(html)) {
      analyticsTools.push(sig.name);
    }
  }

  const hasChatWidget = CHAT_WIDGET_PATTERNS.some((p) => p.test(html));

  const detectedTech: string[] = [];
  for (const sig of TECH_SIGNATURES) {
    if (sig.match.test(html)) {
      detectedTech.push(sig.name);
    }
  }

  // Detect copyright year (e.g. "© 2019", "Copyright 2018")
  const bodyText = $('body').text();
  const copyrightMatches = [...bodyText.matchAll(/(?:©|&copy;|copyright)\s*(?:\d{4}\s*[-–]\s*)?(20\d{2})/gi)];
  let copyrightYear: number | null = null;
  const currentYear = new Date().getFullYear();
  for (const match of copyrightMatches) {
    const yr = Number(match[1]);
    if (yr >= 2005 && yr <= currentYear + 1) {
      if (copyrightYear === null || yr > copyrightYear) {
        copyrightYear = yr;
      }
    }
  }

  // Extract plausible emails (excluding common asset filenames or boilerplate)
  const emailRegex = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
  const rawEmails = new Set<string>();
  for (const m of html.matchAll(emailRegex)) {
    const email = m[0].toLowerCase();
    if (
      !/\.(png|jpg|jpeg|gif|svg|webp|css|js|woff|ttf)$/i.test(email) &&
      !email.includes('example.com') &&
      !email.includes('sentry.io') &&
      !email.includes('wixpress.com')
    ) {
      rawEmails.add(email);
    }
  }

  // Extract social links
  const socials = new Set<string>();
  for (const href of links) {
    try {
      const resolved = new URL(href, finalUrl).toString();
      if (/instagram\.com\/[^/?#]+|facebook\.com\/[^/?#]+|linkedin\.com\/(company|in)\//i.test(resolved)) {
        if (!/sharer|share\.php|intent|plugins/i.test(resolved)) {
          socials.add(resolved.split('?')[0]);
        }
      }
    } catch {
      // ignore invalid links
    }
  }

  return {
    isMobileFriendly,
    pageTitle: pageTitle ? pageTitle.slice(0, 180) : null,
    metaDescription: metaDescription ? metaDescription.slice(0, 300) : null,
    hasWhatsappCta,
    hasContactForm,
    hasBookingSystem,
    bookingProvider,
    hasAnalyticsOrPixel: analyticsTools.length > 0,
    analyticsTools,
    hasChatWidget,
    detectedTech,
    copyrightYear,
    extractedEmails: Array.from(rawEmails).slice(0, 5),
    extractedSocials: Array.from(socials).slice(0, 6),
  };
}

export interface AuditOptions {
  enablePagespeed?: boolean;
  pagespeedApiKey?: string;
  fetchFn?: typeof fetch;
}

async function fetchPagespeedScores(
  url: string,
  apiKey: string,
  fetchFn: typeof fetch,
): Promise<{ mobile: number | null; seo: number | null }> {
  try {
    const endpoint = new URL('https://www.googleapis.com/pagespeedonline/v5/runPagespeed');
    endpoint.searchParams.set('url', url);
    endpoint.searchParams.set('strategy', 'mobile');
    endpoint.searchParams.append('category', 'performance');
    endpoint.searchParams.append('category', 'seo');
    if (apiKey.trim()) {
      endpoint.searchParams.set('key', apiKey.trim());
    }

    const res = await fetchFn(endpoint.toString(), {
      signal: AbortSignal.timeout(22_000),
    });
    if (!res.ok) return { mobile: null, seo: null };

    const json = (await res.json()) as {
      lighthouseResult?: {
        categories?: {
          performance?: { score?: number };
          seo?: { score?: number };
        };
      };
    };

    const perfScore = json.lighthouseResult?.categories?.performance?.score;
    const seoScore = json.lighthouseResult?.categories?.seo?.score;

    return {
      mobile: typeof perfScore === 'number' ? Math.round(perfScore * 100) : null,
      seo: typeof seoScore === 'number' ? Math.round(seoScore * 100) : null,
    };
  } catch {
    return { mobile: null, seo: null };
  }
}

export async function auditLeadWebsite(
  rawWebsiteUrl: string | null | undefined,
  reviews: ReviewSample[] = [],
  options: AuditOptions = {},
): Promise<SaveAuditData> {
  const fetchFn = options.fetchFn ?? fetch;
  const classification = classifyWebsiteUrl(rawWebsiteUrl);
  const reviewAnalysis = analyzeReviews(reviews);

  const base: SaveAuditData = {
    websiteKind: classification.kind,
    socialPlatform: classification.platform,
    finalUrl: classification.normalizedUrl,
    httpStatus: null,
    isReachable: false,
    hasSsl: false,
    isMobileFriendly: false,
    responseTimeMs: null,
    pageTitle: null,
    metaDescription: null,
    hasWhatsappCta: false,
    hasContactForm: false,
    hasBookingSystem: false,
    bookingProvider: null,
    hasAnalyticsOrPixel: false,
    analyticsTools: [],
    hasChatWidget: false,
    detectedTech: [],
    copyrightYear: null,
    extractedEmails: [],
    extractedSocials: [],
    pagespeedMobile: null,
    pagespeedSeo: null,
    ownerRepliesToReviews: reviewAnalysis.ownerRepliesToReviews,
    reviewPainSignals: reviewAnalysis.painSignals,
    reviewsSample: reviews,
    issues: [],
    positiveSignals: [],
    errorMessage: null,
  };

  if (reviewAnalysis.ownerRepliesToReviews === false && reviews.length >= 3) {
    base.issues.push('Proprietário não responde às avaliações recentes no Google Maps');
  } else if (reviewAnalysis.ownerRepliesToReviews === true) {
    base.positiveSignals.push('Proprietário responde avaliações no Google Maps');
  }

  for (const pain of reviewAnalysis.painSignals) {
    base.issues.push(`Reviews: ${pain}`);
  }

  if (classification.kind === 'NONE') {
    base.issues.unshift('Não possui site cadastrado no Google Maps');
    return base;
  }

  if (classification.kind === 'SOCIAL_ONLY') {
    base.issues.unshift(
      `Usa apenas ${classification.platform ?? 'rede social'} no lugar de um site próprio`,
    );
    return base;
  }

  if (classification.kind === 'AGGREGATOR') {
    base.issues.unshift(
      `Usa plataforma de terceiros (${classification.platform ?? 'agregador'}) sem domínio próprio`,
    );
    return base;
  }

  // Attempt fetch on custom website (try normalized URL; fallback to http:// if https fails)
  const targetUrl = classification.normalizedUrl!;
  let response: Response | null = null;
  let elapsedMs = 0;
  let fetchError: string | null = null;

  const tryFetch = async (urlToTry: string): Promise<Response> => {
    const start = Date.now();
    const res = await fetchFn(urlToTry, {
      redirect: 'follow',
      signal: AbortSignal.timeout(12_000),
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'pt-BR,pt;q=0.9,en;q=0.8',
      },
    });
    elapsedMs = Date.now() - start;
    return res;
  };

  try {
    response = await tryFetch(targetUrl);
  } catch (err) {
    fetchError = err instanceof Error ? err.message : String(err);
    if (targetUrl.startsWith('https://')) {
      const httpFallback = targetUrl.replace(/^https:\/\//i, 'http://');
      try {
        response = await tryFetch(httpFallback);
        fetchError = null;
      } catch (err2) {
        fetchError = err2 instanceof Error ? err2.message : String(err2);
      }
    }
  }

  if (!response) {
    base.errorMessage = fetchError ?? 'Não foi possível acessar o site';
    base.issues.unshift('Site cadastrado está fora do ar ou inacessível');
    return base;
  }

  base.httpStatus = response.status;
  base.responseTimeMs = elapsedMs;
  base.finalUrl = response.url || targetUrl;
  base.hasSsl = base.finalUrl.startsWith('https://');
  base.isReachable = response.status >= 200 && response.status < 400;

  if (!base.isReachable) {
    base.issues.unshift(`Site retornou erro HTTP ${response.status}`);
    return base;
  }

  let html = '';
  try {
    const contentType = response.headers.get('content-type') || '';
    if (contentType.includes('text/html') || contentType === '' || contentType.includes('application/xhtml')) {
      html = (await response.text()).slice(0, 600_000);
    }
  } catch {
    html = '';
  }

  if (html) {
    const parsed = analyzeHtmlContent(html, base.finalUrl);
    Object.assign(base, parsed);
  }

  // Optional Google PageSpeed Insights
  if (options.enablePagespeed && base.finalUrl) {
    const ps = await fetchPagespeedScores(base.finalUrl, options.pagespeedApiKey || '', fetchFn);
    base.pagespeedMobile = ps.mobile;
    base.pagespeedSeo = ps.seo;
  }

  // Synthesize readable issues & positive signals
  if (!base.hasSsl) {
    base.issues.push('Site sem certificado HTTPS (aparece como "Não seguro" no navegador)');
  } else {
    base.positiveSignals.push('Possui HTTPS ativo');
  }

  if (!base.isMobileFriendly) {
    base.issues.push('Site não otimizado para celular (sem meta viewport responsiva)');
  } else {
    base.positiveSignals.push('Layout responsivo para mobile');
  }

  if (base.responseTimeMs !== null && base.responseTimeMs > 2800) {
    base.issues.push(`Tempo de resposta lento (${(base.responseTimeMs / 1000).toFixed(1)}s)`);
  }

  if (base.pagespeedMobile !== null) {
    if (base.pagespeedMobile < 55) {
      base.issues.push(`Performance mobile baixa no Google PageSpeed (${base.pagespeedMobile}/100)`);
    } else if (base.pagespeedMobile >= 80) {
      base.positiveSignals.push(`Boa performance mobile (${base.pagespeedMobile}/100)`);
    }
  }

  if (!base.metaDescription) {
    base.issues.push('SEO básico incompleto (sem meta description)');
  }

  if (!base.hasWhatsappCta) {
    base.issues.push('Site sem botão ou link direto para WhatsApp');
  } else {
    base.positiveSignals.push('Botão/link de WhatsApp detectado');
  }

  if (base.hasBookingSystem) {
    base.positiveSignals.push(`Sistema de agendamento detectado (${base.bookingProvider})`);
  } else if (!base.hasContactForm && !base.hasChatWidget) {
    base.issues.push('Sem formulário de captação, chat ou agendamento online');
  }

  if (base.hasAnalyticsOrPixel) {
    base.positiveSignals.push(`Usa rastreamento/anúncios (${base.analyticsTools.join(', ')})`);
  }

  const currentYear = new Date().getFullYear();
  if (base.copyrightYear && base.copyrightYear <= currentYear - 4) {
    base.issues.push(`Site aparenta estar desatualizado (rodapé com © ${base.copyrightYear})`);
  }

  return base;
}
