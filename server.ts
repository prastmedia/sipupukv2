import path from 'node:path';
import express, { Request, Response } from 'express';
import {
  initializeSipupukSchema,
  pingMariaDb,
  readSipupukSnapshot,
  startSnapshotPush,
  saveSnapshotChunk,
  finalizeSnapshotPush,
  commitSnapshot,
} from './src/server/mariaDbBackend.ts';

async function startServer() {
  await initializeSipupukSchema();
  await pingMariaDb();

  const app = express();
  const port = Number(process.env.PORT || 3000);

  app.disable('x-powered-by');
  app.use(express.json({ limit: '100mb' }));
  app.use(express.urlencoded({ extended: true, limit: '10mb' }));

  app.get('/api/health', async (_req: Request, res: Response) => {
    try {
      await pingMariaDb();
      res.status(200).json({ ok: true, database: 'mariadb', databaseName: 'sipupukv2' });
    } catch {
      res.status(503).json({ ok: false, database: 'mariadb', error: 'Database tidak tersedia.' });
    }
  });

  app.get('/api/single-db/checksum', async (_req: Request, res: Response) => {
    try {
      const snap = await readSipupukSnapshot();
      res.setHeader('Cache-Control', 'no-store');
      res.json(snap);
    } catch (error) {
      console.error('[SIPUPUK] Gagal membaca metadata:', error);
      res.status(503).json({ mongoConnected: false, error: 'Tidak dapat membaca database SIPUPUK.' });
    }
  });

  app.get('/api/single-db', async (_req: Request, res: Response) => {
    try {
      const snap = await readSipupukSnapshot();
      res.setHeader('Cache-Control', 'no-store');
      res.json(snap);
    } catch (error) {
      console.error('[SIPUPUK] Gagal membaca snapshot:', error);
      res.status(503).json({ error: 'Tidak dapat membaca snapshot SIPUPUK.' });
    }
  });

  app.post('/api/single-db/push-init', async (req: Request, res: Response) => {
    try {
      await startSnapshotPush(req.body);
      res.json({ ok: true, pushId: String(req.body.pushId) });
    } catch (error) {
      res.status(400).json({ ok: false, error: error instanceof Error ? error.message : 'Gagal memulai upload.' });
    }
  });

  app.post('/api/single-db/push-chunk', async (req: Request, res: Response) => {
    try {
      const receivedChunks = await saveSnapshotChunk(req.body);
      res.json({ ok: true, receivedChunks, totalChunks: Number(req.body.totalChunks) || receivedChunks });
    } catch (error) {
      res.status(400).json({ ok: false, error: error instanceof Error ? error.message : 'Gagal menyimpan bagian data.' });
    }
  });

  app.post('/api/single-db/push-finalize', async (req: Request, res: Response) => {
    try {
      const result = await finalizeSnapshotPush(req.body);
      res.json(result);
    } catch (error) {
      console.error('[SIPUPUK] Finalisasi snapshot gagal:', error);
      res.status(400).json({ ok: false, error: error instanceof Error ? error.message : 'Gagal menyelesaikan upload.' });
    }
  });

  app.post('/api/single-db/commit', async (req: Request, res: Response) => {
    try {
      const result = await commitSnapshot(req.body);
      res.json(result);
    } catch (error) {
      console.error('[SIPUPUK] Commit snapshot gagal:', error);
      res.status(400).json({ ok: false, error: error instanceof Error ? error.message : 'Gagal menyimpan snapshot.' });
    }
  });

  const distPath = path.join(process.cwd(), 'dist');
  const production = process.env.NODE_ENV === 'production';
  if (!production) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({ server: { middlewareMode: true }, appType: 'spa' });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distPath));
    app.use((_req, res) => res.sendFile(path.join(distPath, 'index.html')));
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`[SIPUPUK] Server berjalan pada port ${port}; database: sipupukv2 (MariaDB)`);
  });
}

startServer().catch((error) => {
  console.error('[SIPUPUK] Startup gagal. Periksa koneksi MariaDB dan environment DB_*.', error);
  process.exit(1);
});
