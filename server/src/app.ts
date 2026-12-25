import fs from 'node:fs';
import path from 'node:path';
import cors from '@fastify/cors';
import fastifyStatic from '@fastify/static';
import Fastify, { type FastifyInstance } from 'fastify';
import type { DatabaseSync } from 'node:sqlite';
import type { ServerConfig } from './config.js';
import { openDatabase } from './db/database.js';
import { LeadRepository } from './db/repository.js';
import { registerAuth } from './routes/auth.js';
import { registerDashboardRoutes } from './routes/dashboard.js';
import { registerJobRoutes } from './routes/jobs.js';
import { registerLeadRoutes } from './routes/leads.js';
import { registerSettingsRoutes } from './routes/settings.js';
import {
  DossierService,
  PlaywrightDossierRenderer,
  type DossierRenderAdapter,
} from './services/dossier.js';
import { JobQueue } from './services/jobQueue.js';
import {
  PlaywrightProposalPdfRenderer,
  PricingService,
  type ProposalPdfRenderer,
} from './services/pricing.js';
import { GoogleMapsPlaywrightScraper, type ScraperProvider } from './services/scraper.js';

export interface AppContext {
  app: FastifyInstance;
  db: DatabaseSync;
  repo: LeadRepository;
  queue: JobQueue;
  dossiers: DossierService;
  pricing: PricingService;
}

export interface CreateAppOptions {
  config: ServerConfig;
  scraper?: ScraperProvider;
  dossierRenderer?: DossierRenderAdapter;
  dossierFetch?: typeof fetch;
  pricingPdfRenderer?: ProposalPdfRenderer;
  pricingFetch?: typeof fetch;
  logger?: boolean;
}

export async function createApp(options: CreateAppOptions): Promise<AppContext> {
  const { config } = options;
  const db = openDatabase(config.dbPath);
  const repo = new LeadRepository(db, config);
  repo.recoverInterruptedJobs();

  const scraper = options.scraper ?? new GoogleMapsPlaywrightScraper(config.playwrightHeadless);
  const queue = new JobQueue(repo, scraper);
  const dossiers = new DossierService(
    repo,
    config.dataDir,
    options.dossierRenderer ?? new PlaywrightDossierRenderer(config.playwrightHeadless),
    options.dossierFetch,
  );
  const pricing = new PricingService(
    repo,
    config.dataDir,
    options.pricingPdfRenderer ?? new PlaywrightProposalPdfRenderer(config.playwrightHeadless),
    options.pricingFetch,
  );

  const app = Fastify({
    logger: options.logger ?? true,
    bodyLimit: 2 * 1024 * 1024,
  });

  await app.register(cors, {
    origin: true,
    credentials: true,
  });

  app.get('/api/health', async () => ({
    ok: true,
    service: 'leadhunter',
    timestamp: new Date().toISOString(),
  }));

  registerAuth(app, config.appPassword);
  registerDashboardRoutes(app, repo);
  registerJobRoutes(app, repo, queue);
  registerLeadRoutes(app, repo, queue, dossiers, pricing);
  registerSettingsRoutes(app, repo, queue);

  // Serve built React SPA when present (production / Coolify container)
  if (fs.existsSync(config.webDistDir)) {
    await app.register(fastifyStatic, {
      root: config.webDistDir,
      prefix: '/',
      wildcard: false,
    });

    app.setNotFoundHandler(async (req, reply) => {
      if (req.url.startsWith('/api/')) {
        return reply.code(404).send({ error: 'Rota não encontrada.' });
      }
      const indexHtml = path.join(config.webDistDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        return reply.type('text/html; charset=utf-8').send(fs.readFileSync(indexHtml));
      }
      return reply.code(404).send({ error: 'Frontend ainda não compilado.' });
    });
  }

  return { app, db, repo, queue, dossiers, pricing };
}
