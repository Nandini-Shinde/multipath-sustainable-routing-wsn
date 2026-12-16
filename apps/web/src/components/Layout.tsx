import { useEffect, useState, type ReactNode } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import {
  Activity,
  BarChart2,
  BookOpen,
  ChevronDown,
  ChevronRight,
  Cpu,
  Download,
  FolderKanban,
  GitBranch,
  Layers,
  Leaf,
  Menu,
  Network,
  PanelLeftClose,
  PanelLeftOpen,
  Radar,
  Search,
  Settings,
  UserCheck,
  X,
} from 'lucide-react';
import { apiClient, getStoredToken, setStoredToken, type AuthUserProfile } from '../api/client';
import { AuthDialog } from './AuthDialog';
import { CommandPalette } from './CommandPalette';

const NAV_GROUPS: Array<{
  id: string;
  heading: string;
  items: Array<{ to: string; label: string; shortLabel: string; icon: typeof Radar }>;
}> = [
  {
    id: 'foundation',
    heading: 'Research Foundation',
    items: [
      { to: '/', label: 'Research Overview', shortLabel: 'Overview', icon: Radar },
      { to: '/gaps', label: 'Gap Explorer (G01–G13)', shortLabel: 'Gaps', icon: GitBranch },
      { to: '/programs', label: 'Programs (A–D)', shortLabel: 'Programs', icon: Layers },
      { to: '/literature', label: 'Literature Library', shortLabel: 'Literature', icon: BookOpen },
    ],
  },
  {
    id: 'simulation',
    heading: 'Simulation & Analysis',
    items: [
      { to: '/topology', label: 'WSN Topology Lab', shortLabel: 'Topology', icon: Network },
      { to: '/strategies', label: 'Routing Strategies', shortLabel: 'Strategies', icon: Activity },
      { to: '/benchmark', label: 'Benchmarking Lab', shortLabel: 'Benchmark', icon: BarChart2 },
      { to: '/sustainability', label: 'Sustainability & LCA', shortLabel: 'LCA Lab', icon: Leaf },
      { to: '/ai-lab', label: 'AI Routing Analysis', shortLabel: 'AI Lab', icon: Cpu },
    ],
  },
  {
    id: 'workspace',
    heading: 'Workspace & System',
    items: [
      { to: '/workspace', label: 'Research Workspace', shortLabel: 'Workspace', icon: FolderKanban },
      { to: '/exports', label: 'Report & Export Center', shortLabel: 'Exports', icon: Download },
      { to: '/settings', label: 'Workbench Settings', shortLabel: 'Settings', icon: Settings },
    ],
  },
];

