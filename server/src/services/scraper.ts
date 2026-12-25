import crypto from 'node:crypto';
import { chromium, type Browser, type Page } from 'playwright';
import type { ReviewSample } from '@leadhunter/shared';
import type { UpsertLeadData } from '../db/repository.js';

export interface ScrapedBusiness extends UpsertLeadData {
  reviewsSample: ReviewSample[];
}

export interface ScrapeProgressCallbacks {
  onLog: (level: 'info' | 'warn' | 'error', message: string) => void;
  onFoundCount?: (found: number) => void;
  onBusinessScraped: (business: ScrapedBusiness, index: number, total: number) => Promise<void> | void;
}

export interface ScrapeRequest {
  query: string;
  location: string;
  maxResults: number;
  collectReviews: boolean;
  signal?: AbortSignal;
}

export interface ScraperProvider {
  scrape(request: ScrapeRequest, callbacks: ScrapeProgressCallbacks): Promise<number>;
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new Error('CANCELLED'));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new Error('CANCELLED'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function randomDelay(minMs: number, maxMs: number): number {
  return Math.floor(minMs + Math.random() * (maxMs - minMs));
}

export function buildStableExternalKey(mapsUrl: string, name: string, address: string | null): string {
  // Google Maps place URLs contain stable hex CIDs like !1s0x9493f4...:0x...
  const cidMatch = mapsUrl.match(/!1s(0x[0-9a-f]+:0x[0-9a-f]+)/i);
  if (cidMatch) {
    return `gmaps:${cidMatch[1].toLowerCase()}`;
  }

  const placeIdMatch = mapsUrl.match(/place_id[:=]([A-Za-z0-9_-]+)/i);
  if (placeIdMatch) {
    return `gplace:${placeIdMatch[1]}`;
  }

  const normalized = `${name.toLowerCase().trim()}|${(address ?? '').toLowerCase().trim()}`;
  const hash = crypto.createHash('sha1').update(normalized).digest('hex').slice(0, 16);
  return `hash:${hash}`;
}

export function parseBrazilianNumber(raw: string | null | undefined): number {
  if (!raw) return 0;
  const digits = raw.replace(/[^\d]/g, '');
  return digits ? Number(digits) : 0;
}

export function parseRating(raw: string | null | undefined): number | null {
  if (!raw) return null;
  const match = raw.match(/([0-5])[,.]([0-9])/);
  if (match) {
    return Number(`${match[1]}.${match[2]}`);
  }
  const intMatch = raw.match(/\b([1-5])\b/);
  return intMatch ? Number(intMatch[1]) : null;
}

export class GoogleMapsPlaywrightScraper implements ScraperProvider {
  constructor(private readonly headless = true) {}

  async scrape(request: ScrapeRequest, callbacks: ScrapeProgressCallbacks): Promise<number> {
    const searchTerm = `${request.query.trim()} ${request.location.trim()}`.trim();
    const searchUrl = `https://www.google.com/maps/search/${encodeURIComponent(searchTerm)}/?hl=pt-BR&gl=br`;

    callbacks.onLog('info', `Abrindo navegador headless para buscar "${searchTerm}"...`);

    let browser: Browser | null = null;
    try {
      browser = await chromium.launch({
        headless: this.headless,
        args: [
          '--no-sandbox',
          '--disable-setuid-sandbox',
          '--disable-dev-shm-usage',
          '--disable-gpu',
          '--disable-blink-features=AutomationControlled',
          '--lang=pt-BR',
        ],
      });

      const context = await browser.newContext({
        locale: 'pt-BR',
        timezoneId: 'America/Sao_Paulo',
        viewport: { width: 1366, height: 900 },
        userAgent:
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      });

      // Block heavy media/fonts to keep RAM and bandwidth low on VPS
      await context.route('**/*', (route) => {
        const type = route.request().resourceType();
        if (type === 'image' || type === 'media' || type === 'font') {
          return route.abort();
        }
        return route.continue();
      });

      const page = await context.newPage();
      page.setDefaultTimeout(15_000);

      await page.goto(searchUrl, { waitUntil: 'domcontentloaded', timeout: 35_000 });
      await this.dismissConsentIfPresent(page, callbacks);
      await sleep(randomDelay(1800, 2800), request.signal);

      // Handle case where Maps redirected directly to a single place page
      let placeUrls: string[] = [];
      if (page.url().includes('/maps/place/')) {
        placeUrls = [page.url()];
        callbacks.onLog('info', 'Google Maps abriu diretamente 1 estabelecimento.');
      } else {
        placeUrls = await this.collectPlaceUrlsFromFeed(page, request, callbacks);
      }

      const uniqueUrls = Array.from(new Set(placeUrls)).slice(0, request.maxResults);
      callbacks.onFoundCount?.(uniqueUrls.length);
      callbacks.onLog('info', `${uniqueUrls.length} estabelecimento(s) encontrado(s). Iniciando extração detalhada...`);

      if (uniqueUrls.length === 0) {
        return 0;
      }

      let processed = 0;
      for (let i = 0; i < uniqueUrls.length; i++) {
        if (request.signal?.aborted) {
          throw new Error('CANCELLED');
        }

        const placeUrl = uniqueUrls[i];
        try {
          const business = await this.extractPlaceDetails(
            page,
            placeUrl,
            request.location,
            request.collectReviews,
            request.signal,
          );

          if (business && business.name) {
            processed++;
            await callbacks.onBusinessScraped(business, i + 1, uniqueUrls.length);
          }
        } catch (err) {
          if (err instanceof Error && err.message === 'CANCELLED') throw err;
          const msg = err instanceof Error ? err.message : String(err);
          callbacks.onLog('warn', `Falha ao ler item ${i + 1}/${uniqueUrls.length}: ${msg.slice(0, 140)}`);
        }

        if (i < uniqueUrls.length - 1) {
          await sleep(randomDelay(750, 1500), request.signal);
        }
      }

      return processed;
    } finally {
      if (browser) {
        await browser.close().catch(() => {});
      }
    }
  }

  private async dismissConsentIfPresent(page: Page, callbacks: ScrapeProgressCallbacks): Promise<void> {
    try {
      const consentSelectors = [
        'button:has-text("Aceitar tudo")',
        'button:has-text("Rejeitar tudo")',
        'button:has-text("Accept all")',
        'button:has-text("Reject all")',
        'form[action*="consent"] button[type="submit"]',
      ];
      for (const selector of consentSelectors) {
        const btn = page.locator(selector).first();
        if (await btn.isVisible({ timeout: 1200 }).catch(() => false)) {
          await btn.click({ timeout: 3000 }).catch(() => {});
          callbacks.onLog('info', 'Tela de consentimento do Google tratada automaticamente.');
          await page.waitForLoadState('domcontentloaded', { timeout: 10_000 }).catch(() => {});
          break;
        }
      }
    } catch {
      // Ignore if not present
    }
  }

  private async collectPlaceUrlsFromFeed(
    page: Page,
    request: ScrapeRequest,
    callbacks: ScrapeProgressCallbacks,
  ): Promise<string[]> {
    const feedSelector = 'div[role="feed"]';
    const hasFeed = await page
      .waitForSelector(feedSelector, { timeout: 12_000 })
      .then(() => true)
      .catch(() => false);

    if (!hasFeed) {
      // Fallback: grab any place links visible on page
      const fallbackLinks = await page.$$eval('a[href*="/maps/place/"]', (els) =>
        els.map((el) => (el as HTMLAnchorElement).href).filter(Boolean),
      );
      if (fallbackLinks.length === 0) {
        callbacks.onLog(
          'warn',
          'Lista de resultados não apareceu no Google Maps. Tente um termo ou cidade mais específicos.',
        );
      }
      return fallbackLinks;
    }

    const collected = new Set<string>();
    let staleRounds = 0;
    const maxScrollRounds = Math.max(15, Math.ceil(request.maxResults / 4) + 10);

    for (let round = 0; round < maxScrollRounds; round++) {
      if (request.signal?.aborted) throw new Error('CANCELLED');

      const hrefs = await page.$$eval('div[role="feed"] a[href*="/maps/place/"]', (els) =>
        els.map((el) => (el as HTMLAnchorElement).href).filter(Boolean),
      );

      const beforeSize = collected.size;
      for (const href of hrefs) {
        // Normalize query noise while preserving place path and data CID
        collected.add(href.split('&authuser=')[0]);
      }

      if (collected.size !== beforeSize) {
        staleRounds = 0;
        callbacks.onFoundCount?.(Math.min(collected.size, request.maxResults));
      } else {
        staleRounds++;
      }

      if (collected.size >= request.maxResults) {
        break;
      }

      // Check end-of-list indicator
      const reachedEnd = await page
        .locator('div[role="feed"]')
        .evaluate((el) => {
          const txt = el.textContent || '';
          return (
            /chegou ao final da lista|end of the list/i.test(txt)
          );
        })
        .catch(() => false);

      if (reachedEnd || staleRounds >= 5) {
        break;
      }

      await page.locator(feedSelector).evaluate((el) => {
        el.scrollBy(0, el.clientHeight * 1.4);
      });

      await sleep(randomDelay(900, 1600), request.signal);
    }

    return Array.from(collected);
  }

  private async extractPlaceDetails(
    page: Page,
    placeUrl: string,
    defaultLocation: string,
    collectReviews: boolean,
    signal?: AbortSignal,
  ): Promise<ScrapedBusiness | null> {
    const urlWithLang = placeUrl.includes('hl=')
      ? placeUrl
      : `${placeUrl}${placeUrl.includes('?') ? '&' : '?'}hl=pt-BR&gl=br`;

    await page.goto(urlWithLang, { waitUntil: 'domcontentloaded', timeout: 25_000 });
    await page.waitForSelector('h1', { timeout: 10_000 }).catch(() => {});
    await sleep(randomDelay(700, 1200), signal);

    const extracted = await page.evaluate(() => {
      const clean = (s: string | null | undefined) =>
        (s ?? '').replace(/[\uE000-\uF8FF]/g, '').replace(/\s+/g, ' ').trim();

      const h1 =
        document.querySelector('h1.DUwDvf') ||
        document.querySelector('div[role="main"] h1') ||
        document.querySelector('h1');
      const name = clean(h1?.textContent);

      const categoryBtn =
        document.querySelector('button.DkEaL') ||
        document.querySelector('button[jsaction*="category"]');
      const category = clean(categoryBtn?.textContent) || null;

      // Rating and review count
      let ratingText: string | null = null;
      let reviewsText: string | null = null;

      const ratingContainer = document.querySelector('div.F7nice');
      if (ratingContainer) {
        const spans = Array.from(ratingContainer.querySelectorAll('span'));
        for (const sp of spans) {
          const aria = sp.getAttribute('aria-label') || '';
          const txt = clean(sp.textContent);
          if (!ratingText && (/^[0-5][,.][0-9]$/.test(txt) || /estrelas|stars/i.test(aria))) {
            ratingText = txt || aria;
          }
          if (!reviewsText && (/avalia[cç][õo]es|reviews/i.test(aria) || /^\([\d.,]+\)$/.test(txt))) {
            reviewsText = aria || txt;
          }
        }
      }

      // Address
      const addressEl = document.querySelector('button[data-item-id="address"]');
      const addressRaw =
        addressEl?.getAttribute('aria-label') || addressEl?.textContent || '';
      const address = clean(addressRaw.replace(/^(Endere[cç]o|Address)\s*:\s*/i, '')) || null;

      // Phone
      const phoneEl = document.querySelector('button[data-item-id^="phone:"]');
      const phoneRaw = phoneEl?.getAttribute('aria-label') || phoneEl?.textContent || '';
      const phone = clean(phoneRaw.replace(/^(Telefone|Phone)\s*:\s*/i, '')) || null;

      // Website
      const websiteEl =
        (document.querySelector('a[data-item-id="authority"]') as HTMLAnchorElement | null) ||
        (document.querySelector('a[aria-label^="Website:"]') as HTMLAnchorElement | null) ||
        (document.querySelector('a[aria-label^="Site:"]') as HTMLAnchorElement | null);
      let websiteUrl: string | null = websiteEl?.href || null;
      if (websiteUrl && websiteUrl.includes('google.com/url?')) {
        try {
          const u = new URL(websiteUrl);
          websiteUrl = u.searchParams.get('q') || u.searchParams.get('url') || websiteUrl;
        } catch {
          // keep original
        }
      }

      // Opening hours / status
      const hoursEl =
        document.querySelector('div[aria-label*="Horário"]') ||
        document.querySelector('div[aria-label*="Hours"]') ||
        document.querySelector('button[data-item-id="oh"]');
      const openingHours = clean(hoursEl?.getAttribute('aria-label') || hoursEl?.textContent) || null;

      const bodyTop = clean(document.querySelector('div[role="main"]')?.textContent?.slice(0, 700));
      let businessStatus: string | null = 'OPERATIONAL';
      if (/fechado permanentemente|permanently closed/i.test(bodyTop)) {
        businessStatus = 'PERMANENTLY_CLOSED';
      } else if (/fechado temporariamente|temporarily closed/i.test(bodyTop)) {
        businessStatus = 'TEMPORARILY_CLOSED';
      }

      return {
        name,
        category,
        ratingText,
        reviewsText,
        address,
        phone,
        websiteUrl,
        openingHours: openingHours ? openingHours.slice(0, 220) : null,
        businessStatus,
      };
    });

    if (!extracted.name) {
      return null;
    }

    const reviewsCount = parseBrazilianNumber(extracted.reviewsText);
    const rating = parseRating(extracted.ratingText);

    // Try extracting city from address or fallback to requested location
    const city = extractCityFromAddress(extracted.address) || defaultLocation.trim();

    let reviewsSample: ReviewSample[] = [];
    if (collectReviews && reviewsCount > 0) {
      reviewsSample = await this.extractRecentReviews(page, signal);
    }

    const currentUrl = page.url() || placeUrl;
    const externalKey = buildStableExternalKey(currentUrl, extracted.name, extracted.address);

    return {
      externalKey,
      name: extracted.name,
      category: extracted.category,
      city,
      address: extracted.address,
      phone: extracted.phone,
      websiteUrl: extracted.websiteUrl,
      mapsUrl: currentUrl,
      rating,
      reviewsCount,
      businessStatus: extracted.businessStatus,
      openingHours: extracted.openingHours,
      reviewsSample,
    };
  }

  private async extractRecentReviews(page: Page, signal?: AbortSignal): Promise<ReviewSample[]> {
    try {
      const reviewsTab = page
        .locator('button[role="tab"]:has-text("Avaliações"), button[role="tab"]:has-text("Reviews")')
        .first();
      if (!(await reviewsTab.isVisible({ timeout: 2500 }).catch(() => false))) {
        return [];
      }

      await reviewsTab.click({ timeout: 3000 });
      await sleep(randomDelay(1000, 1500), signal);

      // Try sorting by newest to catch current service/WhatsApp friction
      const sortBtn = page
        .locator('button[aria-label*="Ordenar"], button[aria-label*="Sort"], button:has-text("Ordenar")')
        .first();
      if (await sortBtn.isVisible({ timeout: 1500 }).catch(() => false)) {
        await sortBtn.click({ timeout: 2000 }).catch(() => {});
        await sleep(500, signal);
        const newestOpt = page
          .locator('[role="menuitemradio"]:has-text("Mais recentes"), [role="menuitemradio"]:has-text("Newest")')
          .first();
        if (await newestOpt.isVisible({ timeout: 1500 }).catch(() => false)) {
          await newestOpt.click({ timeout: 2000 }).catch(() => {});
          await sleep(900, signal);
        }
      }

      // Expand "Mais" / "More" buttons on visible reviews
      const moreButtons = await page.locator('button.w8nwRe').all();
      for (const btn of moreButtons.slice(0, 6)) {
        await btn.click({ timeout: 500 }).catch(() => {});
      }

      const reviews = await page.evaluate(() => {
        const cards = Array.from(document.querySelectorAll('div[data-review-id]')).slice(0, 8);
        const out: Array<{
          author: string;
          rating: number | null;
          text: string;
          dateText: string | null;
          ownerReplied: boolean;
        }> = [];

        for (const card of cards) {
          const author = card.querySelector('.d4r55')?.textContent?.trim() || 'Anônimo';
          const text = card.querySelector('.wiI7pd')?.textContent?.trim() || '';
          const dateText = card.querySelector('.rsqaWe')?.textContent?.trim() || null;
          const starLabel = card.querySelector('[role="img"][aria-label*="estrela"], [role="img"][aria-label*="star"]')?.getAttribute('aria-label') || '';
          const starMatch = starLabel.match(/([1-5])/);
          const rating = starMatch ? Number(starMatch[1]) : null;
          const fullText = card.textContent || '';
          const ownerReplied =
            Boolean(card.querySelector('.CDe7pd')) ||
            /resposta do propriet[aá]rio|response from the owner/i.test(fullText);

          if (text || rating !== null) {
            out.push({
              author,
              rating,
              text: text.slice(0, 500),
              dateText,
              ownerReplied,
            });
          }
        }
        return out;
      });

      return reviews;
    } catch (err) {
      if (err instanceof Error && err.message === 'CANCELLED') throw err;
      return [];
    }
  }
}

function extractCityFromAddress(address: string | null): string | null {
  if (!address) return null;
  // Common Brazilian Maps format: "Rua X, 123 - Bairro, Presidente Prudente - SP, 19000-000"
  const brMatch = address.match(/,\s*([^,–-]+?)\s*-\s*([A-Z]{2})(?:,|\s|$)/);
  if (brMatch) {
    return `${brMatch[1].trim()} - ${brMatch[2].trim()}`;
  }
  return null;
}
