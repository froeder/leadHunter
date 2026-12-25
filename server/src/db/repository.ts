import type { DatabaseSync, SQLInputValue } from 'node:sqlite';
import {
  CRM_STATUSES,
  DEFAULT_SCORING_WEIGHTS,
  DEFAULT_SELLER_PROFILE,
  OPPORTUNITY_TYPES,
  WEBSITE_KINDS,
  type AppSettings,
  type CreateJobInput,
  type CrmStatus,
  type DashboardStats,
  type DossierFileInfo,
  type DossierPlan,
  type JobLogEntry,
  type JobStatus,
  type Lead,
  type LeadAudit,
  type LeadDossier,
  type LeadFilters,
  type LeadInsight,
  type LeadPricing,
  type OpportunityType,
  type PaginatedLeads,
  type PricingPositioning,
  type PricingRecommendation,
  type ReviewSample,
  type ScoreReason,
  type SearchJob,
  type UpdateLeadInput,
  type WebsiteKind,
} from '@leadhunter/shared';
import type { ServerConfig } from '../config.js';
import { normalizeBrazilianPhone } from '../services/phone.js';

export interface UpsertLeadData {
  externalKey: string;
  name: string;
  category?: string | null;
  city?: string | null;
  address?: string | null;
  phone?: string | null;
  websiteUrl?: string | null;
  mapsUrl?: string | null;
  rating?: number | null;
  reviewsCount?: number;
  priceLevel?: string | null;
  businessStatus?: string | null;
  openingHours?: string | null;
  websiteKind?: WebsiteKind;
}

export type SaveAuditData = Omit<LeadAudit, 'id' | 'leadId' | 'auditedAt'>;
export type SaveInsightData = Omit<LeadInsight, 'id' | 'leadId' | 'createdAt'>;
export type SaveDossierData = Omit<LeadDossier, 'id' | 'leadId' | 'createdAt'>;
export type SavePricingData = Omit<LeadPricing, 'id' | 'leadId' | 'createdAt'>;

type Row = Record<string, unknown>;

function safeJsonParse<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== 'string' || !raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function nowIso(): string {
  return new Date().toISOString();
}

export class LeadRepository {
  constructor(
    private readonly db: DatabaseSync,
    private readonly config: Pick<
      ServerConfig,
      'defaultLlmBaseUrl' | 'defaultLlmApiKey' | 'defaultLlmModel' | 'defaultPagespeedApiKey'
    >,
  ) {}

  // ==================== SETTINGS ====================

  getSettings(): AppSettings {
    const rows = this.db.prepare('SELECT key, value FROM app_settings').all() as Row[];
    const map = new Map<string, string>();
    for (const row of rows) {
      map.set(String(row.key), String(row.value));
    }

    const sellerProfile = {
      ...DEFAULT_SELLER_PROFILE,
      ...safeJsonParse(map.get('sellerProfile'), {}),
    };

    const scoringWeights = {
      ...DEFAULT_SCORING_WEIGHTS,
      ...safeJsonParse(map.get('scoringWeights'), {}),
    };

    return {
      llmBaseUrl: map.get('llmBaseUrl') ?? this.config.defaultLlmBaseUrl,
      llmApiKey: map.get('llmApiKey') ?? this.config.defaultLlmApiKey,
      llmModel: map.get('llmModel') ?? this.config.defaultLlmModel,
      llmAutoMinScore: Number(map.get('llmAutoMinScore') ?? 65),
      enablePagespeed: (map.get('enablePagespeed') ?? 'false') === 'true',
      pagespeedApiKey: map.get('pagespeedApiKey') ?? this.config.defaultPagespeedApiKey,
      sellerProfile,
      scoringWeights,
    };
  }

  saveSettings(patch: Partial<AppSettings>): AppSettings {
    const current = this.getSettings();
    const merged: AppSettings = {
      ...current,
      ...patch,
      sellerProfile: {
        ...current.sellerProfile,
        ...(patch.sellerProfile ?? {}),
      },
      scoringWeights: {
        ...current.scoringWeights,
        ...(patch.scoringWeights ?? {}),
      },
    };

    const stmt = this.db.prepare(`
      INSERT INTO app_settings (key, value) VALUES (?, ?)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value
    `);

    const entries: Array<[string, string]> = [
      ['llmBaseUrl', merged.llmBaseUrl.trim()],
      ['llmApiKey', merged.llmApiKey.trim()],
      ['llmModel', merged.llmModel.trim()],
      ['llmAutoMinScore', String(Math.max(0, Math.min(100, Math.round(merged.llmAutoMinScore))))],
      ['enablePagespeed', String(Boolean(merged.enablePagespeed))],
      ['pagespeedApiKey', merged.pagespeedApiKey.trim()],
      ['sellerProfile', JSON.stringify(merged.sellerProfile)],
      ['scoringWeights', JSON.stringify(merged.scoringWeights)],
    ];

    this.db.exec('BEGIN');
    try {
      for (const [k, v] of entries) {
        stmt.run(k, v);
      }
      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }

    return this.getSettings();
  }

  // ==================== JOBS ====================

