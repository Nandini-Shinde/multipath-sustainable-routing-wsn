import { lazy, Suspense } from 'react';
import { BrowserRouter, Route, Routes, useLocation } from 'react-router-dom';
import { MotionConfig, motion } from 'motion/react';
import { PreferencesProvider } from './context/PreferencesContext';
import { Layout } from './components/Layout';
import { OverviewPage } from './pages/OverviewPage';

const TopologyLabPage = lazy(() => import('./pages/TopologyLabPage').then((m) => ({ default: m.TopologyLabPage })));
const StrategiesPage = lazy(() => import('./pages/StrategiesPage').then((m) => ({ default: m.StrategiesPage })));
const GapsPage = lazy(() => import('./pages/GapsPage').then((m) => ({ default: m.GapsPage })));
const ProgramsPage = lazy(() => import('./pages/ProgramsPage').then((m) => ({ default: m.ProgramsPage })));
const LiteraturePage = lazy(() => import('./pages/LiteraturePage').then((m) => ({ default: m.LiteraturePage })));
const SustainabilityPage = lazy(() => import('./pages/SustainabilityPage').then((m) => ({ default: m.SustainabilityPage })));
const BenchmarkPage = lazy(() => import('./pages/BenchmarkPage').then((m) => ({ default: m.BenchmarkPage })));
const AiLabPage = lazy(() => import('./pages/AiLabPage').then((m) => ({ default: m.AiLabPage })));
const WorkspacePage = lazy(() => import('./pages/WorkspacePage').then((m) => ({ default: m.WorkspacePage })));
const ExportsPage = lazy(() => import('./pages/ExportsPage').then((m) => ({ default: m.ExportsPage })));
const SettingsPage = lazy(() => import('./pages/SettingsPage').then((m) => ({ default: m.SettingsPage })));

function ModuleSkeleton() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Loading research module">
      <div className="h-20 animate-pulse rounded border border-[#1E2936] bg-[#10161F]" />
      <div className="grid gap-4 md:grid-cols-2">
        <div className="h-64 animate-pulse rounded border border-[#1E2936] bg-[#10161F]" />
        <div className="h-64 animate-pulse rounded border border-[#1E2936] bg-[#10161F]" />
      </div>
    </div>
  );
}

function AnimatedRoutes() {
  const location = useLocation();
  return (
    <motion.div
      key={location.pathname}
      initial={{ opacity: 0, transform: 'translateY(4px)' }}
      animate={{ opacity: 1, transform: 'translateY(0px)' }}
      transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
    >
      <Suspense fallback={<ModuleSkeleton />}>
        <Routes location={location}>
          <Route path="/" element={<OverviewPage />} />
          <Route path="/topology" element={<TopologyLabPage />} />
          <Route path="/strategies" element={<StrategiesPage />} />
          <Route path="/gaps" element={<GapsPage />} />
          <Route path="/programs" element={<ProgramsPage />} />
          <Route path="/literature" element={<LiteraturePage />} />
          <Route path="/sustainability" element={<SustainabilityPage />} />
          <Route path="/benchmark" element={<BenchmarkPage />} />
          <Route path="/ai-lab" element={<AiLabPage />} />
          <Route path="/workspace" element={<WorkspacePage />} />
          <Route path="/exports" element={<ExportsPage />} />
          <Route path="/settings" element={<SettingsPage />} />
        </Routes>
      </Suspense>
    </motion.div>
  );
}

export function App() {
  return (
    <MotionConfig reducedMotion="user">
      <PreferencesProvider>
        <BrowserRouter>
          <Layout>
            <AnimatedRoutes />
          </Layout>
        </BrowserRouter>
      </PreferencesProvider>
    </MotionConfig>
  );
}
export default App;
