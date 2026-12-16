import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

export interface LabPreferences {
  numericPrecision: 2 | 3 | 4;
  highContrastGrid: boolean;
  showProvenanceInline: boolean;
  defaultSeed: number;
  defaultDurationTicks: number;
  telemetryEnergyUnit: 'J' | 'mJ';
}

const DEFAULT_PREFS: LabPreferences = {
  numericPrecision: 3,
  highContrastGrid: false,
  showProvenanceInline: true,
  defaultSeed: 101,
  defaultDurationTicks: 100,
  telemetryEnergyUnit: 'J',
};

const PREFS_KEY = 'wsn_lab_ui_preferences_v1';

interface PreferencesContextValue {
  prefs: LabPreferences;
  updatePrefs: (patch: Partial<LabPreferences>) => void;
  resetPrefs: () => void;
  formatEnergy: (joules: number) => string;
}

const PreferencesContext = createContext<PreferencesContextValue | null>(null);

export function PreferencesProvider({ children }: { children: ReactNode }) {
  const [prefs, setPrefs] = useState<LabPreferences>(() => {
    try {
      const raw = localStorage.getItem(PREFS_KEY);
      if (raw) return { ...DEFAULT_PREFS, ...JSON.parse(raw) };
    } catch {
      // ignore storage failures
    }
    return DEFAULT_PREFS;
  });

  useEffect(() => {
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
    } catch {
      // ignore storage failures
    }
  }, [prefs]);

  const updatePrefs = (patch: Partial<LabPreferences>) => {
    setPrefs((prev) => ({ ...prev, ...patch }));
  };

  const resetPrefs = () => setPrefs(DEFAULT_PREFS);

  const formatEnergy = (joules: number) => {
    if (prefs.telemetryEnergyUnit === 'mJ') {
      return `${(joules * 1000).toFixed(Math.max(1, prefs.numericPrecision - 1))} mJ`;
    }
    return `${joules.toFixed(prefs.numericPrecision)} J`;
  };

  return (
    <PreferencesContext.Provider value={{ prefs, updatePrefs, resetPrefs, formatEnergy }}>
      {children}
    </PreferencesContext.Provider>
  );
}

export function usePreferences() {
  const ctx = useContext(PreferencesContext);
  if (!ctx) throw new Error('usePreferences must be used within PreferencesProvider');
  return ctx;
}
