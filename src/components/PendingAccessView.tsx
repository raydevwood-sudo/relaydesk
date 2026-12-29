import { useState } from 'react';
import { Check, Copy, LogOut } from 'lucide-react';
import { signOut } from 'firebase/auth';
import { auth } from '../lib/firebase';

export function PendingAccessView({ uid, email, displayName }: { uid: string; email: string; displayName: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    await navigator.clipboard.writeText(uid);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <header className="h-14 px-6 border-b border-slate-200 bg-white flex items-center justify-between">
        <span className="font-display text-base font-bold text-slate-900">RelayDesk</span>
        <button
          type="button"
          onClick={() => signOut(auth)}
          className="flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Sign out</span>
        </button>
      </header>
      <main className="flex-1 flex items-center justify-center px-6">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-xl p-8">
          <h1 className="text-xl font-semibold text-slate-900">Waiting for org assignment</h1>
          <p className="mt-2 text-sm text-slate-600 leading-relaxed">
            You’re signed in as <span className="font-medium text-slate-900">{displayName}</span> ({email}), but you haven’t been assigned to a client organization yet.
          </p>
          <p className="mt-4 text-xs text-slate-500">
            Share this User ID with your support operator so they can link your account to your Tier 1 portal:
          </p>
          <div className="mt-2 flex items-center gap-2">
            <code className="flex-1 font-mono text-xs bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-slate-800 truncate">
              {uid}
            </code>
            <button
              type="button"
              onClick={handleCopy}
              className="px-3 py-2 text-xs font-medium border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50 flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'Copied' : 'Copy'}</span>
            </button>
          </div>
        </div>
      </main>
    </div>
  );
}
