import { Loader2 } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { DriveTargetCard } from './components/DriveTargetCard';
import { Header } from './components/Header';
import { SignedOutLanding } from './components/SignedOutLanding';
import { TransferHistoryLog } from './components/TransferHistoryLog';
import { UploadPipelineCard } from './components/UploadPipelineCard';
import type {
  DriveUser,
  ServerTransferProgress,
  ServerTransferResult,
  TransferHistoryItem,
  TransferStage,
  TransferTab,
  UploadProgress,
} from './types/transfer';
import {
  DEFAULT_FOLDER_NAME,
  DriveAuthExpiredError,
  findOrCreateDriveFolder,
  initResumableUploadSession,
  uploadBlobInChunks,
} from './utils/driveApi';
import {
  classifyDownloadError,
  inferMimeTypeFromFilename,
  isValidHttpUrl,
  normalizeMimeType,
} from './utils/fileMetadata';
import {
  clearCachedAccessToken,
  googleSignIn,
  initAuth,
  logout,
} from './utils/firebaseAuth';
import { streamUrlTransferViaServer } from './utils/serverTransferClient';

const STORAGE_KEYS = {
  targetFolder: 'gdrive_uploader_target_folder',
  history: 'gdrive_uploader_history',
} as const;

function readStoredString(key: string, fallback: string): string {
  try {
    const val = window.localStorage.getItem(key);
    return val !== null ? val : fallback;
  } catch {
    return fallback;
  }
}

function readStoredHistory(): TransferHistoryItem[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEYS.history);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as TransferHistoryItem[]) : [];
  } catch {
    return [];
  }
}

