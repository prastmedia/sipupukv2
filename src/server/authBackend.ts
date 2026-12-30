import {
  randomBytes, createHash, scryptSync, timingSafeEqual,
} from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import type { RowDataPacket } from 'mysql2/promise';
import { getSipupukIdentityPool, resolveSipupukTenant, runWithSipupukTenant } from './tenantContext.ts';

const SESSION_COOKIE = 'sipupuk_session';
const SESSION_TTL_HOURS = 8;
const DEFAULT_USER_PASSWORD = 'Pupuk123';
const PASSWORD_POLICY = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{6,}$/;
const loginAttempts = new Map<string, { count: number; blockedUntil: number }>();

type Role = 'super_admin' | 'verifikator' | 'penyuluh' | 'auditor';
type AppUser = {
  id: string; username: string; namaLengkap: string; email?: string;
  role: Role; jabatan: string; wilayahTugas?: string;
  assignedKabupaten: string[]; assignedKecamatan: string[];
  isActive: boolean; createdAt: string; lastLogin?: string;
  permissions: Record<string, boolean>; activeKabupaten?: string;
};

const ALL_PERMISSIONS = {
  canViewDashboard:true, canViewAudit:true, canViewByNameNik:true,
  canViewRekapitulasi:true, canViewMasterData:true, canAddFarmer:true,
  canEditFarmer:true, canDeleteFarmer:true, canImportExcel:true,
  canExportExcel:true, canManageWilayah:true, canManageUsers:true,
  canManageDatabase:true, canPushDatabase:true,
  canViewWilayahKecamatan:true, canViewMasterWilayah:true,
  canViewTransaksiPetani:true, canViewMonitoringTebusan:true, canViewKiosCoverage:true,
};
const ROLE_PERMISSIONS: Record<Role, Record<string, boolean>> = {
  super_admin: ALL_PERMISSIONS,
  verifikator: { ...ALL_PERMISSIONS, canDeleteFarmer:false, canManageUsers:false, canManageDatabase:false },
  penyuluh: { ...ALL_PERMISSIONS, canViewAudit:false, canDeleteFarmer:false, canImportExcel:false, canManageWilayah:false, canManageUsers:false, canManageDatabase:false },
  auditor: { ...ALL_PERMISSIONS, canAddFarmer:false, canEditFarmer:false, canDeleteFarmer:false, canImportExcel:false, canManageUsers:false, canManageDatabase:false },
};

function passwordHash(password: string): string {
  const salt = randomBytes(16).toString('hex');
  return `scrypt:${salt}:${scryptSync(password, salt, 64).toString('hex')}`;
}
function passwordMatches(password: string, stored: string): boolean {
  const [scheme, salt, hash] = stored.split(':');
  if (scheme !== 'scrypt' || !salt || !hash) return false;
  const expected = Buffer.from(hash, 'hex');
  const actual = scryptSync(password, salt, expected.length);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}
