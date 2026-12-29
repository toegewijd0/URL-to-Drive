import { AlertCircle, FolderGit2, Loader2, Server, ShieldCheck } from 'lucide-react';

interface SignedOutLandingProps {
  onSignIn: () => void;
  isSigningIn: boolean;
  notice: string | null;
}

export function SignedOutLanding({ onSignIn, isSigningIn, notice }: SignedOutLandingProps) {
  return (
    <div className="min-h-screen bg-[#09090b] text-zinc-100 flex flex-col justify-center px-4 sm:px-6 py-12">
      <div className="max-w-xl w-full mx-auto bg-zinc-900 border border-zinc-800 rounded-xl overflow-hidden">
        <div className="p-6 sm:p-8 space-y-6">
          <div className="space-y-3">
            <h1
              className="text-2xl sm:text-3xl font-bold tracking-tight text-zinc-50"
              style={{ textWrap: 'balance' }}
            >
              URL to Google Drive Uploader
            </h1>
            <p className="text-sm sm:text-base text-zinc-400 leading-relaxed">
              Sign in with your Google account to stream remote file and video URLs directly on
              the server into your chosen Google Drive folder—bypassing browser CORS blocks and
              local upload bandwidth.
            </p>
          </div>

          <div className="border-t border-b border-zinc-800 py-4 space-y-3 text-xs sm:text-sm text-zinc-300">
            <div className="flex items-start gap-3">
              <Server className="w-4 h-4 text-indigo-400 shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                Server-side streaming transfers remote files straight into Google Drive without
                buffering in your browser.
              </span>
            </div>
            <div className="flex items-start gap-3">
              <FolderGit2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                Automatically finds or creates your target folder (such as{' '}
                <span className="font-mono text-zinc-100">ai_video_pipeline</span>).
              </span>
            </div>
            <div className="flex items-start gap-3">
              <ShieldCheck className="w-4 h-4 text-zinc-400 shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                Scoped strictly to files and folders created by this app in Google Drive.
              </span>
            </div>
          </div>

          {notice && (
            <div
              role="alert"
              className="flex items-start gap-2.5 p-3.5 rounded-lg border border-amber-500/30 bg-amber-950/25 text-sm text-amber-200"
            >
              <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{notice}</span>
            </div>
          )}

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <button
              type="button"
              onClick={onSignIn}
              disabled={isSigningIn}
              className="inline-flex items-center justify-center gap-3 px-5 py-2.5 rounded-lg text-sm font-medium bg-white text-zinc-900 hover:bg-zinc-100 disabled:opacity-60 disabled:cursor-not-allowed transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-400 whitespace-nowrap shrink-0 cursor-pointer shadow-sm"
            >
              {isSigningIn ? (
                <Loader2 className="w-4 h-4 animate-spin text-zinc-700 shrink-0" aria-hidden="true" />
              ) : (
                <svg
                  className="w-4 h-4 shrink-0"
                  viewBox="0 0 48 48"
                  aria-hidden="true"
                >
                  <path
                    fill="#EA4335"
                    d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                  />
                  <path
                    fill="#4285F4"
                    d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                  />
                  <path
                    fill="#34A853"
                    d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                  />
                </svg>
              )}
              <span>{isSigningIn ? 'Signing in...' : 'Sign in with Google'}</span>
            </button>

            <span className="text-xs text-zinc-500">
              Google Drive · App-created files only
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