export default function App() {
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [needsAuth, setNeedsAuth] = useState(true);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [driveUser, setDriveUser] = useState<DriveUser | null>(null);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  const [targetFolder, setTargetFolder] = useState(() =>
    readStoredString(STORAGE_KEYS.targetFolder, DEFAULT_FOLDER_NAME)
  );
  const [activeTab, setActiveTab] = useState<TransferTab>('url');
  const [sourceUrl, setSourceUrl] = useState('');
  const [customFilename, setCustomFilename] = useState('');
  const [stage, setStage] = useState<TransferStage>('idle');
  const [serverProgress, setServerProgress] = useState<ServerTransferProgress | null>(null);
  const [lastCompletedResult, setLastCompletedResult] = useState<ServerTransferResult | null>(null);
  const [uploadProgress, setUploadProgress] = useState<UploadProgress | null>(null);
  const [folderStatusMessage, setFolderStatusMessage] = useState<string | null>(null);
  const [pipelineError, setPipelineError] = useState<string | null>(null);
  const [history, setHistory] = useState<TransferHistoryItem[]>(readStoredHistory);

  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const unsubscribe = initAuth(
      (signedInUser, token) => {
        setDriveUser({
          displayName: signedInUser.displayName,
          emailAddress: signedInUser.email,
          photoLink: signedInUser.photoURL,
        });
        setAccessToken(token);
        setNeedsAuth(false);
        setIsCheckingAuth(false);
      },
      () => {
        setDriveUser(null);
        setAccessToken(null);
        setNeedsAuth(true);
        setIsCheckingAuth(false);
      }
    );
    return unsubscribe;
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.targetFolder, targetFolder);
    } catch {
      // Ignore storage quota issues
    }
  }, [targetFolder]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.history, JSON.stringify(history));
    } catch {
      // Ignore storage quota issues
    }
  }, [history]);

  const handleSignIn = useCallback(async () => {
    setIsSigningIn(true);
    setAuthNotice(null);
    try {
      const result = await googleSignIn();
      setDriveUser({
        displayName: result.user.displayName,
        emailAddress: result.user.email,
        photoLink: result.user.photoURL,
      });
      setAccessToken(result.accessToken);
      setNeedsAuth(false);
    } catch (err) {
      setAuthNotice(
        err instanceof Error && err.message
          ? err.message
          : 'Sign-in was cancelled or blocked. Please allow pop-ups and try again.'
      );
    } finally {
      setIsSigningIn(false);
    }
  }, []);

  const handleSignOut = useCallback(async () => {
    abortControllerRef.current?.abort();
    await logout();
    setAccessToken(null);
    setDriveUser(null);
    setNeedsAuth(true);
    setStage('idle');
    setServerProgress(null);
    setUploadProgress(null);
    setLastCompletedResult(null);
    setPipelineError(null);
  }, []);

  const handleExpiredToken = useCallback((message: string) => {
    clearCachedAccessToken();
    setAccessToken(null);
    setNeedsAuth(true);
    setAuthNotice(message);
  }, []);

  const handleStartServerTransfer = useCallback(async () => {
    setPipelineError(null);
    setLastCompletedResult(null);

    if (!accessToken) {
      handleExpiredToken('Your Google Drive session expired. Please sign in again.');
      return;
    }

    const trimmedUrl = sourceUrl.trim();
    if (!isValidHttpUrl(trimmedUrl)) {
      setStage('error');
      setPipelineError('Enter a valid http:// or https:// direct file URL.');
      return;
    }

    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setUploadProgress(null);
    setFolderStatusMessage(null);
    setServerProgress({
      stage: 'fetching',
      message: 'Connecting to remote URL on server...',
      bytesTransferred: 0,
      totalBytes: null,
      percent: null,
    });
    setStage('fetching');

    try {
      const result = await streamUrlTransferViaServer({
        url: trimmedUrl,
        fileName: customFilename,
        folderName: targetFolder,
        accessToken,
        signal: controller.signal,
        onProgress: (progress) => {
          setServerProgress(progress);
          setStage(progress.stage);
        },
      });

      const historyItem: TransferHistoryItem = {
        id: `${result.fileId}-${Date.now()}`,
        fileId: result.fileId,
        filename: result.filename,
        sizeBytes: result.sizeBytes,
        mimeType: result.mimeType,
        folderName: result.folderName,
        webViewLink: result.webViewLink,
        sourceType: 'server_url',
        sourceUrl: trimmedUrl,
        completedAt: new Date().toISOString(),
      };

      setLastCompletedResult(result);
      setHistory((prev) => [historyItem, ...prev]);
      setStage('completed');
    } catch (err) {
      if (err instanceof DriveAuthExpiredError) {
        handleExpiredToken(err.message);
        return;
      }
      const classified = classifyDownloadError(err);
      if (classified.isAborted) {
        setStage('idle');
        setServerProgress(null);
        return;
      }
      setStage('error');
      setPipelineError(classified.message);
    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
    }
  }, [accessToken, customFilename, handleExpiredToken, sourceUrl, targetFolder]);

  const handleSelectLocalFile = useCallback(
    async (file: File) => {
      setPipelineError(null);
      setLastCompletedResult(null);

      if (!accessToken) {
        handleExpiredToken('Your Google Drive session expired. Please sign in again.');
        return;
      }

      abortControllerRef.current?.abort();
      const controller = new AbortController();
      abortControllerRef.current = controller;

      const resolvedName = customFilename.trim() || file.name;
      const resolvedMime =
        normalizeMimeType(file.type) !== 'application/octet-stream'
          ? normalizeMimeType(file.type)
          : inferMimeTypeFromFilename(resolvedName);

      setServerProgress(null);
      setUploadProgress(null);

      try {
        const folderInput = targetFolder.trim();
        setStage('resolving_folder');
        setFolderStatusMessage(
          folderInput ? `Finding or creating "${folderInput}"...` : 'Preparing Drive root...'
        );

        const folder = folderInput
          ? await findOrCreateDriveFolder(accessToken, folderInput)
          : null;

        setStage('uploading_local');
        setFolderStatusMessage(null);

        const uploadSessionUrl = await initResumableUploadSession({
          accessToken,
          filename: resolvedName,
          mimeType: resolvedMime,
          totalSize: file.size,
          parentFolderId: folder?.id,
        });

        const uploaded = await uploadBlobInChunks({
          uploadUrl: uploadSessionUrl,
          blob: file,
          mimeType: resolvedMime,
          onProgress: (progress) => setUploadProgress(progress),
          signal: controller.signal,
        });

        const completedSummary: ServerTransferResult = {
          fileId: uploaded.id,
          filename: uploaded.name || resolvedName,
          sizeBytes: uploaded.sizeBytes || file.size,
          mimeType: uploaded.mimeType || resolvedMime,
          folderName: folder?.name || 'Drive Root',
          webViewLink: uploaded.webViewLink,
        };

        const historyItem: TransferHistoryItem = {
          id: `${uploaded.id}-${Date.now()}`,
          fileId: completedSummary.fileId,
          filename: completedSummary.filename,
          sizeBytes: completedSummary.sizeBytes,
          mimeType: completedSummary.mimeType,
          folderName: completedSummary.folderName,
          webViewLink: completedSummary.webViewLink,
          sourceType: 'local',
          completedAt: new Date().toISOString(),
        };

        setLastCompletedResult(completedSummary);
        setHistory((prev) => [historyItem, ...prev]);
        setStage('completed');
      } catch (err) {
        if (err instanceof DriveAuthExpiredError) {
          handleExpiredToken(err.message);
          return;
        }
        const classified = classifyDownloadError(err);
        if (classified.isAborted) {
          setStage('idle');
          return;
        }
        setStage('error');
        setPipelineError(classified.message);
      } finally {
        if (abortControllerRef.current === controller) {
          abortControllerRef.current = null;
        }
      }
    },
    [accessToken, customFilename, handleExpiredToken, targetFolder]
  );

  const handleCancelTransfer = useCallback(() => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    setStage('idle');
    setServerProgress(null);
    setUploadProgress(null);
    setFolderStatusMessage(null);
    setPipelineError(null);
  }, []);

  const handleResetPipeline = useCallback(() => {
    setStage('idle');
    setServerProgress(null);
    setLastCompletedResult(null);
    setUploadProgress(null);
    setFolderStatusMessage(null);
    setPipelineError(null);
  }, []);

  const handleTabChange = useCallback((tab: TransferTab) => {
    setActiveTab(tab);
    setStage('idle');
    setServerProgress(null);
    setLastCompletedResult(null);
    setUploadProgress(null);
    setFolderStatusMessage(null);
    setPipelineError(null);
  }, []);

  const handleClearHistory = useCallback(() => {
    setHistory([]);
  }, []);

  if (isCheckingAuth) {
    return (
      <div className="min-h-screen bg-[#09090b] text-zinc-100 flex items-center justify-center">
        <div className="flex items-center gap-3 text-sm text-zinc-400">
          <Loader2 className="w-4 h-4 animate-spin text-indigo-400" aria-hidden="true" />
          <span>Checking Google Drive session...</span>
        </div>
      </div>
    );
  }

  if (needsAuth) {
    return (
      <SignedOutLanding
        onSignIn={handleSignIn}
        isSigningIn={isSigningIn}
        notice={authNotice}
      />
    );
  }

  return (
    <div id="top" className="min-h-screen bg-[#09090b] text-zinc-100 flex flex-col">
      <Header userEmail={driveUser?.emailAddress} onSignOut={handleSignOut} />

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-10 space-y-8">
        <div className="max-w-3xl space-y-2">
          <h1
            className="text-3xl sm:text-4xl font-bold tracking-tight text-zinc-50"
            style={{ textWrap: 'balance' }}
          >
            Server-Side URL to Google Drive Transfer
          </h1>
          <p className="text-base text-zinc-400 leading-relaxed">
            Fetch any direct video, archive, or document URL on the Node.js server and stream it
            straight into your chosen Google Drive folder without browser CORS limits.
          </p>
        </div>

        <DriveTargetCard
          driveUser={driveUser}
          targetFolder={targetFolder}
          onTargetFolderChange={setTargetFolder}
          onSwitchAccount={handleSignIn}
        />

        <UploadPipelineCard
          activeTab={activeTab}
          onTabChange={handleTabChange}
          sourceUrl={sourceUrl}
          onSourceUrlChange={setSourceUrl}
          customFilename={customFilename}
          onCustomFilenameChange={setCustomFilename}
          targetFolder={targetFolder}
          stage={stage}
          serverProgress={serverProgress}
          lastCompletedResult={lastCompletedResult}
          uploadProgress={uploadProgress}
          folderStatusMessage={folderStatusMessage}
          errorMessage={pipelineError}
          onStartServerTransfer={handleStartServerTransfer}
          onSelectLocalFile={handleSelectLocalFile}
          onCancelTransfer={handleCancelTransfer}
          onResetPipeline={handleResetPipeline}
        />

        <TransferHistoryLog items={history} onClearHistory={handleClearHistory} />
      </main>
    </div>
  );
}
