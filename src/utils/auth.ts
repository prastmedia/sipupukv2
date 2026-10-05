import { UserAccount, UserPermissions } from '../types/fertilizer';
import { cleanKabupatenKey, isSameKabupaten, isSameKecamatan, cleanKecamatanKey, getAllKnownKabupatenList } from './wilayahUtils';

export const USERS_STORAGE_KEY = 'si_pupuk_core_v3_users';
export const SESSION_STORAGE_KEY = 'si_pupuk_session_user_v1';
export const DELETED_USERNAMES_KEY = 'si_pupuk_core_v3_del_users';

let memoryDeletedUsernames: string[] = (() => {
  try {
    if (typeof window !== 'undefined') {
      const raw =
        localStorage.getItem(DELETED_USERNAMES_KEY) ||
        localStorage.getItem('si_pupuk_deleted_usernames_v1');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    }
  } catch {}
  return [];
})();

let memoryUsers: UserAccount[] | null = (() => {
  try {
    if (typeof window !== 'undefined') {
      const raw =
        localStorage.getItem(USERS_STORAGE_KEY) ||
        localStorage.getItem('si_pupuk_users_v1');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    }
  } catch {}
  return null;
})();

let memorySessionUser: UserAccount | null = null;

export function getDeletedUsernames(): string[] {
  return [...memoryDeletedUsernames];
}

export function recordDeletedUsername(username: string): void {
  const clean = (username || '').trim().toLowerCase();
  if (!clean || clean === 'pihc_klt') return; // Prevent deleting primary super_admin
  if (!memoryDeletedUsernames.includes(clean)) {
    memoryDeletedUsernames = [...memoryDeletedUsernames, clean];
    try {
      if (typeof window !== 'undefined') {
        localStorage.setItem(DELETED_USERNAMES_KEY, JSON.stringify(memoryDeletedUsernames));
      }
    } catch {}
  }
}

export function saveDeletedUsernames(usernames: string[]): void {
  memoryDeletedUsernames = Array.from(
    new Set(
      (usernames || [])
        .map((s) => String(s).trim().toLowerCase())
        .filter((s) => Boolean(s) && s !== 'pihc_klt')
    )
  );
  try {
    if (typeof window !== 'undefined') {
      localStorage.setItem(DELETED_USERNAMES_KEY, JSON.stringify(memoryDeletedUsernames));
    }
  } catch {}
}

export const ALL_PERMISSIONS_GRANTED: UserPermissions = {
  canViewDashboard: true,
  canViewAudit: true,
  canViewByNameNik: true,
  canViewRekapitulasi: true,
  canViewMasterData: true,
  canAddFarmer: true,
  canEditFarmer: true,
  canDeleteFarmer: true,
  canImportExcel: true,
  canExportExcel: true,
  canManageWilayah: true,
  canManageUsers: true,
  canManageDatabase: true,
};

export const VERIFIKATOR_PERMISSIONS: UserPermissions = {
  canViewDashboard: true,
  canViewAudit: true,
  canViewByNameNik: true,
  canViewRekapitulasi: true,
  canViewMasterData: true,
  canAddFarmer: true,
  canEditFarmer: true,
  canDeleteFarmer: false,
  canImportExcel: true,
  canExportExcel: true,
  canManageWilayah: true,
  canManageUsers: false,
  canManageDatabase: false,
};

export const AUDITOR_PERMISSIONS: UserPermissions = {
  canViewDashboard: true,
  canViewAudit: true,
  canViewByNameNik: true,
  canViewRekapitulasi: true,
  canViewMasterData: true,
  canAddFarmer: false,
  canEditFarmer: false,
  canDeleteFarmer: false,
  canImportExcel: false,
  canExportExcel: true,
  canManageWilayah: true,
  canManageUsers: false,
  canManageDatabase: false,
};

export const PENYULUH_PERMISSIONS: UserPermissions = {
  canViewDashboard: true,
  canViewAudit: false,
  canViewByNameNik: true,
  canViewRekapitulasi: true,
  canViewMasterData: true,
  canAddFarmer: true,
  canEditFarmer: true,
  canDeleteFarmer: false,
  canImportExcel: false,
  canExportExcel: true,
  canManageWilayah: false,
  canManageUsers: false,
  canManageDatabase: false,
};

