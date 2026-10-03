import path from 'path';
import express from 'express';
import {
  createMongoExpressApp,
  loadServerDbFromDisk,
  bootstrapServerDatabase,
  MONGO_DB_NAME,
  MONGO_COL_NAME,
} from './src/server/mongoBackend';

async function startServer() {
  loadServerDbFromDisk();
  bootstrapServerDatabase().catch(() => {});

  const app = createMongoExpressApp();
  const PORT = Number(process.env.PORT) || 3000;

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
