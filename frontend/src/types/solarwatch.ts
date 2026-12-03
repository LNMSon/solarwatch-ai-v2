export type Toggle = "yes" | "no";
export type Health = "ok" | "stale" | "unavailable";
export type Direction = "rising" | "falling" | "steady" | "unknown";
export type Level = "Quiet" | "Unsettled" | "Active" | "Storm";
export type ForecastStatus = "ok" | "abstained" | "unavailable";
export type Risk = "Low" | "Elevated" | "High";
export type Decision = "alert" | "no_alert";
export type Mode = "prospective" | "backfill";
export type Outcome = "pending" | "unscorable" | "hit" | "miss" | "false_alarm" | "correct_negative";
export type Qualification = "qualified" | "evaluated_but_rejected" | "not_evaluated";
export type Version = "2.0.0";

export interface Observation {
  source_name: string;
  source_url: string;
  observed_at_utc: string | null;
  fetched_at_utc: string | null;
  status: Health;
  age_minutes: number | null;
  http_status: number | null;
}

export interface Pair {
  at: string;
  satellite: number;
  a: number | null;
  b: number;
}

export interface Trend {
  direction: Direction;
  sample_count: number;
  delta_log10: number | null;
  slope_log10_per_min: number | null;
}

export interface Xray {
  source: string | null;
  current: Pair | null;
  noaa_class: string | null;
  trace_5m: Pair[];
  trend_15m: Trend;
}

export interface Point {
  at: string;
  value: number;
  instrument: string;
}

export interface Metric {
  name: string;
  unit: string;
  latest: Point | null;
  min_24h: number | null;
  max_24h: number | null;
  trace_15m: Point[];
}

export interface Wind {
  plasma: Metric[];
  magnetic: Metric[];
}

export interface Scales {
  R: number;
  S: number;
  G: number;
}

export interface Geomagnetic {
  current: Point | null;
  peak_24h: number | null;
  series: Point[];
  scales: Scales | null;
  auroral_latitude_note: string | null;
}

export interface Region {
  number: number;
  location: string | null;
  hale: string | null;
  area: number | null;
  c_probability: number | null;
  m_probability: number | null;
  x_probability: number | null;
}

export interface Regions {
  observed_date: string | null;
  regions: Region[];
}

export interface Flare {
  begin: string;
  max: string | null;
  end: string | null;
  max_class: string | null;
  satellite: number | null;
  region: number | null;
}

export interface Image {
  wavelength: number;
  path: string | null;
  reason?: string;
  observation: Observation;
}

export interface Brief {
  overall_status: Level;
  headline: string;
  radio: string;
  gps: string;
  aurora: string;
}

export interface Driver {
  feature: string;
  value: number;
}

export interface Forecast {
  status: ForecastStatus;
  reason: string | null;
  model_version: string | null;
  issue_time: string | null;
  issued_at: string | null;
  latest_input: string | null;
  input_fetched_at: string | null;
  input_sha256: string | null;
  source: string | null;
  count_1h: number;
  count_24h: number;
  probability: number | null;
  lower: number | null;
  upper: number | null;
  threshold: number | null;
  classification: Decision | null;
  risk: Risk | null;
  drivers: Driver[];
}

export interface LedgerEntry {
  mode: Mode;
  forecast: Forecast;
  outcome: Outcome;
  reconciled_at: string | null;
  evidence_sha256: string | null;
}

export interface Summary {
  mode: Mode;
  pending: number;
  unscorable: number;
  hits: number;
  misses: number;
  false_alarms: number;
  correct_negatives: number;
}

export interface ForecastLedger {
  generated_at_utc: string;
  entries: LedgerEntry[];
  summaries: Summary[];
}

export interface EvidenceFile {
  file: string;
  sha256: string;
}

export interface Score {
  model: string;
  subset: string;
  issued: number;
  n: number;
  positive: number;
  brier: number;
  bss_climatology: number | null;
  bss_persistence: number | null;
  pr_auc: number | null;
  roc_auc: number | null;
  ece: number;
  bias: number;
  precision: number | null;
  recall: number | null;
  f1: number | null;
  tp: number;
  tn: number;
  fp: number;
  fn: number;
}

export interface Interval {
  model: string;
  metric: string;
  low: number | null;
  high: number | null;
}

export interface Reliability {
  model: string;
  lower: number;
  n: number;
  predicted: number | null;
  observed: number | null;
}

export interface Stress {
  model: string;
  subset: string;
  a_scale: number;
  b_scale: number;
  dropout: Toggle;
  issued: number;
  input_eligible: number;
  scored: number;
  reference_issued: number;
  brier_delta: number | null;
  bias_delta: number | null;
}

export interface Partition {
  name: string;
  start: string;
  end_exclusive: string;
  scheduled: number;
  past_eligible: number;
  scored: number;
  positive: number;
  paired_scored: number;
  scored_events: number;
  scored_episodes: number;
  catalog_events: number;
}

export interface ModelCard {
  status: Qualification;
  candidate: string | null;
  active_version: string | null;
  target: string;
  coverage: string;
  split_policy: string;
  holdout_policy: string;
  uncertainty: string;
  limitations: string;
  evidence: EvidenceFile[];
  feature_count: number;
  sequence_channels: string[];
  splits: Partition[];
  metrics: Score[];
  intervals: Interval[];
  reliability: Reliability[];
  stress: Stress[];
  importance: Driver[];
  threshold: number | null;
  runtime_bytes: number | null;
  cpu_p95_ms: number | null;
}

export interface Snapshot {
  schema_version: Version;
  generated_at_utc: string;
  plain_english_brief: Brief;
  sources: Observation[];
  xray: Xray;
  solar_wind: Wind;
  geomagnetic: Geomagnetic;
  active_regions: Regions;
  recent_flares: Flare[];
  suvi: Image[];
  forecast: Forecast;
}

export interface Buffer {
  schema_version: Version;
  generated_at_utc: string;
  source: string | null;
  samples: Pair[];
  evidence_sha256: string | null;
}