// Default seed users, featuring the required default credentials and kabupaten assignments
export const DEFAULT_USERS: UserAccount[] = [
  {
    id: 'user-admin-default',
    username: 'admin',
    password: 'admin123',
    namaLengkap: 'Administrator SI-PUPUK Admin PUD',
    email: 'admin@pupuk-indonesia.co.id',
    role: 'super_admin',
    jabatan: 'Administrator Sistem & Wilayah',
    wilayahTugas: 'Semua Wilayah (Nasional)',
    assignedKabupaten: ['ALL'],
    isActive: true,
    createdAt: '2026-01-01 08:00:00',
    permissions: ALL_PERMISSIONS_GRANTED,
  },
  {
    id: 'user-pihc-klt',
    username: 'pihc_klt',
    password: 'klt3310',
    namaLengkap: 'Administrator Admin PUD Kalimantan Timur',
    email: 'admin.pihc.klt@pupuk-indonesia.co.id',
    role: 'super_admin',
    jabatan: 'Koordinator Distribusi Wilayah Admin PUD',
    wilayahTugas: 'Provinsi Kalimantan Timur & Seluruh Wilayah',
    assignedKabupaten: ['ALL'],
    isActive: true,
    createdAt: '2026-01-01 08:00:00',
    permissions: ALL_PERMISSIONS_GRANTED,
  },
  {
    id: 'user-admin-karawang',
    username: 'user_karawang',
    password: 'karawang123',
    namaLengkap: 'Admin Distan Kab. Karawang',
    email: 'admin.karawang@pertanian.go.id',
    role: 'verifikator',
    jabatan: 'Admin Verifikator Wilayah Karawang',
    wilayahTugas: 'Kabupaten Karawang',
    assignedKabupaten: ['Kabupaten Karawang'],
    isActive: true,
    createdAt: '2026-02-01 08:00:00',
    permissions: VERIFIKATOR_PERMISSIONS,
  },
  {
    id: 'user-admin-subang',
    username: 'user_subang',
    password: 'subang123',
    namaLengkap: 'Admin Distan Kab. Subang',
    email: 'admin.subang@pertanian.go.id',
    role: 'verifikator',
    jabatan: 'Admin Verifikator Wilayah Subang',
    wilayahTugas: 'Kabupaten Subang',
    assignedKabupaten: ['Kabupaten Subang'],
    isActive: true,
    createdAt: '2026-02-01 08:00:00',
    permissions: VERIFIKATOR_PERMISSIONS,
  },
  {
    id: 'user-verif-klt',
    username: 'verifikator_klt',
    password: 'password123',
    namaLengkap: 'Ahmad Fauzi, S.P.',
    email: 'ahmad.fauzi@distan.go.id',
    role: 'verifikator',
    jabatan: 'Tim Verifikasi & Validasi e-RDKK',
    wilayahTugas: 'Kabupaten Klaten',
    assignedKabupaten: ['Kabupaten Klaten'],
    isActive: true,
    createdAt: '2026-02-15 09:30:00',
    permissions: VERIFIKATOR_PERMISSIONS,
  },
  {
    id: 'user-auditor-pusat',
    username: 'auditor_pupuk',
    password: 'password123',
    namaLengkap: 'Dewi Sartika, S.E., Ak.',
    email: 'dewi.auditor@kementan.go.id',
    role: 'auditor',
    jabatan: 'Auditor Pengawas Subsidi Pertanian',
    wilayahTugas: 'Nasional (Semua Wilayah)',
    assignedKabupaten: ['ALL'],
    isActive: true,
    createdAt: '2026-03-01 10:00:00',
    permissions: AUDITOR_PERMISSIONS,
  },
];

/**
 * Get preset permissions for a given role
 */
export function getRoleDefaultPermissions(
  role: 'super_admin' | 'verifikator' | 'penyuluh' | 'auditor'
): UserPermissions {
  switch (role) {
    case 'super_admin':
      return { ...ALL_PERMISSIONS_GRANTED };
    case 'verifikator':
      return { ...VERIFIKATOR_PERMISSIONS };
    case 'auditor':
      return { ...AUDITOR_PERMISSIONS };
    case 'penyuluh':
      return { ...PENYULUH_PERMISSIONS };
    default:
      return { ...VERIFIKATOR_PERMISSIONS };
  }
}

/**
 * Normalizes a single UserAccount object, repairing missing fields (like isActive, permissions, namaLengkap)
 * from DEFAULT_USERS or sensible defaults so no account is accidentally deactivated.
 */
