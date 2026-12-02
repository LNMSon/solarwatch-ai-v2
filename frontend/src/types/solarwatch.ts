export type Health = "ok" | "stale" | "unavailable";
export type Direction = "rising" | "falling" | "steady" | "unknown";
export type Level = "Quiet" | "Unsettled" | "Active" | "Storm";
export type Pending = "model_pending_sprint_2";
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
  observation: Observation;
}

export interface Brief {
  overall_status: Level;
  headline: string;
  radio: string;
  gps: string;
  aurora: string;
}

export interface Forecast {
  status: Pending;
  model_version: null;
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
}