  recoverInterruptedJobs(): number {
    const now = nowIso();
    const result = this.db
      .prepare(`
        UPDATE search_jobs
        SET status = 'FAILED',
            current_step = 'Interrompido por reinicialização',
            error_message = 'O servidor foi reiniciado enquanto a busca estava em andamento.',
            finished_at = ?
        WHERE status IN ('RUNNING', 'QUEUED')
      `)
      .run(now);
    return Number(result.changes);
  }

  createJob(input: CreateJobInput): SearchJob {
    const now = nowIso();
    const initialLogs: JobLogEntry[] = [
      {
        timestamp: now,
        level: 'info',
        message: `Busca criada: "${input.query}" em "${input.location}" (limite: ${input.maxResults}).`,
      },
    ];

    const res = this.db
      .prepare(`
        INSERT INTO search_jobs (
          query, location, max_results, collect_reviews, auto_audit, auto_insight,
          status, logs_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, 'QUEUED', ?, ?)
      `)
      .run(
        input.query.trim(),
        input.location.trim(),
        Math.max(1, Math.min(200, input.maxResults)),
        input.collectReviews ? 1 : 0,
        input.autoAudit ? 1 : 0,
        input.autoInsight ? 1 : 0,
        JSON.stringify(initialLogs),
        now,
      );

    return this.getJob(Number(res.lastInsertRowid))!;
  }

  getJob(id: number): SearchJob | null {
    const row = this.db.prepare('SELECT * FROM search_jobs WHERE id = ?').get(id) as Row | undefined;
    return row ? this.mapJobRow(row) : null;
  }

  listJobs(limit = 30): SearchJob[] {
    const rows = this.db
      .prepare('SELECT * FROM search_jobs ORDER BY id DESC LIMIT ?')
      .all(limit) as Row[];
    return rows.map((r) => this.mapJobRow(r));
  }

  updateJob(
    id: number,
    patch: Partial<{
      status: JobStatus;
      foundCount: number;
      savedCount: number;
      auditedCount: number;
      insightCount: number;
      progressPercent: number;
      currentStep: string;
      errorMessage: string | null;
      startedAt: string | null;
      finishedAt: string | null;
    }>,
  ): SearchJob | null {
    const sets: string[] = [];
    const params: SQLInputValue[] = [];

    const mapField = (col: string, val: SQLInputValue | undefined) => {
      if (val !== undefined) {
        sets.push(`${col} = ?`);
        params.push(val);
      }
    };

    mapField('status', patch.status);
    mapField('found_count', patch.foundCount);
    mapField('saved_count', patch.savedCount);
    mapField('audited_count', patch.auditedCount);
    mapField('insight_count', patch.insightCount);
    mapField('progress_percent', patch.progressPercent);
    mapField('current_step', patch.currentStep);
    mapField('error_message', patch.errorMessage);
    mapField('started_at', patch.startedAt);
    mapField('finished_at', patch.finishedAt);

    if (sets.length === 0) return this.getJob(id);

    params.push(id);
    this.db.prepare(`UPDATE search_jobs SET ${sets.join(', ')} WHERE id = ?`).run(...params);
    return this.getJob(id);
  }

  appendJobLog(id: number, level: JobLogEntry['level'], message: string): JobLogEntry | null {
    const job = this.getJob(id);
    if (!job) return null;

    const entry: JobLogEntry = { timestamp: nowIso(), level, message };
    const nextLogs = [...job.logs, entry].slice(-120);
    this.db
      .prepare('UPDATE search_jobs SET logs_json = ? WHERE id = ?')
      .run(JSON.stringify(nextLogs), id);
    return entry;
  }

  deleteJob(id: number): boolean {
    const res = this.db.prepare('DELETE FROM search_jobs WHERE id = ?').run(id);
    return Number(res.changes) > 0;
  }

  // ==================== LEADS ====================