export function normalizeUserAccount(u: Partial<UserAccount>): UserAccount {
  const rawUsername = (u.username || '').trim();
  const lowerUsername = rawUsername.toLowerCase();
  const defaultMatch = DEFAULT_USERS.find(
    (d) => d.username.trim().toLowerCase() === lowerUsername
  );

  const effectiveId =
    (u.id || '').trim() ||
    defaultMatch?.id ||
    (lowerUsername ? `user-${lowerUsername}` : `usr-${Date.now()}`);

  const effectiveUsername = rawUsername || defaultMatch?.username || effectiveId;

  // Map legacy 'admin' role to 'verifikator' or 'super_admin'
  let rawRole = (u.role as string) || defaultMatch?.role || 'verifikator';
  if (rawRole === 'admin') {
    rawRole = lowerUsername === 'pihc_klt' ? 'super_admin' : 'verifikator';
  }
  const effectiveRole = (
    ['super_admin', 'verifikator', 'penyuluh', 'auditor'].includes(rawRole)
      ? rawRole
      : 'verifikator'
  ) as UserAccount['role'];

  // Repair password if pihc_klt had '123' from legacy seed
  let effectivePassword = u.password || defaultMatch?.password || 'password123';
  if (lowerUsername === 'pihc_klt' && (effectivePassword === '123' || !effectivePassword)) {
    effectivePassword = 'klt3310';
  }

  // Ensure isActive is true unless explicitly deactivated by admin, and NEVER false for super_admin / default accounts
  const isDefaultUser = Boolean(defaultMatch) || lowerUsername === 'admin_krw';
  const effectiveIsActive =
    effectiveRole === 'super_admin' || lowerUsername === 'pihc_klt' || isDefaultUser
      ? true
      : u.isActive === undefined
      ? true
      : Boolean(u.isActive);

  const basePerms = getRoleDefaultPermissions(effectiveRole);
  const effectivePermissions: UserPermissions =
    effectiveRole === 'super_admin' || lowerUsername === 'pihc_klt'
      ? { ...ALL_PERMISSIONS_GRANTED }
      : {
          ...basePerms,
          ...(u.permissions || {}),
        };

  return {
    id: effectiveId,
    username: effectiveUsername,
    password: effectivePassword,
    namaLengkap:
      (u.namaLengkap || '').trim() ||
      defaultMatch?.namaLengkap ||
      (lowerUsername === 'admin_krw' ? 'Admin Distan Kab. Karawang' : effectiveUsername),
    email:
      (u.email || '').trim() ||
      defaultMatch?.email ||
      `${lowerUsername}@pertanian.go.id`,
    role: effectiveRole,
    jabatan:
      (u.jabatan || '').trim() ||
      defaultMatch?.jabatan ||
      (effectiveRole === 'super_admin' ? 'Administrator Utama' : 'Petugas Verifikator Wilayah'),
    wilayahTugas:
      (u.wilayahTugas || '').trim() ||
      defaultMatch?.wilayahTugas ||
      'Kabupaten Karawang',
    assignedKabupaten:
      Array.isArray(u.assignedKabupaten) && u.assignedKabupaten.length > 0
        ? u.assignedKabupaten
        : defaultMatch?.assignedKabupaten || ['Kabupaten Karawang'],
    assignedKecamatan:
      Array.isArray(u.assignedKecamatan) && u.assignedKecamatan.length > 0
        ? u.assignedKecamatan
        : defaultMatch?.assignedKecamatan || ['ALL'],
    activeKabupaten: u.activeKabupaten,
    isActive: effectiveIsActive,
    createdAt: u.createdAt || defaultMatch?.createdAt || '2026-01-01 08:00:00',
    lastLogin: u.lastLogin,
    permissions: effectivePermissions,
  };
}

/**
 * Deduplicates and normalizes user accounts by id and username
 */
export function deduplicateUsers(users: UserAccount[]): UserAccount[] {
  if (!Array.isArray(users)) return DEFAULT_USERS.map((u) => normalizeUserAccount(u));
  const seenIds = new Set<string>();
  const seenUsernames = new Set<string>();
  const result: UserAccount[] = [];

  for (const rawUser of users) {
    if (!rawUser || typeof rawUser !== 'object') continue;
    const normalized = normalizeUserAccount(rawUser);
    const effectiveId = normalized.id;
    const effectiveUsername = normalized.username.trim().toLowerCase();

    if (seenIds.has(effectiveId) || seenUsernames.has(effectiveUsername)) {
      continue;
    }

    seenIds.add(effectiveId);
    seenUsernames.add(effectiveUsername);
    result.push(normalized);
  }

  return result;
}

