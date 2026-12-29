import { ExternalLink, FileCheck2, Trash2 } from 'lucide-react';
import type { TransferHistoryItem } from '../types/transfer';
import { formatBytes, formatTimestamp } from '../utils/fileMetadata';

interface TransferHistoryLogProps {
  items: TransferHistoryItem[];
  onClearHistory: () => void;
}

export function TransferHistoryLog({ items, onClearHistory }: TransferHistoryLogProps) {
  return (
    <section
      id="history-section"
      aria-labelledby="history-heading"
      className="bg-zinc-900 border border-zinc-800 rounded-xl overflow-hidden"
    >
      <div className="px-6 py-5 border-b border-zinc-800 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-baseline gap-3">
          <h2 id="history-heading" className="text-lg font-semibold text-zinc-100">
            3. Transfer History
          </h2>
          <span className="text-xs text-zinc-400 tabular-nums">
            {items.length} {items.length === 1 ? 'transfer' : 'transfers'}
          </span>
        </div>

        {items.length > 0 && (
          <button
            type="button"
            onClick={onClearHistory}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-400 hover:text-rose-300 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Trash2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Clear history</span>
          </button>
        )}
      </div>

      {items.length === 0 ? (
        <div className="px-6 py-12 text-center space-y-2">
          <FileCheck2 className="w-7 h-7 text-zinc-600 mx-auto" aria-hidden="true" />
          <p className="text-sm font-medium text-zinc-300">No completed transfers yet</p>
          <p className="text-xs text-zinc-500 max-w-md mx-auto">
            Files streamed from a remote URL or uploaded from disk will appear here with their
            size, timestamp, and a direct Google Drive link.
          </p>
        </div>
      ) : (
        <ul className="divide-y divide-zinc-800">
          {items.map((item) => (
            <li
              key={item.id}
              className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-zinc-800/35 transition-colors"
            >
              <div className="min-w-0 space-y-1">
                <p className="text-sm font-medium text-zinc-100 truncate">{item.filename}</p>
                <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-400">
                  <span className="font-mono tabular-nums text-zinc-300">
                    {formatBytes(item.sizeBytes)}
                  </span>
                  <span className="text-zinc-600" aria-hidden="true">
                    ·
                  </span>
                  <span className="font-mono text-zinc-400">{item.folderName}</span>
                  <span className="text-zinc-600" aria-hidden="true">
                    ·
                  </span>
                  <span className="tabular-nums">{formatTimestamp(item.completedAt)}</span>
                  <span className="text-zinc-600" aria-hidden="true">
                    ·
                  </span>
                  <span>{item.sourceType === 'local' ? 'Local file' : 'Server stream'}</span>
                </div>
              </div>

              <a
                href={item.webViewLink}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium bg-zinc-800 text-emerald-300 hover:bg-zinc-700 border border-zinc-700 transition-colors whitespace-nowrap shrink-0 self-start sm:self-center"
              >
                <span>Open in Google Drive</span>
                <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              </a>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
