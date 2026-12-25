export const CRM_STATUSES = [
  'NEW',
  'ANALYZED',
  'CONTACTED',
  'REPLIED',
  'MEETING',
  'PROPOSAL',
  'WON',
  'DISCARDED',
] as const;

export type CrmStatus = (typeof CRM_STATUSES)[number];

export const CRM_STATUS_LABELS: Record<CrmStatus, string> = {
  NEW: 'Novo',
  ANALYZED: 'Analisado',
  CONTACTED: 'Contatado',
  REPLIED: 'Respondeu',
  MEETING: 'Reunião',
  PROPOSAL: 'Proposta',
  WON: 'Fechado',
  DISCARDED: 'Descartado',
};

export const OPPORTUNITY_TYPES = [
  'SITE',
  'REDESIGN',
  'AUTOMATION',
  'LOCAL_PRESENCE',
  'FULL_PACKAGE',
  'LOW_PRIORITY',
] as const;

export type OpportunityType = (typeof OPPORTUNITY_TYPES)[number];

export const OPPORTUNITY_LABELS: Record<OpportunityType, string> = {
  SITE: 'Criação de Site',
  REDESIGN: 'Redesign + Conversão',
  AUTOMATION: 'Automação / WhatsApp',
  LOCAL_PRESENCE: 'Presença Local (Maps)',
  FULL_PACKAGE: 'Site + Automação',
  LOW_PRIORITY: 'Baixa Prioridade',
};

export const WEBSITE_KINDS = ['NONE', 'SOCIAL_ONLY', 'AGGREGATOR', 'WEBSITE'] as const;

export type WebsiteKind = (typeof WEBSITE_KINDS)[number];

export const WEBSITE_KIND_LABELS: Record<WebsiteKind, string> = {
  NONE: 'Sem site',
  SOCIAL_ONLY: 'Só rede social / bio',
  AGGREGATOR: 'Agregador / cardápio',
  WEBSITE: 'Site próprio',
};

export const JOB_STATUSES = ['QUEUED', 'RUNNING', 'COMPLETED', 'CANCELLED', 'FAILED'] as const;

export type JobStatus = (typeof JOB_STATUSES)[number];

export interface ReviewSample {
  author: string;
  rating: number | null;
  text: string;
  dateText: string | null;
  ownerReplied: boolean;
}

export interface ScoreReason {
  label: string;
  points: number;
  category: 'vitality' | 'website' | 'automation' | 'marketing';
}

export interface LeadAudit {
  id: number;
  leadId: number;
  websiteKind: WebsiteKind;
  socialPlatform: string | null;
  finalUrl: string | null;
  httpStatus: number | null;
  isReachable: boolean;
  hasSsl: boolean;
  isMobileFriendly: boolean;
  responseTimeMs: number | null;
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
  pagespeedMobile: number | null;
  pagespeedSeo: number | null;
  ownerRepliesToReviews: boolean | null;
  reviewPainSignals: string[];
  reviewsSample: ReviewSample[];
  issues: string[];
  positiveSignals: string[];
  errorMessage: string | null;
  auditedAt: string;
}

export interface LeadInsight {
  id: number;
  leadId: number;
  recommendedService: OpportunityType;
  recommendedServiceLabel: string;
  prioritySummary: string;
  painPoints: string[];
  opportunityHighlights: string[];
  pitchAngle: string;
  whatsappMessage: string;
  inPersonScript: string;
  modelUsed: string;
  createdAt: string;
}

export interface DossierActionStep {
  title: string;
  description: string;
  expectedImpact: string;
}

export interface DossierReviewReply {
  author: string;
  originalSnippet: string;
  suggestedReply: string;
}

export interface DossierWhatsappTurn {
  sender: 'client' | 'bot';
  text: string;
  delayLabel?: string;
}

export interface DossierAutomationStep {
  step: string;
  detail: string;
}

export interface DossierSiteBlueprint {
  palette: 'rose' | 'teal' | 'amber' | 'terracotta' | 'navy' | 'indigo';
  tagline: string;
  heroTitle: string;
  heroSubtitle: string;
  ctaLabel: string;
  services: Array<{ title: string; description: string }>;
  highlights: string[];
  aboutText: string;
}