/**
 * Determines whether a user has unrestricted global access to all Kabupatens.
 */
export function isUserGlobalAdmin(user?: UserAccount | null): boolean {
  if (!user) return false;
  if (user.role === 'super_admin' || user.username.trim().toLowerCase() === 'pihc_klt') {
    return true;
  }
  if (
    Array.isArray(user.assignedKabupaten) &&
    user.assignedKabupaten.includes('ALL')
  ) {
    const wt = (user.wilayahTugas || '').trim();
    if (wt && !/semua|global|nasional|seluruh|all/i.test(wt)) {
      return false;
    }
    return true;
  }
  return false;
}

/**
 * Returns the strict list of Kabupaten names that a user is permitted to access.
 */
export function getUserAllowedKabupatens(
  user?: UserAccount | null,
  knownKabupatens?: string[]
): string[] {
  if (!user) return [];
  if (isUserGlobalAdmin(user)) return ['ALL'];

  const known =
    knownKabupatens && knownKabupatens.length > 0
      ? knownKabupatens
      : getAllKnownKabupatenList();

  const resolveCanonical = (raw: string): string => {
    const trimmed = raw.trim();
    const match = known.find((k) => isSameKabupaten(k, trimmed));
    return match || trimmed;
  };

  const explicitAssigned = (user.assignedKabupaten || [])
    .map((k) => k.trim())
    .filter((k) => Boolean(k) && k !== 'ALL');

  const wt = (user.wilayahTugas || '').trim();
  const isWtSpecific = wt && !/semua|global|nasional|seluruh|all/i.test(wt);

  if (
    explicitAssigned.length === 1 &&
    isSameKabupaten(explicitAssigned[0], 'Kabupaten Karawang') &&
    isWtSpecific &&
    !isSameKabupaten(wt, 'Kabupaten Karawang')
  ) {
    return [resolveCanonical(wt)];
  }

  if (explicitAssigned.length > 0) {
    const resolved = Array.from(new Set(explicitAssigned.map(resolveCanonical)));
    if (
      known.length > 0 &&
      !resolved.some((rk) => known.some((kk) => isSameKabupaten(rk, kk)))
    ) {
      return Array.from(new Set([...known, ...resolved]));
    }
    return resolved;
  }

  if (isWtSpecific) {
    return [resolveCanonical(wt)];
  }

  return [known[0] || 'Kabupaten Karawang'];
}

/**
 * Determines whether a user has unrestricted access to all Kecamatans within their assigned Kabupaten.
 */
export function isUserGlobalKecamatan(user?: UserAccount | null): boolean {
  if (!user) return false;
  if (user.role === 'super_admin' || user.username.trim().toLowerCase() === 'pihc_klt') {
    return true;
  }
  if (!user.assignedKecamatan || user.assignedKecamatan.length === 0 || user.assignedKecamatan.includes('ALL')) {
    return true;
  }
  return false;
}

/**
 * Returns the strict list of Kecamatan names that a user is permitted to access.
 */
export function getUserAllowedKecamatans(user?: UserAccount | null): string[] {
  if (!user) return ['ALL'];
  if (isUserGlobalKecamatan(user)) return ['ALL'];

  const explicit = (user.assignedKecamatan || [])
    .map((k) => k.trim())
    .filter((k) => Boolean(k) && k !== 'ALL');

  if (explicit.length > 0) {
    return Array.from(new Set(explicit));
  }

  return ['ALL'];
}

/**
 * Checks if a specific kecamatan is allowed for the given user.
 */
export function isKecamatanAllowed(kecamatanName?: string, user?: UserAccount | null): boolean {
  if (!user) return true;
  if (isUserGlobalKecamatan(user)) return true;
  if (!kecamatanName || kecamatanName === '-' || kecamatanName === 'Semua Kecamatan') return true;

  const allowed = getUserAllowedKecamatans(user);
  if (allowed.includes('ALL')) return true;

  return allowed.some((ak) => isSameKecamatan(ak, kecamatanName));
}

/**
 * Get all users from local storage mirror or return default seed
 */
