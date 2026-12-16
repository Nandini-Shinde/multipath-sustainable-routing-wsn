import { useEffect, useRef, useState } from 'react';
import { X, Lock, UserPlus } from 'lucide-react';
import { apiClient, ApiError, setStoredToken, type AuthUserProfile } from '../api/client';

export function AuthDialog({
  open,
  onClose,
  onAuthenticated,
}: {
  open: boolean;
  onClose: () => void;
  onAuthenticated: (user: AuthUserProfile) => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [affiliation, setAffiliation] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res =
        mode === 'login'
          ? await apiClient.login(email, password)
          : await apiClient.register(name, email, password, affiliation);
      setStoredToken(res.token);
      onAuthenticated(res.user);
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Authentication failed. Check credentials.');
    } finally {
      setLoading(false);
    }
  };

  const fillDemoAccount = () => {
    setMode('login');
    setEmail('researcher@wsnlab.org');
    setPassword('ResearchLab2026!');
    setError(null);
  };

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      aria-labelledby="auth-dialog-title"
      className="m-auto w-full max-w-md rounded-lg border border-white/15 bg-[#121821] p-0 text-[#EDF2F7] backdrop:bg-black/70"
    >
      <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
        <div className="flex items-center gap-2">
          {mode === 'login' ? (
            <Lock className="h-4 w-4 text-teal-400" aria-hidden="true" />
          ) : (
            <UserPlus className="h-4 w-4 text-teal-400" aria-hidden="true" />
          )}
          <h2 id="auth-dialog-title" className="text-base font-semibold">
            {mode === 'login' ? 'Researcher Sign In' : 'Register Researcher Profile'}
          </h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close authentication dialog"
          className="inline-flex h-9 w-9 items-center justify-center rounded border border-white/10 hover:bg-white/5"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4 p-5">
        <div className="rounded border border-teal-400/25 bg-teal-400/5 px-3 py-2.5 text-xs text-[#9FB0C3]">
          <div className="flex items-center justify-between gap-2">
            <span>Seeded Lab Account: <code className="font-mono-data text-teal-200">researcher@wsnlab.org</code></span>
            <button
              type="button"
              onClick={fillDemoAccount}
              className="rounded border border-teal-400/40 px-2 py-0.5 text-[11px] font-medium text-teal-200 hover:bg-teal-400/15"
            >
              Autofill Demo
            </button>
          </div>
        </div>

        {error && (
          <div role="alert" className="rounded border border-rose-400/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
            {error}
          </div>
        )}

        {mode === 'register' && (
          <>
            <div>
              <label htmlFor="auth-name" className="mb-1 block text-xs font-medium text-[#9FB0C3]">
                Full Name
              </label>
              <input
                id="auth-name"
                name="name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Dr. Ada Lovelace…"
                className="w-full rounded border border-white/15 bg-[#18202C] px-3 py-2 text-sm text-[#EDF2F7]"
              />
            </div>
            <div>
              <label htmlFor="auth-affiliation" className="mb-1 block text-xs font-medium text-[#9FB0C3]">
                Research Affiliation
              </label>
              <input
                id="auth-affiliation"
                name="affiliation"
                type="text"
                value={affiliation}
                onChange={(e) => setAffiliation(e.target.value)}
                placeholder="Sensor Systems Lab…"
                className="w-full rounded border border-white/15 bg-[#18202C] px-3 py-2 text-sm text-[#EDF2F7]"
              />
            </div>
          </>
        )}

        <div>
          <label htmlFor="auth-email" className="mb-1 block text-xs font-medium text-[#9FB0C3]">
            Email Address
          </label>
          <input
            id="auth-email"
            name="email"
            type="email"
            autoComplete="email"
            spellCheck={false}
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="researcher@wsnlab.org…"
            className="w-full rounded border border-white/15 bg-[#18202C] px-3 py-2 text-sm text-[#EDF2F7]"
          />
        </div>

        <div>
          <label htmlFor="auth-password" className="mb-1 block text-xs font-medium text-[#9FB0C3]">
            Password
          </label>
          <input
            id="auth-password"
            name="password"
            type="password"
            autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Minimum 8 characters…"
            className="w-full rounded border border-white/15 bg-[#18202C] px-3 py-2 text-sm text-[#EDF2F7]"
          />
        </div>

        <div className="flex items-center justify-between gap-3 pt-1">
          <button
            type="button"
            onClick={() => {
              setMode((m) => (m === 'login' ? 'register' : 'login'));
              setError(null);
            }}
            className="text-xs text-[#9FB0C3] underline underline-offset-4 hover:text-[#EDF2F7]"
          >
            {mode === 'login' ? 'Need a researcher account? Register' : 'Already have an account? Sign in'}
          </button>

          <button
            type="submit"
            disabled={loading}
            className="btn-press min-h-10 rounded bg-teal-500 px-4 py-2 text-xs font-semibold text-[#081217] hover:bg-teal-400 disabled:opacity-50"
          >
            {loading ? 'Authenticating…' : mode === 'login' ? 'Sign In' : 'Create Account'}
          </button>
        </div>
      </form>
    </dialog>
  );
}
