import { useState } from 'react';
import { ArrowRight, GitPullRequest, Layers, Shield } from 'lucide-react';
import { signInWithPopup } from 'firebase/auth';
import { auth, googleProvider } from '../lib/firebase';

export function SignInView() {
  const [signingIn, setSigningIn] = useState(false);
  const [error, setError] = useState('');

  const handleSignIn = async () => {
    setError('');
    setSigningIn(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in with Google.');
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
          <button
            type="button"
            onClick={handleSignIn}
            disabled={signingIn}
            className="px-3.5 py-1.5 text-sm font-medium text-slate-700 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors disabled:opacity-60 whitespace-nowrap cursor-pointer"
          >
            Sign in
          </button>
          <button
            type="button"
            onClick={handleSignIn}
            disabled={signingIn}
            className="px-3.5 py-1.5 text-sm font-medium bg-blue-700 text-white hover:bg-blue-800 rounded-lg transition-colors disabled:opacity-60 whitespace-nowrap cursor-pointer"
          >
            Sign up
          </button>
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
                    Push queued fixes to GitHub or GitLab and ingest verified status webhooks.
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
            <h2 className="text-xl font-semibold text-slate-900">Sign in to RelayDesk</h2>
            <p className="mt-2 text-sm text-slate-600 leading-relaxed">
              Use your Google account to access the operator dashboard or your organization’s Tier 1 support portal.
            </p>

            <button
              type="button"
              onClick={handleSignIn}
              disabled={signingIn}
              className="mt-6 w-full py-2.5 px-4 bg-blue-700 text-white text-sm font-medium rounded-lg hover:bg-blue-800 disabled:opacity-60 transition-colors flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
            >
              <span>{signingIn ? 'Signing in...' : 'Continue with Google'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>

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
