import path from 'node:path';
import { getConfiguredSipupukTenants, resolveSipupukTenant, runWithSipupukTenant, pingSipupukIdentity, initializeSipupukTenantRegistry, provisionSipupukTenant } from './src/server/tenantContext.ts';
import express, { Request, Response } from 'express';
import {
  initializeSipupukSchema,
  pingMariaDb,
  readSipupukSnapshot,
  readSipupukMetadata,
  startSnapshotPush,
  saveSnapshotChunk,
  finalizeSnapshotPush,
  commitSnapshot,
  readTransactionCutoff,
  saveTransactionCutoff,
} from './src/server/mariaDbBackend.ts';
import {
  initializeSipupukAuth, requireSipupukUser, requireSipupukAdmin, requireSipupukCentralAdmin, requireSipupukDatabasePush,
  loginSipupuk, currentSipupukUser, logoutSipupuk, changeSipupukPassword,
  listSipupukUsers, saveSipupukUser, deleteSipupukUser, importSipupukUsers, readAnnouncement, saveAnnouncement,
} from './src/server/authBackend.ts';

async function startServer() {
  await initializeSipupukAuth();
  await initializeSipupukTenantRegistry();
  const tenants = getConfiguredSipupukTenants();
  if (!tenants.length) throw new Error('Belum ada tenant SIPUPUK yang dikonfigurasi.');
  for (const configured of tenants) {
    const tenant = resolveSipupukTenant(configured.kabupaten, configured.year);
    await runWithSipupukTenant(tenant, async () => {
      await initializeSipupukSchema();
      await pingMariaDb();
    });
  }
  await pingSipupukIdentity();

  const app = express();
  const port = Number(process.env.PORT || 3000);

  app.disable('x-powered-by');
  app.use(express.json({ limit: '100mb' }));
  app.use(express.urlencoded({ extended: true, limit: '10mb' }));

  app.get('/api/health', async (_req: Request, res: Response) => {
    try {
      await pingSipupukIdentity();
      const tenantStatuses = await Promise.all(getConfiguredSipupukTenants().map(async item => {
        const tenant = resolveSipupukTenant(item.kabupaten, item.year);
        await runWithSipupukTenant(tenant, () => pingMariaDb());
        return { kabupaten: item.kabupaten, year: item.year, databaseName: item.databaseName, ok: true };
      }));
      res.status(200).json({ ok: true, database: 'mariadb', identityDatabase: process.env.IDENTITY_DB_NAME || 'sipupuk_identity', tenants: tenantStatuses });
    } catch {
      res.status(503).json({ ok: false, database: 'mariadb', error: 'Database tidak tersedia.' });
    }
  });

  app.post('/api/tenants', requireSipupukUser, requireSipupukCentralAdmin, async (req: Request, res: Response) => {
    try {
      const tenant = await provisionSipupukTenant(String(req.body?.kabupaten || ''), Number(req.body?.year), async () => {
        await initializeSipupukSchema();
        await pingMariaDb();
      });
      res.status(201).json({ ok: true, tenant: { kabupaten: tenant.kabupaten, year: tenant.year, databaseName: tenant.databaseName, status: 'ready' } });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Gagal membuat database Kabupaten/tahun.';
      const duplicate = /duplicate|sudah terdaftar/i.test(message);
      res.status(duplicate ? 409 : 400).json({ ok: false, error: message });
    }
  });

  app.get('/api/tenants', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      tenants: getConfiguredSipupukTenants().map(item => ({ kabupaten: item.kabupaten, year: item.year, databaseName: item.databaseName })),
    });
  });

  app.post('/api/auth/login', async (req: Request, res: Response) => {
    try { await loginSipupuk(req, res); }
    catch (error) { console.error('[SIPUPUK] Login gagal:', error); res.status(503).json({ error: 'Autentikasi sementara tidak tersedia.' }); }
  });
  app.get('/api/auth/me', requireSipupukUser, currentSipupukUser);
  app.post('/api/auth/change-password', requireSipupukUser, async (req: Request, res: Response) => {
    try { await changeSipupukPassword(req, res); }
    catch (error) { console.error('[SIPUPUK] Perubahan password gagal:', error); res.status(503).json({ error: 'Layanan perubahan password tidak tersedia.' }); }
  });
  app.post('/api/auth/logout', requireSipupukUser, async (req: Request, res: Response) => {
    try { await logoutSipupuk(req, res); }
    catch { res.status(503).json({ error: 'Gagal mengakhiri sesi.' }); }
  });

  app.get('/api/app-settings/announcement', requireSipupukUser, async (req: Request, res: Response) => {
    try { await readAnnouncement(req, res); }
    catch { res.status(503).json({ error: 'Gagal membaca informasi aplikasi.' }); }
  });
  app.put('/api/app-settings/announcement', requireSipupukUser, async (req: Request, res: Response) => {
    try { await saveAnnouncement(req, res); }
    catch { res.status(503).json({ error: 'Gagal menyimpan informasi aplikasi.' }); }
  });

  app.get('/api/users', requireSipupukUser, requireSipupukAdmin, async (req: Request, res: Response) => {
    try { await listSipupukUsers(req, res); }
    catch (error) { console.error('[SIPUPUK] Baca pengguna gagal:', error); res.status(503).json({ error: 'Gagal membaca daftar pengguna.' }); }
  });
  app.post('/api/users', requireSipupukUser, requireSipupukAdmin, async (req: Request, res: Response) => {
    try { await saveSipupukUser(req, res); }
    catch (error) { console.error('[SIPUPUK] Simpan pengguna gagal:', error); res.status(400).json({ error: 'Gagal menyimpan pengguna. Pastikan username belum digunakan.' }); }
  });
  app.post('/api/users/import', requireSipupukUser, requireSipupukCentralAdmin, async (req: Request, res: Response) => {
    try { await importSipupukUsers(req, res); }
    catch (error) { console.error('[SIPUPUK] Impor pengguna gagal:', error); res.status(503).json({ error: 'Gagal memproses impor pengguna.' }); }
  });
  app.put('/api/users/:id', requireSipupukUser, requireSipupukAdmin, async (req: Request, res: Response) => {
    try { await saveSipupukUser(req, res); }
    catch (error) { console.error('[SIPUPUK] Perbarui pengguna gagal:', error); res.status(400).json({ error: 'Gagal memperbarui pengguna.' }); }
  });
  app.delete('/api/users/:id', requireSipupukUser, requireSipupukAdmin, async (req: Request, res: Response) => {
    try { await deleteSipupukUser(req, res); }
    catch { res.status(503).json({ error: 'Gagal menghapus pengguna.' }); }
  });

  app.get('/api/single-db/checksum', requireSipupukUser, async (req: Request, res: Response) => {
    try {
      const snap = await readSipupukMetadata();
      const user = (req as any).sipupukUser;
      if (user.role !== 'super_admin' && !user.assignedKabupaten?.includes('ALL')) {
        snap.counts = { petani: 0, desa: 0, kt: 0, ip: 0, wilayah: 0, users: 0 };
      }
      res.setHeader('Cache-Control', 'no-store');
      res.json(snap);
    } catch (error) {
      console.error('[SIPUPUK] Gagal membaca metadata:', error);
      res.status(503).json({ mariaDbConnected: false, error: 'Tidak dapat membaca database SIPUPUK.' });
    }
  });

  app.get('/api/single-db', requireSipupukUser, async (req: Request, res: Response) => {
    try {
      const snap = await readSipupukSnapshot((req as any).sipupukUser);
      res.setHeader('Cache-Control', 'no-store');
      res.json(snap);
    } catch (error) {
      console.error('[SIPUPUK] Gagal membaca snapshot:', error);
      res.status(503).json({ error: 'Tidak dapat membaca snapshot SIPUPUK.' });
    }
  });

  app.get('/api/settings/transaction-cutoff', requireSipupukUser, async (_req: Request, res: Response) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      res.json({ ok: true, trxCutOff: await readTransactionCutoff() });
    } catch (error) {
      console.error('[SIPUPUK] Gagal membaca batas transaksi:', error);
      res.status(503).json({ ok: false, error: 'Gagal membaca batas transaksi dari MariaDB.' });
    }
  });

  app.put('/api/settings/transaction-cutoff', requireSipupukUser, requireSipupukAdmin, async (req: Request, res: Response) => {
    try {
      const setting = {
        date: String(req.body?.date || ''),
        time: String(req.body?.time || ''),
        isManualOverride: Boolean(req.body?.isManualOverride),
      };
      await saveTransactionCutoff(setting);
      res.json({ ok: true, trxCutOff: setting });
    } catch (error) {
      res.status(400).json({ ok: false, error: error instanceof Error ? error.message : 'Gagal menyimpan batas transaksi.' });
    }
  });

  app.post('/api/single-db/push-init', requireSipupukUser, requireSipupukDatabasePush, async (req: Request, res: Response) => {
    try {
      await startSnapshotPush(req.body);
      res.json({ ok: true, pushId: String(req.body.pushId) });
    } catch (error) {
      res.status(400).json({ ok: false, error: error instanceof Error ? error.message : 'Gagal memulai upload.' });
    }
  });

  app.post('/api/single-db/push-chunk', requireSipupukUser, requireSipupukDatabasePush, async (req: Request, res: Response) => {
    try {
      const receivedChunks = await saveSnapshotChunk(req.body);
      res.json({ ok: true, receivedChunks, totalChunks: Number(req.body.totalChunks) || receivedChunks });
    } catch (error) {
      res.status(400).json({ ok: false, error: error instanceof Error ? error.message : 'Gagal menyimpan bagian data.' });
    }
  });

  app.post('/api/single-db/push-finalize', requireSipupukUser, requireSipupukDatabasePush, async (req: Request, res: Response) => {
    try {
      const result = await finalizeSnapshotPush(req.body);
      res.json(result);
    } catch (error) {
      console.error('[SIPUPUK] Finalisasi snapshot gagal:', error);
      res.status(400).json({ ok: false, error: error instanceof Error ? error.message : 'Gagal menyelesaikan upload.' });
    }
  });

  app.post('/api/single-db/commit', requireSipupukUser, requireSipupukDatabasePush, async (req: Request, res: Response) => {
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
    console.log(`[SIPUPUK] Server berjalan pada port ${port}; tenant database aktif: ${tenants.map(t => t.databaseName).join(', ')}`);
  });
}

startServer().catch((error) => {
  console.error('[SIPUPUK] Startup gagal. Periksa koneksi MariaDB dan environment DB_*.', error);
  process.exit(1);
});
