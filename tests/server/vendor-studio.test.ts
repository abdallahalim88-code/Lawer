import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { createDatabase } from '../../server/src/db/connection.ts';
import { getMachineId, verifyLeaseToken, verifyLicenseKey } from '../../server/src/db/license.ts';
import { createVendorDatabase } from '../../vendor-studio/db.ts';
import { createVendorRouter } from '../../vendor-studio/server.ts';
import { activateLocalClientDatabase, readSystemCoreDefaults } from '../../vendor-studio/systemCore.ts';

const testKeyPair = crypto.generateKeyPairSync('ed25519', {
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  publicKeyEncoding: { type: 'spki', format: 'pem' }
});
process.env.LAW_OFFICE_SIGNING_KEY = testKeyPair.privateKey;
process.env.LAW_OFFICE_PUBLIC_KEY = testKeyPair.publicKey;
process.env.SANAD_VENDOR_PASS = crypto.randomBytes(24).toString('base64url');
process.env.LAW_OFFICE_ADMIN_PASS = crypto.randomBytes(24).toString('base64url');
process.env.LAW_OFFICE_DEMO_USER_PASS = crypto.randomBytes(24).toString('base64url');
process.env.LAW_OFFICE_MAINT_PASS = crypto.randomBytes(24).toString('base64url');

