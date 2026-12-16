# REST API Reference

Base URL: `http://127.0.0.1:4000/api`  
Machine-readable OpenAPI 3.1 spec: `GET /api/docs`

## Endpoints Overview

| Method | Path | Purpose | Auth |
| --- | --- | --- | --- |
| `GET` | `/health` | Service readiness & DB record counts | Public |
| `GET` | `/docs` | OpenAPI 3.1 JSON specification | Public |
| `POST` | `/auth/register` | Create researcher account & issue JWT | Public |
| `POST` | `/auth/login` | Authenticate researcher & issue JWT | Public |
| `GET` | `/auth/me` | Verify active Bearer JWT session | Required |
| `GET` | `/gaps` | List/search/filter/sort G01–G13 | Public |
| `GET` | `/gaps/graph` | Justified gap & program graph nodes/edges | Public |
| `GET` | `/gaps/:id` | Detailed specification for a single gap | Public |
| `GET` | `/programs` | All 4 research programs (A–D) | Public |
| `GET` | `/literature` | Search/filter literature & provenance | Public |
| `POST` | `/literature` | Add verified or user reference | Optional |
| `PATCH` | `/literature/:id` | Toggle reading list or update notes | Public |
| `GET` | `/strategies` | All 12 routing strategy family profiles | Public |
| `GET` | `/topologies` | List 9 presets & custom topologies | Public |
| `POST` | `/topologies` | Persist custom WSN topology | Optional |
| `PATCH` | `/topologies/:id` | Update custom topology (presets locked) | Optional |
| `DELETE` | `/topologies/:id` | Delete custom topology | Optional |
| `GET` | `/simulations` | List persisted simulation runs | Public |
| `POST` | `/simulations/run` | Execute deterministic engine & persist | Optional |
| `GET` | `/simulations/:id` | Fetch full telemetry & metrics snapshot | Public |
| `DELETE` | `/simulations/:id` | Delete simulation run | Optional |
| `GET` | `/benchmarks` | List multi-seed benchmark studies | Public |
| `POST` | `/benchmarks/run` | Run N-seed comparison with 95% CIs | Optional |
| `POST` | `/sustainability/evaluate` | Evaluate counterfactual LCA carbon impact | Public |
| `GET` | `/projects` | List research projects, hypotheses, notes | Optional |
| `POST` | `/projects` | Create workspace project | Optional |
| `PATCH` | `/projects/:id` | Update project gaps/status | Optional |
| `DELETE` | `/projects/:id` | Delete project | Optional |
| `POST` | `/projects/:id/hypotheses` | Add falsifiable hypothesis | Optional |
| `PATCH` | `/hypotheses/:id` | Update hypothesis status/text | Optional |
| `DELETE` | `/hypotheses/:id` | Delete hypothesis | Optional |
| `POST` | `/projects/:id/notes` | Add experiment note | Optional |
| `DELETE` | `/notes/:id` | Delete note | Optional |
| `GET` | `/exports` | List export job audit log | Public |
| `POST` | `/exports` | Generate & stream PDF/CSV/JSON/MD file | Optional |