export interface DossierPlan {
  headline: string;
  executiveSummary: string;
  currentStrengths: string[];
  missedOpportunities: Array<{ title: string; businessImpact: string }>;
  actionPlan: DossierActionStep[];
  googleTips: string[];
  reviewReplies: DossierReviewReply[];
  siteBlueprint: DossierSiteBlueprint | null;
  automationFlow: {
    title: string;
    subtitle: string;
    conversation: DossierWhatsappTurn[];
    steps: DossierAutomationStep[];
  } | null;
  deliveryMessage: string;
  followupMessage: string;
}

export interface DossierFileInfo {
  name: string;
  label: string;
  mimeType: string;
  sizeBytes: number;
  kind: 'pdf' | 'html' | 'image' | 'markdown';
}

export interface LeadDossier {
  id: number;
  leadId: number;
  folderName: string;
  anchorWhatsappMessage: string;
  includeSitePreview: boolean;
  includeAutomationFlow: boolean;
  includeReviewReplies: boolean;
  plan: DossierPlan;
  files: DossierFileInfo[];
  modelUsed: string;
  createdAt: string;
}

export interface GenerateDossierInput {
  whatsappMessage?: string;
  includeSitePreview?: boolean;
  includeAutomationFlow?: boolean;
  includeReviewReplies?: boolean;
}

export type PricingPositioning = 'ENTRY' | 'MARKET' | 'PREMIUM';

export type PricingModelKind = 'ONE_TIME' | 'SUBSCRIPTION' | 'HYBRID' | 'ENTRY_DOOR';

export interface PricingModelOption {
  kind: PricingModelKind;
  name: string;
  badge: string;
  recommended: boolean;
  setupPriceBrl: number;
  monthlyPriceBrl: number;
  suggestedRangeText: string;
  paymentTerms: string;
  minimumTermMonths: number | null;
  deliverables: string[];
  prosForSeller: string;
  bestWhen: string;
}

export interface PricingLineItem {
  item: string;
  billing: 'unico' | 'mensal';
  regionalMinBrl: number;
  regionalMaxBrl: number;
  suggestedBrl: number;
  rationale: string;
}

export interface PricingObjection {
  objection: string;
  response: string;
}

export interface PricingRecommendation {
  regionLabel: string;
  marketContext: string;
  estimatedClientTicket: string;
  roiArgument: string;
  models: PricingModelOption[];
  itemizedBreakdown: PricingLineItem[];
  objectionHandlers: PricingObjection[];
  proposalWhatsappMessage: string;
  negotiationTips: string[];
}

export interface LeadPricing {
  id: number;
  leadId: number;
  positioning: PricingPositioning;
  folderName: string;
  recommendation: PricingRecommendation;
  files: DossierFileInfo[];
  modelUsed: string;
  createdAt: string;
}

export interface GeneratePricingInput {
  positioning?: PricingPositioning;
  customScope?: string;
}

export interface Lead {
  id: number;
  externalKey: string;
  name: string;
  category: string | null;
  city: string | null;
  address: string | null;
  phone: string | null;
  whatsappUrl: string | null;
  websiteUrl: string | null;
  mapsUrl: string | null;
  rating: number | null;
  reviewsCount: number;
  priceLevel: string | null;
  businessStatus: string | null;
  openingHours: string | null;
  websiteKind: WebsiteKind;
  score: number;
  scoreReasons: ScoreReason[];
  primaryOpportunity: OpportunityType;
  crmStatus: CrmStatus;
  notes: string;
  nextFollowupAt: string | null;
  tags: string[];
  createdAt: string;
  updatedAt: string;
  audit: LeadAudit | null;
  insight: LeadInsight | null;
  dossier: LeadDossier | null;
  pricing: LeadPricing | null;
}

export interface JobLogEntry {
  timestamp: string;
  level: 'info' | 'warn' | 'error';
  message: string;
}

export interface SearchJob {
  id: number;
  query: string;
  location: string;
  maxResults: number;
  collectReviews: boolean;
  autoAudit: boolean;
  autoInsight: boolean;
  status: JobStatus;
  foundCount: number;
  savedCount: number;
  auditedCount: number;
  insightCount: number;
  progressPercent: number;
  currentStep: string;
  errorMessage: string | null;
  logs: JobLogEntry[];
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
}