export function getStoredUsers(): UserAccount[] {
  const deletedUsernames = getDeletedUsernames();
  const baseUsers =
    memoryUsers && Array.isArray(memoryUsers) && memoryUsers.length > 0
      ? [...memoryUsers, ...DEFAULT_USERS]
      : [...DEFAULT_USERS];

  const activeOnly = baseUsers.filter(
    (u) =>
      u &&
      u.username &&
      (u.username.trim().toLowerCase() === 'pihc_klt' ||
        !deletedUsernames.includes(u.username.trim().toLowerCase()))
  );

  const workingList = deduplicateUsers(activeOnly);
  const hasSuperAdmin = workingList.some(
    (u) => u.username.trim().toLowerCase() === 'pihc_klt' || u.role === 'super_admin'
  );
  if (!hasSuperAdmin) {
    workingList.unshift(normalizeUserAccount(DEFAULT_USERS[0]));
  }

  workingList.forEach((u) => {
    if (isUserGlobalAdmin(u)) {
      u.assignedKabupaten = ['ALL'];
    } else {
      u.assignedKabupaten = getUserAllowedKabupatens(u);
    }
  });

  const cleanList = deduplicateUsers(workingList);
  memoryUsers = cleanList;
  return [...cleanList];
}

/**
 * Save user list to local storage mirror
 */
export function saveStoredUsers(users: UserAccount[]): void {
  const cleanUsers = deduplicateUsers(users);
  memoryUsers = [...cleanUsers];
  try {
    if (typeof window !== 'undefined') {
      localStorage.setItem(USERS_STORAGE_KEY, JSON.stringify(memoryUsers));
    }
  } catch {}
}

export const SESSION_LAST_ACTIVE_KEY = 'si_pupuk_session_last_active_v1';
export const SESSION_GDRIVE_FLOW_DONE_KEY = 'si_pupuk_session_gdrive_done_v1';
export const SESSION_NAV_STATE_KEY = 'si_pupuk_session_nav_state_v1';
export const SESSION_EXPIRED_NOTICE_KEY = 'si_pupuk_session_expired_notice_v1';
export const SESSION_INACTIVITY_LIMIT_MS = 60 * 60 * 1000; // 60 minutes

let lastActivityUpdateTs = 0;

export function touchSessionActivity(force = false): void {
  const now = Date.now();
  if (!force && now - lastActivityUpdateTs < 3000) return;
  lastActivityUpdateTs = now;
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      window.sessionStorage.setItem(SESSION_LAST_ACTIVE_KEY, String(now));
    }
  } catch {}
}

export function isSessionExpiredByInactivity(): boolean {
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      const rawLast = window.sessionStorage.getItem(SESSION_LAST_ACTIVE_KEY);
      if (!rawLast) return false;
      const lastActive = Number(rawLast);
      if (!Number.isFinite(lastActive) || lastActive <= 0) return false;
      return Date.now() - lastActive > SESSION_INACTIVITY_LIMIT_MS;
    }
  } catch {}
  return false;
}

export function getSessionRemainingMinutes(): number {
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      const rawLast = window.sessionStorage.getItem(SESSION_LAST_ACTIVE_KEY);
      if (!rawLast) return 60;
      const lastActive = Number(rawLast);
      if (!Number.isFinite(lastActive) || lastActive <= 0) return 60;
      const elapsed = Date.now() - lastActive;
      const remainingMs = Math.max(0, SESSION_INACTIVITY_LIMIT_MS - elapsed);
      return Math.max(1, Math.ceil(remainingMs / (60 * 1000)));
    }
  } catch {}
  return 60;
}

export function getSessionExpiredNotice(): string | null {
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      return window.sessionStorage.getItem(SESSION_EXPIRED_NOTICE_KEY);
    }
  } catch {}
  return null;
}

export function setSessionExpiredNotice(msg: string | null): void {
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      if (msg) {
        window.sessionStorage.setItem(SESSION_EXPIRED_NOTICE_KEY, msg);
      } else {
        window.sessionStorage.removeItem(SESSION_EXPIRED_NOTICE_KEY);
      }
    }
  } catch {}
}

export function getStoredSession(): UserAccount | null {
  try {
    if (typeof window !== 'undefined') {
      if (isSessionExpiredByInactivity()) {
        setStoredSession(null);
        setSessionExpiredNotice(
          'Sesi login Anda telah berakhir otomatis karena tidak ada aktivitas selama 60 menit. Silakan login kembali.'
        );
        return null;
      }
      const raw =
        window.sessionStorage?.getItem(SESSION_STORAGE_KEY) ||
        window.localStorage?.getItem(SESSION_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as UserAccount;
        if (parsed && parsed.username) {
          const normalized = normalizeUserAccount(parsed);
          memorySessionUser = normalized;
          touchSessionActivity(true);
          return { ...normalized };
        }
      }
    }
  } catch {}
  return memorySessionUser ? { ...memorySessionUser } : null;
}

