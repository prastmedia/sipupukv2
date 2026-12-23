import { AsyncLocalStorage } from 'node:async_hooks';
import mysql, { type Pool } from 'mysql2/promise';

export type SipupukTenantContext = {
  kabupaten: string;
  year: number;
  databaseName: string;
};

type TenantDefinition = {
  kabupaten: string;
  year: number;
  databaseName: string;
};

const contextStorage = new AsyncLocalStorage<SipupukTenantContext>();
const pools = new Map<string, Pool>();
let identityPool: Pool | null = null;

function requiredEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Environment variable ${name} belum diatur.`);
  return value;
}

function normalizeKabupaten(value: string): string {
  return value
    .trim()
    .toLocaleLowerCase('id-ID')
    .replace(/^kabupaten\s+/i, '')
    .replace(/^kab\.\s*/i, '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '');
}

function databaseSlug(value: string): string {
  const slug = normalizeKabupaten(value);
  if (!slug || !/^[a-z0-9]+$/.test(slug)) {
    throw new Error('Nama Kabupaten tidak valid untuk konfigurasi tenant.');
  }
  return slug;
}

function parseTenantDefinitions(): TenantDefinition[] {
  // Format: "Klaten:2026,Klaten:2027,Sukoharjo:2026"
  const configured = process.env.SIPUPUK_TENANTS?.trim();
  const entries = configured
    ? configured.split(',').map(item => item.trim()).filter(Boolean)
    : ['Klaten:2026', 'Klaten:2027'];

  const definitions = entries.map(entry => {
    const separator = entry.lastIndexOf(':');
    if (separator < 1) throw new Error(`Konfigurasi tenant tidak valid: ${entry}`);
    const kabupaten = entry.slice(0, separator).trim();
    const year = Number(entry.slice(separator + 1).trim());
    if (!kabupaten || !Number.isInteger(year) || year < 2000 || year > 2100) {
      throw new Error(`Konfigurasi tenant tidak valid: ${entry}`);
    }
    return {
      kabupaten,
      year,
      databaseName: `sipupuk_${databaseSlug(kabupaten)}_${year}`,
    };
  });

  const unique = new Set<string>();
  for (const tenant of definitions) {
    const key = `${normalizeKabupaten(tenant.kabupaten)}:${tenant.year}`;
    if (unique.has(key)) throw new Error(`Tenant ganda pada konfigurasi: ${key}`);
    unique.add(key);
  }
  return definitions;
}

let tenantDefinitions: TenantDefinition[] | null = null;

export function replaceConfiguredSipupukTenants(items: TenantDefinition[]): void {
  tenantDefinitions = [...items];
}

export async function initializeSipupukTenantRegistry(): Promise<void> {
  const db = getSipupukIdentityPool();
  await db.query(`
    CREATE TABLE IF NOT EXISTS sipupuk_tenant_registry (
      id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
      kabupaten VARCHAR(160) NOT NULL,
      selected_year SMALLINT UNSIGNED NOT NULL,
      database_name VARCHAR(64) NOT NULL UNIQUE,
      status ENUM('provisioning','ready','failed') NOT NULL DEFAULT 'ready',
      database_created TINYINT(1) NOT NULL DEFAULT 0,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE KEY uq_sipupuk_tenant (kabupaten, selected_year)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  const [rows] = await db.query<any[]>(`SELECT kabupaten, selected_year AS year, database_name AS databaseName FROM sipupuk_tenant_registry WHERE status = 'ready' ORDER BY kabupaten, selected_year`);
  if (rows.length) {
    tenantDefinitions = rows.map((row: any) => ({ kabupaten: String(row.kabupaten), year: Number(row.year), databaseName: String(row.databaseName) }));
    return;
  }
  const seed = parseTenantDefinitions();
  for (const item of seed) {
    await db.execute(
      `INSERT IGNORE INTO sipupuk_tenant_registry (kabupaten, selected_year, database_name, status) VALUES (?, ?, ?, 'ready')`,
      [item.kabupaten, item.year, item.databaseName],
    );
  }
  tenantDefinitions = seed;
}

