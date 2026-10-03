import path from 'path';
import express from 'express';
import {
  loadServerDbFromDisk,
  bootstrapServerDatabase,
  MONGO_DB_NAME,
  MONGO_COL_NAME,
  handleGetChecksum,
  handleGetSingleDb,
  handlePushInit,
  handlePushChunk,
  handlePushFinalize,
  handleCommit,
  setCorsHeaders,
} from './src/server/mongoBackend.ts';

async function startServer() {
  loadServerDbFromDisk();
  bootstrapServerDatabase().catch(() => {});

  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  // Global permissive CORS
  app.use((req, res, next) => {
    setCorsHeaders(res, req.headers.origin);
    if (req.method === 'OPTIONS') {
      res.statusCode = 204;
      return res.end();
    }
    next();
  });

  // High-capacity JSON body parsers
  app.use(express.json({ limit: '100mb' }));
  app.use(express.urlencoded({ extended: true, limit: '100mb' }));

  // Mount API endpoints
  app.get('/api/health', async (req, res) => {
    const { default: healthHandler } = await import('./api/health.ts');
    return healthHandler(req, res);
  });
  app.get('/api/single-db/checksum', handleGetChecksum);
  app.get('/api/single-db', handleGetSingleDb);
  app.post('/api/single-db/push-init', handlePushInit);
  app.get('/api/single-db/push-init', handlePushInit);
  app.post('/api/single-db/push-chunk', handlePushChunk);
  app.get('/api/single-db/push-chunk', handlePushChunk);
  app.post('/api/single-db/push-finalize', handlePushFinalize);
  app.get('/api/single-db/push-finalize', handlePushFinalize);
  app.post('/api/single-db/commit', handleCommit);
  app.all('/api/single-db/cutoff', async (req, res) => {
    const { default: cutoffHandler } = await import('./api/single-db/cutoff.ts');
    return cutoffHandler(req, res);
  });

  // Determine whether to run in production (static dist/) or development (Vite middleware)
  const distPath = path.join(process.cwd(), 'dist');
  const isProdMode =
    process.env.NODE_ENV === 'production' ||
    process.env.npm_lifecycle_event === 'start' ||
    process.env.npm_lifecycle_event === 'preview';

  if (!isProdMode) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distPath));
    app.use((_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(
      `[SI-PUPUK Server] Running on http://0.0.0.0:${PORT} (Mode: ${
        isProdMode ? 'PRODUCTION' : 'DEV'
      } | MongoDB Atlas: ${MONGO_DB_NAME}.${MONGO_COL_NAME})`
    );
  });
}

startServer();
