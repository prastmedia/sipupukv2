import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getConfiguredSipupukTenants,
  resolveSipupukTenant,
  getCurrentSipupukTenant,
  runWithSipupukTenant,
} from './tenantContext.ts';

test('configured tenant allowlist resolves every configured database', () => {
  const tenants = getConfiguredSipupukTenants();
  assert.ok(tenants.length > 0, 'At least one tenant must be configured');
  for (const item of tenants) {
    assert.equal(resolveSipupukTenant(item.kabupaten, item.year).databaseName, item.databaseName);
  }
});

test('tenant resolution normalizes Kabupaten labels and rejects unconfigured years', () => {
  const configured = getConfiguredSipupukTenants()[0];
  const label = /^kabupaten\\s/i.test(configured.kabupaten)
    ? configured.kabupaten
    : `Kabupaten ${configured.kabupaten}`;
  const tenant = resolveSipupukTenant(label, configured.year);
  assert.equal(tenant.databaseName, configured.databaseName);
  assert.throws(() => resolveSipupukTenant(configured.kabupaten, 2101));
});

test('tenant context is request-scoped and does not leak between calls', () => {
  const configured = getConfiguredSipupukTenants()[0];
  const tenant = resolveSipupukTenant(configured.kabupaten, configured.year);
  assert.throws(() => getCurrentSipupukTenant());
  const result = runWithSipupukTenant(tenant, () => getCurrentSipupukTenant());
  assert.equal(result.databaseName, configured.databaseName);
  assert.throws(() => getCurrentSipupukTenant());
});
