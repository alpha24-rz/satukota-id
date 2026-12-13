export type UserRole = 'WALIDATA' | 'OPD_OPERATOR';

export interface UserPermissions {
  allowed_tabs: ('verval' | 'connector' | 'map' | 'system')[];
  allowed_verval_views: VervalAgencyCode[];
  default_verval_view: VervalAgencyCode;
  allowed_upload_agencies: string[];
  can_reveal_pii: boolean;
  can_manage_policies: boolean;
  can_use_mcp: boolean;
  can_config_ai: boolean;
  can_reset_demo: boolean;
  can_resolve_conflicts: boolean;
}

export interface AuthUser {
  id: number;
  username: string;
  full_name: string;
  title: string;
  role: UserRole;
  role_label: string;
  agency_code: string | null;
  agency_name: string;
  permissions: UserPermissions;
  last_login_at: string | null;
}

export interface LoginResponse {
  access_token: string;
  token_type: string;
  user: AuthUser;
}

export interface DemoAccountOption {
  username: string;
  full_name: string;
  title: string;
  role: UserRole;
  role_label: string;
  agency_code: string | null;
}

export interface AIStatus {
  mode: 'COLAB_REMOTE' | 'LOCAL_FALLBACK';
  online: boolean;
  colab_url: string;
  engine_label: string;
  model: string;
  llm_model?: string | null;
  device: string;
  gpu_name?: string | null;
  vram_gb?: number | null;
  embedding_dim?: number | null;
  last_error?: string | null;
}

export interface AgencyInfo {
  code: string;
  name: string;
  short_name: string;
  domain: string;
  color: string;
  description: string;
  sync_status: 'CONNECTED' | 'PENDING_SYNC' | 'NEEDS_REVIEW';
  data_quality_score: number;
  completeness_score: number;
  consistency_score: number;
  timeliness_score: number;
  total_records: number;
  last_synced_at: string | null;
  sample_file?: string | null;
}

export interface KecamatanProfile {
  kecamatan_code: string;
  kecamatan_name: string;
  lat: number;
  lng: number;
  population: number;
  connected_opds: string[];
  connected_opd_count: number;
  compound_risk_score: number;
  risk_level: 'KRITIS' | 'TINGGI' | 'SEDANG' | 'RENDAH' | 'BELUM';
  is_compound_zone: boolean;
  high_risk_agencies: string[];
  open_conflict_count: number;
  breakdown: {
    infra_risk: number;
    env_risk: number;
    health_risk: number;
    social_risk: number;
  };
  summaries: {
    PU: string;
    DLH: string;
    DINKES: string;
    SOCIAL: string;
  };
  metrics: {
    dbd_cases: number;
    diare_cases: number;
    pu_points: number;
    dlh_tps: number;
    dinsos_recipients: number;
    capil_records: number;
  };
}

export interface JointRecommendation {
  kecamatan_code: string;
  kecamatan_name: string;
  compound_risk_score: number;
  risk_level: string;
  involved_agencies: string[];
  title: string;
  correlation_insight: string;
  recommended_actions: string[];
}

export interface DashboardOverview {
  kpis: {
    connected_agencies: number;
    total_agencies: number;
    total_canonical_records: number;
    interoperability_score: number;
    average_data_quality: number;
    open_conflicts: number;
    resolved_conflicts: number;
    compound_risk_zones: number;
  };
  agencies: AgencyInfo[];
  kecamatan_profiles: KecamatanProfile[];
  joint_recommendations: JointRecommendation[];
  ai_status: AIStatus;
}

export interface MapMarker {
  id: number;
  agency_code: string;
  record_type: string;
  kecamatan_code: string;
  kecamatan_name: string;
  kelurahan_name: string;
  label: string;
  indicator_name: string;
  metric_value: number | null;
  secondary_metric: number | null;
  severity_level: string;
  status_label: string;
  lat: number;
  lng: number;
  notes: string;
}

export interface MapDataResponse {
  kecamatan_profiles: KecamatanProfile[];
  joint_recommendations: JointRecommendation[];
  markers: MapMarker[];
}

export interface SchemaMappingSuggestion {
  source_column: string;
  target_field: string;
  target_label: string;
  confidence: number;
  top_3: { field: string; label: string; confidence: number }[];
  reason: string;
}

export interface IngestionPreviewResponse {
  agency_code: string;
  filename: string;
  row_count: number;
  headers: string[];
  ai_engine: string;
  latency_ms: number;
  suggested_mappings: SchemaMappingSuggestion[];
  canonical_fields: { field: string; label: string }[];
  preview_rows: Record<string, string>[];
  all_rows: Record<string, string>[];
}

export interface CommitIngestionResponse {
  job_code: string;
  agency_code: string;
  filename: string;
  mapped_row_count: number;
  normalized_wilayah_count: number;
  normalized_examples: { raw: string; standardized: string; confidence: number }[];
  conflicts_created: number;
  conflict_summaries: { conflict_code: string; conflict_type: string; severity: string; summary: string }[];
  ai_engine_used: string;
  latency_ms: number;
}