  upsertLead(data: UpsertLeadData): { lead: Lead; created: boolean } {
    const now = nowIso();
    const phoneInfo = normalizeBrazilianPhone(data.phone);
    const existing = this.db
      .prepare('SELECT id FROM leads WHERE external_key = ?')
      .get(data.externalKey) as Row | undefined;

    if (existing) {
      const id = Number(existing.id);
      this.db
        .prepare(`
          UPDATE leads SET
            name = ?,
            category = COALESCE(?, category),
            city = COALESCE(?, city),
            address = COALESCE(?, address),
            phone = COALESCE(?, phone),
            whatsapp_url = COALESCE(?, whatsapp_url),
            website_url = COALESCE(?, website_url),
            maps_url = COALESCE(?, maps_url),
            rating = COALESCE(?, rating),
            reviews_count = CASE WHEN ? > reviews_count THEN ? ELSE reviews_count END,
            price_level = COALESCE(?, price_level),
            business_status = COALESCE(?, business_status),
            opening_hours = COALESCE(?, opening_hours),
            updated_at = ?
          WHERE id = ?
        `)
        .run(
          data.name.trim(),
          data.category ?? null,
          data.city ?? null,
          data.address ?? null,
          phoneInfo.formatted,
          phoneInfo.whatsappUrl,
          data.websiteUrl ?? null,
          data.mapsUrl ?? null,
          data.rating ?? null,
          data.reviewsCount ?? 0,
          data.reviewsCount ?? 0,
          data.priceLevel ?? null,
          data.businessStatus ?? null,
          data.openingHours ?? null,
          now,
          id,
        );
      return { lead: this.getLeadById(id)!, created: false };
    }

    const res = this.db
      .prepare(`
        INSERT INTO leads (
          external_key, name, category, city, address, phone, whatsapp_url,
          website_url, maps_url, rating, reviews_count, price_level,
          business_status, opening_hours, website_kind, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        data.externalKey,
        data.name.trim(),
        data.category ?? null,
        data.city ?? null,
        data.address ?? null,
        phoneInfo.formatted,
        phoneInfo.whatsappUrl,
        data.websiteUrl ?? null,
        data.mapsUrl ?? null,
        data.rating ?? null,
        data.reviewsCount ?? 0,
        data.priceLevel ?? null,
        data.businessStatus ?? null,
        data.openingHours ?? null,
        data.websiteKind ?? (data.websiteUrl ? 'WEBSITE' : 'NONE'),
        now,
        now,
      );

    return { lead: this.getLeadById(Number(res.lastInsertRowid))!, created: true };
  }

  linkJobLead(jobId: number, leadId: number, tag: string): void {
    this.db
      .prepare(`
        INSERT OR IGNORE INTO job_leads (job_id, lead_id, tag, created_at)
        VALUES (?, ?, ?, ?)
      `)
      .run(jobId, leadId, tag.trim(), nowIso());
  }

  saveAudit(leadId: number, audit: SaveAuditData): LeadAudit {
    const now = nowIso();
    this.db
      .prepare(`
        INSERT INTO lead_audits (
          lead_id, website_kind, social_platform, final_url, http_status,
          is_reachable, has_ssl, is_mobile_friendly, response_time_ms,
          page_title, meta_description, has_whatsapp_cta, has_contact_form,
          has_booking_system, booking_provider, has_analytics_or_pixel,
          analytics_tools_json, has_chat_widget, detected_tech_json,
          copyright_year, extracted_emails_json, extracted_socials_json,
          pagespeed_mobile, pagespeed_seo, owner_replies_to_reviews,
          review_pain_signals_json, reviews_sample_json, issues_json,
          positive_signals_json, error_message, audited_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(lead_id) DO UPDATE SET
          website_kind = excluded.website_kind,
          social_platform = excluded.social_platform,
          final_url = excluded.final_url,
          http_status = excluded.http_status,
          is_reachable = excluded.is_reachable,
          has_ssl = excluded.has_ssl,
          is_mobile_friendly = excluded.is_mobile_friendly,
          response_time_ms = excluded.response_time_ms,
          page_title = excluded.page_title,
          meta_description = excluded.meta_description,
          has_whatsapp_cta = excluded.has_whatsapp_cta,
          has_contact_form = excluded.has_contact_form,
          has_booking_system = excluded.has_booking_system,
          booking_provider = excluded.booking_provider,
          has_analytics_or_pixel = excluded.has_analytics_or_pixel,
          analytics_tools_json = excluded.analytics_tools_json,
          has_chat_widget = excluded.has_chat_widget,
          detected_tech_json = excluded.detected_tech_json,
          copyright_year = excluded.copyright_year,
          extracted_emails_json = excluded.extracted_emails_json,
          extracted_socials_json = excluded.extracted_socials_json,
          pagespeed_mobile = excluded.pagespeed_mobile,
          pagespeed_seo = excluded.pagespeed_seo,
          owner_replies_to_reviews = excluded.owner_replies_to_reviews,
          review_pain_signals_json = excluded.review_pain_signals_json,
          reviews_sample_json = excluded.reviews_sample_json,
          issues_json = excluded.issues_json,
          positive_signals_json = excluded.positive_signals_json,
          error_message = excluded.error_message,
          audited_at = excluded.audited_at
      `)
      .run(
        leadId,
        audit.websiteKind,
        audit.socialPlatform,
        audit.finalUrl,
        audit.httpStatus,
        audit.isReachable ? 1 : 0,
        audit.hasSsl ? 1 : 0,
        audit.isMobileFriendly ? 1 : 0,
        audit.responseTimeMs,
        audit.pageTitle,
        audit.metaDescription,
        audit.hasWhatsappCta ? 1 : 0,
        audit.hasContactForm ? 1 : 0,
        audit.hasBookingSystem ? 1 : 0,
        audit.bookingProvider,
        audit.hasAnalyticsOrPixel ? 1 : 0,
        JSON.stringify(audit.analyticsTools),
        audit.hasChatWidget ? 1 : 0,
        JSON.stringify(audit.detectedTech),
        audit.copyrightYear,
        JSON.stringify(audit.extractedEmails),
        JSON.stringify(audit.extractedSocials),
        audit.pagespeedMobile,
        audit.pagespeedSeo,
        audit.ownerRepliesToReviews === null ? null : audit.ownerRepliesToReviews ? 1 : 0,
        JSON.stringify(audit.reviewPainSignals),
        JSON.stringify(audit.reviewsSample),
        JSON.stringify(audit.issues),
        JSON.stringify(audit.positiveSignals),
        audit.errorMessage,
        now,
      );

    // Move CRM from NEW -> ANALYZED automatically when audited
    this.db
      .prepare(`
        UPDATE leads
        SET website_kind = ?,
            crm_status = CASE WHEN crm_status = 'NEW' THEN 'ANALYZED' ELSE crm_status END,
            updated_at = ?
        WHERE id = ?
      `)
      .run(audit.websiteKind, now, leadId);

    return this.getAuditByLeadId(leadId)!;
  }

  saveInsight(leadId: number, insight: SaveInsightData): LeadInsight {
    const now = nowIso();
    this.db
      .prepare(`
        INSERT INTO lead_insights (
          lead_id, recommended_service, recommended_service_label, priority_summary,
          pain_points_json, opportunity_highlights_json, pitch_angle,
          whatsapp_message, in_person_script, model_used, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(lead_id) DO UPDATE SET
          recommended_service = excluded.recommended_service,
          recommended_service_label = excluded.recommended_service_label,
          priority_summary = excluded.priority_summary,
          pain_points_json = excluded.pain_points_json,
          opportunity_highlights_json = excluded.opportunity_highlights_json,
          pitch_angle = excluded.pitch_angle,
          whatsapp_message = excluded.whatsapp_message,
          in_person_script = excluded.in_person_script,
          model_used = excluded.model_used,
          created_at = excluded.created_at
      `)
      .run(
        leadId,
        insight.recommendedService,
        insight.recommendedServiceLabel,
        insight.prioritySummary,
        JSON.stringify(insight.painPoints),
        JSON.stringify(insight.opportunityHighlights),
        insight.pitchAngle,
        insight.whatsappMessage,
        insight.inPersonScript,
        insight.modelUsed,
        now,
      );

    this.db.prepare('UPDATE leads SET updated_at = ? WHERE id = ?').run(now, leadId);
    return this.getInsightByLeadId(leadId)!;
  }

  updateInsightWhatsappMessage(leadId: number, whatsappMessage: string): void {
    const trimmed = whatsappMessage.trim();
    if (!trimmed) return;
    this.db
      .prepare('UPDATE lead_insights SET whatsapp_message = ? WHERE lead_id = ?')
      .run(trimmed, leadId);
  }

  saveDossier(leadId: number, dossier: SaveDossierData): LeadDossier {
    const now = nowIso();
    this.db
      .prepare(`
        INSERT INTO lead_dossiers (
          lead_id, folder_name, anchor_whatsapp_message,
          include_site_preview, include_automation_flow, include_review_replies,
          plan_json, files_json, model_used, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(lead_id) DO UPDATE SET
          folder_name = excluded.folder_name,
          anchor_whatsapp_message = excluded.anchor_whatsapp_message,
          include_site_preview = excluded.include_site_preview,
          include_automation_flow = excluded.include_automation_flow,
          include_review_replies = excluded.include_review_replies,
          plan_json = excluded.plan_json,
          files_json = excluded.files_json,
          model_used = excluded.model_used,
          created_at = excluded.created_at
      `)
      .run(
        leadId,
        dossier.folderName,
        dossier.anchorWhatsappMessage,
        dossier.includeSitePreview ? 1 : 0,
        dossier.includeAutomationFlow ? 1 : 0,
        dossier.includeReviewReplies ? 1 : 0,
        JSON.stringify(dossier.plan),
        JSON.stringify(dossier.files),
        dossier.modelUsed,
        now,
      );

    this.db.prepare('UPDATE leads SET updated_at = ? WHERE id = ?').run(now, leadId);
    return this.getDossierByLeadId(leadId)!;
  }

  deleteDossier(leadId: number): boolean {
    const res = this.db.prepare('DELETE FROM lead_dossiers WHERE lead_id = ?').run(leadId);
    return Number(res.changes) > 0;
  }

  savePricing(leadId: number, pricing: SavePricingData): LeadPricing {
    const now = nowIso();
    this.db
      .prepare(`
        INSERT INTO lead_pricing (
          lead_id, positioning, folder_name, recommendation_json, files_json, model_used, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(lead_id) DO UPDATE SET
          positioning = excluded.positioning,
          folder_name = excluded.folder_name,
          recommendation_json = excluded.recommendation_json,
          files_json = excluded.files_json,
          model_used = excluded.model_used,
          created_at = excluded.created_at
      `)
      .run(
        leadId,
        pricing.positioning,
        pricing.folderName,
        JSON.stringify(pricing.recommendation),
        JSON.stringify(pricing.files),
        pricing.modelUsed,
        now,
      );

    this.db.prepare('UPDATE leads SET updated_at = ? WHERE id = ?').run(now, leadId);
    return this.getPricingByLeadId(leadId)!;
  }

  deletePricing(leadId: number): boolean {
    const res = this.db.prepare('DELETE FROM lead_pricing WHERE lead_id = ?').run(leadId);
    return Number(res.changes) > 0;
  }

  updateLeadScore(
    leadId: number,
    score: number,
    scoreReasons: ScoreReason[],
    primaryOpportunity: OpportunityType,
    websiteKind?: WebsiteKind,
  ): Lead | null {
    const now = nowIso();
    this.db
      .prepare(`
        UPDATE leads
        SET score = ?,
            score_reasons_json = ?,
            primary_opportunity = ?,
            website_kind = COALESCE(?, website_kind),
            updated_at = ?
        WHERE id = ?
      `)
      .run(
        Math.max(0, Math.min(100, Math.round(score))),
        JSON.stringify(scoreReasons),
        primaryOpportunity,
        websiteKind ?? null,
        now,
        leadId,
      );
    return this.getLeadById(leadId);
  }

  updateLead(id: number, patch: UpdateLeadInput): Lead | null {
    const existing = this.getLeadById(id);
    if (!existing) return null;

    const sets: string[] = [];
    const params: SQLInputValue[] = [];

    if (patch.crmStatus !== undefined) {
      sets.push('crm_status = ?');
      params.push(patch.crmStatus);
    }
    if (patch.notes !== undefined) {
      sets.push('notes = ?');
      params.push(patch.notes);
    }
    if (patch.nextFollowupAt !== undefined) {
      sets.push('next_followup_at = ?');
      params.push(patch.nextFollowupAt);
    }
    if (patch.phone !== undefined) {
      const normalized = normalizeBrazilianPhone(patch.phone);
      sets.push('phone = ?', 'whatsapp_url = ?');
      params.push(normalized.formatted, normalized.whatsappUrl);
    }
    if (patch.websiteUrl !== undefined) {
      sets.push('website_url = ?');
      params.push(patch.websiteUrl ? patch.websiteUrl.trim() : null);
    }
    if (patch.category !== undefined) {
      sets.push('category = ?');
      params.push(patch.category ? patch.category.trim() : null);
    }
    if (patch.city !== undefined) {
      sets.push('city = ?');
      params.push(patch.city ? patch.city.trim() : null);
    }

    if (sets.length === 0) return existing;

    sets.push('updated_at = ?');
    params.push(nowIso(), id);

    this.db.prepare(`UPDATE leads SET ${sets.join(', ')} WHERE id = ?`).run(...params);
    return this.getLeadById(id);
  }

  deleteLead(id: number): boolean {
    const res = this.db.prepare('DELETE FROM leads WHERE id = ?').run(id);
    return Number(res.changes) > 0;
  }

  getLeadById(id: number): Lead | null {
    const row = this.db.prepare('SELECT * FROM leads WHERE id = ?').get(id) as Row | undefined;
    if (!row) return null;
    return this.hydrateLeads([row])[0] ?? null;
  }

  getAllLeadsForRecalculation(): Lead[] {
    const rows = this.db.prepare('SELECT * FROM leads').all() as Row[];
    return this.hydrateLeads(rows);
  }

  listLeads(filters: LeadFilters = {}): PaginatedLeads {
    const where: string[] = [];
    const params: SQLInputValue[] = [];

    if (filters.search?.trim()) {
      const q = `%${filters.search.trim().toLowerCase()}%`;
      where.push(
        '(LOWER(l.name) LIKE ? OR LOWER(COALESCE(l.category, \'\')) LIKE ? OR LOWER(COALESCE(l.address, \'\')) LIKE ? OR LOWER(COALESCE(l.city, \'\')) LIKE ? OR LOWER(COALESCE(l.notes, \'\')) LIKE ?)',
      );
      params.push(q, q, q, q, q);
    }

    if (filters.city?.trim() && filters.city !== 'ALL') {
      where.push('LOWER(COALESCE(l.city, \'\')) = LOWER(?)');
      params.push(filters.city.trim());
    }

    if (filters.category?.trim() && filters.category !== 'ALL') {
      where.push('LOWER(COALESCE(l.category, \'\')) = LOWER(?)');
      params.push(filters.category.trim());
    }

    if (filters.crmStatus && filters.crmStatus !== 'ALL') {
      where.push('l.crm_status = ?');
      params.push(filters.crmStatus);
    }

    if (filters.opportunity && filters.opportunity !== 'ALL') {
      where.push('l.primary_opportunity = ?');
      params.push(filters.opportunity);
    }

    if (filters.websiteKind && filters.websiteKind !== 'ALL') {
      where.push('l.website_kind = ?');
      params.push(filters.websiteKind);
    }

    if (filters.minScore !== undefined && !Number.isNaN(filters.minScore)) {
      where.push('l.score >= ?');
      params.push(filters.minScore);
    }

    if (filters.minReviews !== undefined && !Number.isNaN(filters.minReviews)) {
      where.push('l.reviews_count >= ?');
      params.push(filters.minReviews);
    }

    if (filters.hasPhone) {
      where.push('l.phone IS NOT NULL AND l.phone != \'\'');
    }

    if (filters.hasInsight) {
      where.push('EXISTS (SELECT 1 FROM lead_insights li WHERE li.lead_id = l.id)');
    }

    if (filters.jobId !== undefined && !Number.isNaN(filters.jobId)) {
      where.push('EXISTS (SELECT 1 FROM job_leads jl WHERE jl.lead_id = l.id AND jl.job_id = ?)');
      params.push(filters.jobId);
    }

    const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';

    const sortColumns: Record<NonNullable<LeadFilters['sortBy']>, string> = {
      score: 'l.score',
      reviews_count: 'l.reviews_count',
      rating: 'COALESCE(l.rating, 0)',
      updated_at: 'l.updated_at',
      created_at: 'l.created_at',
      name: 'LOWER(l.name)',
    };
    const sortCol = sortColumns[filters.sortBy ?? 'score'] ?? 'l.score';
    const sortDir = filters.sortDir === 'asc' ? 'ASC' : 'DESC';

    const page = Math.max(1, filters.page ?? 1);
    const pageSize = Math.max(1, Math.min(200, filters.pageSize ?? 25));
    const offset = (page - 1) * pageSize;

    const countRow = this.db
      .prepare(`SELECT COUNT(*) AS total FROM leads l ${whereSql}`)
      .get(...params) as Row;
    const total = Number(countRow.total ?? 0);

    const rows = this.db
      .prepare(`
        SELECT l.*
        FROM leads l
        ${whereSql}
        ORDER BY ${sortCol} ${sortDir}, l.reviews_count DESC, l.id DESC
        LIMIT ? OFFSET ?
      `)
      .all(...params, pageSize, offset) as Row[];

    const cityRows = this.db
      .prepare("SELECT DISTINCT city FROM leads WHERE city IS NOT NULL AND city != '' ORDER BY city ASC")
      .all() as Row[];
    const categoryRows = this.db
      .prepare(
        "SELECT DISTINCT category FROM leads WHERE category IS NOT NULL AND category != '' ORDER BY category ASC",
      )
      .all() as Row[];

    return {
      items: this.hydrateLeads(rows),
      total,
      page,
      pageSize,
      cities: cityRows.map((r) => String(r.city)),
      categories: categoryRows.map((r) => String(r.category)),
    };
  }

  getDashboardStats(): DashboardStats {
    const totalRow = this.db.prepare('SELECT COUNT(*) AS c FROM leads').get() as Row;
    const auditedRow = this.db.prepare('SELECT COUNT(*) AS c FROM lead_audits').get() as Row;
    const insightRow = this.db.prepare('SELECT COUNT(*) AS c FROM lead_insights').get() as Row;
    const hotRow = this.db
      .prepare("SELECT COUNT(*) AS c FROM leads WHERE score >= 60 AND crm_status IN ('NEW', 'ANALYZED')")
      .get() as Row;
    const overdueRow = this.db
      .prepare(`
        SELECT COUNT(*) AS c FROM leads
        WHERE next_followup_at IS NOT NULL
          AND next_followup_at <= ?
          AND crm_status NOT IN ('WON', 'DISCARDED')
      `)
      .get(nowIso()) as Row;
    const activeJobsRow = this.db
      .prepare("SELECT COUNT(*) AS c FROM search_jobs WHERE status IN ('QUEUED', 'RUNNING')")
      .get() as Row;

    const byCrmStatus = Object.fromEntries(CRM_STATUSES.map((s) => [s, 0])) as Record<CrmStatus, number>;
    for (const row of this.db.prepare('SELECT crm_status, COUNT(*) AS c FROM leads GROUP BY crm_status').all() as Row[]) {
      const k = String(row.crm_status) as CrmStatus;
      if (k in byCrmStatus) byCrmStatus[k] = Number(row.c);
    }

    const byOpportunity = Object.fromEntries(OPPORTUNITY_TYPES.map((o) => [o, 0])) as Record<
      OpportunityType,
      number
    >;
    for (const row of this.db
      .prepare('SELECT primary_opportunity, COUNT(*) AS c FROM leads GROUP BY primary_opportunity')
      .all() as Row[]) {
      const k = String(row.primary_opportunity) as OpportunityType;
      if (k in byOpportunity) byOpportunity[k] = Number(row.c);
    }

    const byWebsiteKind = Object.fromEntries(WEBSITE_KINDS.map((w) => [w, 0])) as Record<
      WebsiteKind,
      number
    >;
    for (const row of this.db
      .prepare('SELECT website_kind, COUNT(*) AS c FROM leads GROUP BY website_kind')
      .all() as Row[]) {
      const k = String(row.website_kind) as WebsiteKind;
      if (k in byWebsiteKind) byWebsiteKind[k] = Number(row.c);
    }

    const topHotRows = this.db
      .prepare(`
        SELECT * FROM leads
        WHERE crm_status IN ('NEW', 'ANALYZED')
        ORDER BY score DESC, reviews_count DESC
        LIMIT 8
      `)
      .all() as Row[];

    return {
      totalLeads: Number(totalRow.c ?? 0),
      auditedLeads: Number(auditedRow.c ?? 0),
      leadsWithInsight: Number(insightRow.c ?? 0),
      hotLeadsUncontacted: Number(hotRow.c ?? 0),
      overdueFollowups: Number(overdueRow.c ?? 0),
      activeJobs: Number(activeJobsRow.c ?? 0),
      byCrmStatus,
      byOpportunity,
      byWebsiteKind,
      topHotLeads: this.hydrateLeads(topHotRows),
      recentJobs: this.listJobs(5),
    };
  }

  // ==================== INTERNAL HYDRATION ====================

  private getAuditByLeadId(leadId: number): LeadAudit | null {
    const row = this.db
      .prepare('SELECT * FROM lead_audits WHERE lead_id = ?')
      .get(leadId) as Row | undefined;
    return row ? this.mapAuditRow(row) : null;
  }

  private getInsightByLeadId(leadId: number): LeadInsight | null {
    const row = this.db
      .prepare('SELECT * FROM lead_insights WHERE lead_id = ?')
      .get(leadId) as Row | undefined;
    return row ? this.mapInsightRow(row) : null;
  }

  private getDossierByLeadId(leadId: number): LeadDossier | null {
    const row = this.db
      .prepare('SELECT * FROM lead_dossiers WHERE lead_id = ?')
      .get(leadId) as Row | undefined;
    return row ? this.mapDossierRow(row) : null;
  }

  private getPricingByLeadId(leadId: number): LeadPricing | null {
    const row = this.db
      .prepare('SELECT * FROM lead_pricing WHERE lead_id = ?')
      .get(leadId) as Row | undefined;
    return row ? this.mapPricingRow(row) : null;
  }

  private hydrateLeads(rows: Row[]): Lead[] {
    if (rows.length === 0) return [];
    const ids = rows.map((r) => Number(r.id));
    const placeholders = ids.map(() => '?').join(', ');

    const auditsMap = new Map<number, LeadAudit>();
    const auditRows = this.db
      .prepare(`SELECT * FROM lead_audits WHERE lead_id IN (${placeholders})`)
      .all(...ids) as Row[];
    for (const r of auditRows) {
      auditsMap.set(Number(r.lead_id), this.mapAuditRow(r));
    }

    const insightsMap = new Map<number, LeadInsight>();
    const insightRows = this.db
      .prepare(`SELECT * FROM lead_insights WHERE lead_id IN (${placeholders})`)
      .all(...ids) as Row[];
    for (const r of insightRows) {
      insightsMap.set(Number(r.lead_id), this.mapInsightRow(r));
    }

    const dossiersMap = new Map<number, LeadDossier>();
    const dossierRows = this.db
      .prepare(`SELECT * FROM lead_dossiers WHERE lead_id IN (${placeholders})`)
      .all(...ids) as Row[];
    for (const r of dossierRows) {
      dossiersMap.set(Number(r.lead_id), this.mapDossierRow(r));
    }

    const pricingMap = new Map<number, LeadPricing>();
    const pricingRows = this.db
      .prepare(`SELECT * FROM lead_pricing WHERE lead_id IN (${placeholders})`)
      .all(...ids) as Row[];
    for (const r of pricingRows) {
      pricingMap.set(Number(r.lead_id), this.mapPricingRow(r));
    }

    const tagsMap = new Map<number, string[]>();
    const tagRows = this.db
      .prepare(`SELECT lead_id, tag FROM job_leads WHERE lead_id IN (${placeholders}) ORDER BY created_at DESC`)
      .all(...ids) as Row[];
    for (const r of tagRows) {
      const lid = Number(r.lead_id);
      const list = tagsMap.get(lid) ?? [];
      const tag = String(r.tag);
      if (!list.includes(tag)) list.push(tag);
      tagsMap.set(lid, list);
    }

    return rows.map((row) => {
      const id = Number(row.id);
      return {
        id,
        externalKey: String(row.external_key),
        name: String(row.name),
        category: row.category ? String(row.category) : null,
        city: row.city ? String(row.city) : null,
        address: row.address ? String(row.address) : null,
        phone: row.phone ? String(row.phone) : null,
        whatsappUrl: row.whatsapp_url ? String(row.whatsapp_url) : null,
        websiteUrl: row.website_url ? String(row.website_url) : null,
        mapsUrl: row.maps_url ? String(row.maps_url) : null,
        rating: row.rating === null || row.rating === undefined ? null : Number(row.rating),
        reviewsCount: Number(row.reviews_count ?? 0),
        priceLevel: row.price_level ? String(row.price_level) : null,
        businessStatus: row.business_status ? String(row.business_status) : null,
        openingHours: row.opening_hours ? String(row.opening_hours) : null,
        websiteKind: String(row.website_kind) as WebsiteKind,
        score: Number(row.score ?? 0),
        scoreReasons: safeJsonParse<ScoreReason[]>(row.score_reasons_json, []),
        primaryOpportunity: String(row.primary_opportunity) as OpportunityType,
        crmStatus: String(row.crm_status) as CrmStatus,
        notes: String(row.notes ?? ''),
        nextFollowupAt: row.next_followup_at ? String(row.next_followup_at) : null,
        tags: tagsMap.get(id) ?? [],
        createdAt: String(row.created_at),
        updatedAt: String(row.updated_at),
        audit: auditsMap.get(id) ?? null,
        insight: insightsMap.get(id) ?? null,
        dossier: dossiersMap.get(id) ?? null,
        pricing: pricingMap.get(id) ?? null,
      };
    });
  }

  private mapJobRow(row: Row): SearchJob {
    return {
      id: Number(row.id),
      query: String(row.query),
      location: String(row.location),
      maxResults: Number(row.max_results),
      collectReviews: Boolean(row.collect_reviews),
      autoAudit: Boolean(row.auto_audit),
      autoInsight: Boolean(row.auto_insight),
      status: String(row.status) as JobStatus,
      foundCount: Number(row.found_count ?? 0),
      savedCount: Number(row.saved_count ?? 0),
      auditedCount: Number(row.audited_count ?? 0),
      insightCount: Number(row.insight_count ?? 0),
      progressPercent: Number(row.progress_percent ?? 0),
      currentStep: String(row.current_step ?? ''),
      errorMessage: row.error_message ? String(row.error_message) : null,
      logs: safeJsonParse<JobLogEntry[]>(row.logs_json, []),
      createdAt: String(row.created_at),
      startedAt: row.started_at ? String(row.started_at) : null,
      finishedAt: row.finished_at ? String(row.finished_at) : null,
    };
  }

  private mapAuditRow(row: Row): LeadAudit {
    return {
      id: Number(row.id),
      leadId: Number(row.lead_id),
      websiteKind: String(row.website_kind) as WebsiteKind,
      socialPlatform: row.social_platform ? String(row.social_platform) : null,
      finalUrl: row.final_url ? String(row.final_url) : null,
      httpStatus: row.http_status === null || row.http_status === undefined ? null : Number(row.http_status),
      isReachable: Boolean(row.is_reachable),
      hasSsl: Boolean(row.has_ssl),
      isMobileFriendly: Boolean(row.is_mobile_friendly),
      responseTimeMs:
        row.response_time_ms === null || row.response_time_ms === undefined
          ? null
          : Number(row.response_time_ms),
      pageTitle: row.page_title ? String(row.page_title) : null,
      metaDescription: row.meta_description ? String(row.meta_description) : null,
      hasWhatsappCta: Boolean(row.has_whatsapp_cta),
      hasContactForm: Boolean(row.has_contact_form),
      hasBookingSystem: Boolean(row.has_booking_system),
      bookingProvider: row.booking_provider ? String(row.booking_provider) : null,
      hasAnalyticsOrPixel: Boolean(row.has_analytics_or_pixel),
      analyticsTools: safeJsonParse<string[]>(row.analytics_tools_json, []),
      hasChatWidget: Boolean(row.has_chat_widget),
      detectedTech: safeJsonParse<string[]>(row.detected_tech_json, []),
      copyrightYear:
        row.copyright_year === null || row.copyright_year === undefined
          ? null
          : Number(row.copyright_year),
      extractedEmails: safeJsonParse<string[]>(row.extracted_emails_json, []),
      extractedSocials: safeJsonParse<string[]>(row.extracted_socials_json, []),
      pagespeedMobile:
        row.pagespeed_mobile === null || row.pagespeed_mobile === undefined
          ? null
          : Number(row.pagespeed_mobile),
      pagespeedSeo:
        row.pagespeed_seo === null || row.pagespeed_seo === undefined
          ? null
          : Number(row.pagespeed_seo),
      ownerRepliesToReviews:
        row.owner_replies_to_reviews === null || row.owner_replies_to_reviews === undefined
          ? null
          : Boolean(row.owner_replies_to_reviews),
      reviewPainSignals: safeJsonParse<string[]>(row.review_pain_signals_json, []),
      reviewsSample: safeJsonParse<ReviewSample[]>(row.reviews_sample_json, []),
      issues: safeJsonParse<string[]>(row.issues_json, []),
      positiveSignals: safeJsonParse<string[]>(row.positive_signals_json, []),
      errorMessage: row.error_message ? String(row.error_message) : null,
      auditedAt: String(row.audited_at),
    };
  }

  private mapInsightRow(row: Row): LeadInsight {
    return {
      id: Number(row.id),
      leadId: Number(row.lead_id),
      recommendedService: String(row.recommended_service) as OpportunityType,
      recommendedServiceLabel: String(row.recommended_service_label),
      prioritySummary: String(row.priority_summary),
      painPoints: safeJsonParse<string[]>(row.pain_points_json, []),
      opportunityHighlights: safeJsonParse<string[]>(row.opportunity_highlights_json, []),
      pitchAngle: String(row.pitch_angle),
      whatsappMessage: String(row.whatsapp_message),
      inPersonScript: String(row.in_person_script),
      modelUsed: String(row.model_used),
      createdAt: String(row.created_at),
    };
  }

  private mapDossierRow(row: Row): LeadDossier {
    return {
      id: Number(row.id),
      leadId: Number(row.lead_id),
      folderName: String(row.folder_name),
      anchorWhatsappMessage: String(row.anchor_whatsapp_message),
      includeSitePreview: Boolean(row.include_site_preview),
      includeAutomationFlow: Boolean(row.include_automation_flow),
      includeReviewReplies: Boolean(row.include_review_replies),
      plan: safeJsonParse<DossierPlan>(row.plan_json, {
        headline: '',
        executiveSummary: '',
        currentStrengths: [],
        missedOpportunities: [],
        actionPlan: [],
        googleTips: [],
        reviewReplies: [],
        siteBlueprint: null,
        automationFlow: null,
        deliveryMessage: '',
        followupMessage: '',
      }),
      files: safeJsonParse<DossierFileInfo[]>(row.files_json, []),
      modelUsed: String(row.model_used),
      createdAt: String(row.created_at),
    };
  }

  private mapPricingRow(row: Row): LeadPricing {
    return {
      id: Number(row.id),
      leadId: Number(row.lead_id),
      positioning: String(row.positioning) as PricingPositioning,
      folderName: String(row.folder_name),
      recommendation: safeJsonParse<PricingRecommendation>(row.recommendation_json, {
        regionLabel: '',
        marketContext: '',
        estimatedClientTicket: '',
        roiArgument: '',
        models: [],
        itemizedBreakdown: [],
        objectionHandlers: [],
        proposalWhatsappMessage: '',
        negotiationTips: [],
      }),
      files: safeJsonParse<DossierFileInfo[]>(row.files_json, []),
      modelUsed: String(row.model_used),
      createdAt: String(row.created_at),
    };
  }
}
