import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getConfiguredSipupukTenants,
  resolveSipupukTenant,
  getCurrentSipupukTenant,
  runWithSipupukTenant,
} from './tenantContext.ts';

test('tenant allowlist contains the initial Klaten year databases', () => {
  // Test the documented defaults independently from CI's custom tenant matrix.
  const configured = process.env.SIPUPUK_TENANTS;
  delete process.env.SIPUPUK_TENANTS;
  const tenants = getConfiguredSipupukTenants();
  if (configured !== undefined) process.env.SIPUPUK_TENANTS = configured;
  assert.ok(tenants.some(item => item.databaseName === 'sipupuk_klaten_2026'));
  assert.ok(tenants.some(item => item.databaseName === 'sipupuk_klaten_2027'));
});

test('tenant resolution normalizes Kabupaten labels and rejects unconfigured years', () => {
  const tenant = resolveSipupukTenant('Kabupaten Klaten', 2026);
  assert.equal(tenant.databaseName, 'sipupuk_klaten_2026');
  assert.throws(() => resolveSipupukTenant('Kabupaten Klaten', 2025));
  assert.throws(() => resolveSipupukTenant('Kabupaten Tidak Terdaftar', 2026));
});

test('tenant context is request-scoped and does not leak between calls', () => {
  const tenant = resolveSipupukTenant('Klaten', 2027);
  assert.throws(() => getCurrentSipupukTenant());
  const result = runWithSipupukTenant(tenant, () => getCurrentSipupukTenant());
  assert.equal(result.databaseName, 'sipupuk_klaten_2027');
  assert.throws(() => getCurrentSipupukTenant());
});
