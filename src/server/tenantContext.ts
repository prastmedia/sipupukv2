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
