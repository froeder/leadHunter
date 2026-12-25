import { EventEmitter } from 'node:events';
import type {
  CreateJobInput,
  JobEventPayload,
  Lead,
  SearchJob,
} from '@leadhunter/shared';
import type { LeadRepository } from '../db/repository.js';
import { auditLeadWebsite, classifyWebsiteUrl } from './auditor.js';
import { generateLeadInsightWithLlm } from './llm.js';
import { calculateLeadScore } from './scoring.js';
import type { ScraperProvider } from './scraper.js';

export class JobQueue {
  private readonly emitter = new EventEmitter();
  private readonly queue: number[] = [];
  private isProcessing = false;
  private activeJobId: number | null = null;
  private activeController: AbortController | null = null;

  constructor(
    private readonly repo: LeadRepository,
    private readonly scraper: ScraperProvider,
  ) {
    this.emitter.setMaxListeners(50);
  }

  subscribe(listener: (event: JobEventPayload) => void): () => void {
    this.emitter.on('event', listener);
    return () => {
      this.emitter.off('event', listener);
    };
  }

  private emit(payload: JobEventPayload): void {
    this.emitter.emit('event', payload);
  }

  enqueue(input: CreateJobInput): SearchJob {
    const job = this.repo.createJob(input);
    this.queue.push(job.id);
    this.emit({ type: 'job_updated', jobId: job.id, job });
    void this.processNext();
    return job;
  }

  cancel(jobId: number): SearchJob | null {
    const job = this.repo.getJob(jobId);
    if (!job) return null;

    if (job.status === 'QUEUED') {
      const idx = this.queue.indexOf(jobId);
      if (idx >= 0) this.queue.splice(idx, 1);
      const updated = this.repo.updateJob(jobId, {
        status: 'CANCELLED',
        currentStep: 'Cancelado antes de iniciar',
        finishedAt: new Date().toISOString(),
      });
      this.log(jobId, 'warn', 'Busca cancelada pelo usuário na fila.');
      if (updated) this.emit({ type: 'job_updated', jobId, job: updated });
      return updated;
    }

    if (job.status === 'RUNNING' && this.activeJobId === jobId && this.activeController) {
      this.log(jobId, 'warn', 'Solicitação de cancelamento recebida. Encerrando navegador...');
      this.activeController.abort();
      return this.repo.getJob(jobId);
    }

    return job;
  }

  shutdown(): void {
    this.queue.length = 0;
    this.activeController?.abort();
  }

  async auditLeadNow(leadId: number): Promise<Lead> {
    const lead = this.repo.getLeadById(leadId);
    if (!lead) {
      throw new Error('Lead não encontrado.');
    }

    const settings = this.repo.getSettings();
    const existingReviews = lead.audit?.reviewsSample ?? [];

    const auditData = await auditLeadWebsite(lead.websiteUrl, existingReviews, {
      enablePagespeed: settings.enablePagespeed,
      pagespeedApiKey: settings.pagespeedApiKey,
    });

    const savedAudit = this.repo.saveAudit(leadId, auditData);
    const refreshed = this.repo.getLeadById(leadId)!;
    const scoreResult = calculateLeadScore(refreshed, savedAudit, settings.scoringWeights);

    const updated = this.repo.updateLeadScore(
      leadId,
      scoreResult.score,
      scoreResult.reasons,
      scoreResult.primaryOpportunity,
      savedAudit.websiteKind,
    )!;

    this.emit({ type: 'lead_updated', leadId });
    return updated;
  }

  async generateInsightNow(leadId: number): Promise<Lead> {
    const lead = this.repo.getLeadById(leadId);
    if (!lead) {
      throw new Error('Lead não encontrado.');
    }

    const settings = this.repo.getSettings();
    const insightData = await generateLeadInsightWithLlm(lead, settings);
    this.repo.saveInsight(leadId, insightData);
    const updated = this.repo.getLeadById(leadId)!;
    this.emit({ type: 'lead_updated', leadId });
    return updated;
  }

  recalculateAllScores(): number {
    const settings = this.repo.getSettings();
    const leads = this.repo.getAllLeadsForRecalculation();
    for (const lead of leads) {
      const result = calculateLeadScore(lead, lead.audit, settings.scoringWeights);
      this.repo.updateLeadScore(
        lead.id,
        result.score,
        result.reasons,
        result.primaryOpportunity,
        lead.audit?.websiteKind ?? lead.websiteKind,
      );
    }
    return leads.length;
  }

  private log(jobId: number, level: 'info' | 'warn' | 'error', message: string): void {
    const entry = this.repo.appendJobLog(jobId, level, message);
    if (entry) {
      this.emit({ type: 'job_log', jobId, log: entry });
    }
  }

