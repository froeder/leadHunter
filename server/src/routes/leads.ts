import crypto from 'node:crypto';
import fs from 'node:fs';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  CRM_STATUSES,
  OPPORTUNITY_TYPES,
  WEBSITE_KINDS,
  type CrmStatus,
  type LeadFilters,
  type OpportunityType,
  type WebsiteKind,
} from '@leadhunter/shared';
import type { LeadRepository } from '../db/repository.js';
import { classifyWebsiteUrl } from '../services/auditor.js';
import { leadsToCsv } from '../services/csv.js';
import type { DossierService } from '../services/dossier.js';
import type { JobQueue } from '../services/jobQueue.js';
import type { PricingService } from '../services/pricing.js';
import { calculateLeadScore } from '../services/scoring.js';
import { buildZipBuffer } from '../services/zip.js';

const updateLeadSchema = z.object({
  crmStatus: z.enum(CRM_STATUSES).optional(),
  notes: z.string().max(10_000).optional(),
  nextFollowupAt: z.string().nullable().optional(),
  phone: z.string().max(50).nullable().optional(),
  websiteUrl: z.string().max(500).nullable().optional(),
  category: z.string().max(120).nullable().optional(),
  city: z.string().max(120).nullable().optional(),
});

const createManualLeadSchema = z.object({
  name: z.string().trim().min(2, 'Informe o nome do comércio').max(180),
  category: z.string().trim().max(120).optional(),
  city: z.string().trim().max(120).optional(),
  address: z.string().trim().max(260).optional(),
  phone: z.string().trim().max(60).optional(),
  websiteUrl: z.string().trim().max(500).optional(),
  mapsUrl: z.string().trim().max(800).optional(),
  rating: z.coerce.number().min(0).max(5).nullable().optional(),
  reviewsCount: z.coerce.number().int().min(0).default(0),
  notes: z.string().max(5000).optional(),
  runAudit: z.boolean().default(true),
});

const batchIdsSchema = z.object({
  ids: z.array(z.coerce.number().int().positive()).min(1).max(100),
});

const batchStatusSchema = z.object({
  ids: z.array(z.coerce.number().int().positive()).min(1).max(200),
  crmStatus: z.enum(CRM_STATUSES),
});

const generateDossierSchema = z.object({
  whatsappMessage: z.string().max(4000).optional(),
  includeSitePreview: z.boolean().optional(),
  includeAutomationFlow: z.boolean().optional(),
  includeReviewReplies: z.boolean().optional(),
});

const generatePricingSchema = z.object({
  positioning: z.enum(['ENTRY', 'MARKET', 'PREMIUM']).optional(),
  customScope: z.string().max(2000).optional(),
});

const updatePricingSchema = z.object({
  discountPercent: z.coerce.number().min(0).max(90).optional(),
  discountScope: z.enum(['ALL', 'SETUP_ONLY']).optional(),
  discountReason: z.string().max(240).optional(),
  proposalWhatsappMessage: z.string().max(4000).optional(),
});

function parseFilters(query: Record<string, unknown>): LeadFilters {
  const str = (key: string) =>
    typeof query[key] === 'string' && query[key].trim() !== '' ? query[key].trim() : undefined;
  const num = (key: string) => {
    const v = str(key);
    if (v === undefined) return undefined;
    const n = Number(v);
    return Number.isFinite(n) ? n : undefined;
  };
  const bool = (key: string) => str(key) === 'true';

  const crmRaw = str('crmStatus');
  const oppRaw = str('opportunity');
  const webRaw = str('websiteKind');

  return {
    search: str('search'),
    city: str('city'),
    category: str('category'),
    crmStatus:
      crmRaw && (crmRaw === 'ALL' || CRM_STATUSES.includes(crmRaw as CrmStatus))
        ? (crmRaw as CrmStatus | 'ALL')
        : undefined,
    opportunity:
      oppRaw && (oppRaw === 'ALL' || OPPORTUNITY_TYPES.includes(oppRaw as OpportunityType))
        ? (oppRaw as OpportunityType | 'ALL')
        : undefined,
    websiteKind:
      webRaw && (webRaw === 'ALL' || WEBSITE_KINDS.includes(webRaw as WebsiteKind))
        ? (webRaw as WebsiteKind | 'ALL')
        : undefined,
    minScore: num('minScore'),
    minReviews: num('minReviews'),
    hasPhone: bool('hasPhone') || undefined,
    hasInsight: bool('hasInsight') || undefined,
    jobId: num('jobId'),
    sortBy: (str('sortBy') as LeadFilters['sortBy']) ?? 'score',
    sortDir: str('sortDir') === 'asc' ? 'asc' : 'desc',
    page: num('page') ?? 1,
    pageSize: num('pageSize') ?? 25,
  };
}

