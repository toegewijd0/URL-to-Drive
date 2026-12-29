import { useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  FileUp,
  Folder,
  HardDriveUpload,
  Link2,
  Loader2,
  Server,
  UploadCloud,
  X,
} from 'lucide-react';
import type {
  ServerTransferProgress,
  ServerTransferResult,
  TransferStage,
  TransferTab,
  UploadProgress,
} from '../types/transfer';
import {
  formatBytes,
  inferMimeTypeFromFilename,
  resolveTargetFilename,
} from '../utils/fileMetadata';

interface UploadPipelineCardProps {
  activeTab: TransferTab;
  onTabChange: (tab: TransferTab) => void;
  sourceUrl: string;
  onSourceUrlChange: (value: string) => void;
  customFilename: string;
  onCustomFilenameChange: (value: string) => void;
  targetFolder: string;
  stage: TransferStage;
  serverProgress: ServerTransferProgress | null;
  lastCompletedResult: ServerTransferResult | null;
  uploadProgress: UploadProgress | null;
  folderStatusMessage: string | null;
  errorMessage: string | null;
  onStartServerTransfer: () => void;
  onSelectLocalFile: (file: File) => void;
  onCancelTransfer: () => void;
  onResetPipeline: () => void;
}

export function UploadPipelineCard({
  activeTab,
  onTabChange,
  sourceUrl,
  onSourceUrlChange,
  customFilename,
  onCustomFilenameChange,
  targetFolder,
  stage,
  serverProgress,
  lastCompletedResult,
  uploadProgress,
  folderStatusMessage,
  errorMessage,
  onStartServerTransfer,
  onSelectLocalFile,
  onCancelTransfer,
  onResetPipeline,
}: UploadPipelineCardProps) {
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const isRunning =
    stage === 'fetching' ||
    stage === 'resolving_folder' ||
    stage === 'streaming' ||
    stage === 'uploading_local';

  const previewFilename = resolveTargetFilename({
    customFilename,
    url: activeTab === 'url' ? sourceUrl : undefined,
  });
  const previewMime =
    serverProgress?.mimeType && serverProgress.mimeType !== 'application/octet-stream'
      ? serverProgress.mimeType
      : inferMimeTypeFromFilename(previewFilename);
  const effectiveFolder = targetFolder.trim() || 'Drive Root';

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onStartServerTransfer();
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onSelectLocalFile(file);
    }
    e.target.value = '';
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (isRunning) return;
    const file = e.dataTransfer.files?.[0];
    if (file) {
      onSelectLocalFile(file);
    }
  };

  const serverPercent =
    stage === 'completed' && activeTab === 'url'
      ? 100
      : serverProgress?.percent ?? null;

  const localPercent =
    stage === 'completed' && activeTab === 'local' ? 100 : uploadProgress?.percent ?? 0;

  return (
    <section
      id="pipeline-section"
      aria-labelledby="pipeline-heading"
      className="bg-zinc-900 border border-zinc-800 rounded-xl overflow-hidden"
    >
      <div className="px-6 py-5 border-b border-zinc-800 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 id="pipeline-heading" className="text-lg font-semibold text-zinc-100">
            2. Transfer Pipeline
          </h2>
          <p className="text-sm text-zinc-400 mt-0.5">
            Stream remote URLs directly on the server or upload local files from disk.
          </p>
        </div>

        <div className="flex items-center gap-3">
          {(stage === 'completed' || stage === 'error') && (
            <button
              type="button"
              onClick={onResetPipeline}
              className="text-xs font-medium text-zinc-400 hover:text-zinc-100 transition-colors cursor-pointer whitespace-nowrap"
            >
              Reset status
            </button>
          )}

          <div
            role="tablist"
            aria-label="Transfer source mode"
            className="inline-flex items-center gap-1 p-1 bg-zinc-950 border border-zinc-800 rounded-lg"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'url'}
              disabled={isRunning}
              onClick={() => onTabChange('url')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 ${
                activeTab === 'url'
                  ? 'bg-zinc-800 text-zinc-100'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Server className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Stream from URL</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'local'}
              disabled={isRunning}
              onClick={() => onTabChange('local')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 ${
                activeTab === 'local'
                  ? 'bg-zinc-800 text-zinc-100'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <HardDriveUpload className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Local File</span>
            </button>
          </div>
        </div>
      </div>

      <div className="p-6 space-y-5">
        {activeTab === 'url' ? (
          <form onSubmit={handleFormSubmit} className="space-y-5">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              <div className="lg:col-span-8">
                <label
                  htmlFor="source-url"
                  className="block text-sm font-medium text-zinc-200 mb-2"
                >
                  Direct File or Video URL
                </label>
                <div className="relative">
                  <Link2
                    className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    id="source-url"
                    type="url"
                    value={sourceUrl}
                    onChange={(e) => onSourceUrlChange(e.target.value)}
                    disabled={isRunning}
                    placeholder="https://cdn.example.com/exports/video_master.mp4"
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-lg pl-10 pr-4 py-2.5 text-sm font-mono text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 disabled:opacity-60 transition-colors"
                  />
                </div>
              </div>

              <div className="lg:col-span-4">
                <label
                  htmlFor="custom-filename"
                  className="block text-sm font-medium text-zinc-200 mb-2"
                >
                  Custom Filename <span className="text-zinc-500 font-normal">(optional)</span>
                </label>
                <input
                  id="custom-filename"
                  type="text"
                  value={customFilename}
                  onChange={(e) => onCustomFilenameChange(e.target.value)}
                  disabled={isRunning}
                  placeholder="Auto-detected if blank"
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3.5 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 disabled:opacity-60 transition-colors"
                />
              </div>
            </div>

            <div
              aria-label="Detected file metadata preview"
              className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-lg bg-zinc-950 border border-zinc-800/90 text-xs text-zinc-400"
            >
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                <span className="text-zinc-500">Target file:</span>
                <span className="font-mono text-zinc-200 truncate max-w-[260px] sm:max-w-sm">
                  {sourceUrl.trim() || customFilename.trim()
                    ? serverProgress?.filename || previewFilename
                    : 'Awaiting URL'}
                </span>
                <span className="text-zinc-600" aria-hidden="true">
                  ·
                </span>
                <span className="font-mono text-zinc-300">{previewMime}</span>
              </div>

              <div className="flex items-center gap-1.5 text-zinc-300 shrink-0">
                <Folder className="w-3.5 h-3.5 text-zinc-500" aria-hidden="true" />
                <span className="font-mono">{effectiveFolder}</span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="submit"
                disabled={isRunning}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg text-sm font-medium bg-indigo-600 text-white hover:bg-indigo-500 disabled:opacity-60 disabled:cursor-not-allowed transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-400 whitespace-nowrap shrink-0 cursor-pointer"
              >
                {isRunning ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />
                    <span>Streaming on Server...</span>
                  </>
                ) : (
                  <>
                    <Server className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>Stream URL to Google Drive</span>
                  </>
                )}
              </button>

              {isRunning && (
                <button
                  type="button"
                  onClick={onCancelTransfer}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg text-sm font-medium bg-zinc-800 text-zinc-200 hover:bg-zinc-700 border border-zinc-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <X className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Cancel</span>
                </button>
              )}
            </div>

            {/* Live Server Stream Progress */}
            <div className="pt-4 border-t border-zinc-800 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-medium text-zinc-200">
                  <UploadCloud
                    className={`w-4 h-4 shrink-0 ${
                      stage === 'completed'
                        ? 'text-emerald-400'
                        : isRunning
                          ? 'text-indigo-400'
                          : 'text-zinc-500'
                    }`}
                    aria-hidden="true"
                  />
                  <span>
                    {serverProgress?.message || 'Server Stream · Remote URL → Google Drive'}
                  </span>
                </div>

                <div className="text-xs font-mono tabular-nums text-zinc-400 flex items-center gap-2">
                  {serverProgress ? (
                    <>
                      <span className="text-zinc-200">
                        {formatBytes(serverProgress.bytesTransferred)}
                        {serverProgress.totalBytes
                          ? ` / ${formatBytes(serverProgress.totalBytes)}`
                          : ''}
                      </span>
                      {serverPercent !== null && (
                        <>
                          <span className="text-zinc-600" aria-hidden="true">
                            ·
                          </span>
                          <span
                            className={
                              serverPercent === 100 ? 'text-emerald-300' : 'text-indigo-300'
                            }
                          >
                            {serverPercent}%
                          </span>
                        </>
                      )}
                      {serverProgress.mimeType && (
                        <>
                          <span className="text-zinc-600" aria-hidden="true">
                            ·
                          </span>
                          <span>{serverProgress.mimeType}</span>
                        </>
                      )}
                    </>
                  ) : (
                    <span>Ready to stream</span>
                  )}
                </div>
              </div>

              <div
                role="progressbar"
                aria-label="Server stream transfer progress"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={serverPercent ?? undefined}
                className="h-2 w-full rounded-full bg-zinc-800 overflow-hidden"
              >
                {(isRunning && serverPercent === null) ||
                (serverPercent !== null && serverPercent > 0) ? (
                  <div
                    className={`h-full rounded-full transition-all duration-150 ${
                      serverPercent === 100 ? 'bg-emerald-500' : 'bg-indigo-500'
                    } ${isRunning && serverPercent === null ? 'animate-pulse' : ''}`}
                    style={{
                      width:
                        isRunning && serverPercent === null
                          ? '65%'
                          : `${serverPercent ?? 0}%`,
                    }}
                  />
                ) : null}
              </div>
            </div>
          </form>
        ) : (
          <div className="space-y-5">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-end">
              <div className="lg:col-span-6">
                <label
                  htmlFor="local-custom-filename"
                  className="block text-sm font-medium text-zinc-200 mb-2"
                >
                  Custom Filename <span className="text-zinc-500 font-normal">(optional)</span>
                </label>
                <input
                  id="local-custom-filename"
                  type="text"
                  value={customFilename}
                  onChange={(e) => onCustomFilenameChange(e.target.value)}
                  disabled={isRunning}
                  placeholder="Uses original file name if blank"
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3.5 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 disabled:opacity-60 transition-colors"
                />
              </div>

              <div className="lg:col-span-6">
                <div className="flex items-center justify-between gap-2 px-4 py-2.5 rounded-lg bg-zinc-950 border border-zinc-800/90 text-xs text-zinc-400">
                  <span>Destination folder:</span>
                  <span className="flex items-center gap-1.5 font-mono text-zinc-200">
                    <Folder className="w-3.5 h-3.5 text-zinc-500" aria-hidden="true" />
                    <span>{effectiveFolder}</span>
                  </span>
                </div>
              </div>
            </div>

            <div
              onDragOver={(e) => {
                e.preventDefault();
                if (!isRunning) setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              className={`p-8 rounded-xl border border-dashed transition-colors text-center ${
                isDragging
                  ? 'border-indigo-400 bg-indigo-950/25'
                  : 'border-zinc-700 bg-zinc-950 hover:border-zinc-600'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                onChange={handleFileChange}
                disabled={isRunning}
                className="sr-only"
                aria-label="Choose local file to upload to Google Drive"
              />
              <div className="flex flex-col items-center gap-3">
                <FileUp className="w-6 h-6 text-indigo-400" aria-hidden="true" />
                <div className="space-y-1">
                  <p className="text-sm font-medium text-zinc-200">
                    Drag &amp; drop a file from disk here
                  </p>
                  <p className="text-xs text-zinc-400">
                    Uploads directly via chunked resumable upload to{' '}
                    <span className="font-mono text-zinc-300">{effectiveFolder}</span>
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={isRunning}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-medium bg-indigo-600 text-white hover:bg-indigo-500 disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    {isRunning ? 'Uploading...' : 'Choose Local File'}
                  </button>
                  {isRunning && (
                    <button
                      type="button"
                      onClick={onCancelTransfer}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium bg-zinc-800 text-zinc-200 hover:bg-zinc-700 border border-zinc-700 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <X className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>Cancel</span>
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Local Chunked Upload Progress */}
            <div className="pt-4 border-t border-zinc-800 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-medium text-zinc-200">
                  <UploadCloud
                    className={`w-4 h-4 shrink-0 ${
                      stage === 'uploading_local' || stage === 'completed'
                        ? 'text-emerald-400'
                        : 'text-zinc-500'
                    }`}
                    aria-hidden="true"
                  />
                  <span>Resumable Upload to Google Drive</span>
                </div>

                <div className="text-xs font-mono tabular-nums text-zinc-400 flex items-center gap-2">
                  {stage === 'resolving_folder' && folderStatusMessage ? (
                    <span className="text-emerald-300">{folderStatusMessage}</span>
                  ) : uploadProgress ? (
                    <>
                      <span className="text-zinc-200">
                        {formatBytes(uploadProgress.uploadedBytes)} /{' '}
                        {formatBytes(uploadProgress.totalBytes)}
                      </span>
                      <span className="text-zinc-600" aria-hidden="true">
                        ·
                      </span>
                      <span>
                        Chunk {uploadProgress.currentChunk}/{uploadProgress.totalChunks}
                      </span>
                      <span className="text-zinc-600" aria-hidden="true">
                        ·
                      </span>
                      <span className="text-emerald-300">{localPercent}%</span>
                    </>
                  ) : (
                    <span>Waiting for file</span>
                  )}
                </div>
              </div>

              <div
                role="progressbar"
                aria-label="Local file upload progress"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={localPercent}
                className="h-2 w-full rounded-full bg-zinc-800 overflow-hidden"
              >
                {(stage === 'resolving_folder' || localPercent > 0) && (
                  <div
                    className={`h-full rounded-full bg-emerald-500 transition-all duration-150 ${
                      stage === 'resolving_folder' ? 'animate-pulse' : ''
                    }`}
                    style={{
                      width: stage === 'resolving_folder' ? '15%' : `${localPercent}%`,
                    }}
                  />
                )}
              </div>
            </div>
          </div>
        )}

        {/* Completion Banner */}
        {stage === 'completed' && (
          <div
            role="status"
            className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-lg border border-emerald-500/30 bg-emerald-950/25 text-sm text-emerald-200"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
              <span>
                Upload complete. Saved in{' '}
                <span className="font-mono text-emerald-100">
                  {lastCompletedResult?.folderName || effectiveFolder}
                </span>
                .
              </span>
            </div>

            {lastCompletedResult?.webViewLink && (
              <a
                href={lastCompletedResult.webViewLink}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-300 hover:text-emerald-100 underline underline-offset-4 whitespace-nowrap shrink-0"
              >
                <span>Open in Google Drive</span>
                <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              </a>
            )}
          </div>
        )}

        {/* Error Banner */}
        {stage === 'error' && errorMessage && (
          <div
            role="alert"
            className="flex items-start gap-2.5 p-3.5 rounded-lg border border-rose-500/30 bg-rose-950/25 text-sm text-rose-200"
          >
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{errorMessage}</span>
          </div>
        )}
      </div>
    </section>
  );
}