  private async processNext(): Promise<void> {
    if (this.isProcessing) return;
    const nextJobId = this.queue.shift();
    if (nextJobId === undefined) return;

    const job = this.repo.getJob(nextJobId);
    if (!job || job.status !== 'QUEUED') {
      void this.processNext();
      return;
    }

    this.isProcessing = true;
    this.activeJobId = job.id;
    this.activeController = new AbortController();

    const startedJob = this.repo.updateJob(job.id, {
      status: 'RUNNING',
      startedAt: new Date().toISOString(),
      progressPercent: 5,
      currentStep: 'Iniciando coleta no Google Maps',
    })!;
    this.emit({ type: 'job_updated', jobId: job.id, job: startedJob });

    let savedCount = 0;
    let auditedCount = 0;
    let insightCount = 0;

    try {
      await this.scraper.scrape(
        {
          query: job.query,
          location: job.location,
          maxResults: job.maxResults,
          collectReviews: job.collectReviews,
          signal: this.activeController.signal,
        },
        {
          onLog: (level, message) => this.log(job.id, level, message),
          onFoundCount: (found) => {
            const updated = this.repo.updateJob(job.id, {
              foundCount: found,
              progressPercent: Math.min(20, 5 + Math.round((found / Math.max(1, job.maxResults)) * 15)),
              currentStep: `Coletando resultados (${found} encontrados)`,
            });
            if (updated) this.emit({ type: 'job_updated', jobId: job.id, job: updated });
          },
          onBusinessScraped: async (business, index, total) => {
            const settings = this.repo.getSettings();
            const urlInfo = classifyWebsiteUrl(business.websiteUrl);
            const { lead } = this.repo.upsertLead({
              ...business,
              websiteKind: urlInfo.kind,
            });
            this.repo.linkJobLead(job.id, lead.id, `${job.query} · ${job.location}`);
            savedCount++;

            // Initial score before audit
            const baseScore = calculateLeadScore(lead, lead.audit, settings.scoringWeights);
            let currentLead = this.repo.updateLeadScore(
              lead.id,
              baseScore.score,
              baseScore.reasons,
              baseScore.primaryOpportunity,
              urlInfo.kind,
            )!;

            // Optional audit
            if (job.autoAudit) {
              try {
                const auditData = await auditLeadWebsite(
                  business.websiteUrl,
                  business.reviewsSample,
                  {
                    enablePagespeed: settings.enablePagespeed,
                    pagespeedApiKey: settings.pagespeedApiKey,
                  },
                );
                const savedAudit = this.repo.saveAudit(lead.id, auditData);
                const scored = calculateLeadScore(
                  this.repo.getLeadById(lead.id)!,
                  savedAudit,
                  settings.scoringWeights,
                );
                currentLead = this.repo.updateLeadScore(
                  lead.id,
                  scored.score,
                  scored.reasons,
                  scored.primaryOpportunity,
                  savedAudit.websiteKind,
                )!;
                auditedCount++;
              } catch (err) {
                const msg = err instanceof Error ? err.message : String(err);
                this.log(job.id, 'warn', `Falha na auditoria de "${business.name}": ${msg.slice(0, 120)}`);
              }
            } else if (business.reviewsSample.length > 0) {
              // Save collected reviews even when site audit is disabled
              const auditData = await auditLeadWebsite(null, business.reviewsSample);
              this.repo.saveAudit(lead.id, {
                ...auditData,
                websiteKind: urlInfo.kind,
                socialPlatform: urlInfo.platform,
                finalUrl: urlInfo.normalizedUrl,
              });
            }

            // Optional automatic AI insight via OmniRoute for high-score leads
            if (job.autoInsight && currentLead.score >= settings.llmAutoMinScore) {
              try {
                const insight = await generateLeadInsightWithLlm(currentLead, settings);
                this.repo.saveInsight(lead.id, insight);
                insightCount++;
              } catch (err) {
                const msg = err instanceof Error ? err.message : String(err);
                this.log(job.id, 'warn', `IA ignorada em "${business.name}": ${msg.slice(0, 140)}`);
              }
            }

            const progress = Math.min(98, 20 + Math.round((index / Math.max(1, total)) * 78));
            const updated = this.repo.updateJob(job.id, {
              savedCount,
              auditedCount,
              insightCount,
              progressPercent: progress,
              currentStep: `Processando ${index}/${total}: ${business.name}`,
            });

            this.emit({ type: 'lead_updated', leadId: lead.id });
            if (updated) this.emit({ type: 'job_updated', jobId: job.id, job: updated });
          },
        },
      );

      this.log(
        job.id,
        'info',
        `Busca finalizada: ${savedCount} leads salvos, ${auditedCount} auditados, ${insightCount} insights IA.`,
      );
      const finished = this.repo.updateJob(job.id, {
        status: 'COMPLETED',
        savedCount,
        auditedCount,
        insightCount,
        progressPercent: 100,
        currentStep: 'Concluído',
        finishedAt: new Date().toISOString(),
      })!;
      this.emit({ type: 'job_updated', jobId: job.id, job: finished });
    } catch (err) {
      const isCancelled = err instanceof Error && err.message === 'CANCELLED';
      if (isCancelled) {
        this.log(job.id, 'warn', `Busca cancelada. ${savedCount} lead(s) já coletado(s) foram preservados.`);
        const cancelled = this.repo.updateJob(job.id, {
          status: 'CANCELLED',
          savedCount,
          auditedCount,
          insightCount,
          currentStep: 'Cancelado pelo usuário',
          finishedAt: new Date().toISOString(),
        })!;
        this.emit({ type: 'job_updated', jobId: job.id, job: cancelled });
      } else {
        const msg = err instanceof Error ? err.message : String(err);
        this.log(job.id, 'error', `Erro na busca: ${msg}`);
        const failed = this.repo.updateJob(job.id, {
          status: 'FAILED',
          savedCount,
          auditedCount,
          insightCount,
          currentStep: 'Falhou',
          errorMessage: msg,
          finishedAt: new Date().toISOString(),
        })!;
        this.emit({ type: 'job_updated', jobId: job.id, job: failed });
      }
    } finally {
      this.isProcessing = false;
      this.activeJobId = null;
      this.activeController = null;
      void this.processNext();
    }
  }
}
