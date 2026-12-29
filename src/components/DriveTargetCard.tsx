import { CheckCircle2, FolderOpen, RefreshCw } from 'lucide-react';
import type { DriveUser } from '../types/transfer';

interface DriveTargetCardProps {
  driveUser: DriveUser | null;
  targetFolder: string;
  onTargetFolderChange: (value: string) => void;
  onSwitchAccount: () => void;
}

export function DriveTargetCard({
  driveUser,
  targetFolder,
  onTargetFolderChange,
  onSwitchAccount,
}: DriveTargetCardProps) {
  return (
    <section
      id="target-section"
      aria-labelledby="target-heading"
      className="bg-zinc-900 border border-zinc-800 rounded-xl overflow-hidden"
    >
      <div className="px-6 py-5 border-b border-zinc-800 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 id="target-heading" className="text-lg font-semibold text-zinc-100">
            1. Google Drive Destination
          </h2>
          <p className="text-sm text-zinc-400 mt-0.5">
            Connected via Google Drive Workspace integration. Choose the destination folder for
            transfers.
          </p>
        </div>

        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-400">
          <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Drive Connected</span>
        </span>
      </div>

      <div className="p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
          <div className="flex flex-wrap items-center gap-2 text-zinc-200">
            <span className="font-medium text-emerald-300">
              {driveUser?.displayName || 'Google Drive Account'}
            </span>
            {driveUser?.emailAddress && (
              <>
                <span className="text-zinc-600" aria-hidden="true">
                  ·
                </span>
                <span className="text-zinc-400 font-mono text-xs">{driveUser.emailAddress}</span>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={onSwitchAccount}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-400 hover:text-indigo-300 transition-colors cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Switch Google account</span>
          </button>
        </div>

        <div className="pt-4 border-t border-zinc-800">
          <label
            htmlFor="target-folder-name"
            className="block text-sm font-medium text-zinc-200 mb-2"
          >
            Target Folder Name <span className="text-zinc-500 font-normal">(optional)</span>
          </label>
          <div className="relative max-w-md">
            <FolderOpen
              className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              id="target-folder-name"
              type="text"
              value={targetFolder}
              onChange={(e) => onTargetFolderChange(e.target.value)}
              placeholder="ai_video_pipeline"
              className="w-full bg-zinc-950 border border-zinc-800 rounded-lg pl-10 pr-4 py-2.5 text-sm font-mono text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 transition-colors"
            />
          </div>
          <p className="text-xs text-zinc-400 mt-1.5">
            Automatically finds or creates this folder in your Google Drive before streaming
            uploads. Leave blank to upload to your Drive root.
          </p>
        </div>
      </div>
    </section>
  );
}