export function setStoredSession(user: UserAccount | null): void {
  const normalized = user ? normalizeUserAccount(user) : null;
  memorySessionUser = normalized ? { ...normalized } : null;
  try {
    if (typeof window !== 'undefined') {
      if (normalized) {
        const str = JSON.stringify(normalized);
        window.sessionStorage?.setItem(SESSION_STORAGE_KEY, str);
        window.localStorage?.setItem(SESSION_STORAGE_KEY, str);
        touchSessionActivity(true);
      } else {
        window.sessionStorage?.removeItem(SESSION_STORAGE_KEY);
        window.sessionStorage?.removeItem(SESSION_LAST_ACTIVE_KEY);
        window.sessionStorage?.removeItem(SESSION_GDRIVE_FLOW_DONE_KEY);
        window.sessionStorage?.removeItem(SESSION_NAV_STATE_KEY);

        window.localStorage?.removeItem(SESSION_STORAGE_KEY);
        window.localStorage?.removeItem(SESSION_LAST_ACTIVE_KEY);
      }
    }
  } catch {}
}

/**
 * Authenticate credentials with strict Kabupaten access rights
 */
export function authenticateUser(
  usernameInput: string,
  passwordInput: string,
  selectedKabupaten?: string
): { success: boolean; user?: UserAccount; error?: string } {
  const cleanKabupaten = (selectedKabupaten || '').trim();
  const cleanUsername = (usernameInput || '').trim();
  const cleanPassword = (passwordInput || '').trim();

  if (!cleanKabupaten) {
    return {
      success: false,
      error: 'Wajib memilih Kabupaten terlebih dahulu sebelum masuk ke sistem.',
    };
  }

  if (!cleanUsername || !cleanPassword) {
    return { success: false, error: 'Username dan Password wajib diisi.' };
  }

  const users = getStoredUsers();
  const rawFound = users.find(
    (u) => u.username.trim().toLowerCase() === cleanUsername.toLowerCase()
  );

  if (!rawFound) {
    return { success: false, error: 'Username tidak ditemukan dalam sistem.' };
  }

  const found = normalizeUserAccount(rawFound);

  if (found.isActive === false && found.role !== 'super_admin' && found.username.toLowerCase() !== 'pihc_klt') {
    return {
      success: false,
      error: 'Akun Anda sedang dinonaktifkan. Hubungi Administrator.',
    };
  }

  // Allow pihc_klt and admin to authenticate with default fallback passwords
  const isPasswordValid =
    found.password === cleanPassword ||
    (found.username.toLowerCase() === 'pihc_klt' && (cleanPassword === 'klt3310' || cleanPassword === '123')) ||
    (found.username.toLowerCase() === 'admin' && (cleanPassword === 'admin123' || cleanPassword === 'klt3310' || cleanPassword === '123'));

  if (!isPasswordValid) {
    return {
      success: false,
      error: 'Password yang Anda masukkan salah. Coba lagi.',
    };
  }

  // Validate Kabupaten Access Rights
  const isGlobalAccess = isUserGlobalAdmin(found);
  const userAssignedKab = getUserAllowedKabupatens(found);

  let effectiveActiveKabupaten = cleanKabupaten;

  if (!isGlobalAccess) {
    if (cleanKabupaten === 'ALL') {
      effectiveActiveKabupaten = userAssignedKab[0] || 'Kabupaten Karawang';
    } else {
      const matchedKab = userAssignedKab.find(
        (k) => cleanKabupatenKey(k) === cleanKabupatenKey(cleanKabupaten)
      );

      if (!matchedKab) {
        return {
          success: false,
          error: `Akses Ditolak: Akun "@${found.username}" tidak memiliki izin akses untuk "${cleanKabupaten}". Akun ini hanya memiliki hak akses untuk wilayah: ${userAssignedKab.join(', ')}.`,
        };
      }
      effectiveActiveKabupaten = matchedKab;
    }
    found.assignedKabupaten = userAssignedKab;
  }

  found.activeKabupaten = effectiveActiveKabupaten;
  found.isActive = true;

  const nowStr = new Date().toLocaleString('id-ID', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
  found.lastLogin = nowStr;

  const updatedUsers = users.map((u) =>
    u.username.trim().toLowerCase() === found.username.trim().toLowerCase() ? found : u
  );
  saveStoredUsers(updatedUsers);
  setStoredSession(found);

  return { success: true, user: { ...found } };
}