export interface IngestionJobItem {
  id: number;
  job_code: string;
  agency_code: string;
  source_type: string;
  filename: string;
  raw_row_count: number;
  mapped_row_count: number;
  normalized_wilayah_count: number;
  conflicts_created: number;
  ai_engine_used: string;
  latency_ms: number;
  status: string;
  created_at: string;
}

export interface ConflictItem {
  id: number;
  conflict_code: string;
  conflict_type: string;
  severity: 'KRITIS' | 'TINGGI' | 'SEDANG' | 'RENDAH';
  agency_a_code: string;
  agency_b_code: string;
  similarity_score: number;
  kecamatan_code: string;
  kecamatan_name: string;
  summary: string;
  detail_comparison: {
    record_a?: Record<string, unknown>;
    record_b?: Record<string, unknown>;
    ai_explanation?: string;
  };
  resolution_status: 'OPEN' | 'VERIFIED_SYNCED' | 'SENT_TO_OPD' | 'DISMISSED';
  steward_note: string;
  created_at: string;
  resolved_at: string | null;
}

export interface PolicyItem {
  id: number;
  provider_agency: string;
  consumer_agency: string;
  dataset_scope: string;
  pii_masked: boolean;
  allowed_fields: string[];
  purpose: string;
  is_active: boolean;
}

export interface AuditLogItem {
  id: number;
  actor_role: string;
  actor_agency: string;
  target_agency: string;
  action_type: string;
  resource_summary: string;
  pii_masked: boolean;
  record_count: number;
  status: string;
  created_at: string;
}

export interface ExchangeSimulationResponse {
  allowed: boolean;
  status: string;
  reason?: string;
  policy: {
    id: number;
    provider_agency: string;
    consumer_agency: string;
    dataset_scope: string;
    pii_masked: boolean;
    effective_masked: boolean;
    purpose: string;
    allowed_fields: string[];
  } | null;
  pii_masked: boolean;
  record_count: number;
  records: Record<string, unknown>[];
}

export interface AIMetricsResponse {
  status: AIStatus;
  metrics: {
    engine: string;
    model_name: string;
    device: string;
    embedding_dim: number | null;
    schema_mapping_accuracy: number;
    schema_mapping_samples: number;
    wilayah_resolution_accuracy: number;
    wilayah_samples: number;
    entity_resolution_precision: number;
    entity_resolution_recall: number;
    entity_resolution_f1: number;
    entity_resolution_samples: number;
  };
}

export interface SearchResponse {
  query: string;
  engine: string;
  latency_ms: number;
  results: {
    id: string;
    score: number;
    metadata: Record<string, unknown>;
  }[];
}

export interface SkpdRankingItem extends AgencyInfo {
  kode_skpd: string;
  tematik: string;
  fokus_paket: string;
  paket_count: number;
  total_pagu: number;
  total_inputan_dpa: number;
  selisih: number;
  realisasi_keuangan: number;
  persen_keuangan: number;
  persen_fisik: number;
  open_conflict_count: number;
  triwulan: {
    keuangan: number[];
    fisik: number[];
    kualitas_data: number[];
  };
}

export interface BudgetGapItem {
  kecamatan_code: string;
  kecamatan_name: string;
  compound_risk_score: number;
  gap_priority_score: number;
  risk_level: string;
  connected_opds: string[];
  missing_opds_hint: string[];
  linked_budget_issues: {
    agency: string;
    realisasi_keuangan_pct: number;
    field_risk: number;
    status: string;
    detail: string;
  }[];
  recommended_joint_actions: string[];
  headline: string;
}

export interface EmonevDashboardData {
  tahun: number;
  kpis: DashboardOverview['kpis'] & {
    total_program: number;
    total_kegiatan: number;
    total_sub_kegiatan: number;
    total_paket: number;
  };
  apbd: {
    total_apbd: number;
    total_inputan_dpa: number;
    selisih: number;
    rrk_status: string;
    total_realisasi_keuangan: number;
    persen_keuangan: number;
    persen_fisik: number;
    persen_kinerja: number;
    kategori_kinerja: { label: string; color: string };
  };
  charts: {
    sumber_dana: { label: string; total: number; persen: number }[];
    jenis_belanja: { label: string; total: number; persen: number }[];
    distribusi_opd: {
      label: string;
      code: string;
      total: number;
      persen: number;
      color: string;
      sync_status: string;
    }[];
    realisasi_tematik: {
      agency_code: string;
      nama_tematik: string;
      total_pagu_miliar: number;
      total_realisasi_miliar: number;
      persen_keuangan: number;
      sync_status: string;
      data_quality_score: number;
    }[];
    alokasi_kecamatan: {
      total_semua_paket: number;
      items: {
        kecamatan_code: string;
        nama: string;
        total_paket: number;
        persentase: number;
        total_anggaran: number;
        connected_opd_count: number;
        compound_risk_score: number;
        risk_level: string;
      }[];
    };
  };
  agencies: AgencyInfo[];
  skpd_ranking: SkpdRankingItem[];
  kecamatan_profiles: KecamatanProfile[];
  joint_recommendations: JointRecommendation[];
  budget_vs_field_gaps: BudgetGapItem[];
  narrative_points: string[];
  ai_intelligence: {
    city_risk_score: number;
    ontime_probability: number;
    anomaly_count: number;
    expert_recommendations: { level: string; title: string; message: string }[];
    pattern_anomalies: { code: string; severity: string; text: string }[];
    ml_summary: string;
  };
  ai_status: AIStatus;
}

