-- PostgreSQL Production Schema Mirror for Sustainable Routing Lab
-- Suitable for PostgreSQL 15+ production deployments via Docker Compose.

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  affiliation TEXT NOT NULL DEFAULT 'Independent WSN Researcher',
  role TEXT NOT NULL DEFAULT 'researcher',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS research_programs (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  research_question TEXT NOT NULL,
  motivation TEXT NOT NULL,
  minimum_contribution TEXT NOT NULL,
  difficulty_assessment TEXT NOT NULL,
  difficulty_rationale TEXT NOT NULL,
  evaluation_requirements_json JSONB NOT NULL,
  potential_limitations_json JSONB NOT NULL,
  provenance TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS research_gaps (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  cluster TEXT NOT NULL,
  unresolved_question TEXT NOT NULL,
  summary TEXT NOT NULL,
  existing_approaches_json JSONB NOT NULL,
  existing_limitations_json JSONB NOT NULL,
  candidate_approaches_json JSONB NOT NULL,
  evaluation_criteria_json JSONB NOT NULL,
  falsification_conditions_json JSONB NOT NULL,
  problem_evidence_confidence TEXT NOT NULL,
  feasibility_assessment TEXT NOT NULL,
  novelty_assessment TEXT NOT NULL,
  qualitative_note TEXT NOT NULL,
  provenance TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS program_gaps (
  program_id TEXT NOT NULL REFERENCES research_programs(id) ON DELETE CASCADE,
  gap_id TEXT NOT NULL REFERENCES research_gaps(id) ON DELETE CASCADE,
  PRIMARY KEY (program_id, gap_id)
);

CREATE TABLE IF NOT EXISTS gap_relationships (
  id SERIAL PRIMARY KEY,
  source_gap_id TEXT NOT NULL REFERENCES research_gaps(id) ON DELETE CASCADE,
  target_gap_id TEXT NOT NULL REFERENCES research_gaps(id) ON DELETE CASCADE,
  relationship_type TEXT NOT NULL,
  justification TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS publications (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  authors_json JSONB NOT NULL,
  year INTEGER,
  venue TEXT NOT NULL,
  doi TEXT,
  url TEXT,
  abstract_summary TEXT NOT NULL,
  topic TEXT NOT NULL,
  methodology TEXT NOT NULL,
  evaluation_environment TEXT NOT NULL,
  key_findings_json JSONB NOT NULL,
  known_limitations_json JSONB NOT NULL,
  evidence_classification TEXT NOT NULL,
  provenance TEXT NOT NULL,
  metadata_status TEXT NOT NULL,
  missing_fields_note TEXT,
  in_reading_list BOOLEAN NOT NULL DEFAULT FALSE,
  user_notes TEXT NOT NULL DEFAULT '',
  created_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS publication_gaps (
  publication_id TEXT NOT NULL REFERENCES publications(id) ON DELETE CASCADE,
  gap_id TEXT NOT NULL REFERENCES research_gaps(id) ON DELETE CASCADE,
  PRIMARY KEY (publication_id, gap_id)
);

CREATE TABLE IF NOT EXISTS network_topologies (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  preset_type TEXT NOT NULL,
  description TEXT NOT NULL,
  area_width_m INTEGER NOT NULL DEFAULT 500,
  area_height_m INTEGER NOT NULL DEFAULT 360,
  nodes_json JSONB NOT NULL,
  links_json JSONB NOT NULL,
  correlation_zones_json JSONB NOT NULL,
  is_preset BOOLEAN NOT NULL DEFAULT FALSE,
  provenance TEXT NOT NULL,
  owner_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS simulation_configurations (
  id TEXT PRIMARY KEY,
  topology_id TEXT NOT NULL REFERENCES network_topologies(id) ON DELETE CASCADE,
  strategy_id TEXT NOT NULL,
  seed INTEGER NOT NULL,
  duration_ticks INTEGER NOT NULL,
  tick_duration_sec DOUBLE PRECISION NOT NULL,
  packet_size_bytes INTEGER NOT NULL,
  offered_load_multiplier DOUBLE PRECISION NOT NULL,
  reliability_target DOUBLE PRECISION NOT NULL,
  deadline_ticks INTEGER NOT NULL,
  telemetry_probe_interval INTEGER NOT NULL,
  multipath_copies INTEGER NOT NULL,
  harvest_uncertainty_std DOUBLE PRECISION NOT NULL,
  brownout_threshold_frac DOUBLE PRECISION NOT NULL,
  restart_energy_cost_j DOUBLE PRECISION NOT NULL,
  recovery_duration_ticks INTEGER NOT NULL,
  correlated_failure_severity DOUBLE PRECISION NOT NULL,
  distribution_shift_tick INTEGER,
  ai_inference_energy_mj DOUBLE PRECISION NOT NULL,
  ai_retrain_interval_ticks INTEGER NOT NULL,
  lifetime_definition TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS simulation_runs (
  id TEXT PRIMARY KEY,
  config_id TEXT NOT NULL REFERENCES simulation_configurations(id) ON DELETE CASCADE,
  topology_id TEXT NOT NULL REFERENCES network_topologies(id) ON DELETE CASCADE,
  strategy_id TEXT NOT NULL,
  owner_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  total_energy_j DOUBLE PRECISION NOT NULL,
  energy_per_useful_obs_j DOUBLE PRECISION,
  pdr DOUBLE PRECISION NOT NULL,
  service_on_time_ratio DOUBLE PRECISION NOT NULL,
  mean_aoi_ticks DOUBLE PRECISION NOT NULL,
  p95_delay_ticks DOUBLE PRECISION NOT NULL,
  lifetime_ticks INTEGER NOT NULL,
  service_uptime_ratio DOUBLE PRECISION NOT NULL,
  metrics_json JSONB NOT NULL,
  telemetry_history_json JSONB NOT NULL,
  events_json JSONB NOT NULL,
  final_nodes_json JSONB NOT NULL,
  final_links_json JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS saved_comparisons (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  topology_id TEXT NOT NULL REFERENCES network_topologies(id) ON DELETE CASCADE,
  owner_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  seed_count INTEGER NOT NULL,
  base_seed INTEGER NOT NULL,
  strategy_ids_json JSONB NOT NULL,
  base_config_json JSONB NOT NULL,
  results_json JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS research_projects (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  program_id TEXT REFERENCES research_programs(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'planning',
  owner_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  is_public BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS project_gaps (
  project_id TEXT NOT NULL REFERENCES research_projects(id) ON DELETE CASCADE,
  gap_id TEXT NOT NULL REFERENCES research_gaps(id) ON DELETE CASCADE,
  PRIMARY KEY (project_id, gap_id)
);

CREATE TABLE IF NOT EXISTS research_hypotheses (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES research_projects(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  statement TEXT NOT NULL,
  program_id TEXT REFERENCES research_programs(id) ON DELETE SET NULL,
  falsification_criteria TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft',
  gap_ids_json JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS research_notes (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES research_projects(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  linked_gap_id TEXT REFERENCES research_gaps(id) ON DELETE SET NULL,
  linked_simulation_id TEXT REFERENCES simulation_runs(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS export_jobs (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  format TEXT NOT NULL,
  scope TEXT NOT NULL,
  target_id TEXT,
  owner_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  byte_size INTEGER NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