export function Layout({ children }: { children: ReactNode }) {
  const location = useLocation();
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(new Set());
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);
  const [user, setUser] = useState<AuthUserProfile | null>(null);

  useEffect(() => {
    setMobileDrawerOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const token = getStoredToken();
    if (token) {
      apiClient
        .me()
        .then((res) => setUser(res.user))
        .catch(() => setStoredToken(null));
    }
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const currentGroup = NAV_GROUPS.find((g) => g.items.some((i) => i.to === location.pathname));
  const currentNav = currentGroup?.items.find((i) => i.to === location.pathname);

  const toggleGroup = (id: string) => {
    setCollapsedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const renderNav = (compactMode: boolean) => (
    <nav aria-label="Primary research navigation" className="flex flex-1 flex-col gap-4 overflow-y-auto px-2.5 py-3">
      {NAV_GROUPS.map((group) => {
        const isGroupCollapsed = collapsedGroups.has(group.id) && !compactMode;
        return (
          <div key={group.id}>
            {!compactMode && (
              <button
                type="button"
                aria-expanded={!isGroupCollapsed}
                onClick={() => toggleGroup(group.id)}
                className="mb-1 flex w-full items-center justify-between px-2 py-1 text-[11px] font-medium text-[#74879E] hover:text-[#9FB0C3]"
              >
                <span>{group.heading}</span>
                {isGroupCollapsed ? (
                  <ChevronRight className="h-3 w-3" aria-hidden="true" />
                ) : (
                  <ChevronDown className="h-3 w-3" aria-hidden="true" />
                )}
              </button>
            )}
            {!isGroupCollapsed && (
              <ul className="space-y-0.5">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  return (
                    <li key={item.to}>
                      <NavLink
                        to={item.to}
                        end={item.to === '/'}
                        title={compactMode ? item.label : undefined}
                        className={({ isActive }) =>
                          `relative flex min-h-9 items-center gap-2.5 rounded px-2.5 py-1.5 text-[13px] font-medium transition-colors ${
                            compactMode ? 'justify-center px-1.5' : ''
                          } ${
                            isActive
                              ? 'bg-[#161E2B] text-teal-200 before:absolute before:inset-y-1 before:left-0 before:w-0.5 before:bg-teal-400'
                              : 'text-[#9FB0C3] hover:bg-white/[0.04] hover:text-[#EDF2F7]'
                          }`
                        }
                      >
                        <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                        {!compactMode && <span className="truncate">{item.label}</span>}
                      </NavLink>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        );
      })}
    </nav>
  );

  return (
    <div className="flex min-h-dvh bg-[#090D12] text-[#EDF2F7]">
      <a
        href="#main-content"
        className="sr-only-focusable fixed top-2 left-2 z-50 rounded bg-teal-500 px-3 py-2 text-xs font-semibold text-[#081217]"
      >
        Skip to main content
      </a>

      {/* Collapsible Desktop Workbench Rail */}
      <aside
        className={`hidden lg:flex lg:shrink-0 lg:flex-col lg:border-r lg:border-white/10 lg:bg-[#0D121A] ${
          sidebarCollapsed ? 'lg:w-16' : 'lg:w-64'
        }`}
      >
        <div className="flex h-13 items-center justify-between border-b border-white/10 px-3">
          <Link to="/" className="flex min-w-0 items-center gap-2.5">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true" className="shrink-0">
              <polygon points="12,2 21,7 21,17 12,22 3,17 3,7" stroke="#2DD4BF" strokeWidth="1.6" />
              <circle cx="12" cy="12" r="2.6" fill="#2DD4BF" />
              <line x1="12" y1="9.4" x2="12" y2="3.2" stroke="#34D399" strokeWidth="1.3" />
              <line x1="14.2" y1="13.3" x2="19.6" y2="16.4" stroke="#FBBF24" strokeWidth="1.3" strokeDasharray="2 2" />
              <line x1="9.8" y1="13.3" x2="4.4" y2="16.4" stroke="#2DD4BF" strokeWidth="1.3" />
            </svg>
            {!sidebarCollapsed && (
              <div className="min-w-0">
                <div className="truncate text-[13px] font-semibold tracking-tight text-[#EDF2F7]">
                  Sustainable Routing Lab
                </div>
                <div className="truncate text-[10px] font-mono-data text-[#74879E]">WSN INSTRUMENTATION</div>
              </div>
            )}
          </Link>
          <button
            type="button"
            onClick={() => setSidebarCollapsed((c) => !c)}
            aria-label={sidebarCollapsed ? 'Expand sidebar navigation' : 'Collapse sidebar navigation'}
            className="hidden h-7 w-7 items-center justify-center rounded border border-white/10 text-[#9FB0C3] hover:text-[#EDF2F7] lg:inline-flex"
          >
            {sidebarCollapsed ? <PanelLeftOpen className="h-3.5 w-3.5" /> : <PanelLeftClose className="h-3.5 w-3.5" />}
          </button>
        </div>

        {renderNav(sidebarCollapsed)}

        {!sidebarCollapsed && (
          <div className="border-t border-white/10 p-3 text-[11px] text-[#74879E]">
            <div className="flex items-center justify-between font-mono-data">
              <span>PROVENANCE</span>
              <span className="text-teal-300">SEPARATED</span>
            </div>
            <p className="mt-1 leading-snug">
              Source taxonomy, DOI-verified literature, simulated traces, and LCA models are labeled distinctly.
            </p>
          </div>
        )}
      </aside>

      {/* Main Content Shell */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-13 items-center justify-between gap-3 border-b border-white/10 bg-[#090D12]/95 px-4 backdrop-blur-sm lg:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileDrawerOpen(true)}
              aria-label="Open navigation menu"
              className="inline-flex h-9 w-9 items-center justify-center rounded border border-white/15 bg-[#10161F] text-[#EDF2F7] lg:hidden"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>

            {/* Breadcrumbs */}
            <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-1.5 text-xs">
              <Link to="/" className="hidden text-[#74879E] hover:text-[#EDF2F7] sm:inline">
                Lab
              </Link>
              {currentGroup && (
                <>
                  <span className="hidden text-[#74879E] sm:inline" aria-hidden="true">/</span>
                  <span className="hidden text-[#9FB0C3] md:inline">{currentGroup.heading}</span>
                </>
              )}
              <span className="hidden text-[#74879E] md:inline" aria-hidden="true">/</span>
              <span className="truncate font-semibold text-[#EDF2F7]">
                {currentNav?.label ?? 'Sustainable Routing Lab'}
              </span>
            </nav>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              className="btn-press inline-flex min-h-8 items-center gap-2 rounded border border-white/15 bg-[#10161F] px-2.5 py-1 text-xs text-[#9FB0C3] hover:border-teal-400/40 hover:text-[#EDF2F7]"
              aria-label="Quick search modules and research gaps"
            >
              <Search className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Command…</span>
              <kbd className="hidden rounded border border-white/15 bg-[#161E2B] px-1.5 py-0.5 font-mono-data text-[10px] text-[#9FB0C3] md:inline">
                Ctrl+K
              </kbd>
            </button>

            <Link
              to="/settings"
              aria-label="Workbench settings"
              className="inline-flex h-8 w-8 items-center justify-center rounded border border-white/15 bg-[#10161F] text-[#9FB0C3] hover:text-[#EDF2F7]"
            >
              <Settings className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>

            {user ? (
              <div className="flex items-center gap-2">
                <span className="hidden items-center gap-1.5 rounded border border-emerald-400/30 bg-emerald-400/10 px-2.5 py-1 text-xs text-emerald-200 sm:inline-flex">
                  <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{user.name}</span>
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setStoredToken(null);
                    setUser(null);
                  }}
                  className="min-h-8 rounded border border-white/15 px-2.5 py-1 text-xs text-[#9FB0C3] hover:text-[#EDF2F7]"
                >
                  Sign Out
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setAuthOpen(true)}
                className="btn-press min-h-8 rounded border border-white/15 bg-[#10161F] px-2.5 py-1 text-xs font-medium text-[#EDF2F7] hover:border-teal-400/40"
              >
                Sign In
              </button>
            )}
          </div>
        </header>

        <main id="main-content" tabIndex={-1} className="min-w-0 flex-1 px-4 py-5 pb-20 lg:px-6 lg:py-6 lg:pb-8">
          <div className="mx-auto min-w-0 max-w-[1480px]">{children}</div>
        </main>

        <nav
          aria-label="Mobile quick navigation"
          className="fixed inset-x-0 bottom-0 z-30 flex items-center justify-around border-t border-white/10 bg-[#0D121A]/95 px-1 pb-[env(safe-area-inset-bottom)] backdrop-blur-sm lg:hidden"
        >
          {[
            { to: '/', label: 'Overview', icon: Radar },
            { to: '/topology', label: 'Topology', icon: Network },
            { to: '/gaps', label: 'Gaps', icon: GitBranch },
            { to: '/benchmark', label: 'Bench', icon: BarChart2 },
            { to: '/workspace', label: 'Workspace', icon: FolderKanban },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                className={({ isActive }) =>
                  `flex min-h-12 flex-1 flex-col items-center justify-center gap-0.5 py-1 text-[10px] font-medium ${
                    isActive ? 'text-teal-300' : 'text-[#9FB0C3]'
                  }`
                }
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>
      </div>

      {mobileDrawerOpen && (
        <div
          className="fixed inset-0 z-50 flex lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Mobile navigation drawer"
        >
          <div className="fixed inset-0 bg-black/70" onClick={() => setMobileDrawerOpen(false)} />
          <div className="relative flex w-72 max-w-[85vw] flex-col border-r border-white/15 bg-[#0D121A]">
            <div className="flex h-13 items-center justify-between border-b border-white/10 px-4">
              <span className="text-sm font-semibold text-[#EDF2F7]">Sustainable Routing Lab</span>
              <button
                type="button"
                onClick={() => setMobileDrawerOpen(false)}
                aria-label="Close navigation menu"
                className="inline-flex h-9 w-9 items-center justify-center rounded border border-white/10"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            {renderNav(false)}
          </div>
        </div>
      )}

      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
      <AuthDialog open={authOpen} onClose={() => setAuthOpen(false)} onAuthenticated={(u) => setUser(u)} />
    </div>
  );
}
