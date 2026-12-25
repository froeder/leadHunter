import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { LeadRepository } from '../db/repository.js';
import type { JobQueue } from '../services/jobQueue.js';
import { listLlmModels, testLlmConnection } from '../services/llm.js';

const settingsSchema = z.object({
  llmBaseUrl: z.string().max(400).optional(),
  llmApiKey: z.string().max(400).optional(),
  llmModel: z.string().max(200).optional(),
  llmAutoMinScore: z.coerce.number().int().min(0).max(100).optional(),
  enablePagespeed: z.boolean().optional(),
  pagespeedApiKey: z.string().max(400).optional(),
  sellerProfile: z
    .object({
      sellerName: z.string().max(120).optional(),
      agencyName: z.string().max(120).optional(),
      cityBase: z.string().max(120).optional(),
      servicesOffered: z.string().max(600).optional(),
      toneOfVoice: z.string().max(400).optional(),
    })
    .optional(),
  scoringWeights: z
    .object({
      activeBusiness: z.coerce.number().int().min(0).max(50).optional(),
      goodRating: z.coerce.number().int().min(0).max(50).optional(),
      noWebsite: z.coerce.number().int().min(0).max(60).optional(),
      socialOnlyWebsite: z.coerce.number().int().min(0).max(60).optional(),
      brokenOrSlowWebsite: z.coerce.number().int().min(0).max(60).optional(),
      noSslOrMobile: z.coerce.number().int().min(0).max(50).optional(),
      noWhatsappOrBooking: z.coerce.number().int().min(0).max(50).optional(),
      automationPainInReviews: z.coerce.number().int().min(0).max(50).optional(),
      hasAdsOrPixel: z.coerce.number().int().min(0).max(50).optional(),
      highReviewVolume: z.coerce.number().int().min(0).max(50).optional(),
    })
    .optional(),
});

const llmProbeSchema = z.object({
  llmBaseUrl: z.string().min(1).optional(),
  llmApiKey: z.string().optional(),
});

export function registerSettingsRoutes(
  app: FastifyInstance,
  repo: LeadRepository,
  queue: JobQueue,
): void {
  app.get('/api/settings', async () => {
    return repo.getSettings();
  });

  app.put('/api/settings', async (req, reply) => {
    const parsed = settingsSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.issues[0]?.message ?? 'Configurações inválidas.' });
    }

    const current = repo.getSettings();
    const updated = repo.saveSettings({
      ...parsed.data,
      sellerProfile: parsed.data.sellerProfile
        ? { ...current.sellerProfile, ...parsed.data.sellerProfile }
        : undefined,
      scoringWeights: parsed.data.scoringWeights
        ? { ...current.scoringWeights, ...parsed.data.scoringWeights }
        : undefined,
    });

    if (parsed.data.scoringWeights) {
      queue.recalculateAllScores();
    }

    return updated;
  });

  app.post('/api/settings/llm/test', async (req) => {
    const parsed = llmProbeSchema.safeParse(req.body ?? {});
    const saved = repo.getSettings();
    const baseUrl = (parsed.success && parsed.data.llmBaseUrl) || saved.llmBaseUrl;
    const apiKey =
      parsed.success && parsed.data.llmApiKey !== undefined ? parsed.data.llmApiKey : saved.llmApiKey;

    return testLlmConnection(baseUrl, apiKey);
  });

  app.post('/api/settings/llm/models', async (req, reply) => {
    const parsed = llmProbeSchema.safeParse(req.body ?? {});
    const saved = repo.getSettings();
    const baseUrl = (parsed.success && parsed.data.llmBaseUrl) || saved.llmBaseUrl;
    const apiKey =
      parsed.success && parsed.data.llmApiKey !== undefined ? parsed.data.llmApiKey : saved.llmApiKey;

    try {
      const models = await listLlmModels(baseUrl, apiKey);
      return { models };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return reply.code(502).send({ error: msg, models: [] });
    }
  });

  app.post('/api/settings/recalculate-scores', async () => {
    const recalculated = queue.recalculateAllScores();
    return { recalculated };
  });
}