function tokenHash(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
function safeUser(raw: any, activeKabupaten?: string): AppUser {
  const profile = typeof raw.profile_json === 'string' ? JSON.parse(raw.profile_json) : raw.profile_json;
  return {
    ...profile,
    adminScope: raw.role === 'super_admin'
      ? (profile.adminScope === 'central' || (!profile.adminScope && profile.assignedKabupaten?.includes('ALL')) ? 'central' : 'kabupaten')
      : profile.adminScope,
    id: String(raw.id),
    username: String(raw.username),
    password: '',
    role: raw.role as Role,
    isActive: Boolean(raw.is_active),
    lastLogin: raw.last_login || undefined,
    activeKabupaten: activeKabupaten || profile.activeKabupaten || profile.assignedKabupaten?.[0] || 'ALL',
  };
}
function getCookie(req: Request, name: string): string | undefined {
  const raw = req.headers.cookie || '';
  const pair = raw.split(';').map(x => x.trim()).find(x => x.startsWith(name + '='));
  return pair ? decodeURIComponent(pair.slice(name.length + 1)) : undefined;
}
function isGlobal(user: AppUser): boolean {
  // Only the central administrator has cross-Kabupaten access.
  // County administrators retain full admin capabilities inside their assignment.
  return user.role === 'super_admin' && (user as any).adminScope === 'central';
}
function normalizeKabupaten(value: string): string {
  return String(value || '').toLowerCase().replace(/kabupaten|kab\.?/g, '').replace(/[^a-z0-9]/g, '');
}
function canAccessKabupaten(user: AppUser, requested: string): boolean {
  if (isGlobal(user)) return true;
  return user.assignedKabupaten.some(k => normalizeKabupaten(k) === normalizeKabupaten(requested));
}

export async function initializeSipupukAuth(): Promise<void> {
  const db = getSipupukIdentityPool();
  await db.query(`
    CREATE TABLE IF NOT EXISTS sipupuk_users (
      id VARCHAR(80) NOT NULL PRIMARY KEY,
      username VARCHAR(80) NOT NULL UNIQUE,
      password_hash VARCHAR(220) NOT NULL,
      role VARCHAR(24) NOT NULL,
      is_active TINYINT(1) NOT NULL DEFAULT 1,
      profile_json LONGTEXT NOT NULL,
      last_login DATETIME NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      modified_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  await db.query(`
    CREATE TABLE IF NOT EXISTS sipupuk_app_settings (
      setting_key VARCHAR(100) NOT NULL PRIMARY KEY,
      setting_value LONGTEXT NOT NULL,
      updated_by VARCHAR(80) NOT NULL DEFAULT '',
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  await db.query(`
    CREATE TABLE IF NOT EXISTS sipupuk_sessions (
      token_hash CHAR(64) NOT NULL PRIMARY KEY,
      user_id VARCHAR(80) NOT NULL,
      expires_at DATETIME NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      selected_kabupaten VARCHAR(160) NOT NULL,
      selected_year SMALLINT UNSIGNED NOT NULL,
      INDEX idx_sipupuk_sessions_user (user_id),
      CONSTRAINT fk_sipupuk_sessions_user FOREIGN KEY (user_id)
        REFERENCES sipupuk_users(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  const [rows] = await db.query<RowDataPacket[]>('SELECT COUNT(*) AS total FROM sipupuk_users');
  if (Number(rows[0]?.total || 0) === 0) {
    const username = (process.env.BOOTSTRAP_ADMIN_USERNAME || '').trim();
    const password = process.env.BOOTSTRAP_ADMIN_PASSWORD || '';
    if (username && PASSWORD_POLICY.test(password)) {
      const id = 'usr_' + randomBytes(12).toString('hex');
      const profile = {
        namaLengkap: process.env.BOOTSTRAP_ADMIN_NAME || 'Administrator SIPUPUK',
        email: '', jabatan: 'Administrator Sistem', wilayahTugas: 'Semua Wilayah',
        assignedKabupaten: ['ALL'], assignedKecamatan: ['ALL'], adminScope: 'central',
        createdAt: new Date().toISOString(), permissions: ALL_PERMISSIONS,
      };
      await db.execute(
        'INSERT INTO sipupuk_users (id, username, password_hash, role, is_active, profile_json) VALUES (?, ?, ?, ?, 1, ?)',
        [id, username, passwordHash(password), 'super_admin', JSON.stringify(profile)]
      );
      console.log('[SIPUPUK] Akun bootstrap Super Admin dibuat dari environment.');
    } else {
      console.warn('[SIPUPUK] Belum ada akun pengguna. Atur BOOTSTRAP_ADMIN_USERNAME dan BOOTSTRAP_ADMIN_PASSWORD (minimal 6 karakter, mengandung huruf besar, huruf kecil, dan angka) untuk membuat Super Admin pertama.');
    }
  }
}

export async function requireSipupukUser(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const token = getCookie(req, SESSION_COOKIE);
    if (!token) { res.status(401).json({ error: 'Sesi login diperlukan.' }); return; }
    const [rows] = await getSipupukIdentityPool().execute<RowDataPacket[]>(
      `SELECT u.*, s.expires_at, s.selected_kabupaten, s.selected_year FROM sipupuk_sessions s
       JOIN sipupuk_users u ON u.id = s.user_id
       WHERE s.token_hash = ? AND s.expires_at > NOW() AND u.is_active = 1 LIMIT 1`,
      [tokenHash(token)]
    );
    if (!rows.length) { res.status(401).json({ error: 'Sesi tidak berlaku. Silakan login kembali.' }); return; }
    const activeKabupaten = String(rows[0].selected_kabupaten || '');
    const activeYear = Number(rows[0].selected_year || 0);
    const tenant = resolveSipupukTenant(activeKabupaten, activeYear);
    const user = safeUser(rows[0], activeKabupaten);
    if (!canAccessKabupaten(user, activeKabupaten)) {
      res.status(403).json({ error: 'Hak akses Kabupaten akun ini sudah berubah. Silakan login kembali.' });
      return;
    }
    (req as any).sipupukUser = { ...user, activeYear };
    if ((user as any).mustChangePassword && !['/api/auth/change-password', '/api/auth/logout', '/api/auth/me'].includes(req.path)) {
      res.status(403).json({ error: 'Anda wajib mengganti password sebelum menggunakan aplikasi.', mustChangePassword: true });
      return;
    }
    runWithSipupukTenant(tenant, next);
  } catch (error) {
    console.error('[SIPUPUK] Pemeriksaan sesi gagal:', error);
    res.status(503).json({ error: 'Layanan autentikasi tidak tersedia.' });
  }
}

export function requireSipupukCentralAdmin(req: Request, res: Response, next: NextFunction): void {
  const user = (req as any).sipupukUser as AppUser | undefined;
  if (!user || !isGlobal(user)) { res.status(403).json({ error: 'Fitur ini hanya untuk Super Admin Pusat.' }); return; }
  next();
}

export function requireSipupukDatabasePush(req: Request, res: Response, next: NextFunction): void {
  const user = (req as any).sipupukUser as AppUser | undefined;
  if (!user || user.role !== 'super_admin') {
    res.status(403).json({ error: 'Fitur Push Database hanya untuk Super Admin.' }); return;
  }
  next();
}

export function requireSipupukAdmin(req: Request, res: Response, next: NextFunction): void {
  const user = (req as any).sipupukUser as AppUser | undefined;
  if (!user || user.role !== 'super_admin') { res.status(403).json({ error: 'Fitur ini hanya untuk Super Admin.' }); return; }
  next();
}

export async function loginSipupuk(req: Request, res: Response): Promise<void> {
  const username = String(req.body?.username || '').trim();
  const password = String(req.body?.password || '');
  const selectedKabupaten = String(req.body?.selectedKabupaten || '').trim();
  const selectedYear = Number(req.body?.selectedYear);
  if (!username || username.length > 80 || !password || password.length > 256 || !selectedKabupaten || !Number.isInteger(selectedYear)) { res.status(400).json({ error: 'Wilayah, username, dan password wajib diisi dengan format yang valid.' }); return; }
  const attemptKey = `${req.socket.remoteAddress || 'unknown'}:${username.toLowerCase()}`;
  const attempt = loginAttempts.get(attemptKey);
  if (attempt && attempt.blockedUntil > Date.now()) {
    res.status(429).json({ error: 'Terlalu banyak percobaan login. Coba kembali 15 menit lagi.' }); return;
  }
  const [rows] = await getSipupukIdentityPool().execute<RowDataPacket[]>(
    'SELECT * FROM sipupuk_users WHERE username = ? LIMIT 1', [username]
  );
  const row = rows[0];
  if (!row || !row.is_active || !passwordMatches(password, row.password_hash)) {
    const next = { count: (attempt?.count || 0) + 1, blockedUntil: 0 };
    if (next.count >= 6) next.blockedUntil = Date.now() + 15 * 60 * 1000;
    loginAttempts.set(attemptKey, next);
    res.status(next.blockedUntil ? 429 : 401).json({ error: next.blockedUntil ? 'Terlalu banyak percobaan login. Coba kembali 15 menit lagi.' : 'Username atau password salah, atau akun tidak aktif.' }); return;
  }
  loginAttempts.delete(attemptKey);
  const user = safeUser(row);
  const activeKabupaten = isGlobal(user)
    ? selectedKabupaten
    : (canAccessKabupaten(user, selectedKabupaten) ? selectedKabupaten : '');
  if (!activeKabupaten) { res.status(403).json({ error: 'Akun tidak memiliki akses ke Kabupaten yang dipilih.' }); return; }
  let tenant;
  try { tenant = resolveSipupukTenant(activeKabupaten, selectedYear); }
  catch { res.status(400).json({ error: 'Kabupaten atau tahun belum tersedia.' }); return; }
  const token = randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now() + SESSION_TTL_HOURS * 60 * 60 * 1000);
  const db = getSipupukIdentityPool();
  await db.execute('DELETE FROM sipupuk_sessions WHERE expires_at <= NOW()');
  await db.execute(
    'INSERT INTO sipupuk_sessions (token_hash, user_id, expires_at, selected_kabupaten, selected_year) VALUES (?, ?, ?, ?, ?)',
    [tokenHash(token), row.id, expiresAt, tenant.kabupaten, tenant.year]
  );
  await db.execute('UPDATE sipupuk_users SET last_login = NOW() WHERE id = ?', [row.id]);
  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true, secure: process.env.COOKIE_SECURE === 'true',
    sameSite: 'strict', path: '/', expires: expiresAt,
  });
  res.setHeader('Cache-Control', 'no-store');
  res.json({ ok: true, user: { ...user, activeKabupaten: tenant.kabupaten, activeYear: tenant.year, lastLogin: new Date().toISOString() } });
}

export async function readAnnouncement(_req: Request, res: Response): Promise<void> {
  const [rows] = await getSipupukIdentityPool().execute<RowDataPacket[]>(
    'SELECT setting_value FROM sipupuk_app_settings WHERE setting_key = ? LIMIT 1', ['header_announcement']
  );
  res.setHeader('Cache-Control', 'no-store');
  res.json({ text: rows.length ? String(rows[0].setting_value || '') : 'Data erdkk pada aplikasi ini adalah data 2026 awal tahun, jika terdapat perbedaan setelah pembaharuan erdkk Januari, silahkan hubungi administrator.' });
}

export async function saveAnnouncement(req: Request, res: Response): Promise<void> {
  const current = (req as any).sipupukUser as AppUser;
  if (!isGlobal(current)) { res.status(403).json({ error: 'Hanya Super Admin Pusat yang dapat mengubah informasi berjalan.' }); return; }
  const value = String(req.body?.text || '').trim().slice(0, 2000);
  if (!value) { res.status(400).json({ error: 'Teks informasi tidak boleh kosong.' }); return; }
  await getSipupukIdentityPool().execute(
    'INSERT INTO sipupuk_app_settings (setting_key, setting_value, updated_by) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE setting_value=VALUES(setting_value), updated_by=VALUES(updated_by)',
    ['header_announcement', value, current.username]
  );
  res.setHeader('Cache-Control', 'no-store');
  res.json({ ok: true, text: value });
}

export async function changeSipupukPassword(req: Request, res: Response): Promise<void> {
  const current = (req as any).sipupukUser as AppUser;
  const currentPassword = String(req.body?.currentPassword || '');
  const newPassword = String(req.body?.newPassword || '');
  if (!currentPassword || !newPassword) { res.status(400).json({ error: 'Password lama dan password baru wajib diisi.' }); return; }
  if (!PASSWORD_POLICY.test(newPassword)) { res.status(400).json({ error: 'Password baru minimal 6 karakter dan wajib mengandung huruf besar, huruf kecil, serta angka.' }); return; }
  const db = getSipupukIdentityPool();
  const [rows] = await db.execute<RowDataPacket[]>('SELECT password_hash FROM sipupuk_users WHERE id = ? LIMIT 1', [current.id]);
  if (!rows.length || !passwordMatches(currentPassword, String(rows[0].password_hash || ''))) {
    res.status(400).json({ error: 'Password lama tidak sesuai.' }); return;
  }
  if (currentPassword === newPassword) { res.status(400).json({ error: 'Password baru harus berbeda dari password lama.' }); return; }
  const [profileRows] = await db.execute<RowDataPacket[]>('SELECT profile_json FROM sipupuk_users WHERE id = ? LIMIT 1', [current.id]);
  const profile = profileRows.length
    ? (typeof profileRows[0].profile_json === 'string' ? JSON.parse(profileRows[0].profile_json) : profileRows[0].profile_json)
    : {};
  delete profile.mustChangePassword;
  await db.execute('UPDATE sipupuk_users SET password_hash = ?, profile_json = ? WHERE id = ?', [passwordHash(newPassword), JSON.stringify(profile), current.id]);
  res.setHeader('Cache-Control', 'no-store');
  res.json({ ok: true, message: 'Password berhasil diperbarui.' });
}

export async function currentSipupukUser(req: Request, res: Response): Promise<void> {
  res.setHeader('Cache-Control', 'no-store');
  res.json({ ok: true, user: (req as any).sipupukUser });
}

export async function logoutSipupuk(req: Request, res: Response): Promise<void> {
  const token = getCookie(req, SESSION_COOKIE);
  if (token) await getSipupukIdentityPool().execute('DELETE FROM sipupuk_sessions WHERE token_hash = ?', [tokenHash(token)]);
  res.clearCookie(SESSION_COOKIE, { httpOnly: true, sameSite: 'strict', path: '/' });
  res.json({ ok: true });
}

export async function listSipupukUsers(req: Request, res: Response): Promise<void> {
  const current = (req as any).sipupukUser as AppUser;
  const [rows] = await getSipupukIdentityPool().query<RowDataPacket[]>('SELECT * FROM sipupuk_users ORDER BY username');
  const users = rows.map(row => safeUser(row));
  const scopedUsers = isGlobal(current)
    ? users
    : users.filter(user => user.assignedKabupaten?.some(k => normalizeKabupaten(k) === normalizeKabupaten(current.activeKabupaten || '')));
  res.setHeader('Cache-Control', 'no-store');
  res.json({ ok: true, users: scopedUsers });
}

export async function saveSipupukUser(req: Request, res: Response): Promise<void> {
  const input = req.body || {};
  const username = String(input.username || '').trim();
  const password = String(input.password || '');
  const role = String(input.role || '') as Role;
  if (!/^[a-zA-Z0-9_.-]{3,80}$/.test(username)) { res.status(400).json({ error: 'Username 3-80 karakter: huruf, angka, titik, garis bawah, atau minus.' }); return; }
  if (!['super_admin','verifikator','penyuluh','auditor'].includes(role)) { res.status(400).json({ error: 'Role tidak valid.' }); return; }
  const current = (req as any).sipupukUser as AppUser;
  const id = String(input.id || ('usr_' + randomBytes(12).toString('hex')));
  const db = getSipupukIdentityPool();
  let idAlreadyExists = false;
  if (input.id) {
    const [idCheckRows] = await db.execute<RowDataPacket[]>('SELECT id FROM sipupuk_users WHERE id = ? LIMIT 1', [id]);
    idAlreadyExists = idCheckRows.length > 0;
  }
  const effectivePassword = !idAlreadyExists && !password ? DEFAULT_USER_PASSWORD : password;
  if ((!idAlreadyExists || password) && !PASSWORD_POLICY.test(effectivePassword)) { res.status(400).json({ error: 'Password minimal 6 karakter dan wajib mengandung huruf besar, huruf kecil, serta angka.' }); return; }
  const requestedKabupaten = Array.isArray(input.assignedKabupaten) ? input.assignedKabupaten.slice(0,100) : [];
  const localAdmin = !isGlobal(current);

  if (localAdmin && requestedKabupaten.some((k: string) => normalizeKabupaten(k) !== normalizeKabupaten(current.activeKabupaten || ''))) {
    res.status(403).json({ error: 'Anda hanya dapat mengelola akun pada Kabupaten penugasan sendiri.' }); return;
  }
  const assignedKabupaten = localAdmin
    ? [String(current.activeKabupaten)]
    : requestedKabupaten;
  const adminScope = role === 'super_admin'
    ? (localAdmin ? 'kabupaten' : (input.adminScope === 'kabupaten' ? 'kabupaten' : 'central'))
    : undefined;
  if (!input.id && role === 'super_admin' && adminScope === 'central') {
    res.status(400).json({ error: 'Super Admin Pusat pertama dibuat melalui BOOTSTRAP_ADMIN_USERNAME dan BOOTSTRAP_ADMIN_PASSWORD.' }); return;
  }
  if (role === 'super_admin' && adminScope === 'central' && localAdmin) {
    res.status(403).json({ error: 'Tidak berwenang membuat Super Admin Pusat.' }); return;
  }
  if (role === 'super_admin' && adminScope === 'kabupaten' && assignedKabupaten.length !== 1) {
    res.status(400).json({ error: 'Super Admin Kabupaten wajib memiliki tepat satu Kabupaten.' }); return;
  }
  if (role !== 'super_admin' && (assignedKabupaten.length === 0 || assignedKabupaten.includes('ALL'))) {
    res.status(400).json({ error: 'Akun non-Super Admin wajib memiliki penugasan Kabupaten yang spesifik.' }); return;
  }
  const profile = {
    namaLengkap: String(input.namaLengkap || username).slice(0,160),
    email: String(input.email || '').slice(0,160),
    jabatan: String(input.jabatan || '').slice(0,160),
    wilayahTugas: String(input.wilayahTugas || ''),
    assignedKabupaten: adminScope === 'central' ? ['ALL'] : assignedKabupaten,
    ...(adminScope ? { adminScope } : {}),
    assignedKecamatan: Array.isArray(input.assignedKecamatan) ? input.assignedKecamatan.slice(0,300) : ['ALL'],
    permissions: role === 'super_admin'
      ? { ...ALL_PERMISSIONS }
      : { ...ROLE_PERMISSIONS[role], ...(input.permissions || {}) },
    createdAt: input.createdAt || new Date().toISOString(),
    mustChangePassword: idAlreadyExists
      ? (typeof (input as any).mustChangePassword === 'boolean' ? (input as any).mustChangePassword : undefined)
      : true,
  };
  if (idAlreadyExists) {
      if (current.id === id && input.isActive === false) {
      res.status(400).json({ error: 'Anda tidak dapat menonaktifkan akun yang sedang digunakan.' }); return;
    }
    const [existingRows] = await db.execute<RowDataPacket[]>('SELECT role, is_active, profile_json FROM sipupuk_users WHERE id = ? LIMIT 1', [id]);
    if (existingRows.length) {
      const existingProfile = typeof existingRows[0].profile_json === 'string' ? JSON.parse(existingRows[0].profile_json) : existingRows[0].profile_json;
      if (existingProfile?.mustChangePassword) profile.mustChangePassword = true;
    }
    if (localAdmin && existingRows.length) {
      const targetProfile = typeof existingRows[0].profile_json === 'string' ? JSON.parse(existingRows[0].profile_json) : existingRows[0].profile_json;
      const targetAssigned = Array.isArray(targetProfile?.assignedKabupaten) ? targetProfile.assignedKabupaten : [];
      if (!targetAssigned.some((k: string) => normalizeKabupaten(k) === normalizeKabupaten(current.activeKabupaten || '')) || targetProfile?.adminScope === 'central') {
        res.status(403).json({ error: 'Tidak berwenang mengubah akun di luar Kabupaten sendiri.' }); return;
      }
    }
    if (existingRows.length && existingRows[0].role === 'super_admin' && (role !== 'super_admin' || input.isActive === false)) {
      const [adminRows] = await db.query<RowDataPacket[]>("SELECT COUNT(*) AS total FROM sipupuk_users WHERE role = 'super_admin' AND is_active = 1 AND id <> ?", [id]);
      if (Number(adminRows[0]?.total || 0) === 0) {
        res.status(400).json({ error: 'Sistem harus memiliki minimal satu Super Admin aktif.' }); return;
      }
    }
    if (password) {
      await db.execute(
        'UPDATE sipupuk_users SET username=?, password_hash=?, role=?, is_active=?, profile_json=? WHERE id=?',
        [username, passwordHash(password), role, input.isActive === false ? 0 : 1, JSON.stringify(profile), id]
      );
    } else {
      await db.execute(
        'UPDATE sipupuk_users SET username=?, role=?, is_active=?, profile_json=? WHERE id=?',
        [username, role, input.isActive === false ? 0 : 1, JSON.stringify(profile), id]
      );
    }
  } else {
    await db.execute(
      'INSERT INTO sipupuk_users (id, username, password_hash, role, is_active, profile_json) VALUES (?, ?, ?, ?, ?, ?)',
      [id, username, passwordHash(effectivePassword), role, input.isActive === false ? 0 : 1, JSON.stringify(profile)]
    );
  }
  res.json({ ok: true, user: { ...profile, id, username, password: '', role, isActive: input.isActive !== false } });
}


const IMPORT_PERMISSION_KEYS = Object.keys(ALL_PERMISSIONS);

export async function importSipupukUsers(req: Request, res: Response): Promise<void> {
  const current = (req as any).sipupukUser as AppUser | undefined;
  if (!current || current.role !== 'super_admin') {
    res.status(403).json({ error: 'Impor pengguna hanya dapat dilakukan oleh Super Admin.' });
    return;
  }
  const rows = Array.isArray(req.body?.users) ? req.body.users : [];
  if (!rows.length || rows.length > 500) {
    res.status(400).json({ error: 'File harus berisi 1 sampai 500 baris pengguna.' });
    return;
  }

  const db = getSipupukIdentityPool();
  const results: Array<{ row: number; username: string; ok: boolean; error?: string }> = [];
  for (let index = 0; index < rows.length; index += 1) {
    const item = rows[index] || {};
    const rowNumber = Number(item.rowNumber) || index + 3;
    const username = String(item.username || '').trim();
    const role = String(item.role || '') as Role;
    const assignedKabupaten = Array.isArray(item.assignedKabupaten)
      ? item.assignedKabupaten.map((v: unknown) => String(v || '').trim()).filter(Boolean)
      : String(item.kabupaten || '').split(',').map((v: string) => v.trim()).filter(Boolean);
    const assignedKecamatan = Array.isArray(item.assignedKecamatan)
      ? item.assignedKecamatan.map((v: unknown) => String(v || '').trim()).filter(Boolean)
      : String(item.kecamatan || 'ALL').split(',').map((v: string) => v.trim()).filter(Boolean);
    const permissions = item.permissions || {};
    let error = '';
    if (!/^[a-zA-Z0-9_.-]{3,80}$/.test(username)) error = 'Username harus 3-80 karakter dan hanya berisi huruf, angka, titik, garis bawah, atau minus.';
    else if (!['verifikator', 'penyuluh', 'auditor', 'super_admin'].includes(role)) error = 'Role tidak valid. Super Admin Pusat tidak dapat dibuat melalui impor.';
    else if (assignedKabupaten.length !== 1 || assignedKabupaten[0] === 'ALL') error = 'Setiap akun impor wajib memiliki tepat satu Kabupaten.';
    else if (!isGlobal(current) && normalizeKabupaten(assignedKabupaten[0]) !== normalizeKabupaten(current.activeKabupaten || '')) error = 'Super Admin Kabupaten hanya dapat mengimpor akun untuk Kabupaten penugasannya.';
    else if (!IMPORT_PERMISSION_KEYS.every((key) => typeof permissions[key] === 'boolean')) error = 'Semua 19 hak akses wajib diisi dengan nilai 1 atau 0.';
    else if (IMPORT_PERMISSION_KEYS.some((key) => permissions[key] !== true && permissions[key] !== false)) error = 'Nilai hak akses hanya boleh 1 atau 0.';
    if (error) { results.push({ row: rowNumber, username, ok: false, error }); continue; }

    const id = 'usr_' + randomBytes(12).toString('hex');
    const adminScope = role === 'super_admin' ? 'kabupaten' : undefined;
    const profile = {
      namaLengkap: String(item.namaLengkap || username).trim().slice(0, 160),
      email: String(item.email || '').trim().slice(0, 160),
      jabatan: String(item.jabatan || '').trim().slice(0, 160),
      wilayahTugas: assignedKabupaten[0],
      assignedKabupaten,
      assignedKecamatan: assignedKecamatan.length ? assignedKecamatan : ['ALL'],
      ...(adminScope ? { adminScope } : {}),
      permissions: role === 'super_admin'
        ? { ...ALL_PERMISSIONS }
        : Object.fromEntries(IMPORT_PERMISSION_KEYS.map((key) => [key, permissions[key]])),
      createdAt: new Date().toISOString(),
      mustChangePassword: true,
    };
    try {
      await db.execute(
        'INSERT INTO sipupuk_users (id, username, password_hash, role, is_active, profile_json) VALUES (?, ?, ?, ?, 1, ?)',
        [id, username, passwordHash(DEFAULT_USER_PASSWORD), role, JSON.stringify(profile)]
      );
      results.push({ row: rowNumber, username, ok: true });
    } catch (cause) {
      const message = String((cause as any)?.code || '');
      results.push({
        row: rowNumber,
        username,
        ok: false,
        error: message === 'ER_DUP_ENTRY' ? 'Username sudah digunakan secara global.' : 'Gagal menyimpan akun ke database.',
      });
    }
  }
  res.setHeader('Cache-Control', 'no-store');
  res.json({
    ok: true,
    created: results.filter((result) => result.ok).length,
    failed: results.filter((result) => !result.ok).length,
    results,
  });
}

export async function deleteSipupukUser(req: Request, res: Response): Promise<void> {
  const id = String(req.params.id || '');
  const current = (req as any).sipupukUser as AppUser;
  if (!id || id === current.id) { res.status(400).json({ error: 'Tidak dapat menghapus akun yang sedang digunakan.' }); return; }
  const db = getSipupukIdentityPool();
  const [targetRows] = await db.execute<RowDataPacket[]>('SELECT role, profile_json FROM sipupuk_users WHERE id = ? LIMIT 1', [id]);
  if (targetRows.length && !isGlobal(current)) {
    const targetProfile = typeof targetRows[0].profile_json === 'string' ? JSON.parse(targetRows[0].profile_json) : targetRows[0].profile_json;
    const targetAssigned = Array.isArray(targetProfile?.assignedKabupaten) ? targetProfile.assignedKabupaten : [];
    if (targetProfile?.adminScope === 'central' || !targetAssigned.some((k: string) => normalizeKabupaten(k) === normalizeKabupaten(current.activeKabupaten || ''))) {
      res.status(403).json({ error: 'Tidak berwenang menghapus akun di luar Kabupaten sendiri.' }); return;
    }
  }
  if (targetRows.length && targetRows[0].role === 'super_admin') {
    const [adminRows] = await db.query<RowDataPacket[]>("SELECT COUNT(*) AS total FROM sipupuk_users WHERE role = 'super_admin' AND is_active = 1 AND id <> ?", [id]);
    if (Number(adminRows[0]?.total || 0) === 0) { res.status(400).json({ error: 'Tidak dapat menghapus Super Admin aktif terakhir.' }); return; }
  }
  const [result] = await db.execute<any>('DELETE FROM sipupuk_users WHERE id = ?', [id]);
  if (!result.affectedRows) { res.status(404).json({ error: 'Pengguna tidak ditemukan.' }); return; }
  res.json({ ok: true });
}
