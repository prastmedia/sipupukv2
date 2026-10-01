import { UserAccount, UserPermissions } from '../types/fertilizer';
import { cleanKabupatenKey, isSameKabupaten, getAllKnownKabupatenList } from './wilayahUtils';

export const USERS_STORAGE_KEY = 'si_pupuk_core_v3_users';
export const SESSION_STORAGE_KEY = 'si_pupuk_session_user_v1';
export const DELETED_USERNAMES_KEY = 'si_pupuk_core_v3_del_users';

// In-memory runtime mirrors backed by Compact v3 LocalStorage & Firebase Firestore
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
  if (!clean) return;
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
    new Set((usernames || []).map((s) => String(s).trim().toLowerCase()).filter(Boolean))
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
    assignedKabupaten: ['Klaten'],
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
 * Deduplicates user accounts by id and username, ensuring unique keys across all lists
 */
export function deduplicateUsers(users: UserAccount[]): UserAccount[] {
  if (!Array.isArray(users)) return [];
  const seenIds = new Set<string>();
  const seenUsernames = new Set<string>();
  const result: UserAccount[] = [];

  for (const u of users) {
    if (!u) continue;
    const rawId = (u.id || '').trim();
    const rawUsername = (u.username || '').trim().toLowerCase();

    // If id is empty, generate one from username or fallback
    const effectiveId =
      rawId ||
      (rawUsername ? `user-${rawUsername}` : `usr-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`);
    const effectiveUsername = rawUsername || effectiveId.toLowerCase();

    if (seenIds.has(effectiveId) || seenUsernames.has(effectiveUsername)) {
      continue;
    }

    seenIds.add(effectiveId);
    seenUsernames.add(effectiveUsername);
    result.push({
      ...u,
      id: effectiveId,
      username: u.username || effectiveUsername,
    });
  }

  return result;
}

/**
 * Determines whether a user has unrestricted global access to all Kabupatens.
 * Only Super Admins or accounts explicitly granted 'ALL' access qualify.
 */
export function isUserGlobalAdmin(user?: UserAccount | null): boolean {
  if (!user) return false;
  if (user.role === 'super_admin') return true;
  if (
    Array.isArray(user.assignedKabupaten) &&
    user.assignedKabupaten.includes('ALL')
  ) {
    // Verify that wilayahTugas wasn't set to a specific single kabupaten while assignedKabupaten stayed 'ALL'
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
 * For global admins, returns ['ALL'].
 * For restricted users, returns their assigned Kabupaten(s) and NEVER includes 'ALL'.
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

  // If explicitAssigned only had the fallback 'Kabupaten Karawang' but wilayahTugas was set to another specific Kabupaten,
  // or if explicitAssigned is empty, derive from wilayahTugas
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
    // If knownKabupatens from the loaded database is non-empty and none of the user's seed Kabupatens
    // exist in the loaded database, include the loaded database Kabupatens so pulled Google Drive data is accessible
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
 * Get all users from in-memory Firebase mirror or return default seed
 */
export function getStoredUsers(): UserAccount[] {
  const deletedUsernames = getDeletedUsernames();
  if (memoryUsers && Array.isArray(memoryUsers) && memoryUsers.length > 0) {
    const activeOnly = memoryUsers.filter(
      (u) => u && u.username && !deletedUsernames.includes(u.username.trim().toLowerCase())
    );
    const workingList = deduplicateUsers(activeOnly);
    const hasSuperAdmin = workingList.some(
      (u) => u.username.trim().toLowerCase() === 'pihc_klt' || u.role === 'super_admin'
    );
    if (!hasSuperAdmin && !deletedUsernames.includes('pihc_klt')) {
      workingList.unshift(DEFAULT_USERS[0]);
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

  // Fallback initial seed (only non-deleted users)
  const availableDefaults = DEFAULT_USERS.filter(
    (u) => !deletedUsernames.includes(u.username.trim().toLowerCase())
  );
  const defaults = deduplicateUsers(availableDefaults);
  memoryUsers = defaults;
  return [...defaults];
}

/**
 * Save user list to in-memory Firebase mirror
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

/**
 * Record user activity timestamp in sessionStorage (throttled for performance)
 */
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

/**
 * Check if current session has exceeded 60 minutes of inactivity
 */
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

/**
 * Returns remaining session minutes before 60-minute inactivity timeout (1..60)
 */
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

export function isSessionGoogleFlowDone(): boolean {
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      return window.sessionStorage.getItem(SESSION_GDRIVE_FLOW_DONE_KEY) === 'true';
    }
  } catch {}
  return false;
}

export function setSessionGoogleFlowDone(done: boolean): void {
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      if (done) {
        window.sessionStorage.setItem(SESSION_GDRIVE_FLOW_DONE_KEY, 'true');
      } else {
        window.sessionStorage.removeItem(SESSION_GDRIVE_FLOW_DONE_KEY);
      }
    }
  } catch {}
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

/**
 * Get currently logged-in user from browser sessionStorage (survives page refresh, cleared when browser closes or after 60m inactivity)
 */
export function getStoredSession(): UserAccount | null {
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      if (isSessionExpiredByInactivity()) {
        setStoredSession(null);
        setSessionExpiredNotice(
          'Sesi login Anda telah berakhir otomatis karena tidak ada aktivitas selama 60 menit. Silakan login kembali.'
        );
        return null;
      }
      const raw = window.sessionStorage.getItem(SESSION_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as UserAccount;
        if (parsed && parsed.username) {
          memorySessionUser = parsed;
          touchSessionActivity(true);
          return { ...parsed };
        }
      }
    }
  } catch {}
  return memorySessionUser ? { ...memorySessionUser } : null;
}

