import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';

import { newId, nowIso } from '../src/config.js';
import { sha256 } from '../src/lib/crypto.js';
import { api, login, register, startTestServer, type TestAccount, type TestServer } from './helpers.js';

describe('email change', () => {
  let server: TestServer;
  let admin: TestAccount;

  before(async () => {
    server = await startTestServer();
    admin = await register(server, 'admin@example.com');
    await api(server, 'PUT', '/v1/admin/settings/platform', {
      token: admin.accessToken,
      body: { serverName: 'Test Server', registrationMode: 'open' },
    });
  });

  after(async () => {
    await server.close();
  });

  async function pendingChange(user: TestAccount, newEmail: string, token: string, expiresInMs = 60_000) {
    await server.db
      .prepare(
        `INSERT INTO email_change_requests (id, user_id, old_email, new_email, token_hash, expires_at, used_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?, NULL, ?)`,
      )
      .run(
        newId(),
        user.userId,
        user.email,
        newEmail,
        sha256(token),
        new Date(Date.now() + expiresInMs).toISOString(),
        nowIso(),
      );
  }

  test('a request needs the password', async () => {
    const user = await register(server, 'mover@example.com');
    const wrong = await api(server, 'POST', '/v1/account/email/change', {
      token: user.accessToken,
      body: { newEmail: 'new@example.com', password: 'not-the-password' },
    });
    assert.equal(wrong.status, 401);
  });

  test('an address already in use is refused before any mail', async () => {
    const user = await register(server, 'taken-check@example.com');
    const taken = await api(server, 'POST', '/v1/account/email/change', {
      token: user.accessToken,
      body: { newEmail: 'admin@example.com', password: user.password },
    });
    assert.equal(taken.status, 409);
    assert.equal(taken.body.error.code, 'email_taken');
  });

  test('without mail delivery the change is refused, not applied unconfirmed', async () => {
    const user = await register(server, 'nomail@example.com');
    const refused = await api(server, 'POST', '/v1/account/email/change', {
      token: user.accessToken,
      body: { newEmail: 'nomail-new@example.com', password: user.password },
    });
    assert.equal(refused.status, 409);
    assert.equal(refused.body.error.code, 'email_delivery_unavailable');
    const me = await api(server, 'GET', '/v1/account/me', { token: user.accessToken });
    assert.equal(me.body.user.email, 'nomail@example.com');
  });

  test('confirming moves the account to the new address once', async () => {
    const user = await register(server, 'confirm@example.com');
    const token = 'ect_confirm-token-0123456789abcdef';
    await pendingChange(user, 'confirmed@example.com', token);

    const confirmed = await api(server, 'POST', '/v1/account/email/change/confirm', { body: { token } });
    assert.equal(confirmed.status, 200);
    assert.equal(confirmed.body.email, 'confirmed@example.com');

    const me = await api(server, 'GET', '/v1/account/me', { token: user.accessToken });
    assert.equal(me.body.user.email, 'confirmed@example.com');
    assert.equal(me.body.user.emailVerified, true);
    assert.equal((await login(server, 'confirmed@example.com', user.password)).status, 200);
    assert.equal((await login(server, 'confirm@example.com', user.password)).status, 401);

    const replay = await api(server, 'POST', '/v1/account/email/change/confirm', { body: { token } });
    assert.equal(replay.status, 400);
  });

  test('an expired link or one for a since-changed account does nothing', async () => {
    const user = await register(server, 'stale@example.com');
    const expired = 'ect_expired-token-0123456789abcdef';
    await pendingChange(user, 'stale-new@example.com', expired, -1000);
    const late = await api(server, 'POST', '/v1/account/email/change/confirm', { body: { token: expired } });
    assert.equal(late.status, 400);

    const outdated = 'ect_outdated-token-0123456789abcdef';
    await pendingChange(user, 'stale-other@example.com', outdated);
    await server.db
      .prepare('UPDATE users SET email = ? WHERE id = ?')
      .run('stale-moved@example.com', user.userId);
    const moved = await api(server, 'POST', '/v1/account/email/change/confirm', {
      body: { token: outdated },
    });
    assert.equal(moved.status, 400);
  });

  test('a confirmation is refused when the address was taken in the meantime', async () => {
    const user = await register(server, 'race@example.com');
    const token = 'ect_race-token-0123456789abcdef0123';
    await pendingChange(user, 'race-target@example.com', token);
    await register(server, 'race-target@example.com');
    const confirmed = await api(server, 'POST', '/v1/account/email/change/confirm', { body: { token } });
    assert.equal(confirmed.status, 409);
    const me = await api(server, 'GET', '/v1/account/me', { token: user.accessToken });
    assert.equal(me.body.user.email, 'race@example.com');
  });

  test('changing the password cancels a pending change', async () => {
    const user = await register(server, 'reclaim@example.com');
    const token = 'ect_reclaim-token-0123456789abcdef0';
    await pendingChange(user, 'attacker@example.com', token);
    const changed = await api(server, 'POST', '/v1/auth/password/change', {
      token: user.accessToken,
      body: { currentPassword: user.password, newPassword: 'a-fresh-password-456' },
    });
    assert.equal(changed.status, 204);
    const confirmed = await api(server, 'POST', '/v1/account/email/change/confirm', { body: { token } });
    assert.equal(confirmed.status, 400);
    const row = await server.db
      .prepare('SELECT email FROM users WHERE id = ?')
      .get<{ email: string }>(user.userId);
    assert.equal(row?.email, 'reclaim@example.com');
  });

  test('a domain removed from the allowed list stops a pending change', async () => {
    const user = await register(server, 'domain@example.com');
    const token = 'ect_domain-token-0123456789abcdef00';
    await pendingChange(user, 'domain@elsewhere.test', token);
    await api(server, 'PUT', '/v1/admin/settings/platform', {
      token: admin.accessToken,
      body: { serverName: 'Test Server', registrationMode: 'domain', allowedEmailDomains: ['example.com'] },
    });
    try {
      const confirmed = await api(server, 'POST', '/v1/account/email/change/confirm', { body: { token } });
      assert.equal(confirmed.status, 403);
      assert.equal(confirmed.body.error.code, 'email_domain_not_allowed');
    } finally {
      await api(server, 'PUT', '/v1/admin/settings/platform', {
        token: admin.accessToken,
        body: { serverName: 'Test Server', registrationMode: 'open' },
      });
    }
  });
});