export interface ScoringWeights {
  activeBusiness: number;
  goodRating: number;
  noWebsite: number;
  socialOnlyWebsite: number;
  brokenOrSlowWebsite: number;
  noSslOrMobile: number;
  noWhatsappOrBooking: number;
  automationPainInReviews: number;
  hasAdsOrPixel: number;
  highReviewVolume: number;
}

export const DEFAULT_SCORING_WEIGHTS: ScoringWeights = {
  activeBusiness: 15,
  goodRating: 10,
  noWebsite: 30,
  socialOnlyWebsite: 25,
  brokenOrSlowWebsite: 24,
  noSslOrMobile: 16,
  noWhatsappOrBooking: 15,
  automationPainInReviews: 20,
  hasAdsOrPixel: 10,
  highReviewVolume: 10,
};

export interface SellerProfile {
  sellerName: string;
  agencyName: string;
  cityBase: string;
  servicesOffered: string;
  toneOfVoice: string;
}

export const DEFAULT_SELLER_PROFILE: SellerProfile = {
  sellerName: 'Consultor Digital',
  agencyName: '',
  cityBase: 'Presidente Prudente - SP',
  servicesOffered:
    'Criação de sites e landing pages de alta conversão, otimização de Google Meu Negócio e automações de atendimento/agendamento no WhatsApp',
  toneOfVoice:
    'Direto, respeitoso, consultivo e local — sem parecer mensagem robotizada ou spam de agência genérica',
};

export interface AppSettings {
  llmBaseUrl: string;
  llmApiKey: string;
  llmModel: string;
  llmAutoMinScore: number;
  enablePagespeed: boolean;
  pagespeedApiKey: string;
  sellerProfile: SellerProfile;
  scoringWeights: ScoringWeights;
}

export interface LeadFilters {
  search?: string;
  city?: string;
  category?: string;
  crmStatus?: CrmStatus | 'ALL';
  opportunity?: OpportunityType | 'ALL';
  websiteKind?: WebsiteKind | 'ALL';
  minScore?: number;
  minReviews?: number;
  hasPhone?: boolean;
  hasInsight?: boolean;
  jobId?: number;
  sortBy?: 'score' | 'reviews_count' | 'rating' | 'updated_at' | 'created_at' | 'name';
  sortDir?: 'asc' | 'desc';
  page?: number;
  pageSize?: number;
}

export interface PaginatedLeads {
  items: Lead[];
  total: number;
  page: number;
  pageSize: number;
  cities: string[];
  categories: string[];
}

export interface DashboardStats {
  totalLeads: number;
  auditedLeads: number;
  leadsWithInsight: number;
  hotLeadsUncontacted: number;
  overdueFollowups: number;
  activeJobs: number;
  byCrmStatus: Record<CrmStatus, number>;
  byOpportunity: Record<OpportunityType, number>;
  byWebsiteKind: Record<WebsiteKind, number>;
  topHotLeads: Lead[];
  recentJobs: SearchJob[];
}

export interface CreateJobInput {
  query: string;
  location: string;
  maxResults: number;
  collectReviews: boolean;
  autoAudit: boolean;
  autoInsight: boolean;
}

export interface CreateManualLeadInput {
  name: string;
  category?: string;
  city?: string;
  address?: string;
  phone?: string;
  websiteUrl?: string;
  mapsUrl?: string;
  rating?: number | null;
  reviewsCount?: number;
  notes?: string;
  runAudit?: boolean;
}

export interface UpdateLeadInput {
  crmStatus?: CrmStatus;
  notes?: string;
  nextFollowupAt?: string | null;
  phone?: string | null;
  websiteUrl?: string | null;
  category?: string | null;
  city?: string | null;
}

export interface JobEventPayload {
  type: 'job_updated' | 'job_log' | 'lead_updated' | 'heartbeat';
  jobId?: number;
  job?: SearchJob;
  log?: JobLogEntry;
  leadId?: number;
}

export interface LlmModelInfo {
  id: string;
  ownedBy?: string;
}

export interface LlmTestResult {
  ok: boolean;
  latencyMs: number;
  modelsCount: number;
  sampleModels: string[];
  message: string;
}