describe('Sanad Vendor Studio (Private Owner Dashboard)', () => {
  it('enforces owner authentication, issues & verifies serial keys, and manages subscribers CRM', () => {
    const db = createVendorDatabase(':memory:');
    try {
      const dispatch = createVendorRouter(db, { projectRoot: null });

      // Unauthenticated protected routes return 401
      assert.equal(dispatch('GET', '/api/vendor/overview').statusCode, 401);
      assert.equal(dispatch('GET', '/api/vendor/subscribers').statusCode, 401);

      // Serves standalone HTML dashboard with all 6 live themes, PWA manifest, install button & mobile bottom nav
      const htmlRes = dispatch('GET', '/');
      assert.equal(htmlRes.statusCode, 200);
      assert.ok(htmlRes.html?.includes('Sanad Vendor Studio'));
      assert.ok(htmlRes.html?.includes('rel="manifest" href="/manifest.webmanifest"'));
      assert.ok(htmlRes.html?.includes('vendor-bottom-nav'));
      assert.ok(htmlRes.html?.includes('btn-install-vendor'));
      assert.ok(htmlRes.html?.includes('vendor-sidebar'));
      assert.ok(htmlRes.html?.includes('id="tab-dashboard"'));
      assert.ok(htmlRes.html?.includes('data-jump-tab="keygen"'));
      assert.ok(htmlRes.html?.includes('id="sub-page-next"'));
      assert.ok(htmlRes.html?.includes('id="btn-export-subs"'));
      assert.ok(htmlRes.html?.includes('href="/icon.svg"'));
      for (const themeId of [
        'obsidian-dark',
        'classic-navy',
        'emerald-court',
        'burgundy-royal',
        'slate-modern',
        'sand-ivory'
      ]) {
        assert.ok(htmlRes.html?.includes(`data-theme="${themeId}"`), `missing theme ${themeId}`);
      }

      // Bad password rejected
      assert.equal(
        dispatch('POST', '/api/vendor/auth/login', { username: 'owner', password: 'wrong' }).statusCode,
        401
      );

      // Valid login
      const loginRes = dispatch('POST', '/api/vendor/auth/login', {
        username: process.env.SANAD_VENDOR_USER || 'owner',
        password: process.env.SANAD_VENDOR_PASS
      });
      assert.equal(loginRes.statusCode, 200);
      const token = (loginRes.data as { token: string }).token;
      const opts = { sessionToken: token };

      // Generate PRO 365-day key for client machine with device/user/offline limits
      const genRes = dispatch(
        'POST',
        '/api/vendor/licenses/generate',
        {
          officeName: 'مكتب العدالة للمحاماة',
          contactName: 'المستشار أحمد',
          phone: '01011223344',
          machineId: 'ABCD-1234-EFGH-5678',
          plan: 'PRO',
          days: 365,
          pricePaid: 3500,
          maxUsers: 5,
          maxDesktopDevices: 2,
          maxMobileDevices: 1,
          maxOfflineDays: 3,
          onlineCheckUrl: 'https://vendor.sanad.test'
        },
        opts
      );
      assert.equal(genRes.statusCode, 201);
      const { license, subscriber } = genRes.data as {
        license: { serialKey: string; plan: string; machineId: string };
        subscriber: {
          id: string;
          status: string;
          pricePaid: number;
          maxUsers: number;
          maxDesktopDevices: number;
          maxMobileDevices: number;
          maxOfflineDays: number;
          onlineCheckUrl: string;
        };
      };
      assert.equal(license.plan, 'PRO');
      assert.equal(subscriber.status, 'active');
      assert.equal(subscriber.pricePaid, 3500);
      assert.equal(subscriber.maxUsers, 5);
      assert.equal(subscriber.maxDesktopDevices, 2);
      assert.equal(subscriber.maxMobileDevices, 1);
      assert.equal(subscriber.maxOfflineDays, 3);
      assert.equal(subscriber.onlineCheckUrl, 'https://vendor.sanad.test');

      // Verify generated key matches server Ed25519 verifier including quotas
      const serverCheck = verifyLicenseKey(license.serialKey, {
        expectedMachineId: 'ABCD-1234-EFGH-5678'
      });
      assert.equal(serverCheck.valid, true);
      assert.equal(serverCheck.plan, 'PRO');
      assert.equal(serverCheck.maxUsers, 5);
      assert.equal(serverCheck.maxDesktopDevices, 2);
      assert.equal(serverCheck.maxMobileDevices, 1);
      assert.equal(serverCheck.maxOfflineDays, 3);
      assert.equal(serverCheck.onlineCheckUrl, 'https://vendor.sanad.test');

      // Public client heartbeat returns a valid signed lease token
      const activeHeartbeat = dispatch(
        'POST',
        '/api/public/license-check',
        { machineId: 'ABCD-1234-EFGH-5678', subscriberId: subscriber.id },
        { clientIp: '10.0.0.5' }
      );
      assert.equal(activeHeartbeat.statusCode, 200);
      const activeLease = verifyLeaseToken(
        (activeHeartbeat.data as { leaseToken: string }).leaseToken,
        'ABCD-1234-EFGH-5678'
      );
      assert.ok(activeLease);
      assert.equal(activeLease?.s, 'active');
      assert.equal(activeLease?.mm, 1);

      // Verify via Vendor Studio endpoint
      const verifyRes = dispatch(
        'POST',
        '/api/vendor/licenses/verify',
        { serialKey: license.serialKey },
        opts
      );
      assert.equal(verifyRes.statusCode, 200);
      assert.equal((verifyRes.data as { signatureValid: boolean }).signatureValid, true);

      // Generate Lifetime renewal for same subscriber with new Machine ID
      const renewRes = dispatch(
        'POST',
        '/api/vendor/licenses/generate',
        {
          subscriberId: subscriber.id,
          machineId: 'NEW1-2222-3333-4444',
          plan: 'PRO',
          lifetime: true,
          pricePaid: 1500
        },
        opts
      );
      assert.equal(renewRes.statusCode, 201);
      assert.equal(
        (renewRes.data as { subscriber: { pricePaid: number; expiresAt: string } }).subscriber.pricePaid,
        5000
      );
      assert.equal(
        (renewRes.data as { subscriber: { expiresAt: string } }).subscriber.expiresAt,
        '9999-12-31'
      );

      // Suspend & reactivate subscriber
      const susp = dispatch(
        'POST',
        `/api/vendor/subscribers/${subscriber.id}/status`,
        { status: 'suspended' },
        opts
      );
      assert.equal(susp.statusCode, 200);
      assert.equal((susp.data as { status: string }).status, 'suspended');

      // Suspended subscriber heartbeat returns signed suspended lease (triggers remote kill-switch)
      const suspHeartbeat = dispatch('POST', '/api/public/license-check', {
        machineId: 'NEW1-2222-3333-4444',
        subscriberId: subscriber.id
      });
      assert.equal(suspHeartbeat.statusCode, 200);
      const suspLease = verifyLeaseToken(
        (suspHeartbeat.data as { leaseToken: string }).leaseToken,
        'NEW1-2222-3333-4444'
      );
      assert.equal(suspLease?.s, 'suspended');

      // Overview stats reflect CRM state
      const ov = dispatch('GET', '/api/vendor/overview', {}, opts);
      assert.equal(ov.statusCode, 200);
      assert.equal(
        (ov.data as { stats: { totalSubscribers: number; totalLicensesIssued: number; totalRevenue: number } }).stats
          .totalSubscribers,
        1
      );
      assert.equal(
        (ov.data as { stats: { totalLicensesIssued: number } }).stats.totalLicensesIssued,
        2
      );
      assert.equal((ov.data as { stats: { totalRevenue: number } }).stats.totalRevenue, 5000);

      // Delete subscriber
      assert.equal(dispatch('DELETE', `/api/vendor/subscribers/${subscriber.id}`, {}, opts).statusCode, 200);
      assert.equal((dispatch('GET', '/api/vendor/subscribers', {}, opts).data as unknown[]).length, 0);

      // Change owner password
      assert.equal(
        dispatch(
          'POST',
          '/api/vendor/auth/change-password',
          {
            currentPassword: process.env.SANAD_VENDOR_PASS,
            newPassword: 'NewOwnerPass@2027'
          },
          opts
        ).statusCode,
        200
      );
      assert.equal(
        dispatch('POST', '/api/vendor/auth/login', { username: 'owner', password: 'NewOwnerPass@2027' }).statusCode,
        200
      );
    } finally {
      db.close();
    }
  });

  it('reads and atomically updates shared/system-defaults.ts in an isolated temp project root', () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'sanad-vendor-core-'));
    const db = createVendorDatabase(':memory:');
    try {
      const targetDir = path.join(tmpRoot, 'shared');
      fs.mkdirSync(targetDir, { recursive: true });
      fs.copyFileSync(
        path.resolve('shared', 'system-defaults.ts'),
        path.join(targetDir, 'system-defaults.ts')
      );

      const dispatch = createVendorRouter(db, { projectRoot: tmpRoot });
      const loginRes = dispatch('POST', '/api/vendor/auth/login', {
        username: process.env.SANAD_VENDOR_USER || 'owner',
        password: process.env.SANAD_VENDOR_PASS
      });
      const opts = { sessionToken: (loginRes.data as { token: string }).token };

      const initial = dispatch('GET', '/api/vendor/system-core', {}, opts);
      assert.equal(initial.statusCode, 200);
      const current = initial.data as Record<string, unknown>;

      const updated = dispatch(
        'PUT',
        '/api/vendor/system-core',
        {
          ...current,
          defaultThemeId: 'emerald-court',
          productSubtitle: 'نسخة محدثة من لوحة المطور',
          caseTypes: [...(current.caseTypes as string[]), 'تحكيم بحري']
        },
        opts
      );
      assert.equal(updated.statusCode, 200);

      const reRead = readSystemCoreDefaults(tmpRoot);
      assert.equal(reRead.defaultThemeId, 'emerald-court');
      assert.equal(reRead.productSubtitle, 'نسخة محدثة من لوحة المطور');
      assert.ok(reRead.caseTypes.includes('تحكيم بحري'));
    } finally {
      db.close();
      try {
        fs.rmSync(tmpRoot, { recursive: true, force: true });
      } catch {
        // ignore transient Windows temp dir lock
      }
    }
  });

  it('reuses existing subscriber by machineId without duplicating and clears stale lease on local activation', () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'sanad-vendor-dedup-'));
    const db = createVendorDatabase(':memory:');
    try {
      const dispatch = createVendorRouter(db, { projectRoot: tmpRoot });
      const loginRes = dispatch('POST', '/api/vendor/auth/login', {
        username: process.env.SANAD_VENDOR_USER || 'owner',
        password: process.env.SANAD_VENDOR_PASS
      });
      const opts = { sessionToken: (loginRes.data as { token: string }).token };
      const localMid = getMachineId();

      const first = dispatch(
        'POST',
        '/api/vendor/licenses/generate',
        { officeName: 'مكتب تجربة 1', machineId: localMid, plan: 'TRIAL', days: 7, pricePaid: 0 },
        opts
      );
      assert.equal(first.statusCode, 201);

      const second = dispatch(
        'POST',
        '/api/vendor/licenses/generate',
        { officeName: 'مكتب تجربة 1', machineId: localMid.toLowerCase(), plan: 'PRO', days: 365, pricePaid: 2500 },
        opts
      );
      assert.equal(second.statusCode, 201);

      const subs = dispatch('GET', '/api/vendor/subscribers', {}, opts).data as Array<{
        id: string;
        plan: string;
        pricePaid: number;
      }>;
      assert.equal(subs.length, 1);
      assert.equal(subs[0].plan, 'PRO');
      assert.equal(subs[0].pricePaid, 2500);

      // Prepare fake local client DB with a stale lease token and verify activation cleans it
      const clientDbPath = path.join(tmpRoot, 'release', 'SanadSystem-Client', 'data', 'sanad.sqlite');
      fs.mkdirSync(path.dirname(clientDbPath), { recursive: true });
      const clientDb = createDatabase(clientDbPath, { mode: 'clean' });
      clientDb
        .prepare("INSERT INTO system_meta (key, value) VALUES ('license_lease_token', 'STALE_LEASE') ON CONFLICT(key) DO UPDATE SET value = excluded.value")
        .run();
      clientDb.close();

      const serialKey = (second.data as { license: { serialKey: string } }).license.serialKey;
      const actRes = activateLocalClientDatabase(tmpRoot, serialKey);
      assert.equal(actRes.plan, 'PRO');

      const verifyDb = createDatabase(clientDbPath, { mode: 'clean' });
      const leaseRow = verifyDb
        .prepare("SELECT value FROM system_meta WHERE key = 'license_lease_token'")
        .get() as { value?: string } | undefined;
      const actRow = verifyDb
        .prepare("SELECT value FROM system_meta WHERE key = 'license_activated_at'")
        .get() as { value?: string } | undefined;
      assert.equal(leaseRow, undefined);
      assert.ok(actRow?.value);
      verifyDb.close();
    } finally {
      db.close();
      try {
        fs.rmSync(tmpRoot, { recursive: true, force: true });
      } catch {
        // ignore transient lock
      }
    }
  });
});