describe('announcement and admin exports', () => {
  let server: TestServer;
  let admin: TestAccount;
  let member: TestAccount;

  before(async () => {
    server = await startTestServer();
    admin = await register(server, 'admin@example.com');
    await api(server, 'PUT', '/v1/admin/settings/platform', {
      token: admin.accessToken,
      body: { serverName: 'Test Server', registrationMode: 'open' },
    });
    member = await register(server, 'member@example.com');
    await api(server, 'PATCH', '/v1/account', {
      token: member.accessToken,
      body: { displayName: '=HYPERLINK("http://evil.test")' },
    });
  });

  after(async () => {
    await server.close();
  });

  test('the announcement reaches signed-in people only', async () => {
    const before = await api(server, 'GET', '/v1/account/me', { token: member.accessToken });
    assert.equal(before.body.deployment.announcement, null);

    const saved = await api(server, 'PUT', '/v1/admin/settings/platform', {
      token: admin.accessToken,
      body: {
        serverName: 'Test Server',
        registrationMode: 'open',
        announcementMessage: 'Upgrade on Friday',
        announcementTone: 'warn',
      },
    });
    assert.equal(saved.status, 200);

    const me = await api(server, 'GET', '/v1/account/me', { token: member.accessToken });
    assert.deepEqual(me.body.deployment.announcement, { message: 'Upgrade on Friday', tone: 'warn' });
    const publicConfig = await api(server, 'GET', '/v1/public-config');
    assert.equal(JSON.stringify(publicConfig.body).includes('Upgrade on Friday'), false);
  });

  test('the user export is admin-only and neutralises formulas', async () => {
    const forbidden = await api(server, 'GET', '/v1/admin/users/export.csv', { token: member.accessToken });
    assert.equal(forbidden.status, 403);

    const csv = await api<string>(server, 'GET', '/v1/admin/users/export.csv?sort=email', {
      token: admin.accessToken,
    });
    assert.equal(csv.status, 200);
    const lines = csv.body.trim().split('\r\n');
    assert.match(lines[0]!, /^"id","email"/);
    assert.equal(lines.length, 3);
    // Sorted by email: admin@ before member@.
    assert.ok(lines[1]!.includes('admin@example.com'));
    assert.ok(lines[2]!.includes(`"'=HYPERLINK(""http://evil.test"")"`));
  });

  test('users sort and filter by verification', async () => {
    const sorted = await api(server, 'GET', '/v1/admin/users?sort=email', { token: admin.accessToken });
    assert.deepEqual(
      sorted.body.users.map((user: { email: string }) => user.email),
      ['admin@example.com', 'member@example.com'],
    );
    const unverified = await api(server, 'GET', '/v1/admin/users?verification=verified', {
      token: admin.accessToken,
    });
    assert.equal(unverified.status, 200);
    assert.ok(unverified.body.users.every((user: { emailVerified: boolean }) => user.emailVerified));
  });

  test('audit filters by target and day, and exports what it shows', async () => {
    const today = new Date().toISOString().slice(0, 10);
    const byTarget = await api(
      server,
      'GET',
      `/v1/admin/audit?target=${encodeURIComponent(admin.userId)}&from=${today}&to=${today}`,
      { token: admin.accessToken },
    );
    assert.equal(byTarget.status, 200);
    assert.ok(byTarget.body.total > 0);
    assert.ok(
      byTarget.body.entries.every((entry: { target: string }) => entry.target.includes(admin.userId)),
    );

    const future = await api(server, 'GET', '/v1/admin/audit?from=2999-01-01', { token: admin.accessToken });
    assert.equal(future.body.total, 0);

    const badDate = await api(server, 'GET', '/v1/admin/audit?from=yesterday', { token: admin.accessToken });
    assert.equal(badDate.status, 400);

    const csv = await api<string>(server, 'GET', '/v1/admin/audit/export.csv?action=admin.', {
      token: admin.accessToken,
    });
    assert.equal(csv.status, 200);
    assert.match(csv.body, /^"created_at","action"/);
    assert.ok(csv.body.includes('admin.settings_platform'));
  });
});
