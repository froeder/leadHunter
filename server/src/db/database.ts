import { DatabaseSync } from 'node:sqlite';

export function openDatabase(dbPath: string): DatabaseSync {
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA busy_timeout = 5000;');
  runMigrations(db);
  return db;
}

export function runMigrations(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS search_jobs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      query TEXT NOT NULL,
      location TEXT NOT NULL,
      max_results INTEGER NOT NULL DEFAULT 30,
      collect_reviews INTEGER NOT NULL DEFAULT 1,
      auto_audit INTEGER NOT NULL DEFAULT 1,
      auto_insight INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'QUEUED',
      found_count INTEGER NOT NULL DEFAULT 0,
      saved_count INTEGER NOT NULL DEFAULT 0,
      audited_count INTEGER NOT NULL DEFAULT 0,
      insight_count INTEGER NOT NULL DEFAULT 0,
      progress_percent INTEGER NOT NULL DEFAULT 0,
      current_step TEXT NOT NULL DEFAULT 'Aguardando na fila',
      error_message TEXT,
      logs_json TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL,
      started_at TEXT,
      finished_at TEXT
    );

    CREATE TABLE IF NOT EXISTS leads (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      external_key TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      category TEXT,
      city TEXT,
      address TEXT,
      phone TEXT,
      whatsapp_url TEXT,
      website_url TEXT,
      maps_url TEXT,
      rating REAL,
      reviews_count INTEGER NOT NULL DEFAULT 0,
      price_level TEXT,
      business_status TEXT,
      opening_hours TEXT,
      website_kind TEXT NOT NULL DEFAULT 'NONE',
      score INTEGER NOT NULL DEFAULT 0,
      score_reasons_json TEXT NOT NULL DEFAULT '[]',
      primary_opportunity TEXT NOT NULL DEFAULT 'LOW_PRIORITY',
      crm_status TEXT NOT NULL DEFAULT 'NEW',
      notes TEXT NOT NULL DEFAULT '',
      next_followup_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS job_leads (
      job_id INTEGER NOT NULL,
      lead_id INTEGER NOT NULL,
      tag TEXT NOT NULL,
      created_at TEXT NOT NULL,
      PRIMARY KEY (job_id, lead_id),
      FOREIGN KEY (job_id) REFERENCES search_jobs(id) ON DELETE CASCADE,
      FOREIGN KEY (lead_id) REFERENCES leads(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS lead_audits (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      lead_id INTEGER NOT NULL UNIQUE,
      website_kind TEXT NOT NULL DEFAULT 'NONE',
      social_platform TEXT,
      final_url TEXT,
      http_status INTEGER,
      is_reachable INTEGER NOT NULL DEFAULT 0,
      has_ssl INTEGER NOT NULL DEFAULT 0,
      is_mobile_friendly INTEGER NOT NULL DEFAULT 0,
      response_time_ms INTEGER,
      page_title TEXT,
      meta_description TEXT,
      has_whatsapp_cta INTEGER NOT NULL DEFAULT 0,
      has_contact_form INTEGER NOT NULL DEFAULT 0,
      has_booking_system INTEGER NOT NULL DEFAULT 0,
      booking_provider TEXT,
      has_analytics_or_pixel INTEGER NOT NULL DEFAULT 0,
      analytics_tools_json TEXT NOT NULL DEFAULT '[]',
      has_chat_widget INTEGER NOT NULL DEFAULT 0,
      detected_tech_json TEXT NOT NULL DEFAULT '[]',
      copyright_year INTEGER,
      extracted_emails_json TEXT NOT NULL DEFAULT '[]',
      extracted_socials_json TEXT NOT NULL DEFAULT '[]',
      pagespeed_mobile INTEGER,
      pagespeed_seo INTEGER,
      owner_replies_to_reviews INTEGER,
      review_pain_signals_json TEXT NOT NULL DEFAULT '[]',
      reviews_sample_json TEXT NOT NULL DEFAULT '[]',
      issues_json TEXT NOT NULL DEFAULT '[]',
      positive_signals_json TEXT NOT NULL DEFAULT '[]',
      error_message TEXT,
      audited_at TEXT NOT NULL,
      FOREIGN KEY (lead_id) REFERENCES leads(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS lead_insights (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      lead_id INTEGER NOT NULL UNIQUE,
      recommended_service TEXT NOT NULL,
      recommended_service_label TEXT NOT NULL,
      priority_summary TEXT NOT NULL,
      pain_points_json TEXT NOT NULL DEFAULT '[]',
      opportunity_highlights_json TEXT NOT NULL DEFAULT '[]',
      pitch_angle TEXT NOT NULL,
      whatsapp_message TEXT NOT NULL,
      in_person_script TEXT NOT NULL,
      model_used TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (lead_id) REFERENCES leads(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS lead_dossiers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      lead_id INTEGER NOT NULL UNIQUE,
      folder_name TEXT NOT NULL,
      anchor_whatsapp_message TEXT NOT NULL,
      include_site_preview INTEGER NOT NULL DEFAULT 0,
      include_automation_flow INTEGER NOT NULL DEFAULT 0,
      include_review_replies INTEGER NOT NULL DEFAULT 0,
      plan_json TEXT NOT NULL,
      files_json TEXT NOT NULL DEFAULT '[]',
      model_used TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (lead_id) REFERENCES leads(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS lead_pricing (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      lead_id INTEGER NOT NULL UNIQUE,
      positioning TEXT NOT NULL DEFAULT 'MARKET',
      folder_name TEXT NOT NULL,
      recommendation_json TEXT NOT NULL,
      files_json TEXT NOT NULL DEFAULT '[]',
      model_used TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (lead_id) REFERENCES leads(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_leads_score ON leads(score DESC);
    CREATE INDEX IF NOT EXISTS idx_leads_crm_status ON leads(crm_status);
    CREATE INDEX IF NOT EXISTS idx_leads_opportunity ON leads(primary_opportunity);
    CREATE INDEX IF NOT EXISTS idx_leads_city ON leads(city);
    CREATE INDEX IF NOT EXISTS idx_leads_website_kind ON leads(website_kind);
    CREATE INDEX IF NOT EXISTS idx_job_leads_lead ON job_leads(lead_id);
  `);
}