export function registerLeadRoutes(
  app: FastifyInstance,
  repo: LeadRepository,
  queue: JobQueue,
  dossiers: DossierService,
  pricing: PricingService,
): void {
  app.get('/api/leads', async (req) => {
    const filters = parseFilters(req.query as Record<string, unknown>);
    return repo.listLeads(filters);
  });

  app.get('/api/leads/export.csv', async (req, reply) => {
    const filters = parseFilters(req.query as Record<string, unknown>);
    const result = repo.listLeads({ ...filters, page: 1, pageSize: 5000 });
    const csv = leadsToCsv(result.items);
    const filename = `leadhunter-leads-${new Date().toISOString().slice(0, 10)}.csv`;

    return reply
      .header('Content-Type', 'text/csv; charset=utf-8')
      .header('Content-Disposition', `attachment; filename="${filename}"`)
      .send(csv);
  });

  app.post('/api/leads', async (req, reply) => {
    const parsed = createManualLeadSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: parsed.error.issues[0]?.message ?? 'Dados inválidos.',
      });
    }

    const input = parsed.data;
    const urlInfo = classifyWebsiteUrl(input.websiteUrl);
    const externalKey = `manual:${crypto
      .createHash('sha1')
      .update(`${input.name.toLowerCase()}|${(input.city ?? '').toLowerCase()}|${Date.now()}`)
      .digest('hex')
      .slice(0, 16)}`;

    const { lead } = repo.upsertLead({
      externalKey,
      name: input.name,
      category: input.category || null,
      city: input.city || null,
      address: input.address || null,
      phone: input.phone || null,
      websiteUrl: input.websiteUrl || null,
      mapsUrl: input.mapsUrl || null,
      rating: input.rating ?? null,
      reviewsCount: input.reviewsCount ?? 0,
      websiteKind: urlInfo.kind,
    });

    if (input.notes) {
      repo.updateLead(lead.id, { notes: input.notes });
    }

    if (input.runAudit) {
      const audited = await queue.auditLeadNow(lead.id);
      return reply.code(201).send(audited);
    }

    const settings = repo.getSettings();
    const score = calculateLeadScore(lead, null, settings.scoringWeights);
    const scored = repo.updateLeadScore(
      lead.id,
      score.score,
      score.reasons,
      score.primaryOpportunity,
      urlInfo.kind,
    );
    return reply.code(201).send(scored);
  });

  app.get('/api/leads/:id', async (req, reply) => {
    const id = Number((req.params as { id: string }).id);
    if (!Number.isInteger(id)) return reply.code(400).send({ error: 'ID inválido.' });
    const lead = repo.getLeadById(id);
    if (!lead) return reply.code(404).send({ error: 'Lead não encontrado.' });
    return lead;
  });

  app.patch('/api/leads/:id', async (req, reply) => {
    const id = Number((req.params as { id: string }).id);
    if (!Number.isInteger(id)) return reply.code(400).send({ error: 'ID inválido.' });
    const parsed = updateLeadSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.issues[0]?.message ?? 'Dados inválidos.' });
    }
    const updated = repo.updateLead(id, parsed.data);
    if (!updated) return reply.code(404).send({ error: 'Lead não encontrado.' });
    return updated;
  });

  app.delete('/api/leads/:id', async (req, reply) => {
    const id = Number((req.params as { id: string }).id);
    if (!Number.isInteger(id)) return reply.code(400).send({ error: 'ID inválido.' });
    dossiers.removeEntireLeadFolder(id);
    const deleted = repo.deleteLead(id);
    if (!deleted) return reply.code(404).send({ error: 'Lead não encontrado.' });
    return { ok: true };
  });

  app.post('/api/leads/:id/audit', async (req, reply) => {
    const id = Number((req.params as { id: string }).id);
    if (!Number.isInteger(id)) return reply.code(400).send({ error: 'ID inválido.' });
    try {
      const lead = await queue.auditLeadNow(id);
      return lead;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return reply.code(msg.includes('não encontrado') ? 404 : 500).send({ error: msg });
    }
  });

  app.post('/api/leads/:id/insight', async (req, reply) => {
    const id = Number((req.params as { id: string }).id);
    if (!Number.isInteger(id)) return reply.code(400).send({ error: 'ID inválido.' });
    try {
      const lead = await queue.generateInsightNow(id);
      return lead;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const status = msg.includes('não encontrado') ? 404 : 502;
      return reply.code(status).send({ error: msg });
    }
  });

  app.post('/api/leads/:id/dossier', async (req, reply) => {
    const id = Number((req.params as { id: string }).id);
    if (!Number.isInteger(id)) return reply.code(400).send({ error: 'ID inválido.' });
    const parsed = generateDossierSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Parâmetros inválidos para gerar o dossiê.' });
    }
    try {
      const lead = await dossiers.generateForLead(id, parsed.data);
      return lead;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const status = msg.includes('não encontrado') ? 404 : 502;
      return reply.code(status).send({ error: msg });
    }
  });

  app.get('/api/leads/:id/dossier/files/:filename', async (req, reply) => {
    const { id: rawId, filename } = req.params as { id: string; filename: string };
    const id = Number(rawId);
    if (!Number.isInteger(id)) return reply.code(400).send({ error: 'ID inválido.' });

    const resolved = dossiers.resolveDossierFile(id, filename);
    if (!resolved) {
      return reply.code(404).send({ error: 'Arquivo não encontrado na pasta deste lead.' });
    }

    const query = req.query as Record<string, unknown> | undefined;
    const forceDownload = query?.download === '1' || query?.download === 'true';
    const disposition = forceDownload ? 'attachment' : 'inline';
    const downloadName =
      resolved.fileInfo.name === 'diagnostico.pdf'
        ? `${resolved.folderName}-diagnostico.pdf`
        : resolved.fileInfo.name === 'proposta-valores.pdf'
          ? `${resolved.folderName}-proposta-valores.pdf`
          : resolved.fileInfo.name;

    const buffer = fs.readFileSync(resolved.fullPath);
    return reply
      .header('Content-Type', resolved.fileInfo.mimeType)
      .header('Content-Disposition', `${disposition}; filename="${downloadName}"`)
      .send(buffer);
  });

  app.get('/api/leads/:id/dossier/download.zip', async (req, reply) => {
    const id = Number((req.params as { id: string }).id);
    if (!Number.isInteger(id)) return reply.code(400).send({ error: 'ID inválido.' });

    const pack = dossiers.readAllDossierFilesForZip(id);
    if (!pack) {
      return reply.code(404).send({ error: 'Pasta de materiais ainda não gerada para este lead.' });
    }

    const zip = buildZipBuffer(pack.entries);
    return reply
      .header('Content-Type', 'application/zip')
      .header('Content-Disposition', `attachment; filename="${pack.folderName}.zip"`)
      .send(zip);
  });

  app.delete('/api/leads/:id/dossier', async (req, reply) => {
    const id = Number((req.params as { id: string }).id);
    if (!Number.isInteger(id)) return reply.code(400).send({ error: 'ID inválido.' });
    dossiers.deleteForLead(id);
    return { ok: true };
  });

  app.post('/api/leads/:id/pricing', async (req, reply) => {
    const id = Number((req.params as { id: string }).id);
    if (!Number.isInteger(id)) return reply.code(400).send({ error: 'ID inválido.' });
    const parsed = generatePricingSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Parâmetros inválidos para gerar orçamento.' });
    }
    try {
      const lead = await pricing.generateForLead(id, parsed.data);
      return lead;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const status = msg.includes('não encontrado') ? 404 : 502;
      return reply.code(status).send({ error: msg });
    }
  });

  app.patch('/api/leads/:id/pricing', async (req, reply) => {
    const id = Number((req.params as { id: string }).id);
    if (!Number.isInteger(id)) return reply.code(400).send({ error: 'ID inválido.' });
    const parsed = updatePricingSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Parâmetros inválidos para atualizar o orçamento.' });
    }
    try {
      const lead = await pricing.updateForLead(id, parsed.data);
      return lead;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const status =
        msg.includes('não encontrado') || msg.includes('ainda não gerado') ? 404 : 500;
      return reply.code(status).send({ error: msg });
    }
  });

  app.get('/api/leads/:id/pricing/proposal.pdf', async (req, reply) => {
    const id = Number((req.params as { id: string }).id);
    const query = req.query as Record<string, unknown>;
    const plan = typeof query.plan === 'string' && /^\d+$/.test(query.plan) ? Number(query.plan) : null;
    if (!Number.isInteger(id) || plan === null) {
      return reply.code(400).send({ error: 'Lead ou plano inválido.' });
    }
    try {
      const { pdf, fileName } = await pricing.renderPlanProposal(id, plan);
      const disposition = query.download === '1' ? 'attachment' : 'inline';
      return reply
        .header('Content-Type', 'application/pdf')
        .header('Content-Disposition', `${disposition}; filename="${fileName}"`)
        .send(pdf);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return reply.code(msg.includes('não encontrado') ? 404 : 500).send({ error: msg });
    }
  });

  app.delete('/api/leads/:id/pricing', async (req, reply) => {
    const id = Number((req.params as { id: string }).id);
    if (!Number.isInteger(id)) return reply.code(400).send({ error: 'ID inválido.' });
    pricing.deleteForLead(id);
    return { ok: true };
  });

  app.post('/api/leads/batch/audit', async (req, reply) => {
    const parsed = batchIdsSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Selecione ao menos um lead.' });
    }
    let succeeded = 0;
    const errors: Array<{ id: number; error: string }> = [];
    for (const id of parsed.data.ids) {
      try {
        await queue.auditLeadNow(id);
        succeeded++;
      } catch (err) {
        errors.push({ id, error: err instanceof Error ? err.message : String(err) });
      }
    }
    return { succeeded, failed: errors.length, errors };
  });

  app.post('/api/leads/batch/insight', async (req, reply) => {
    const parsed = batchIdsSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Selecione ao menos um lead.' });
    }
    let succeeded = 0;
    const errors: Array<{ id: number; error: string }> = [];
    for (const id of parsed.data.ids) {
      try {
        await queue.generateInsightNow(id);
        succeeded++;
      } catch (err) {
        errors.push({ id, error: err instanceof Error ? err.message : String(err) });
      }
    }
    return { succeeded, failed: errors.length, errors };
  });

  app.post('/api/leads/batch/status', async (req, reply) => {
    const parsed = batchStatusSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Dados inválidos.' });
    }
    let updated = 0;
    for (const id of parsed.data.ids) {
      if (repo.updateLead(id, { crmStatus: parsed.data.crmStatus })) {
        updated++;
      }
    }
    return { updated };
  });

  app.post('/api/leads/batch/delete', async (req, reply) => {
    const parsed = batchIdsSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Selecione ao menos um lead.' });
    }
    let deleted = 0;
    for (const id of parsed.data.ids) {
      dossiers.removeEntireLeadFolder(id);
      if (repo.deleteLead(id)) deleted++;
    }
    return { deleted };
  });
}