export async function provisionSipupukTenant(
  kabupatenInput: string,
  yearInput: number,
  initializeSchema: (tenant: SipupukTenantContext) => Promise<void>,
): Promise<SipupukTenantContext> {
  const kabupaten = String(kabupatenInput || '').trim().replace(/^kab(?:upaten)?\.?\s*/i, '');
  const year = Number(yearInput);
  if (kabupaten.length < 3 || kabupaten.length > 160 || !/^[\p{L}0-9 .'-]+$/u.test(kabupaten)) {
    throw new Error('Nama Kabupaten tidak valid.');
  }
  if (!Number.isInteger(year) || year < 2000 || year > 2100) throw new Error('Tahun harus antara 2000 sampai 2100.');
  const normalized = normalizeKabupaten(kabupaten);
  if (getConfiguredSipupukTenants().some(t => normalizeKabupaten(t.kabupaten) === normalized && t.year === year)) {
    throw new Error('Database untuk Kabupaten dan tahun tersebut sudah terdaftar.');
  }
  const tenant: SipupukTenantContext = {
    kabupaten: `Kabupaten ${kabupaten}`,
    year,
    databaseName: `sipupuk_${databaseSlug(kabupaten)}_${year}`,
  };
  if (tenant.databaseName.length > 64) throw new Error('Nama Kabupaten terlalu panjang untuk nama database.');
  const db = getSipupukIdentityPool();
  const [existingRows] = await db.execute<any[]>(
    `SELECT status, database_created FROM sipupuk_tenant_registry WHERE database_name = ? LIMIT 1`,
    [tenant.databaseName],
  );
  if (existingRows.length && existingRows[0].status === 'ready') {
    throw new Error('Database untuk Kabupaten dan tahun tersebut sudah terdaftar.');
  }
  if (existingRows.length && existingRows[0].status === 'provisioning') {
    throw new Error('Pembuatan database untuk Kabupaten dan tahun tersebut sedang berlangsung.');
  }
  const retryingCreatedDatabase = existingRows.length > 0 && Number(existingRows[0].database_created) === 1;
  if (existingRows.length) {
    await db.execute(
      `UPDATE sipupuk_tenant_registry SET kabupaten = ?, status = 'provisioning' WHERE database_name = ?`,
      [tenant.kabupaten, tenant.databaseName],
    );
  } else {
    await db.execute(
      `INSERT INTO sipupuk_tenant_registry (kabupaten, selected_year, database_name, status) VALUES (?, ?, ?, 'provisioning')`,
      [tenant.kabupaten, year, tenant.databaseName],
    );
  }
  try {
    const host = requiredEnv('DB_HOST');
    const user = process.env.DB_PROVISION_USER?.trim() || requiredEnv('DB_USER');
    const password = process.env.DB_PROVISION_PASSWORD?.trim() || requiredEnv('DB_PASSWORD');
    if (!user || !password) throw new Error('Kredensial provisioning MariaDB belum diatur.');
    const connection = await mysql.createConnection({
      host, port: Number(process.env.DB_PORT || 3306), user, password,
      charset: 'utf8mb4',
    });
    try {
      await connection.query(`CREATE DATABASE ${retryingCreatedDatabase ? 'IF NOT EXISTS ' : ''}\`${tenant.databaseName}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
      await db.execute(`UPDATE sipupuk_tenant_registry SET database_created = 1 WHERE database_name = ?`, [tenant.databaseName]);
    } finally {
      await connection.end();
    }
    await runWithSipupukTenant(tenant, () => initializeSchema(tenant));
    await db.execute(`UPDATE sipupuk_tenant_registry SET status = 'ready' WHERE database_name = ?`, [tenant.databaseName]);
    tenantDefinitions = [...getConfiguredSipupukTenants(), tenant];
    return tenant;
  } catch (error) {
    await db.execute(`UPDATE sipupuk_tenant_registry SET status = 'failed' WHERE database_name = ?`, [tenant.databaseName]).catch(() => undefined);
    throw error;
  }
}

export function getConfiguredSipupukTenants(): ReadonlyArray<TenantDefinition> {
  if (!tenantDefinitions) tenantDefinitions = parseTenantDefinitions();
  return tenantDefinitions;
}

export function resolveSipupukTenant(kabupaten: string, year: number): SipupukTenantContext {
  const normalized = normalizeKabupaten(kabupaten);
  const match = getConfiguredSipupukTenants().find(
    tenant => normalizeKabupaten(tenant.kabupaten) === normalized && tenant.year === Number(year),
  );
  if (!match) throw new Error('Kabupaten atau tahun belum diaktifkan pada konfigurasi server.');
  return { kabupaten: match.kabupaten, year: match.year, databaseName: match.databaseName };
}

export function getCurrentSipupukTenant(): SipupukTenantContext {
  const context = contextStorage.getStore();
  if (!context) throw new Error('Konteks tenant belum tersedia pada permintaan ini.');
  return context;
}

export function runWithSipupukTenant<T>(context: SipupukTenantContext, callback: () => T): T {
  return contextStorage.run(context, callback);
}

function createPool(database: string): Pool {
  const pool = mysql.createPool({
    host: requiredEnv('DB_HOST'),
    port: Number(process.env.DB_PORT || 3306),
    user: requiredEnv('DB_USER'),
    password: requiredEnv('DB_PASSWORD'),
    database,
    waitForConnections: true,
    connectionLimit: Math.max(1, Number(process.env.DB_CONNECTION_LIMIT || 10)),
    queueLimit: 0,
    charset: 'utf8mb4',
    enableKeepAlive: true,
  });
  return pool;
}

export function getSipupukTenantPool(): Pool {
  const { databaseName } = getCurrentSipupukTenant();
  let pool = pools.get(databaseName);
  if (!pool) {
    pool = createPool(databaseName);
    pools.set(databaseName, pool);
  }
  return pool;
}

export function getSipupukIdentityPool(): Pool {
  if (!identityPool) {
    const database = process.env.IDENTITY_DB_NAME?.trim() || 'sipupuk_identity';
    if (!/^[a-zA-Z0-9_]+$/.test(database)) {
      throw new Error('IDENTITY_DB_NAME hanya boleh berisi huruf, angka, dan garis bawah.');
    }
    identityPool = createPool(database);
  }
  return identityPool;
}

export async function pingSipupukTenant(context: SipupukTenantContext): Promise<void> {
  await runWithSipupukTenant(context, async () => {
    await getSipupukTenantPool().query('SELECT 1');
  });
}

export async function pingSipupukIdentity(): Promise<void> {
  await getSipupukIdentityPool().query('SELECT 1');
}
