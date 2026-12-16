import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';

const SHOT_DIR = 'C:/Users/Lenovo/.gemini/antigravity-cli/brain/4e3d560f-6aa1-4e29-a4d8-bd766abdcffd/scratch/qa-shots';

test.beforeAll(() => {
  fs.mkdirSync(SHOT_DIR, { recursive: true });
});

test.describe('Sustainable Routing Lab End-to-End Platform Verification', () => {
  test('navigates all 12 modules with zero console/HTTP errors and zero horizontal overflow', async ({ page }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];

    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
    });
    page.on('response', (res) => {
      if (res.status() >= 400) {
        consoleErrors.push(`HTTP ${res.status()} on ${res.url()}`);
      }
    });
    page.on('pageerror', (err) => {
      pageErrors.push(err.message);
    });

    const routes = [
      { path: '/', heading: /Multipath Sustainable Routing/i, shot: '01-overview.png' },
      { path: '/topology', heading: /Interactive WSN Topology/i, shot: '02-topology.png' },
      { path: '/strategies', heading: /Routing Strategy Explorer/i, shot: '03-strategies.png' },
      { path: '/gaps', heading: /Research Gap Explorer/i, shot: '04-gaps.png' },
      { path: '/programs', heading: /Research Program Explorer/i, shot: '05-programs.png' },
      { path: '/literature', heading: /Literature & Evidence Library/i, shot: '06-literature.png' },
      { path: '/sustainability', heading: /Sustainability Metrics & LCA Laboratory/i, shot: '07-sustainability.png' },
      { path: '/benchmark', heading: /Evaluation & Multi-Seed Benchmarking Lab/i, shot: '08-benchmark.png' },
      { path: '/ai-lab', heading: /AI Routing Net-Value/i, shot: '09-ai-lab.png' },
      { path: '/workspace', heading: /Persistent Research Workspace/i, shot: '10-workspace.png' },
      { path: '/exports', heading: /Report & Dataset Export Center/i, shot: '11-exports.png' },
      { path: '/settings', heading: /Workbench Settings/i, shot: '12-settings.png' },
    ];

    for (const r of routes) {
      await page.goto(r.path, { waitUntil: 'domcontentloaded' });
      await expect(page.getByRole('heading', { level: 1, name: r.heading })).toBeVisible({ timeout: 15000 });
      await page.waitForTimeout(300);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 1,
      );
      expect(overflow, `Horizontal overflow detected on ${r.path}`).toBe(false);
      await page.screenshot({ path: path.join(SHOT_DIR, r.shot), fullPage: false });
    }

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('verifies interactive Overview sandbox, Gap multi-filters & graph, Literature histogram, and Strategies matrix', async ({ page }) => {
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await expect(page.getByLabel('Telemetry probe interval in ticks')).toBeVisible({ timeout: 15000 });
    await page.getByLabel('Telemetry probe interval in ticks').fill('16');
    await expect(page.getByText('16 ticks')).toBeVisible();

    await page.goto('/gaps', { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { level: 1, name: /Research Gap Explorer/i })).toBeVisible({ timeout: 15000 });
    await page.getByRole('button', { name: 'P-B', exact: true }).click();
    await expect(page.getByText('Showing 3 of 13 research gaps')).toBeVisible();
    await page.getByRole('button', { name: 'P-B', exact: true }).click();
    await page.getByRole('button', { name: /G06/i }).first().click();
    await expect(page.getByRole('heading', { level: 2, name: /Harvesting-Aware Reserves/i })).toBeVisible();
    await page.getByRole('button', { name: /Highlight Differences/i }).click();
    await expect(page.getByRole('button', { name: /Differences Only: ON/i })).toBeVisible();
    await expect(page.getByRole('img', { name: /Interactive force-directed graph/i })).toBeVisible();
    await page.getByRole('button', { name: /Adjacency Table/i }).click();
    await expect(page.getByRole('button', { name: 'Graph View', exact: true })).toBeVisible();

    await page.goto('/literature', { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('group', { name: /Publication year filter bars/i })).toBeVisible({ timeout: 15000 });
    await page.getByRole('button', { name: /Copy BibTeX/i }).click();

    await page.goto('/strategies', { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: /Runnable \(11\)/i }).click();
    await expect(page.locator('tbody tr')).toHaveCount(11);
    await expect(page.getByText('CONCEPT', { exact: true })).toHaveCount(0);
  });

  test('executes Topology Lab step/finish/scrubber replay and persists run to database', async ({ page }) => {
    await page.goto('/topology', { waitUntil: 'domcontentloaded' });
    await expect(page.getByLabel('Topology Preset / Saved Mesh')).toBeVisible({ timeout: 15000 });
    await page.getByLabel('Topology Preset / Saved Mesh').selectOption('preset-energy-harvesting');

    await page.getByLabel('Step forward 1 tick').click();
    await expect(page.getByText('t = 1 / 100')).toBeVisible({ timeout: 10000 });

    await page.getByLabel('Run simulation to completion').click();
    await expect(page.getByText('t = 100 / 100')).toBeVisible({ timeout: 15000 });

    // Scrub history timeline back to tick 1
    await page.locator('#sim-time-scrubber').fill('1');
    await expect(page.getByText('t = 1 / 100 (Replay)')).toBeVisible();

    await page.getByRole('button', { name: /Run & Save to Database/i }).click();
    await expect(page.getByRole('status')).toContainText(/Persisted simulation run/i, { timeout: 15000 });
  });

  test('runs multi-seed benchmark with Pareto & scenario diff, LCA batch sensitivity, and AI sweep', async ({ page }) => {
    await page.goto('/benchmark', { waitUntil: 'domcontentloaded' });
    await expect(page.getByLabel('Benchmark Title')).toBeVisible({ timeout: 15000 });
    await page.getByLabel('Benchmark Title').fill('E2E Verification Benchmark');
    await page.getByLabel('Seeds (N)').fill('3');
    await page.getByLabel('Ticks').fill('35');
    await page.getByRole('button', { name: /Execute & Persist Benchmark/i }).click();
    await expect(page.getByLabel('Select benchmark comparison')).toContainText('E2E Verification Benchmark', { timeout: 20000 });
    await page.getByRole('button', { name: /Control Overhead vs P95 Delay/i }).click();
    await expect(page.getByText(/Trade-Off Plane: Control Overhead vs P95 Tail Latency/i)).toBeVisible();

    await page.goto('/sustainability', { waitUntil: 'domcontentloaded' });
    await expect(page.getByText(/Cumulative Carbon Boundary Waterfall/i)).toBeVisible({ timeout: 15000 });
    await page.getByRole('button', { name: /3\/trip/i }).click();

    await page.goto('/ai-lab', { waitUntil: 'domcontentloaded' });
    await expect(page.getByText(/AI Inference Cost Break-Even Sweep/i)).toBeVisible({ timeout: 15000 });
  });

  test('persists project, tests settings unit toggle, previews Markdown, and downloads PDF', async ({ page }) => {
    await page.goto('/settings', { waitUntil: 'domcontentloaded' });
    await expect(page.getByLabel('Telemetry Energy Display Unit')).toBeVisible({ timeout: 15000 });
    await page.getByLabel('Telemetry Energy Display Unit').selectOption('mJ');
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.getByLabel('Telemetry Energy Display Unit')).toHaveValue('mJ');
    await page.getByRole('button', { name: /Reset Defaults/i }).click();
    await expect(page.getByLabel('Telemetry Energy Display Unit')).toHaveValue('J');

    const projectTitle = `E2E Persisted Project ${Date.now()}`;
    await page.goto('/workspace', { waitUntil: 'domcontentloaded' });
    await expect(page.getByLabel('New project title')).toBeVisible({ timeout: 15000 });
    await page.getByLabel('New project title').fill(projectTitle);
    await page.getByLabel('New project description').fill('Testing persistent SQLite storage across reloads.');
    await page.getByRole('button', { name: /^Create$/i }).click();
    await expect(page.getByRole('heading', { level: 2, name: projectTitle })).toBeVisible();

    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.getByText(projectTitle).first()).toBeVisible({ timeout: 15000 });

    await page.goto('/exports', { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('button', { name: /Preview Markdown Outline/i })).toBeVisible({ timeout: 15000 });
    await page.getByRole('button', { name: /Preview Markdown Outline/i }).click();
    await expect(page.getByText(/Live Server-Compiled Markdown Outline Preview/i)).toBeVisible({ timeout: 10000 });

    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: /Generate & Download PDF/i }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/\.pdf$/);
    await expect(page.getByRole('status')).toContainText(/Generated and downloaded/i);
  });

  test('renders mobile layout cleanly at 390x844 without overflow', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const mobileChecks = [
      { path: '/', shot: 'mobile-overview.png' },
      { path: '/topology', shot: 'mobile-topology.png' },
      { path: '/gaps', shot: 'mobile-gaps.png' },
      { path: '/benchmark', shot: 'mobile-benchmark.png' },
      { path: '/workspace', shot: null },
      { path: '/settings', shot: null },
    ];
    for (const item of mobileChecks) {
      await page.goto(item.path, { waitUntil: 'domcontentloaded' });
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible({ timeout: 15000 });
      await page.waitForTimeout(250);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 1,
      );
      expect(overflow, `Mobile horizontal overflow on ${item.path}`).toBe(false);
      if (item.shot) {
        await page.screenshot({ path: path.join(SHOT_DIR, item.shot), fullPage: false });
      }
    }
  });
});