export interface McpToolSchema {
  name: string;
  description: string;
  inputSchema: {
    type: string;
    properties: Record<
      string,
      { type: string; description?: string; enum?: string[]; default?: unknown }
    >;
    required: string[];
  };
}

export interface McpManifestResponse {
  server_name: string;
  version: string;
  protocol: string;
  description: string;
  tools: McpToolSchema[];
  resources: { uri: string; name: string; description: string }[];
  prompts: { name: string; description: string }[];
  mcp_client_config: Record<string, unknown>;
}

export interface McpCallResponse {
  jsonrpc: string;
  tool: string;
  caller: string;
  status: string;
  latency_ms: number;
  summary: string;
  result: unknown;
}

export interface McpCallLogItem {
  id: number;
  caller: string;
  tool_name: string;
  arguments: Record<string, unknown>;
  result_summary: string;
  status: string;
  latency_ms: number;
  created_at: string;
}

export type VervalAgencyCode =
  | 'ALL'
  | 'WILAYAH'
  | 'DINSOS'
  | 'DISDUKCAPIL'
  | 'DINKES'
  | 'PU'
  | 'DLH';

export interface VervalKpi {
  key: string;
  label: string;
  value: string;
  tone: 'blue' | 'emerald' | 'rose' | 'amber';
  hint: string;
}

export interface VervalAgencyStatus {
  code: string;
  short_name: string;
  name: string;
  domain: string;
  color: string;
  sync_status: 'CONNECTED' | 'PENDING_SYNC' | 'NEEDS_REVIEW';
  total_records: number;
  data_quality_score: number;
}

export interface VervalConflictDetail {
  id: number;
  conflict_code: string;
  conflict_type: string;
  severity: 'KRITIS' | 'TINGGI' | 'SEDANG' | 'RENDAH';
  agency_a_code: string;
  agency_b_code: string;
  similarity_score: number;
  kecamatan_code: string;
  kecamatan_name: string;
  summary: string;
  resolution_status: 'OPEN' | 'VERIFIED_SYNCED' | 'SENT_TO_OPD' | 'DISMISSED';
  steward_note: string;
  ai_explanation: string;
  record_a: Record<string, unknown>;
  record_b: Record<string, unknown>;
  created_at: string | null;
  resolved_at: string | null;
}

export interface VervalRecordRow {
  id: number;
  agency_code?: string;
  record_type?: string;
  entity_id: string;
  entity_name: string;
  dinsos_name?: string | null;
  capil_name?: string | null;
  kecamatan_code: string;
  kecamatan_name: string;
  kelurahan_name: string;
  address: string;
  indicator_name?: string;
  metric_value?: number | null;
  secondary_metric?: number | null;
  severity_level?: string;
  status_label?: string;
  notes?: string;
  recorded_at?: string;
  // Cross-OPD reconciled fields (agency === 'ALL' -> NIK level)
  dinsos_program?: string;
  dinsos_status?: string;
  capil_status?: string;
  capil_notes?: string;
  verdict?:
    | 'SALAH_SASARAN'
    | 'DUPLIKAT'
    | 'TERSINKRON'
    | 'VALID'
    | 'PERLU_CEK_DINSOS'
    | 'MENUNGGU_DINSOS'
    | 'MENUNGGU_CAPIL';
  verdict_label?: string;
  ai_similarity?: number | null;
  // Cross-OPD Wilayah fields (agency === 'WILAYAH' -> BPS Kecamatan level)
  pu_summary?: string;
  pu_severity?: string;
  dlh_summary?: string;
  dlh_severity?: string;
  dinkes_summary?: string;
  dinkes_severity?: string;
  dinsos_summary?: string;
  open_conflict_count?: number;
  compound_risk_score?: number;
  risk_level?: 'KRITIS' | 'TINGGI' | 'SEDANG' | 'RENDAH' | 'BELUM';
  connected_opds?: string[];
  filter_bucket: 'BERMASALAH' | 'PRIORITAS' | 'TERSINKRON' | 'VALID';
  conflict: VervalConflictDetail | null;
}

export interface VervalResponse {
  agency: VervalAgencyCode;
  title: string;
  subtitle: string;
  sync_status: 'CONNECTED' | 'PENDING_SYNC' | 'NEEDS_REVIEW' | 'PARTIAL';
  is_pii_domain: boolean;
  pii_masked: boolean;
  connected_agencies_count: number;
  total_agencies_count: number;
  agency_statuses: VervalAgencyStatus[];
  kpis: VervalKpi[];
  records: VervalRecordRow[];
  other_conflicts: VervalConflictDetail[];
}