/**
 * Set session user in memory & browser sessionStorage (survives refresh, expires on browser close or 60m inactivity)
 */
export function setStoredSession(user: UserAccount | null): void {
  memorySessionUser = user ? { ...user } : null;
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      if (user) {
        window.sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(user));
        touchSessionActivity(true);
      } else {
        window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
        window.sessionStorage.removeItem(SESSION_LAST_ACTIVE_KEY);
        window.sessionStorage.removeItem(SESSION_GDRIVE_FLOW_DONE_KEY);
        window.sessionStorage.removeItem(SESSION_NAV_STATE_KEY);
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
  const found = users.find(
    (u) => u.username.toLowerCase() === cleanUsername.toLowerCase()
  );

  if (!found) {
    return { success: false, error: 'Username tidak ditemukan dalam sistem.' };
  }

  if (!found.isActive) {
    return {
      success: false,
      error: 'Akun Anda sedang dinonaktifkan. Hubungi Administrator.',
    };
  }

  if (found.password !== cleanPassword) {
    return {
      success: false,
      error: 'Password yang Anda masukkan salah. Coba lagi.',
    };
  }

  // Validate Kabupaten Access Rights strictly
  const isGlobalAccess = isUserGlobalAdmin(found);
  const userAssignedKab = getUserAllowedKabupatens(found);

  let effectiveActiveKabupaten = cleanKabupaten;

  if (!isGlobalAccess) {
    // Restricted user CANNOT access 'ALL' (Semua Kabupaten) or any Kabupaten outside userAssignedKab
    if (cleanKabupaten === 'ALL') {
      return {
        success: false,
        error: `Akses Ditolak: Akun "@${found.username}" tidak memiliki izin akses "Semua Kabupaten (Global)". Akun ini hanya memiliki hak akses untuk wilayah: ${userAssignedKab.join(', ')}.`,
      };
    }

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
    found.assignedKabupaten = userAssignedKab;
  }

  // Set the validated active Kabupaten for this login session
  found.activeKabupaten = effectiveActiveKabupaten;

  // Update last login timestamp
  const nowStr = new Date().toLocaleString('id-ID', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
  found.lastLogin = nowStr;
  saveStoredUsers(users);

  // Set session
  setStoredSession(found);

  return { success: true, user: { ...found } };
}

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
