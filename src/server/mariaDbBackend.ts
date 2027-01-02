import { RowDataPacket, ResultSetHeader } from 'mysql2/promise';
import { gunzipSync } from 'node:zlib';
import { packPetaniCompact, unpackPetaniCompact, packDesaCompact, unpackDesaCompact, packKartuTaniCompact, unpackKartuTaniCompact, packIpubersCompact, unpackIpubersCompact } from '../utils/compactCodec.ts';
import { getSipupukTenantPool, getCurrentSipupukTenant } from './tenantContext.ts';

export function getMariaDbPool() {
  return getSipupukTenantPool();
}

export async function initializeSipupukSchema(): Promise<void> {
  const db = getMariaDbPool();
  await db.query(`
    CREATE TABLE IF NOT EXISTS sipupuk_app_state (
      id TINYINT UNSIGNED NOT NULL PRIMARY KEY,
      version SMALLINT UNSIGNED NOT NULL DEFAULT 5,
      db_checksum VARCHAR(190) NOT NULL DEFAULT 'v5_init_empty',
      updated_at BIGINT UNSIGNED NOT NULL,
      device_id VARCHAR(120) NOT NULL DEFAULT 'casaos',
      is_cleared TINYINT(1) NOT NULL DEFAULT 0,
      wilayah_json LONGTEXT NOT NULL,
      users_json LONGTEXT NOT NULL,
      deleted_usernames_json LONGTEXT NOT NULL,
      counts_json TEXT NOT NULL,
      compression_stats_json TEXT NOT NULL,
      snapshot_gzip LONGBLOB NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      modified_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  // Version 5: relational row storage. JSON preserves every existing field while
  // indexed columns support regional filtering and future reporting without
  // coupling this migration to unfinished calculation rules.
  const rowTable = (name: string, nameColumn: string) => `
    CREATE TABLE IF NOT EXISTS ${name} (
      row_order INT UNSIGNED NOT NULL PRIMARY KEY,
      record_id VARCHAR(191) NOT NULL,
      kabupaten VARCHAR(160) NOT NULL DEFAULT '',
      kecamatan VARCHAR(160) NOT NULL DEFAULT '',
      ${nameColumn} VARCHAR(255) NOT NULL DEFAULT '',
      record_json LONGTEXT NOT NULL,
      KEY idx_region (kabupaten, kecamatan),
      KEY idx_record_id (record_id),
      KEY idx_name (${nameColumn})
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `;
  await db.query(rowTable('sipupuk_petani_records', 'nama_petani'));
  await db.query(rowTable('sipupuk_desa_records', 'nama_desa'));
  await db.query(rowTable('sipupuk_kartu_tani_records', 'nama_petani'));
  await db.query(rowTable('sipupuk_ipubers_records', 'nama_petani'));
  await db.query(`
    CREATE TABLE IF NOT EXISTS sipupuk_wilayah_records (
      row_order INT UNSIGNED NOT NULL PRIMARY KEY,
      kabupaten VARCHAR(160) NOT NULL DEFAULT '',
      kecamatan VARCHAR(160) NOT NULL DEFAULT '',
      record_json LONGTEXT NOT NULL,
      KEY idx_region (kabupaten, kecamatan)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  await db.query(`
    CREATE TABLE IF NOT EXISTS sipupuk_kios_coverage_state (
      id TINYINT UNSIGNED NOT NULL PRIMARY KEY,
      state_json LONGTEXT NOT NULL,
      updated_at BIGINT UNSIGNED NOT NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  await db.query(`
    CREATE TABLE IF NOT EXISTS sipupuk_transaction_cutoff (
      id TINYINT UNSIGNED NOT NULL PRIMARY KEY,
      setting_json LONGTEXT NOT NULL,
      updated_at BIGINT UNSIGNED NOT NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  await db.query(`
    CREATE TABLE IF NOT EXISTS sipupuk_sk_dinas_state (
      id TINYINT UNSIGNED NOT NULL PRIMARY KEY,
      state_json LONGTEXT NOT NULL,
      updated_at BIGINT UNSIGNED NOT NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  await db.query(`
    CREATE TABLE IF NOT EXISTS sipupuk_push_sessions (
      push_id VARCHAR(120) NOT NULL PRIMARY KEY,
      metadata_json LONGTEXT NOT NULL,
      expected_chunks INT UNSIGNED NOT NULL,
      encoding VARCHAR(24) NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  await db.query(`
    CREATE TABLE IF NOT EXISTS sipupuk_push_chunks (
      push_id VARCHAR(120) NOT NULL,
      chunk_index INT UNSIGNED NOT NULL,
      chunk_data LONGTEXT NOT NULL,
      PRIMARY KEY (push_id, chunk_index),
      CONSTRAINT fk_sipupuk_push_chunks_session
        FOREIGN KEY (push_id) REFERENCES sipupuk_push_sessions(push_id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
}
export async function pingMariaDb(): Promise<void> {
  await getMariaDbPool().query('SELECT 1');
}

type SnapshotMeta = {
  dbChecksum: string;
  updatedAt: number;
  deviceId: string;
  isCleared: boolean;
  wilayahList: unknown[];
  usersList: unknown[];
  deletedUsernames: string[];
  counts: Record<string, number>;
  compressionStats: { rawBytes: number; compressedBytes: number; savedPercent: number };
};

const EMPTY_COMPACT = { v: 3, dict: [] as string[], rows: [] as string[] };

export async function readSipupukMetadata(): Promise<Record<string, unknown>> {
  const [rows] = await getMariaDbPool().query<RowDataPacket[]>(
    'SELECT db_checksum, updated_at, device_id, is_cleared, compression_stats_json, counts_json FROM sipupuk_app_state WHERE id = 1 LIMIT 1'
  );
  if (!rows.length) {
    return {
      dbChecksum: 'v4_init_empty', updatedAt: Date.now(), deviceId: 'casaos',
      isCleared: false, mariaDbConnected: true, mariaDbServer: 'CasaOS / MariaDB',
      mariaDbDatabase: getCurrentSipupukTenant().databaseName,
      compressionStats: { rawBytes: 0, compressedBytes: 0, savedPercent: 0 },
      counts: { petani: 0, desa: 0, kt: 0, ip: 0, wilayah: 0, users: 0 },
    };
  }
  const row = rows[0];
  return {
    dbChecksum: row.db_checksum, updatedAt: Number(row.updated_at), deviceId: row.device_id,
    isCleared: Boolean(row.is_cleared), mariaDbConnected: true,
    mariaDbServer: 'CasaOS / MariaDB', mariaDbDatabase: getCurrentSipupukTenant().databaseName,
    compressionStats: JSON.parse(row.compression_stats_json),
    counts: JSON.parse(row.counts_json),
  };
}

export async function readSipupukSnapshot(user?: {
  role?: string; assignedKabupaten?: string[]; assignedKecamatan?: string[]; permissions?: Record<string, boolean>;
}): Promise<Record<string, unknown>> {
  // Read metadata and all relational tables from one repeatable-read transaction.
  // Without this, a concurrent snapshot push could commit between SELECTs and
  // return metadata from one version with rows from another.
  const conn = await getMariaDbPool().getConnection();
  try {
    await conn.beginTransaction();
    const [rows] = await conn.query<RowDataPacket[]>(
      'SELECT * FROM sipupuk_app_state WHERE id = 1 LIMIT 1'
    );
    if (!rows.length) {
      const [metaRows] = await conn.query<RowDataPacket[]>(
        'SELECT db_checksum, updated_at, device_id, is_cleared, compression_stats_json, counts_json FROM sipupuk_app_state WHERE id = 1 LIMIT 1'
      );
      const meta = metaRows[0];
      return {
        dbChecksum: meta?.db_checksum || 'v4_init_empty',
        updatedAt: Number(meta?.updated_at || Date.now()),
        deviceId: meta?.device_id || 'casaos',
        isCleared: Boolean(meta?.is_cleared),
        mariaDbConnected: true, mariaDbServer: 'CasaOS / MariaDB', mariaDbDatabase: getCurrentSipupukTenant().databaseName,
        compressionStats: meta ? JSON.parse(meta.compression_stats_json) : { rawBytes: 0, compressedBytes: 0, savedPercent: 0 },
        counts: meta ? JSON.parse(meta.counts_json) : { petani: 0, desa: 0, kt: 0, ip: 0, wilayah: 0, users: 0 },
        v: 4, wilayahList: [], usersList: [], deletedUsernames: [],
        desa: EMPTY_COMPACT, petani: EMPTY_COMPACT, kartuTani: EMPTY_COMPACT, ipubers: EMPTY_COMPACT,
        kiosCoverage: undefined, skDinas: [], skDinasMonthly: [],
      };
    }
    const row = rows[0];
    const [coverageRows] = await conn.query<RowDataPacket[]>(
      'SELECT state_json FROM sipupuk_kios_coverage_state WHERE id = 1 LIMIT 1'
    );
    const kiosCoverage = coverageRows.length ? JSON.parse(String(coverageRows[0].state_json || '{}')) : undefined;
    const [skDinasRows] = await conn.query<RowDataPacket[]>(
      'SELECT state_json FROM sipupuk_sk_dinas_state WHERE id = 1 LIMIT 1'
    );
    let skDinas: any = skDinasRows.length ? JSON.parse(String(skDinasRows[0].state_json || '[]')) : undefined;
    let skDinasMonthly: any[] = [];
    if (Array.isArray(skDinas)) {
      const embedded = skDinas.find((entry: any) => entry?.id === '__monthly__');
      if (Array.isArray(embedded?.monthlyRows)) skDinasMonthly = embedded.monthlyRows;
      skDinas = skDinas.filter((entry: any) => entry?.id !== '__monthly__');
    }
    const globalAccess = user?.role === 'super_admin' && (user as any).adminScope === 'central';
    const normalizeKab = (value: unknown) => String(value || '').toLowerCase().replace(/kabupaten|kab\\.?/g, '').replace(/[^a-z0-9]/g, '');
    const normalizeKec = (value: unknown) => String(value || '').toLowerCase().replace(/kecamatan|kec\\.?/g, '').replace(/[^a-z0-9]/g, '');
    const assignedKabupaten = (user?.assignedKabupaten || []).filter(k => k !== 'ALL');
    const assignedKecamatan = (user?.assignedKecamatan || []).filter(k => k !== 'ALL');
    const allowedKabupaten = new Set(assignedKabupaten.map(normalizeKab));
    const allowedKecamatan = new Set(assignedKecamatan.map(normalizeKec));
    const allKecamatan = Boolean(user?.assignedKecamatan?.includes('ALL'));
    const regionFilter: SnapshotRegionFilter | undefined = globalAccess ? undefined : {
      kabupaten: assignedKabupaten, kecamatan: assignedKecamatan, allKecamatan,
    };
    // Regional accounts query only their assigned scope from indexed MariaDB tables.
    const globalCompactFastPath = globalAccess && user?.permissions?.canViewByNameNik !== false;
    const stored = globalCompactFastPath || Number(row.version) < 5
      ? JSON.parse(gunzipSync(row.snapshot_gzip as Buffer).toString('utf8'))
      : {
          petani: packPetaniCompact(await readRelationalRows(conn, 'sipupuk_petani_records', 'petani', regionFilter)),
          desa: packDesaCompact(await readRelationalRows(conn, 'sipupuk_desa_records', 'desa', regionFilter)),
          kartuTani: packKartuTaniCompact(await readRelationalRows(conn, 'sipupuk_kartu_tani_records', 'kartuTani', regionFilter)),
          ipubers: packIpubersCompact(await readRelationalRows(conn, 'sipupuk_ipubers_records', 'ipubers', regionFilter)),
        };
    const permitted = (kabupaten: unknown, kecamatan: unknown) => globalAccess || (
      allowedKabupaten.has(normalizeKab(kabupaten)) &&
      (allKecamatan || allowedKecamatan.has(normalizeKec(kecamatan)))
    );
    if (!globalAccess) skDinasMonthly = skDinasMonthly.filter((item: any) => permitted(item?.kabupaten, item?.kecamatan));
    let wilayahList = Number(row.version) >= 5 ? await readWilayahRows(conn, regionFilter) : JSON.parse(row.wilayah_json);
    if (globalCompactFastPath) {
      return {
        v: 4, dbChecksum: row.db_checksum, updatedAt: Number(row.updated_at),
        deviceId: row.device_id, isCleared: Boolean(row.is_cleared),
        mariaDbConnected: true, mariaDbServer: 'CasaOS / MariaDB', mariaDbDatabase: getCurrentSipupukTenant().databaseName,
        compressionStats: JSON.parse(row.compression_stats_json),
        wilayahList, usersList: [], deletedUsernames: [],
        desa: stored.desa || EMPTY_COMPACT,
        petani: stored.petani || EMPTY_COMPACT,
        kartuTani: stored.kartuTani || EMPTY_COMPACT,
        ipubers: stored.ipubers || EMPTY_COMPACT,
        ...(kiosCoverage ? { kiosCoverage } : stored.kiosCoverage ? { kiosCoverage: stored.kiosCoverage } : {}),
        ...(Array.isArray(skDinas) ? { skDinas } : Array.isArray(stored.skDinas) ? { skDinas: stored.skDinas } : {}),
        skDinasMonthly,
      };
    }
    let petani = unpackPetaniCompact(stored.petani || EMPTY_COMPACT);
    let desa = unpackDesaCompact(stored.desa || EMPTY_COMPACT);
    let kartuTani = unpackKartuTaniCompact(stored.kartuTani || EMPTY_COMPACT);
    let ipubers = unpackIpubersCompact(stored.ipubers || EMPTY_COMPACT);
    if (!globalAccess) {
      if (Array.isArray(skDinas)) skDinas = skDinas.filter((item: any) => permitted(item.kabupaten, item.kecamatan));
      petani = petani.filter(item => permitted(item.kabupaten, item.kecamatan));
      desa = desa.filter(item => permitted(item.namaKabupaten, item.namaKecamatan));
      kartuTani = kartuTani.filter(item => permitted(item.kabupaten, item.kecamatan));
      ipubers = ipubers.filter(item => permitted(item.kabupaten, item.kecamatan));
      wilayahList = wilayahList.filter((item: any) => permitted(item.namaKabupaten || item.kabupaten, item.namaKecamatan || item.kecamatan));
    }
    const scopedCoverage = kiosCoverage ? (globalAccess ? kiosCoverage : {
      ...kiosCoverage,
      assignments: (kiosCoverage.assignments || []).filter((item: any) => permitted(item.kabupaten, item.kecamatan)),
      migrations: (kiosCoverage.migrations || []).filter((item: any) => permitted(item.scope?.kabupaten, item.scope?.kecamatan)),
      officialKiosks: (kiosCoverage.officialKiosks || []).filter((kiosk: any) =>
        (kiosCoverage.assignments || []).some((item: any) => permitted(item.kabupaten, item.kecamatan) &&
          (item.kodeKios === kiosk.kodeKios || item.namaKios === kiosk.namaKios))
      ),
      unmappedTransactions: [],
      newFarmers: (kiosCoverage.newFarmers || []).filter((item: any) => permitted(item.kabupaten, item.kecamatan)),
    }) : undefined;
    let safeCoverage = scopedCoverage;
    if (user?.permissions?.canViewByNameNik === false && scopedCoverage) {
      safeCoverage = {
        ...scopedCoverage,
        migrations: (scopedCoverage.migrations || []).map((item: any) => ({ ...item, triggerNik: '' })),
        newFarmers: (scopedCoverage.newFarmers || []).map((item: any) => ({ ...item, nik: '' })),
      };
    }
    if (user?.permissions?.canViewByNameNik === false) {
      petani = petani.map(item => ({ ...item, ktp: '' }));
      kartuTani = kartuTani.map(item => ({ ...item, nik: '' }));
      ipubers = ipubers.map(item => ({ ...item, nik: '' }));
    }
    return {
      v: 4, dbChecksum: row.db_checksum, updatedAt: Number(row.updated_at),
      deviceId: row.device_id, isCleared: Boolean(row.is_cleared),
      mariaDbConnected: true, mariaDbServer: 'CasaOS / MariaDB', mariaDbDatabase: getCurrentSipupukTenant().databaseName,
      compressionStats: JSON.parse(row.compression_stats_json),
      wilayahList, usersList: [], deletedUsernames: [],
      desa: packDesaCompact(desa), petani: packPetaniCompact(petani),
      kartuTani: packKartuTaniCompact(kartuTani), ipubers: packIpubersCompact(ipubers),
      ...(safeCoverage ? { kiosCoverage: safeCoverage } : {}),
      ...(Array.isArray(skDinas) ? { skDinas } : {}),
      skDinasMonthly,
    };
  } finally {
    await conn.rollback().catch(() => undefined);
    conn.release();
  }
}

type RelationalDataset = 'petani' | 'desa' | 'kartuTani' | 'ipubers';

function getRegionFields(item: any, dataset: RelationalDataset) {
  const kabupaten = String(item?.kabupaten ?? item?.namaKabupaten ?? '');
  const kecamatan = String(item?.kecamatan ?? item?.namaKecamatan ?? '');
  const name = dataset === 'desa' ? String(item?.namaDesa ?? '') : String(item?.namaPetani ?? '');
  return { kabupaten, kecamatan, name };
}

async function replaceRelationalRows(
  executor: any,
  table: string,
  dataset: RelationalDataset,
  records: any[]
): Promise<void> {
  const allowedTables: Record<RelationalDataset, string> = {
    petani: 'sipupuk_petani_records',
    desa: 'sipupuk_desa_records',
    kartuTani: 'sipupuk_kartu_tani_records',
    ipubers: 'sipupuk_ipubers_records',
  };
  if (allowedTables[dataset] !== table) throw new Error('Tabel dataset tidak valid.');
  await executor.execute(`DELETE FROM ${table}`);
  const batchSize = 250;
  for (let offset = 0; offset < records.length; offset += batchSize) {
    const batch = records.slice(offset, offset + batchSize);
    const values = batch.map(() => '(?, ?, ?, ?, ?, ?)').join(', ');
    const params: unknown[] = [];
    batch.forEach((record, index) => {
      const order = offset + index;
      const region = getRegionFields(record, dataset);
      params.push(order, String(record?.id ?? `${dataset}-${order}`), region.kabupaten, region.kecamatan, region.name, JSON.stringify(record));
    });
    await executor.execute(
      `INSERT INTO ${table} (row_order, record_id, kabupaten, kecamatan, ${dataset === 'desa' ? 'nama_desa' : 'nama_petani'}, record_json) VALUES ${values}`,
      params
    );
  }
}

async function readRelationalRows(
  executor: any,
  table: string,
  dataset: RelationalDataset,
  filter?: SnapshotRegionFilter
): Promise<any[]> {
  const allowedTables: Record<RelationalDataset, string> = {
    petani: 'sipupuk_petani_records',
    desa: 'sipupuk_desa_records',
    kartuTani: 'sipupuk_kartu_tani_records',
    ipubers: 'sipupuk_ipubers_records',
  };
  if (allowedTables[dataset] !== table) throw new Error('Tabel dataset tidak valid.');
  const where = buildSnapshotRegionWhere(filter);
  const [rows] = await executor.query(
    `SELECT record_json FROM ${table}${where.sql} ORDER BY row_order ASC`,
    where.params
  ) as [RowDataPacket[], unknown];
  return rows.map(row => JSON.parse(String(row.record_json)));
}

async function replaceWilayahRows(executor: any, wilayah: unknown[]): Promise<void> {
  await executor.execute('DELETE FROM sipupuk_wilayah_records');
  const batchSize = 250;
  for (let offset = 0; offset < wilayah.length; offset += batchSize) {
    const batch = wilayah.slice(offset, offset + batchSize) as any[];
    const values = batch.map(() => '(?, ?, ?, ?)').join(', ');
    const params: unknown[] = [];
    batch.forEach((item, index) => params.push(
      offset + index,
      String(item?.namaKabupaten ?? item?.kabupaten ?? ''),
      String(item?.namaKecamatan ?? item?.kecamatan ?? ''),
      JSON.stringify(item)
    ));
    await executor.execute(
      `INSERT INTO sipupuk_wilayah_records (row_order, kabupaten, kecamatan, record_json) VALUES ${values}`,
      params
    );
  }
}

type SnapshotRegionFilter = {
  kabupaten: string[];
  kecamatan: string[];
  allKecamatan: boolean;
};

function buildSnapshotRegionWhere(filter?: SnapshotRegionFilter): { sql: string; params: string[] } {
  if (!filter) return { sql: '', params: [] };
  const kabupaten = filter.kabupaten.map(value => value.trim().toLowerCase()).filter(Boolean);
  const kecamatan = filter.kecamatan.map(value => value.trim().toLowerCase()).filter(Boolean);
  if (!kabupaten.length || (!filter.allKecamatan && !kecamatan.length)) return { sql: ' WHERE 1 = 0', params: [] };
  const clauses = [`LOWER(kabupaten) IN (${kabupaten.map(() => '?').join(', ')})`];
  const params = [...kabupaten];
  if (!filter.allKecamatan) {
    clauses.push(`LOWER(kecamatan) IN (${kecamatan.map(() => '?').join(', ')})`);
    params.push(...kecamatan);
  }
  return { sql: ` WHERE ${clauses.join(' AND ')}`, params };
}

async function readWilayahRows(executor: any, filter?: SnapshotRegionFilter): Promise<unknown[]> {
  const where = buildSnapshotRegionWhere(filter);
  const [rows] = await executor.query(
    `SELECT record_json FROM sipupuk_wilayah_records${where.sql} ORDER BY row_order ASC`,
    where.params
  ) as [RowDataPacket[], unknown];
  return rows.map(row => JSON.parse(String(row.record_json)));
}

async function saveSnapshot(meta: SnapshotMeta, tables: Record<string, any>, executor: any): Promise<void> {
  const datasets: Record<RelationalDataset, any[]> = {
    petani: unpackPetaniCompact(tables.petani || EMPTY_COMPACT),
    desa: unpackDesaCompact(tables.desa || EMPTY_COMPACT),
    kartuTani: unpackKartuTaniCompact(tables.kartuTani || EMPTY_COMPACT),
    ipubers: unpackIpubersCompact(tables.ipubers || EMPTY_COMPACT),
  };
  const raw = Buffer.from(JSON.stringify({
    desa: tables.desa || EMPTY_COMPACT,
    petani: tables.petani || EMPTY_COMPACT,
    kartuTani: tables.kartuTani || EMPTY_COMPACT,
    ipubers: tables.ipubers || EMPTY_COMPACT,
  }), 'utf8');
  const { gzipSync } = await import('node:zlib');
  const zipped = gzipSync(raw, { level: 6 });
  const stats = {
    rawBytes: raw.byteLength,
    compressedBytes: zipped.byteLength,
    savedPercent: raw.byteLength ? Math.max(0, Math.min(99, Math.round((1 - zipped.byteLength / raw.byteLength) * 100))) : 0,
  };
  await executor.execute(
    `INSERT INTO sipupuk_app_state
      (id, version, db_checksum, updated_at, device_id, is_cleared, wilayah_json,
       users_json, deleted_usernames_json, counts_json, compression_stats_json, snapshot_gzip)
     VALUES (1, 5, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE version=VALUES(version), db_checksum=VALUES(db_checksum),
       updated_at=VALUES(updated_at), device_id=VALUES(device_id), is_cleared=VALUES(is_cleared),
       wilayah_json=VALUES(wilayah_json), users_json=VALUES(users_json),
       deleted_usernames_json=VALUES(deleted_usernames_json), counts_json=VALUES(counts_json),
       compression_stats_json=VALUES(compression_stats_json), snapshot_gzip=VALUES(snapshot_gzip)`,
    [meta.dbChecksum, meta.updatedAt, meta.deviceId, meta.isCleared ? 1 : 0,
     JSON.stringify(meta.wilayahList), JSON.stringify(meta.usersList),
     JSON.stringify(meta.deletedUsernames), JSON.stringify(meta.counts),
     JSON.stringify(stats), zipped]
  );
  await replaceRelationalRows(executor, 'sipupuk_petani_records', 'petani', datasets.petani);
  await replaceRelationalRows(executor, 'sipupuk_desa_records', 'desa', datasets.desa);
  await replaceRelationalRows(executor, 'sipupuk_kartu_tani_records', 'kartuTani', datasets.kartuTani);
  await replaceRelationalRows(executor, 'sipupuk_ipubers_records', 'ipubers', datasets.ipubers);
  await replaceWilayahRows(executor, meta.wilayahList);
  // Older clients omit these optional domains; preserve existing MariaDB state rather than wiping it.
  if (tables.skDinasMonthly !== undefined) {
    const monthlyRows = Array.isArray(tables.skDinasMonthly) ? tables.skDinasMonthly : [];
    // Keep monthly records inside the existing tenant SK state row for backward-compatible deployments.
    const legacyRows = Array.isArray(tables.skDinas)
      ? tables.skDinas.filter((item: any) => item?.id !== '__monthly__')
      : [];
    await executor.execute(
      'INSERT INTO sipupuk_sk_dinas_state (id, state_json, updated_at) VALUES (1, ?, ?) ON DUPLICATE KEY UPDATE state_json=VALUES(state_json), updated_at=VALUES(updated_at)',
      [JSON.stringify([...legacyRows, { id: '__monthly__', monthlyRows }]), meta.updatedAt]
    );
  } else if (tables.skDinas !== undefined) {
    await executor.execute(
      'INSERT INTO sipupuk_sk_dinas_state (id, state_json, updated_at) VALUES (1, ?, ?) ON DUPLICATE KEY UPDATE state_json=VALUES(state_json), updated_at=VALUES(updated_at)',
      [JSON.stringify(Array.isArray(tables.skDinas) ? tables.skDinas : []), meta.updatedAt]
    );
  }
  if (tables.kiosCoverage !== undefined) {
    await executor.execute(
      'INSERT INTO sipupuk_kios_coverage_state (id, state_json, updated_at) VALUES (1, ?, ?) ON DUPLICATE KEY UPDATE state_json=VALUES(state_json), updated_at=VALUES(updated_at)',
      [JSON.stringify(tables.kiosCoverage), meta.updatedAt]
    );
  }
}
export async function startSnapshotPush(body: any): Promise<void> {
  const pushId = String(body?.pushId || '');
  const totalChunks = Math.max(1, Math.min(10000, Number(body?.totalChunks) || 1));
  if (!pushId || pushId.length > 120) throw new Error('pushId tidak valid.');
  const metadata = {
    dbChecksum: String(body.dbChecksum || ''),
    baseDbChecksum: String(body.baseDbChecksum || ''),
    updatedAt: Number(body.updatedAt) || Date.now(),
    deviceId: String(body.deviceId || 'web-client'),
    isCleared: Boolean(body.isCleared),
    wilayahList: Array.isArray(body.wilayahList) ? body.wilayahList : [],
    usersList: [],
    deletedUsernames: Array.isArray(body.deletedUsernames) ? body.deletedUsernames : [],
    counts: { petani: 0, desa: 0, kt: 0, ip: 0, wilayah: 0, users: 0 },
    compressionStats: { rawBytes: 0, compressedBytes: 0, savedPercent: 0 },
  };
  const db = getMariaDbPool();
  await db.execute(
    'INSERT INTO sipupuk_push_sessions (push_id, metadata_json, expected_chunks, encoding) VALUES (?, ?, ?, ?) ON DUPLICATE KEY UPDATE metadata_json=VALUES(metadata_json), expected_chunks=VALUES(expected_chunks), encoding=VALUES(encoding)',
    [pushId, JSON.stringify(metadata), totalChunks, body.encoding === 'gzip_base64' ? 'gzip_base64' : 'utf8_json']
  );
  await db.execute('DELETE FROM sipupuk_push_chunks WHERE push_id = ?', [pushId]);
}

export async function saveSnapshotChunk(body: any): Promise<number> {
  const pushId = String(body?.pushId || '');
  const index = Number(body?.chunkIndex);
  if (!pushId || !Number.isInteger(index) || index < 0 || typeof body?.data !== 'string') {
    throw new Error('Data chunk tidak valid.');
  }
  const [sessions] = await getMariaDbPool().execute<RowDataPacket[]>(
    'SELECT expected_chunks FROM sipupuk_push_sessions WHERE push_id = ?', [pushId]
  );
  if (!sessions.length || index >= Number(sessions[0].expected_chunks)) throw new Error('Sesi upload tidak ditemukan atau indeks chunk di luar batas.');
  await getMariaDbPool().execute(
    'INSERT INTO sipupuk_push_chunks (push_id, chunk_index, chunk_data) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE chunk_data=VALUES(chunk_data)',
    [pushId, index, body.data]
  );
  return index + 1;
}

export async function finalizeSnapshotPush(body: any): Promise<Record<string, unknown>> {
  const pushId = String(body?.pushId || '');
  const db = getMariaDbPool();
  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();
    const [sessions] = await conn.execute<RowDataPacket[]>(
      'SELECT * FROM sipupuk_push_sessions WHERE push_id = ? FOR UPDATE', [pushId]
    );
    if (!sessions.length) throw new Error('Sesi upload tidak ditemukan.');
    const session = sessions[0];
    const sessionMeta = JSON.parse(String(session.metadata_json || '{}'));
    const expectedBaseChecksum = String(sessionMeta.baseDbChecksum || '');
    if (!expectedBaseChecksum) {
      throw new Error('Push ditolak: versi dasar MariaDB tidak disertakan. Silakan Pull database terbaru sebelum Push.');
    }
    const [currentRows] = await conn.execute<RowDataPacket[]>(
      'SELECT db_checksum FROM sipupuk_app_state WHERE id = 1 FOR UPDATE'
    );
    const currentDbChecksum = String(currentRows[0]?.db_checksum || 'v4_init_empty');
    if (currentDbChecksum !== expectedBaseChecksum) {
      throw new Error('KONFLIK_DATABASE: MariaDB sudah diperbarui setelah perangkat ini melakukan Pull. Push dibatalkan agar data terbaru di MariaDB tidak tertimpa. Lakukan Pull terbaru, tinjau perubahan, lalu ulangi penggabungan data.');
    }
    const [chunks] = await conn.execute<RowDataPacket[]>(
      'SELECT chunk_index, chunk_data FROM sipupuk_push_chunks WHERE push_id = ? ORDER BY chunk_index', [pushId]
    );
    if (chunks.length !== Number(session.expected_chunks)) throw new Error('Jumlah chunk belum lengkap.');
    const combined = chunks.map((c) => String(c.chunk_data)).join('');
    const raw = session.encoding === 'gzip_base64'
      ? gunzipSync(Buffer.from(combined, 'base64')).toString('utf8')
      : combined;
    const tables = JSON.parse(raw);
    const meta = JSON.parse(session.metadata_json) as SnapshotMeta;
    meta.counts = {
      petani: tables.petani?.rows?.length || 0, desa: tables.desa?.rows?.length || 0,
      kt: tables.kartuTani?.rows?.length || 0, ip: tables.ipubers?.rows?.length || 0,
      wilayah: meta.wilayahList.length, users: meta.usersList.length,
    };
    if (Array.isArray(body.wilayahList)) meta.wilayahList = body.wilayahList;
    meta.usersList = [];
    if (Array.isArray(body.deletedUsernames)) meta.deletedUsernames = body.deletedUsernames;
    if (body.dbChecksum) meta.dbChecksum = String(body.dbChecksum);
    if (body.updatedAt) meta.updatedAt = Number(body.updatedAt);
    if (body.isCleared !== undefined) meta.isCleared = Boolean(body.isCleared);
    await saveSnapshot(meta, tables, conn);
    await conn.execute('DELETE FROM sipupuk_push_sessions WHERE push_id = ?', [pushId]);
    await conn.commit();
    return { ok: true, dbChecksum: meta.dbChecksum, updatedAt: meta.updatedAt, counts: meta.counts };
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
  }
}

export async function commitSnapshot(body: any): Promise<Record<string, unknown>> {
  const tables = {
    desa: body?.desa || EMPTY_COMPACT, petani: body?.petani || EMPTY_COMPACT,
    kartuTani: body?.kartuTani || EMPTY_COMPACT, ipubers: body?.ipubers || EMPTY_COMPACT,
    ...(body?.kiosCoverage !== undefined ? { kiosCoverage: body.kiosCoverage } : {}),
    ...(body?.skDinas !== undefined ? { skDinas: body.skDinas } : {}),
    ...(body?.skDinasMonthly !== undefined ? { skDinasMonthly: body.skDinasMonthly } : {}),
  };
  const meta: SnapshotMeta = {
    dbChecksum: String(body?.dbChecksum || `v5_${Date.now()}`),
    updatedAt: Number(body?.updatedAt) || Date.now(),
    deviceId: String(body?.deviceId || 'web-client'),
    isCleared: Boolean(body?.isCleared),
    wilayahList: Array.isArray(body?.wilayahList) ? body.wilayahList : [],
    usersList: [],
    deletedUsernames: Array.isArray(body?.deletedUsernames) ? body.deletedUsernames : [],
    counts: {
      petani: tables.petani.rows?.length || 0, desa: tables.desa.rows?.length || 0,
      kt: tables.kartuTani.rows?.length || 0, ip: tables.ipubers.rows?.length || 0,
      wilayah: body?.wilayahList?.length || 0, users: 0,
    },
    compressionStats: { rawBytes: 0, compressedBytes: 0, savedPercent: 0 },
  };
  const expectedBaseChecksum = String(body?.baseDbChecksum || '');
  const conn = await getMariaDbPool().getConnection();
  try {
    await conn.beginTransaction();
    const [currentRows] = await conn.execute<RowDataPacket[]>(
      'SELECT db_checksum FROM sipupuk_app_state WHERE id = 1 FOR UPDATE'
    );
    const hasExistingSnapshot = currentRows.length > 0;
    // A missing baseline is accepted only for the very first initialization of
    // an empty database. Once a snapshot exists, every Push must carry the
    // checksum captured by Pull; stale or checksum-less writes are rejected.
    if (hasExistingSnapshot && !expectedBaseChecksum) {
      throw new Error('Push ditolak: versi dasar MariaDB tidak disertakan. Silakan Pull database terbaru sebelum Push.');
    }
    const currentDbChecksum = String(currentRows[0]?.db_checksum || 'v4_init_empty');
    if (expectedBaseChecksum && currentDbChecksum !== expectedBaseChecksum) {
      throw new Error('KONFLIK_DATABASE: MariaDB sudah diperbarui setelah perangkat ini melakukan Pull. Push dibatalkan agar data terbaru di MariaDB tidak tertimpa. Lakukan Pull terbaru, tinjau perubahan, lalu ulangi penggabungan data.');
    }
    await saveSnapshot(meta, tables, conn);
    await conn.commit();
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
  }
  return { ok: true, dbChecksum: meta.dbChecksum, updatedAt: meta.updatedAt, counts: meta.counts };
}


export async function readTransactionCutoff(): Promise<{ date: string; time: string; isManualOverride?: boolean }> {
  const [rows] = await getMariaDbPool().execute<RowDataPacket[]>(
    'SELECT setting_json FROM sipupuk_transaction_cutoff WHERE id = 1 LIMIT 1'
  );
  if (!rows.length) return { date: '02-10-2026', time: '18:00', isManualOverride: false };
  try {
    const setting = JSON.parse(String(rows[0].setting_json || '{}'));
    return {
      date: typeof setting.date === 'string' ? setting.date : '02-10-2026',
      time: typeof setting.time === 'string' ? setting.time : '18:00',
      isManualOverride: Boolean(setting.isManualOverride),
    };
  } catch {
    return { date: '02-10-2026', time: '18:00', isManualOverride: false };
  }
}

export async function saveTransactionCutoff(setting: { date: string; time: string; isManualOverride?: boolean }): Promise<void> {
  if (!/^\d{2}-\d{2}-\d{4}$/.test(setting.date) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(setting.time)) {
    throw new Error('Tanggal atau waktu batas transaksi tidak valid.');
  }
  await getMariaDbPool().execute(
    'INSERT INTO sipupuk_transaction_cutoff (id, setting_json, updated_at) VALUES (1, ?, ?) ON DUPLICATE KEY UPDATE setting_json=VALUES(setting_json), updated_at=VALUES(updated_at)',
    [JSON.stringify({ date: setting.date, time: setting.time, isManualOverride: Boolean(setting.isManualOverride) }), Date.now()]
  );
}
