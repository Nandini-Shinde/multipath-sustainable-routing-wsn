# System Architecture & Provenance Design

## 1. Monorepo Structure

```text
multipath-sustainable-routing-wsn/
├── packages/shared/       # Simulation kernel, Zod schemas, curated research corpus, preset topologies
├── apps/api/              # Fastify 5 REST API, node:sqlite migrations & seeding, auth, PDF/CSV/JSON/MD exporter
├── apps/web/              # React 19 + Vite + Tailwind v4 + D3 + Motion + Web Worker topology workbench
├── design-system/         # UI/UX Pro Max derived design tokens (tokens.css)
└── docs/                  # Architecture, scientific modeling boundaries, and API reference
```

## 2. Database Entity-Relationship Design

All core entities live in normalized relational tables with `PRAGMA foreign_keys = ON`:

- **Research Taxonomy**: `research_programs`, `research_gaps`, `program_gaps`, `gap_relationships` (each edge stores an explicit `justification` string).
- **Literature & Provenance**: `publications`, `publication_gaps`, `program_publications`. Every record preserves explicit provenance (`source_document`, `verified_literature`, `partial_reference`, `user_hypothesis`) and `metadata_status` (`complete` vs `partial` with `missing_fields_note`).
- **Routing & Topologies**: `routing_strategies`, `strategy_gaps`, `strategy_publications`, `network_topologies` (9 immutable presets + user-created custom meshes).
- **Simulation & Benchmarking**: `simulation_configurations`, `simulation_runs`, `saved_comparisons`.
- **Workspace & Audit**: `users`, `research_projects`, `project_gaps`, `research_hypotheses`, `research_notes`, `export_jobs`.

## 3. Simulation Engine Boundary

`WsnSimulationEngine` resides in `@wsn-lab/shared` with zero React or Fastify dependencies:
- In the browser (`TopologyLabPage`), a dedicated Web Worker (`apps/web/src/workers/simWorker.ts`) runs tick-by-tick simulation stepping off the UI main thread.
- On the server (`POST /api/simulations/run` and `POST /api/benchmarks/run`), the exact same deterministic TypeScript engine executes reproducible single runs and `N`-seed statistical comparisons before persisting results.

## 4. Source Integrity & Provenance Governance

1. **Source Taxonomy (`source_document`)**: The 13 research gap identifiers (`G01`–`G13`), 4 programs (`A`–`D`), and methodological constraints supplied in the project specification.
2. **Verified Literature (`verified_literature`)**: Peer-reviewed papers with verified titles, authors, venues, years, and DOIs.
3. **Partial References (`partial_reference`)**: Records where bibliographic metadata (e.g., Shah & Rabaey 2002 publisher DOI) was not verified in-session; explicitly surfaced in the UI and exports.
4. **Simulated (`simulated`)**: Outputs from `WsnSimulationEngine`.
5. **Modeled Estimates (`modeled_estimate`)**: Life Cycle Assessment projections conditioned on configurable boundary parameters.
6. **User Hypotheses (`user_hypothesis`)**: User-authored hypotheses, notes, and custom literature entries.
