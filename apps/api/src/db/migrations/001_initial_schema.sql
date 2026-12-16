PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  affiliation TEXT NOT NULL DEFAULT 'Independent WSN Researcher',
  role TEXT NOT NULL DEFAULT 'researcher',
  created_at TEXT NOT NULL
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
  evaluation_requirements_json TEXT NOT NULL,
  potential_limitations_json TEXT NOT NULL,
  provenance TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS research_gaps (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  cluster TEXT NOT NULL,
  unresolved_question TEXT NOT NULL,
  summary TEXT NOT NULL,
  existing_approaches_json TEXT NOT NULL,
  existing_limitations_json TEXT NOT NULL,
  candidate_approaches_json TEXT NOT NULL,
  evaluation_criteria_json TEXT NOT NULL,
  falsification_conditions_json TEXT NOT NULL,
  problem_evidence_confidence TEXT NOT NULL,
  feasibility_assessment TEXT NOT NULL,
  novelty_assessment TEXT NOT NULL,
  qualitative_note TEXT NOT NULL,
  provenance TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS program_gaps (
  program_id TEXT NOT NULL,
  gap_id TEXT NOT NULL,
  PRIMARY KEY (program_id, gap_id),
  FOREIGN KEY (program_id) REFERENCES research_programs(id) ON DELETE CASCADE,
  FOREIGN KEY (gap_id) REFERENCES research_gaps(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS gap_relationships (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  source_gap_id TEXT NOT NULL,
  target_gap_id TEXT NOT NULL,
  relationship_type TEXT NOT NULL,
  justification TEXT NOT NULL,
  FOREIGN KEY (source_gap_id) REFERENCES research_gaps(id) ON DELETE CASCADE,
  FOREIGN KEY (target_gap_id) REFERENCES research_gaps(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS publications (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  authors_json TEXT NOT NULL,
  year INTEGER,
  venue TEXT NOT NULL,
  doi TEXT,
  url TEXT,
  abstract_summary TEXT NOT NULL,
  topic TEXT NOT NULL,
  methodology TEXT NOT NULL,
  evaluation_environment TEXT NOT NULL,
  key_findings_json TEXT NOT NULL,
  known_limitations_json TEXT NOT NULL,
  evidence_classification TEXT NOT NULL,
  provenance TEXT NOT NULL,
  metadata_status TEXT NOT NULL,
  missing_fields_note TEXT,
  in_reading_list INTEGER NOT NULL DEFAULT 0,
  user_notes TEXT NOT NULL DEFAULT '',
  created_by_user_id TEXT,
  FOREIGN KEY (created_by_user_id) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS publication_gaps (
  publication_id TEXT NOT NULL,
  gap_id TEXT NOT NULL,
  PRIMARY KEY (publication_id, gap_id),
  FOREIGN KEY (publication_id) REFERENCES publications(id) ON DELETE CASCADE,
  FOREIGN KEY (gap_id) REFERENCES research_gaps(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS program_publications (
  program_id TEXT NOT NULL,
  publication_id TEXT NOT NULL,
  PRIMARY KEY (program_id, publication_id),
  FOREIGN KEY (program_id) REFERENCES research_programs(id) ON DELETE CASCADE,
  FOREIGN KEY (publication_id) REFERENCES publications(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS routing_strategies (
  id TEXT PRIMARY KEY,
  engine_strategy_id TEXT,
  name TEXT NOT NULL,
  family TEXT NOT NULL,
  is_runnable INTEGER NOT NULL DEFAULT 1,
  operating_principle TEXT NOT NULL,
  relevant_metrics_json TEXT NOT NULL,
  strengths_json TEXT NOT NULL,
  limitations_json TEXT NOT NULL,
  suitable_scenarios_json TEXT NOT NULL,
  energy_implications TEXT NOT NULL,
  reliability_implications TEXT NOT NULL,
  complexity_json TEXT NOT NULL,
  provenance TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS strategy_gaps (
  strategy_id TEXT NOT NULL,
  gap_id TEXT NOT NULL,
  PRIMARY KEY (strategy_id, gap_id),
  FOREIGN KEY (strategy_id) REFERENCES routing_strategies(id) ON DELETE CASCADE,
  FOREIGN KEY (gap_id) REFERENCES research_gaps(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS strategy_publications (
  strategy_id TEXT NOT NULL,
  publication_id TEXT NOT NULL,
  PRIMARY KEY (strategy_id, publication_id),
  FOREIGN KEY (strategy_id) REFERENCES routing_strategies(id) ON DELETE CASCADE,
  FOREIGN KEY (publication_id) REFERENCES publications(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS network_topologies (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  preset_type TEXT NOT NULL,
  description TEXT NOT NULL,
  area_width_m INTEGER NOT NULL DEFAULT 500,
  area_height_m INTEGER NOT NULL DEFAULT 360,
  nodes_json TEXT NOT NULL,
  links_json TEXT NOT NULL,
  correlation_zones_json TEXT NOT NULL,
  is_preset INTEGER NOT NULL DEFAULT 0,
  provenance TEXT NOT NULL,
  owner_user_id TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (owner_user_id) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS simulation_configurations (
  id TEXT PRIMARY KEY,
  topology_id TEXT NOT NULL,
  strategy_id TEXT NOT NULL,
  seed INTEGER NOT NULL,
  duration_ticks INTEGER NOT NULL,
  tick_duration_sec REAL NOT NULL,
  packet_size_bytes INTEGER NOT NULL,
  offered_load_multiplier REAL NOT NULL,
  reliability_target REAL NOT NULL,
  deadline_ticks INTEGER NOT NULL,
  telemetry_probe_interval INTEGER NOT NULL,
  multipath_copies INTEGER NOT NULL,
  harvest_uncertainty_std REAL NOT NULL,
  brownout_threshold_frac REAL NOT NULL,
  restart_energy_cost_j REAL NOT NULL,
  recovery_duration_ticks INTEGER NOT NULL,
  correlated_failure_severity REAL NOT NULL,
  distribution_shift_tick INTEGER,
  ai_inference_energy_mj REAL NOT NULL,
  ai_retrain_interval_ticks INTEGER NOT NULL,
  lifetime_definition TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (topology_id) REFERENCES network_topologies(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS simulation_runs (
  id TEXT PRIMARY KEY,
  config_id TEXT NOT NULL,
  topology_id TEXT NOT NULL,
  strategy_id TEXT NOT NULL,
  owner_user_id TEXT,
  total_energy_j REAL NOT NULL,
  energy_per_useful_obs_j REAL,
  pdr REAL NOT NULL,
  service_on_time_ratio REAL NOT NULL,
  mean_aoi_ticks REAL NOT NULL,
  p95_delay_ticks REAL NOT NULL,
  lifetime_ticks INTEGER NOT NULL,
  service_uptime_ratio REAL NOT NULL,
  metrics_json TEXT NOT NULL,
  telemetry_history_json TEXT NOT NULL,
  events_json TEXT NOT NULL,
  final_nodes_json TEXT NOT NULL,
  final_links_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (config_id) REFERENCES simulation_configurations(id) ON DELETE CASCADE,
  FOREIGN KEY (topology_id) REFERENCES network_topologies(id) ON DELETE CASCADE,
  FOREIGN KEY (owner_user_id) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS saved_comparisons (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  topology_id TEXT NOT NULL,
  owner_user_id TEXT,
  seed_count INTEGER NOT NULL,
  base_seed INTEGER NOT NULL,
  strategy_ids_json TEXT NOT NULL,
  base_config_json TEXT NOT NULL,
  results_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (topology_id) REFERENCES network_topologies(id) ON DELETE CASCADE,
  FOREIGN KEY (owner_user_id) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS research_projects (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  program_id TEXT,
  status TEXT NOT NULL DEFAULT 'planning',
  owner_user_id TEXT,
  is_public INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (program_id) REFERENCES research_programs(id) ON DELETE SET NULL,
  FOREIGN KEY (owner_user_id) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS project_gaps (
  project_id TEXT NOT NULL,
  gap_id TEXT NOT NULL,
  PRIMARY KEY (project_id, gap_id),
  FOREIGN KEY (project_id) REFERENCES research_projects(id) ON DELETE CASCADE,
  FOREIGN KEY (gap_id) REFERENCES research_gaps(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS research_hypotheses (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  title TEXT NOT NULL,
  statement TEXT NOT NULL,
  program_id TEXT,
  falsification_criteria TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft',
  gap_ids_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (project_id) REFERENCES research_projects(id) ON DELETE CASCADE,
  FOREIGN KEY (program_id) REFERENCES research_programs(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS research_notes (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  linked_gap_id TEXT,
  linked_simulation_id TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (project_id) REFERENCES research_projects(id) ON DELETE CASCADE,
  FOREIGN KEY (linked_gap_id) REFERENCES research_gaps(id) ON DELETE SET NULL,
  FOREIGN KEY (linked_simulation_id) REFERENCES simulation_runs(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS export_jobs (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  format TEXT NOT NULL,
  scope TEXT NOT NULL,
  target_id TEXT,
  owner_user_id TEXT,
  byte_size INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (owner_user_id) REFERENCES users(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_pub_year ON publications(year);
CREATE INDEX IF NOT EXISTS idx_sim_runs_topo ON simulation_runs(topology_id, strategy_id);
CREATE INDEX IF NOT EXISTS idx_notes_proj ON research_notes(project_id);
CREATE INDEX IF NOT EXISTS idx_hyp_proj ON research_hypotheses(project_id);
