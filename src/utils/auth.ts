import { UserAccount, UserPermissions } from '../types/fertilizer';

export const USERS_STORAGE_KEY = 'si_pupuk_users_v1';
export const SESSION_STORAGE_KEY = 'si_pupuk_session_user_v1';
export const DELETED_USERNAMES_KEY = 'si_pupuk_deleted_usernames_v1';

export function getDeletedUsernames(): string[] {
  try {
    const raw = localStorage.getItem(DELETED_USERNAMES_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.map((s) => String(s).trim().toLowerCase()).filter(Boolean);
      }
    }
  } catch (_) {}
  return [];
}

export function recordDeletedUsername(username: string): void {
  try {
    const clean = (username || '').trim().toLowerCase();
    if (!clean) return;
    const current = getDeletedUsernames();
    if (!current.includes(clean)) {
      current.push(clean);
      localStorage.setItem(DELETED_USERNAMES_KEY, JSON.stringify(current));
    }
  } catch (_) {}
}

export function saveDeletedUsernames(usernames: string[]): void {
  try {
    const clean = Array.from(
      new Set((usernames || []).map((s) => String(s).trim().toLowerCase()).filter(Boolean))
    );
    localStorage.setItem(DELETED_USERNAMES_KEY, JSON.stringify(clean));
  } catch (_) {}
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
    wilayahTugas: 'Kabupaten Karawang',
    assignedKabupaten: ['Kabupaten Karawang'],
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
 * Get all users from storage or return default seed
 */
export function getStoredUsers(): UserAccount[] {
  const deletedUsernames = getDeletedUsernames();
  try {
    const raw = localStorage.getItem(USERS_STORAGE_KEY);
    if (raw) {
      const parsed: UserAccount[] = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        let changed = false;

        // 1. Filter out any username that was marked as deleted
        const activeOnly = parsed.filter(
          (u) => u && u.username && !deletedUsernames.includes(u.username.trim().toLowerCase())
        );
        if (activeOnly.length !== parsed.length) {
          changed = true;
        }

        // 2. Deduplicate
        let workingList = deduplicateUsers(activeOnly);
        if (workingList.length !== activeOnly.length) {
          changed = true;
        }

        // 3. Ensure super admin (pihc_klt) exists so system is never locked out unless explicitly deleted
        const hasSuperAdmin = workingList.some(
          (u) => u.username.trim().toLowerCase() === 'pihc_klt' || u.role === 'super_admin'
        );
        if (!hasSuperAdmin && !deletedUsernames.includes('pihc_klt')) {
          workingList.unshift(DEFAULT_USERS[0]);
          changed = true;
        }

        // 4. Ensure all users have assignedKabupaten
        workingList.forEach((u) => {
          if (!u.assignedKabupaten || u.assignedKabupaten.length === 0) {
            if (u.role === 'super_admin' || u.username === 'pihc_klt') {
              u.assignedKabupaten = ['ALL'];
            } else if (u.wilayahTugas && u.wilayahTugas.includes('Subang')) {
              u.assignedKabupaten = ['Kabupaten Subang'];
            } else {
              u.assignedKabupaten = ['Kabupaten Karawang'];
            }
            changed = true;
          }
        });

        const cleanList = deduplicateUsers(workingList);

        if (changed || cleanList.length !== parsed.length) {
          saveStoredUsers(cleanList);
        }
        return cleanList;
      }
    }
  } catch (err) {
    console.error('Failed to load users from localStorage', err);
  }

  // Fallback initial seed (only non-deleted users)
  const availableDefaults = DEFAULT_USERS.filter(
    (u) => !deletedUsernames.includes(u.username.trim().toLowerCase())
  );
  const defaults = deduplicateUsers(availableDefaults);
  saveStoredUsers(defaults);
  return defaults;
}

/**
 * Save user list to storage
 */
export function saveStoredUsers(users: UserAccount[]): void {
  try {
    const cleanUsers = deduplicateUsers(users);
    localStorage.setItem(USERS_STORAGE_KEY, JSON.stringify(cleanUsers));
  } catch (err) {
    console.error('Failed to save users to localStorage', err);
  }
}

/**
 * Get currently logged-in user from storage
 */
export function getStoredSession(): UserAccount | null {
  try {
    const raw = localStorage.getItem(SESSION_STORAGE_KEY);
    if (raw) {
      const user: UserAccount = JSON.parse(raw);
      if (user && user.username) {
        // Guarantee activeKabupaten is assigned
        if (!user.activeKabupaten) {
          user.activeKabupaten =
            user.assignedKabupaten && user.assignedKabupaten.length > 0 && user.assignedKabupaten[0] !== 'ALL'
              ? user.assignedKabupaten[0]
              : 'Kabupaten Karawang';
        }
        return user;
      }
    }
  } catch (err) {
    console.error('Failed to get session from storage', err);
  }
  return null;
}

/**
 * Set session user
 */
export function setStoredSession(user: UserAccount | null): void {
  try {
    if (user) {
      localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(user));
    } else {
      localStorage.removeItem(SESSION_STORAGE_KEY);
    }
  } catch (err) {
    console.error('Failed to set session in storage', err);
  }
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

  // Validate Kabupaten Access Rights
  const userAssignedKab =
    found.assignedKabupaten && found.assignedKabupaten.length > 0
      ? found.assignedKabupaten
      : found.role === 'super_admin'
      ? ['ALL']
      : ['Kabupaten Karawang'];

  const isGlobalAccess =
    found.role === 'super_admin' || userAssignedKab.includes('ALL');

  if (!isGlobalAccess && cleanKabupaten !== 'ALL') {
    const hasAccess = userAssignedKab.some(
      (k) => k.toLowerCase().trim() === cleanKabupaten.toLowerCase().trim()
    );

    if (!hasAccess) {
      return {
        success: false,
        error: `Akses Ditolak: Akun "@${found.username}" tidak memiliki izin akses untuk "${cleanKabupaten}". Akun ini hanya memiliki hak akses untuk: ${userAssignedKab.join(', ')}.`,
      };
    }
  }

  // Set the chosen active Kabupaten for this login session
  found.activeKabupaten = cleanKabupaten;

  // Update last login timestamp
  const nowStr = new Date().toLocaleString('id-ID', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
  found.lastLogin = nowStr;
  saveStoredUsers(users);

  // Set session
  setStoredSession(found);

  return { success: true, user: found };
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
