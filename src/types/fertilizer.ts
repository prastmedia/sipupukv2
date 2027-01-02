export interface PetaniRecord {
  id: string; // internal UUID
  kabupaten?: string;
  kecamatan?: string;
  namaPenyuluh: string;
  kodeDesa: string;
  kodeKios: string;
  namaKios: string;
  gapoktan: string;
  namaPoktan: string;
  kodePoktan?: string;
  namaPetani: string;
  ktp: string; // NIK 16 digit
  tempatLahir: string;
  tanggalLahir: string;
  namaIbuKandung: string;
  alamat: string;
  subsektor: string; // Tanaman Pangan, Hortikultura, Perkebunan, Peternakan

  // MT1
  komoditasMT1: string;
  luasLahanMT1: number; // Ha
  pupukUreaMT1: number; // Kg
  pupukNpkMT1: number; // Kg
  pupukNpkFormulaMT1: number; // Kg
  pupukOrganikMT1: number; // Kg
  pupukZaMT1: number; // Kg
  pupukSp36MT1?: number; // Kg
  pupukOrganikCairMT1?: number; // L / Kg

  // MT2
  komoditasMT2: string;
  luasLahanMT2: number;
  pupukUreaMT2: number;
  pupukNpkMT2: number;
  pupukNpkFormulaMT2: number;
  pupukOrganikMT2: number;
  pupukZaMT2: number;
  pupukSp36MT2?: number;
  pupukOrganikCairMT2?: number;

  // MT3
  komoditasMT3: string;
  luasLahanMT3: number;
  pupukUreaMT3: number;
  pupukNpkMT3: number;
  pupukNpkFormulaMT3: number;
  pupukOrganikMT3: number;
  pupukZaMT3: number;
  pupukSp36MT3?: number;
  pupukOrganikCairMT3?: number;

  catatan?: string;
  statusVerifikasi?: 'valid' | 'perlu_tinjauan' | 'ditolak';
}

export interface FarmerAggregated {
  ktp: string;
  namaPetani: string;
  tempatLahir: string;
  tanggalLahir: string;
  namaIbuKandung: string;
  alamat: string;
  subsektor: string;
  
  // Associations
  kabupatenList: string[];
  kecamatanList: string[];
  poktanList: string[];
  kiosList: { kode: string; nama: string }[];
  penyuluhList: string[];
  desaList: string[];
  records: PetaniRecord[];
  
  // Total Land
  totalLuasLahanMT1: number;
  totalLuasLahanMT2: number;
  totalLuasLahanMT3: number;
  maxLuasLahanMT: number;

  // Allocations MT1
  ureaMT1: number;
  npkMT1: number;
  npkFormulaMT1: number;
  organikMT1: number;
  zaMT1: number;
  sp36MT1?: number;
  organikCairMT1?: number;
  totalMT1: number;

  // Allocations MT2
  ureaMT2: number;
  npkMT2: number;
  npkFormulaMT2: number;
  organikMT2: number;
  zaMT2: number;
  sp36MT2?: number;
  organikCairMT2?: number;
  totalMT2: number;

  // Allocations MT3
  ureaMT3: number;
  npkMT3: number;
  npkFormulaMT3: number;
  organikMT3: number;
  zaMT3: number;
  sp36MT3?: number;
  organikCairMT3?: number;
  totalMT3: number;

  // Annual Totals (1 Tahun / 3 Musim Tanam)
  totalUrea1Tahun: number;
  totalNpk1Tahun: number;
  totalNpkFormula1Tahun: number;
  totalOrganik1Tahun: number;
  totalZa1Tahun: number;
  totalSp361Tahun?: number;
  totalOrganikCair1Tahun?: number;
  grandTotalPupuk1Tahun: number;

  // Commodities
  komoditasList: string[];

  // Anomalies
  isMultiPoktan: boolean;
  isMultiKios: boolean;
  isDuplicateEntry: boolean;
  isExceedingMaxLand: boolean; // > 2.0 Ha
  isInvalidNik: boolean;
  anomalyReasons: string[];
}

export interface AnomalyReport {
  farmer: FarmerAggregated;
  type: 'multi_poktan' | 'multi_kios' | 'duplicate_record' | 'exceeding_land' | 'invalid_nik';
  severity: 'high' | 'medium' | 'warning';
  description: string;
  details: string;
}

export type ActiveTab =
  | 'dashboard'
  | 'audit'
  | 'by_name_nik'
  | 'rekapitulasi'
  | 'master_data'
  | 'wilayah_kecamatan'
  | 'sk_dinas_kecamatan'
  | 'rekap_distributor_f6'
  | 'master_wilayah'
  | 'transaksi_petani'
  | 'monitoring_tebusan'
  | 'kios_coverage'
  | 'users_management'
  | 'database_management';

export interface UserPermissions {
  canViewDashboard: boolean;
  canViewAudit: boolean;
  canViewByNameNik: boolean;
  canViewRekapitulasi: boolean;
  canViewMasterData: boolean;
  canAddFarmer: boolean;
  canEditFarmer: boolean;
  canDeleteFarmer: boolean;
  canImportExcel: boolean;
  canExportExcel: boolean;
  canManageWilayah: boolean;
  canManageUsers: boolean;
  canManageDatabase: boolean;
  canPushDatabase: boolean;
  canViewWilayahKecamatan: boolean;
  canViewMasterWilayah: boolean;
  canViewTransaksiPetani: boolean;
  canViewMonitoringTebusan: boolean;
  canViewKiosCoverage: boolean;
}

export interface UserAccount {
  id: string;
  username: string;
  namaLengkap: string;
  email?: string;
  password: string; // Stored securely in client storage
  role: 'super_admin' | 'verifikator' | 'penyuluh' | 'auditor';
  jabatan: string;
  wilayahTugas?: string;
  assignedKabupaten?: string[]; // e.g. ['Kabupaten Karawang'], ['Kabupaten Subang'], or ['ALL']
  assignedKecamatan?: string[]; // e.g. ['Rawamerta'], ['Wedi'], or ['ALL']
  activeKabupaten?: string; // The specific kabupaten active during current login session
  activeYear?: number;
  adminScope?: 'central' | 'kabupaten';
  isActive: boolean;
  createdAt: string;
  lastLogin?: string;
  mustChangePassword?: boolean;
  permissions: UserPermissions;
}

export interface DatabaseBackupMeta {
  backupId: string;
  timestamp: string;
  version: string;
  recordCount: number;
  userCount: number;
  description: string;
}

export interface FullBackupPayload {
  version: string;
  exportedAt: string;
  exportedBy: string;
  meta: {
    recordCount: number;
    userCount: number;
  };
  records: PetaniRecord[];
  users?: UserAccount[];
}
