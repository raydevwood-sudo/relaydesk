import { useState, type FormEvent } from 'react';
import { ArrowRight, GitPullRequest, Layers, Shield } from 'lucide-react';
import { BACKEND_PROVIDER, getBackend } from '../lib/backend';

export function SignInView() {
  const isPocketBase = BACKEND_PROVIDER === 'pocketbase';
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [signingIn, setSigningIn] = useState(false);
  const [error, setError] = useState('');

  const handleGoogleSignIn = async () => {
    setError('');
    setSigningIn(true);
    try {
      await getBackend().signInWithGoogle();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in with Google.');
    } finally {
      setSigningIn(false);
    }
  };

  const handlePasswordSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (!email.trim() || password.length < 8) {
      setError('Enter your email and a password of at least 8 characters.');
      return;
    }
    setSigningIn(true);
    try {
      if (mode === 'signup') {
        await getBackend().signUpWithPassword({
          email,
          password,
          displayName: displayName.trim() || email.split('@')[0],
        });
      } else {
        await getBackend().signInWithPassword(email, password);
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : mode === 'signup'
            ? 'Unable to create account.'
            : 'Invalid email or password.',
      );
    } finally {
      setSigningIn(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <header className="h-16 px-4 sm:px-8 border-b border-slate-200 bg-white flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <span className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            RelayDesk
          </span>
          <span className="hidden md:inline text-xs text-slate-500 whitespace-nowrap truncate">
            Multi-org Tier 1 support and Git sync hub
          </span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {isPocketBase ? (
            <>
              <button
                type="button"
                onClick={() => {
                  setMode('signin');
                  setError('');
                }}
                className="px-3.5 py-1.5 text-sm font-medium text-slate-700 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                Sign in
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('signup');
                  setError('');
                }}
                className="px-3.5 py-1.5 text-sm font-medium bg-blue-700 text-white hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                Sign up
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={handleGoogleSignIn}
                disabled={signingIn}
                className="px-3.5 py-1.5 text-sm font-medium text-slate-700 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors disabled:opacity-60 whitespace-nowrap cursor-pointer"
              >
                Sign in
              </button>
              <button
                type="button"
                onClick={handleGoogleSignIn}
                disabled={signingIn}
                className="px-3.5 py-1.5 text-sm font-medium bg-blue-700 text-white hover:bg-blue-800 rounded-lg transition-colors disabled:opacity-60 whitespace-nowrap cursor-pointer"
              >
                Sign up
              </button>
            </>
          )}
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-6 py-16">
        <div className="max-w-4xl w-full grid lg:grid-cols-2 gap-12 items-center">
          <div>
            <p className="text-xs font-medium text-blue-700 tracking-wide">
              Lightweight operations hub
            </p>
            <h1 className="mt-3 text-4xl font-bold tracking-tight text-slate-900 leading-[1.12] [text-wrap:balance]">
              One workspace for every client queue and Git issue.
            </h1>
            <p className="mt-4 text-base text-slate-600 leading-relaxed max-w-md">
              Give each client organization an isolated Tier 1 ticket portal while managing routing, priority, and bi-directional developer Git sync from a single dashboard.
            </p>

            <div className="mt-8 space-y-4">
              <div className="flex items-start gap-3">
                <Shield className="w-4 h-4 text-slate-700 mt-1 shrink-0" />
                <div>
                  <p className="text-sm font-medium text-slate-900">Strict org isolation</p>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Client Tier 1 teams only see their own tickets and public updates.
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <GitPullRequest className="w-4 h-4 text-slate-700 mt-1 shrink-0" />
                <div>
                  <p className="text-sm font-medium text-slate-900">Bi-directional Git plugins</p>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Push queued fixes to GitHub or GitLab and pull live issue status updates.
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <Layers className="w-4 h-4 text-slate-700 mt-1 shrink-0" />
                <div>
                  <p className="text-sm font-medium text-slate-900">Extensible by design</p>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Add auto-routing rules, outbound webhooks, or new issue adapters as plugins.
                  </p>
                </div>
              </div>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-8">
            {isPocketBase ? (
              <>
                <h2 className="text-xl font-semibold text-slate-900">
                  {mode === 'signup' ? 'Create your RelayDesk account' : 'Sign in to RelayDesk'}
                </h2>
                <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                  {mode === 'signup'
                    ? 'Register with your work email to access the operator dashboard or your organization’s Tier 1 portal.'
                    : 'Use your email and password to sign in to this self-hosted RelayDesk workspace.'}
                </p>

                <form onSubmit={handlePasswordSubmit} className="mt-6 space-y-4">
                  {mode === 'signup' && (
                    <div>
                      <label htmlFor="rd-name" className="block text-xs font-medium text-slate-700 mb-1">
                        Full name
                      </label>
                      <input
                        id="rd-name"
                        type="text"
                        autoComplete="name"
                        value={displayName}
                        onChange={(e) => setDisplayName(e.target.value)}
                        placeholder="Alex Rivera"
                        className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                      />
                    </div>
                  )}
                  <div>
                    <label htmlFor="rd-email" className="block text-xs font-medium text-slate-700 mb-1">
                      Work email
                    </label>
                    <input
                      id="rd-email"
                      type="email"
                      required
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@organization.org"
                      className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                    />
                  </div>
                  <div>
                    <label htmlFor="rd-password" className="block text-xs font-medium text-slate-700 mb-1">
                      Password
                    </label>
                    <input
                      id="rd-password"
                      type="password"
                      required
                      minLength={8}
                      autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="At least 8 characters"
                      className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={signingIn}
                    className="w-full py-2.5 px-4 bg-blue-700 text-white text-sm font-medium rounded-lg hover:bg-blue-800 disabled:opacity-60 transition-colors flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
                  >
                    <span>
                      {signingIn
                        ? mode === 'signup'
                          ? 'Creating account...'
                          : 'Signing in...'
                        : mode === 'signup'
                          ? 'Create account'
                          : 'Sign in'}
                    </span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </form>

                <div className="mt-4 text-center">
                  <button
                    type="button"
                    onClick={() => {
                      setMode((m) => (m === 'signin' ? 'signup' : 'signin'));
                      setError('');
                    }}
                    className="text-xs font-medium text-blue-700 hover:underline cursor-pointer"
                  >
                    {mode === 'signup'
                      ? 'Already have an account? Sign in'
                      : 'Need an account? Sign up'}
                  </button>
                </div>
              </>
            ) : (
              <>
                <h2 className="text-xl font-semibold text-slate-900">Sign in to RelayDesk</h2>
                <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                  Use your Google account to access the operator dashboard or your organization’s Tier 1 support portal.
                </p>

                <button
                  type="button"
                  onClick={handleGoogleSignIn}
                  disabled={signingIn}
                  className="mt-6 w-full py-2.5 px-4 bg-blue-700 text-white text-sm font-medium rounded-lg hover:bg-blue-800 disabled:opacity-60 transition-colors flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
                >
                  <span>{signingIn ? 'Signing in...' : 'Continue with Google'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </>
            )}

            {error && (
              <p className="mt-4 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                {error}
              </p>
            )}

            <div className="mt-6 pt-5 border-t border-slate-100 text-xs text-slate-500 leading-relaxed">
              First-time Tier 1 technician? After signing in, share your User ID with your workspace operator to be assigned to your client organization.
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
