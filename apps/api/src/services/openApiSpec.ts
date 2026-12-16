export function buildOpenApiSpec() {
  return {
    openapi: '3.1.0',
    info: {
      title: 'Sustainable Routing Lab API',
      version: '1.0.0',
      description:
        'REST API for Multipath Sustainable Routing for Wireless Sensor Networks (WSNs): research gaps G01-G13, programs A-D, verified literature library, deterministic WSN simulation engine, multi-seed statistical benchmarking, sustainability LCA modeling, research workspace persistence, and multi-format report exports.',
    },
    servers: [{ url: '/api' }],
    paths: {
      '/health': { get: { summary: 'Health & DB readiness check' } },
      '/auth/register': { post: { summary: 'Register a researcher account' } },
      '/auth/login': { post: { summary: 'Authenticate and receive JWT bearer token' } },
      '/auth/me': { get: { summary: 'Inspect active authenticated researcher session' } },
      '/gaps': { get: { summary: 'List/filter/sort all 13 research gaps G01-G13' } },
      '/gaps/graph': { get: { summary: 'Retrieve justified gap-program relationship graph' } },
      '/gaps/{id}': { get: { summary: 'Get detailed specification for gap ID' } },
      '/programs': { get: { summary: 'List all 4 research programs A-D' } },
      '/literature': {
        get: { summary: 'Search & filter literature library with provenance classifications' },
        post: { summary: 'Add a literature entry or user hypothesis reference' },
      },
      '/literature/{id}': {
        patch: { summary: 'Toggle reading list membership or update study notes' },
      },
      '/strategies': { get: { summary: 'List 12+ routing families and simulator strategies' } },
      '/topologies': {
        get: { summary: 'List preset and custom network topologies' },
        post: { summary: 'Persist a custom WSN topology' },
      },
      '/topologies/{id}': {
        patch: { summary: 'Update a custom network topology' },
        delete: { summary: 'Delete a custom network topology' },
      },
      '/simulations': { get: { summary: 'List persisted simulation runs' } },
      '/simulations/run': { post: { summary: 'Execute deterministic WSN simulation & persist metrics' } },
      '/simulations/{id}': {
        get: { summary: 'Fetch full telemetry snapshot for a persisted run' },
        delete: { summary: 'Delete a simulation run' },
      },
      '/benchmarks': { get: { summary: 'List multi-seed comparative benchmark studies' } },
      '/benchmarks/run': { post: { summary: 'Run N-seed statistical benchmark with 95% CIs & Cohen d' } },
      '/sustainability/evaluate': { post: { summary: 'Evaluate counterfactual LCA carbon & maintenance impact' } },
      '/projects': {
        get: { summary: 'List research workspace projects with hypotheses & notes' },
        post: { summary: 'Create a research project' },
      },
      '/projects/{id}/hypotheses': { post: { summary: 'Add hypothesis to a research project' } },
      '/projects/{id}/notes': { post: { summary: 'Add research note to a project' } },
      '/exports': {
        get: { summary: 'List export job audit history' },
        post: { summary: 'Generate & download PDF, CSV, JSON, or Markdown report' },
      },
    },
  };
}
