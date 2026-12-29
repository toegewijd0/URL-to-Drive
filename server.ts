import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { streamRemoteUrlToDrive } from './src/server/driveStreamTransfer.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;

interface TransferRequestBody {
  url?: unknown;
  fileName?: unknown;
  folderName?: unknown;
  accessToken?: unknown;
}

function extractBearerToken(req: Request, body: TransferRequestBody): string | null {
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.toLowerCase().startsWith('bearer ')) {
    const token = authHeader.slice('bearer '.length).trim();
    if (token) return token;
  }
  if (typeof body.accessToken === 'string' && body.accessToken.trim()) {
    return body.accessToken.trim();
  }
  return null;
}

function sendSseEvent(res: Response, event: string, data: unknown): void {
  if (res.writableEnded) return;
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

function extractErrorStatus(err: unknown): number {
  if (typeof err === 'object' && err !== null) {
    const maybeStatus = (err as { status?: unknown; code?: unknown }).status ??
      (err as { code?: unknown }).code;
    if (typeof maybeStatus === 'number' && maybeStatus >= 400 && maybeStatus < 600) {
      return maybeStatus;
    }
  }
  return 500;
}

function extractErrorMessage(err: unknown): string {
  if (typeof err === 'object' && err !== null) {
    const withResp = err as {
      response?: { data?: { error?: { message?: string } } };
      message?: string;
    };
    if (withResp.response?.data?.error?.message) {
      return withResp.response.data.error.message;
    }
    if (typeof withResp.message === 'string' && withResp.message) {
      return withResp.message;
    }
  }
  return 'Server stream transfer failed.';
}

async function startServer(): Promise<void> {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '64kb' }));

  app.post('/api/transfer-url', async (req: Request, res: Response) => {
    const body = (req.body ?? {}) as TransferRequestBody;
    const accessToken = extractBearerToken(req, body);

    if (!accessToken) {
      res.status(401).json({
        error: 'Google Drive authorization token is missing. Please sign in with Google again.',
      });
      return;
    }

    if (typeof body.url !== 'string' || !body.url.trim()) {
      res.status(400).json({ error: 'A valid remote file URL is required.' });
      return;
    }

    const fileName = typeof body.fileName === 'string' ? body.fileName : undefined;
    const folderName = typeof body.folderName === 'string' ? body.folderName : undefined;

    // Configure Server-Sent Events stream
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const abortController = new AbortController();
    const handleClientClose = () => {
      if (!res.writableEnded) {
        abortController.abort();
      }
    };
    res.on('close', handleClientClose);

    try {
      const result = await streamRemoteUrlToDrive({
        url: body.url,
        fileName,
        folderName,
        accessToken,
        signal: abortController.signal,
        onProgress: (progress) => {
          sendSseEvent(res, 'progress', progress);
        },
      });

      sendSseEvent(res, 'complete', result);
    } catch (err) {
      const isAborted = err instanceof Error && err.name === 'AbortError';
      if (!isAborted) {
        const statusCode = extractErrorStatus(err);
        const message =
          statusCode === 401
            ? 'Google Drive session expired. Please sign in with Google again.'
            : extractErrorMessage(err);
        sendSseEvent(res, 'error', { message, statusCode });
      }
    } finally {
      res.off('close', handleClientClose);
      if (!res.writableEnded) {
        res.end();
      }
    }
  });

  const isProduction = process.env.NODE_ENV === 'production';

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    const indexHtml = path.join(distDir, 'index.html');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('/{*splat}', (_req, res) => {
        res.sendFile(indexHtml);
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
