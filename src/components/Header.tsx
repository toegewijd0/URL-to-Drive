import { CloudUpload, LogOut } from 'lucide-react';

interface HeaderProps {
  userEmail?: string | null;
  onSignOut: () => void;
}

export function Header({ userEmail, onSignOut }: HeaderProps) {
  return (
    <header className="border-b border-zinc-800/80 bg-[#09090b]">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3 sm:gap-8">
        <a
          href="#top"
          className="text-sm sm:text-lg font-semibold tracking-tight text-zinc-100 whitespace-nowrap shrink-0 flex items-center gap-2 sm:gap-2.5"
        >
          <CloudUpload className="w-5 h-5 text-indigo-400 shrink-0" aria-hidden="true" />
          <span>URL to Google Drive Uploader</span>
        </a>

        <nav
          aria-label="Primary sections"
          className="hidden md:flex items-center gap-6 text-sm font-medium text-zinc-400"
        >
          <a
            href="#target-section"
            className="hover:text-zinc-100 transition-colors whitespace-nowrap shrink-0"
          >
            Target Folder
          </a>
          <a
            href="#pipeline-section"
            className="hover:text-zinc-100 transition-colors whitespace-nowrap shrink-0"
          >
            Transfer Pipeline
          </a>
          <a
            href="#history-section"
            className="hover:text-zinc-100 transition-colors whitespace-nowrap shrink-0"
          >
            Transfer History
          </a>
        </nav>

        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={onSignOut}
            title={userEmail ? `Signed in as ${userEmail}` : 'Sign out'}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium bg-zinc-900 text-zinc-200 border border-zinc-800 hover:bg-zinc-800 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-400 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5 text-zinc-400 shrink-0" aria-hidden="true" />
            <span>Sign out</span>
          </button>
        </div>
      </div>
    </header>
  );
}
