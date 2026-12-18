// Copyright (c) 2026 Ravelon Sync contributors. MIT license, see ../src/routes/agent-webhooks/LICENSE.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createDecipheriv, createECDH, createHash, randomBytes, randomUUID, type ECDH } from 'node:crypto';
import { test, type TestContext } from 'node:test';
import { once } from 'node:events';
import { WebSocket } from 'ws';
import { purgeDeliveries } from '../src/routes/agent-webhooks/mailbox.js';
import { BODY_BYTES, PUBLIC_PATH } from '../src/routes/agent-webhooks/request.js';

import { startTestServer, login, register } from './helpers.js';

async function server(t: TestContext) {
  const s = await startTestServer({ PUSH_TEST_POSTGRES: '1' });
  t.after(() => s.close());
  const a = await register(s, 'agent@example.test');
  const b = await login(s, a.email, a.password);
  return {
    app: s.app,
    db: s.db,
    owner: a.accessToken,
    deviceId: a.deviceId,
    controller: b.body.accessToken as string,
    async disable() {
      await s.db.prepare('UPDATE users SET disabled = 1 WHERE id = ?').run(a.userId);
    },
  };
}

function route(hold = true) {
  const pair = createECDH('prime256v1');
  const recipient = pair.generateKeys().toString('base64url');
  const key = randomBytes(32).toString('base64url');
  const digest = createHash('sha256').update(key).digest('hex');
  return {
    pair,
    key,
    source: { digest, recipient, hold, signatureHeader: 'x-hub-signature-256' as string | null },
  };
}

function open(pair: ECDH, digest: string, jwe: string) {
  const parts = jwe.split('.');
  assert.equal(parts.length, 5);
  assert.equal(parts[1], '');
  const decode = (v: string) => Buffer.from(v, 'base64url');
  const { alg, enc, apv, epk } = JSON.parse(decode(parts[0]).toString());
  assert.deepEqual(
    [alg, enc, epk.kty, epk.crv, decode(apv).toString('hex')],
    ['ECDH-ES', 'A256GCM', 'EC', 'P-256', digest],
  );
  const secret = pair.computeSecret(Buffer.concat([Buffer.of(4), decode(epk.x), decode(epk.y)]));
  const key = createHash('sha256')
    .update(
      Buffer.from(
        `00000001${secret.toString('hex')}000000074132353647434d0000000000000020${digest}00000100`,
        'hex',
      ),
    )
    .digest();
  const decipher = createDecipheriv('aes-256-gcm', key, decode(parts[2]));
  decipher.setAuthTag(decode(parts[4]));
  decipher.setAAD(Buffer.from(parts[0]));
  return JSON.parse(Buffer.concat([decipher.update(decode(parts[3])), decipher.final()]).toString());
}

async function setup(t: TestContext) {
  const s = await server(t);
  const { app, owner } = s;
  const auth = (token = owner) => ({ authorization: `Bearer ${token}` });
  async function registerHost(token?: string) {
    const res = await app.inject({
      method: 'POST',
      url: '/v1/agents/hosts',
      headers: auth(token),
      payload: { label: 'mini', clientId: randomUUID() },
    });
    assert.equal(res.statusCode, 200, res.body);
    return res.json().id as string;
  }
  const id = await registerHost();
  const { key, pair, source } = route();
  const url = `${PUBLIC_PATH}?key=${key}`;
  const home = randomUUID();
  const poll = (
    sources: (typeof source)[] = [source],
    ack: string[] = [],
    token = owner,
    host = id,
    mailbox: string = home,
  ) =>
    app.inject({
      method: 'POST',
      url: `/v1/agents/hosts/${host}/webhooks`,
      headers: auth(token),
      payload: { v: 1, mailbox, sources, ack },
    });
  const post = (path = url, payload = '{}', headers: Record<string, string> = {}) =>
    app.inject({
      method: 'POST',
      url: path,
      headers: { 'content-type': 'application/json', 'x-hub-signature-256': 'sha256=test-only', ...headers },
      payload,
    });
  return { ...s, auth, id, key, pair, source, url, poll, post, registerHost };
}

test('capabilities are opt-in and only the session owning the host may poll or cancel', async (t) => {
  const f = await setup(t);
  const caps = (extra = {}) =>
    f.app.inject({ method: 'GET', url: '/v1/agents/capabilities', headers: { ...f.auth(), ...extra } });
  assert.equal((await caps()).json().webhooks, undefined);
  assert.equal((await caps({ 'x-ravelon-webhooks': '1' })).json().webhooks, 1);
  assert.equal((await f.poll([], [], '')).statusCode, 401);
  assert.equal((await f.poll([], [], f.controller)).statusCode, 404);
  assert.equal((await f.poll([f.source, f.source])).statusCode, 400);
  for (const name of [
    'authorization',
    'x-api-key',
    'x-forwarded-for',
    'cookie',
    'X-Header',
    'x-credential',
  ]) {
    assert.equal((await f.poll([{ ...f.source, signatureHeader: name }])).statusCode, 400);
  }
  assert.equal((await f.poll([{ ...f.source, recipient: 'A'.repeat(87) }])).statusCode, 400);
  assert.equal((await f.poll()).statusCode, 200);
  assert.equal((await f.poll([{ ...f.source, recipient: route().source.recipient }])).statusCode, 409);
  const another = await f.registerHost(f.controller);
  assert.equal((await f.poll([f.source], [], f.controller, another)).statusCode, 404);
  assert.equal((await f.post()).statusCode, 202);
  const item = (await f.poll()).json().items[0];
  assert.equal((await f.poll([], [item.id], f.controller, another)).statusCode, 200);
  assert.equal((await f.poll()).json().items[0].id, item.id);
  assert.equal((await f.poll([], [], f.controller)).statusCode, 404);
  assert.deepEqual((await f.poll([f.source], [item.id])).json(), { v: 1, items: [], more: false });
  assert.equal((await f.post()).statusCode, 202);
  assert.equal((await f.poll([])).statusCode, 200);
  assert.equal((await f.post()).statusCode, 404);
  assert.deepEqual((await f.poll()).json().items, []);
});

test('only encrypted octets and sanitized metadata are delivered, never credentials', async (t) => {
  const f = await setup(t);
  assert.equal((await f.poll()).statusCode, 200);
  const raw = '{\r\n "issue": 9007199254740993, "private":"tür-🌷-private" }\n';
  const res = await f.post(`${f.url}&tag=large+ID&password=hidden&echo=${f.key}`, raw, {
    'content-type': 'application/vnd.github+json; charset=UTF-8',
    'x-github-event': 'issue',
    'x-custom': 'public',
    'idempotency-key': 'hidden-retry-key',
    'x-ravelon-retry-id': 'spoofed',
    cookie: 'session=hidden',
    authorization: 'Bearer hidden',
    'x-api-key': 'hidden',
    'x-forwarded-for': 'hidden',
    'x-echo': f.key,
  });
  assert.equal(res.statusCode, 202, res.body);
  assert.deepEqual(res.json(), { queued: true });
  assert.match(res.headers['cache-control'] as string, /no-store/);
  const stored =
    JSON.stringify(await f.db.prepare('SELECT * FROM agent_webhook_deliveries').all()) +
    JSON.stringify(await f.db.prepare('SELECT * FROM agent_webhook_sources').all());
  for (const sensitive of [
    'hidden',
    'tür-',
    Buffer.from(raw).toString('base64url'),
    f.key,
    'sha256=test-only',
  ])
    assert.ok(!stored.includes(sensitive));
  const item = (await f.poll()).json().items[0];
  const delivery = open(f.pair, f.source.digest, item.envelope);
  assert.deepEqual(
    [delivery.v, delivery.hostId, delivery.id, delivery.digest, delivery.receivedAt],
    [1, f.id, item.id, f.source.digest, item.receivedAt],
  );
  assert.equal(delivery.signature, 'sha256=test-only');
  assert.equal(Buffer.from(delivery.body, 'base64url').toString(), raw);
  assert.deepEqual(delivery.query, { tag: 'large ID' });
  assert.equal(delivery.headers['x-github-event'], 'issue');
  assert.equal(delivery.headers['x-custom'], 'public');
  assert.match(delivery.headers['x-ravelon-retry-id'], /^[a-f0-9]{64}$/);
  assert.equal(delivery.headers['idempotency-key'], undefined);
  assert.ok(!JSON.stringify(delivery).includes('hidden') && !JSON.stringify(delivery).includes(f.key));
  assert.equal(delivery.headers['x-hub-signature-256'], undefined);
  assert.throws(() => open(route().pair, f.source.digest, item.envelope));
  const parts = item.envelope.split('.');
  parts[3] = (parts[3][0] === 'A' ? 'B' : 'A') + parts[3].slice(1);
  assert.throws(() => open(f.pair, f.source.digest, parts.join('.')));
  assert.equal((await f.post()).statusCode, 202);
  await f.disable();
  assert.equal((await f.post()).statusCode, 404);
  assert.equal((await f.poll()).statusCode, 403);
});

test('raw parser is isolated, rejects ambiguous URLs, and never reflects the capability', async (t) => {
  const f = await setup(t);
  await f.poll();
  for (const url of [PUBLIC_PATH, `${f.url}&key=${f.key}`, `${f.url}&a=1&a=2`, `${PUBLIC_PATH}?key=short`]) {
    const failure = await f.post(url);
    assert.equal(failure.statusCode, 400);
    assert.ok(!failure.body.includes(f.key));
  }
  const get = await f.app.inject({ method: 'GET', url: f.url });
  assert.equal(get.statusCode, 404);
  assert.ok(!get.body.includes(f.key));
  const missing = await f.app.inject({
    method: 'POST',
    url: f.url,
    payload: '{}',
    headers: { 'content-type': 'application/json' },
  });
  assert.equal(missing.statusCode, 401);
  assert.equal((await f.post(f.url, 'x', { 'content-type': 'application/octet-stream' })).statusCode, 415);
  assert.equal((await f.post(f.url, 'x'.repeat(BODY_BYTES + 1))).statusCode, 413);
  assert.equal((await f.post(f.url, 'x', { 'content-encoding': 'gzip' })).statusCode, 400);
  assert.equal((await f.post(f.url, 'hello', { 'content-type': 'text/plain' })).statusCode, 202);
  assert.equal(
    (await f.post(f.url, 'a=b', { 'content-type': 'application/x-www-form-urlencoded' })).statusCode,
    202,
  );
  assert.equal((await f.poll()).json().items.length, 2);
  await f.db
    .prepare('UPDATE refresh_tokens SET revoked_at = ? WHERE device_id = ?')
    .run(new Date().toISOString(), f.deviceId);
  assert.equal((await f.post()).statusCode, 404);
  assert.equal((await f.poll()).statusCode, 401);
});

test('live-only routes require the host socket and recent renewal, and disable buffering immediately', async (t) => {
  const f = await setup(t);
  assert.equal((await f.poll()).statusCode, 200);
  assert.equal((await f.post()).statusCode, 202);
  const live = { ...f.source, hold: false };
  assert.deepEqual((await f.poll([live])).json().items, []);
  assert.equal((await f.post()).statusCode, 503);
  const http = await f.app.listen({ host: '127.0.0.1', port: 0 });
  const socket = new WebSocket(`${http.replace('http:', 'ws:')}/v1/agents/relay?role=host&hostId=${f.id}`, {
    headers: f.auth(),
  });
  try {
    await once(socket, 'open');
    let ready = false;
    for (let i = 0; i < 80; i++) {
      const hosts = await f.app.inject({ method: 'GET', url: '/v1/agents/hosts', headers: f.auth() });
      if (hosts.json().hosts[0].online) {
        ready = true;
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    assert.ok(ready);
    assert.equal((await f.post()).statusCode, 202);
    await f.db
      .prepare('UPDATE agent_webhook_sources SET renewed_at = ?')
      .run(new Date(Date.now() - 65_000).toISOString());
    assert.equal((await f.post()).statusCode, 503);
    await f.db.prepare('UPDATE agent_webhook_deliveries SET expires_at = ?').run(new Date(0).toISOString());
    assert.deepEqual((await f.poll([live])).json().items, []);
    await f.db.prepare('UPDATE agent_webhook_sources SET renewed_at = ?').run(new Date(0).toISOString());
    assert.equal((await f.post()).statusCode, 404);
    await purgeDeliveries(f.db);
    assert.equal((await f.post()).statusCode, 404);
  } finally {
    socket.terminate();
  }
});

test('shared rate window and host storage budget survive concurrent publishers, ACKs and rotation', async (t) => {
  const f = await setup(t);
  assert.equal((await f.poll()).statusCode, 200);
  const responses = await Promise.all(Array.from({ length: 62 }, () => f.post()));
  assert.equal(responses.filter((r) => r.statusCode === 202).length, 60);
  assert.equal(responses.filter((r) => r.statusCode === 429 && r.headers['retry-after'] === '60').length, 2);
  const first = (await f.poll()).json();
  assert.equal(first.items.length, 16);
  assert.equal(first.more, true);
  await f.poll(
    [f.source],
    first.items.map((row: { id: string }) => row.id),
  );
  assert.equal((await f.post()).statusCode, 429);
  await f.poll([]);
  const next = route();
  await f.poll([next.source]);
  const path = `${PUBLIC_PATH}?key=${next.key}`;
  assert.equal((await f.post()).statusCode, 404);
  for (let i = 0; i < 5; i++) {
    assert.equal((await f.post(path, 'x'.repeat(BODY_BYTES))).statusCode, i < 4 ? 202 : 429);
  }
  const batch = (await f.poll([next.source])).json();
  assert.equal(batch.items.length, 1);
  assert.equal(batch.more, true);
  assert.equal(
    (await f.app.inject({ method: 'DELETE', url: `/v1/agents/hosts/${f.id}`, headers: f.auth() })).statusCode,
    204,
  );
  assert.equal((await f.post(path)).statusCode, 404);
  assert.deepEqual(await f.db.prepare('SELECT id FROM agent_webhook_deliveries').all(), []);
});

test('logging and missing routes never reflect the publisher capability, body or headers', () => {
  const key = randomBytes(32).toString('base64url');
  const marker = randomBytes(24).toString('hex');
  const file = new URL('./helpers.ts', import.meta.url);
  const probe = `
    import { startTestServer } from '${file.href}';
    const server=await startTestServer({NODE_ENV:'development'});
    const url='/v1/agents/hooks?key=${key}';
    const headers={'x-hub-signature-256':'${marker}','accept-version':'${marker}'};
    await server.app.inject({method:'POST',url,headers,payload:{data:'${marker}'}});
    await server.app.inject({method:'POST',url,payload:{data:'${marker}'}});
    await server.app.inject({method:'GET',url});
    await server.close();
  `;
  const r = spawnSync(process.execPath, ['--import', 'tsx', '--input-type=module', '--eval', probe], {
    encoding: 'utf8',
    timeout: 15000,
  });
  assert.equal(r.status, 0);
  const output = r.stdout + r.stderr;
  assert.ok(output.includes('/v1/agents/hooks'));
  for (const secret of [key, marker])
    assert.ok(!output.includes(secret), 'Webhook data leaked into log output');
});

test('a publisher retry is stable on one route and cannot be correlated by another route', async (t) => {
  const f = await setup(t);
  assert.equal((await f.poll()).statusCode, 200);
  const nonce = 'never-copy-this-retry-key';
  for (const key of [nonce, nonce, 'different']) {
    assert.equal((await f.post(f.url, '{}', { 'Idempotency-Key': key })).statusCode, 202);
  }
  const ids = (await f.poll()).json().items.map((item: { envelope: string }) => {
    const data = open(f.pair, f.source.digest, item.envelope);
    assert.ok(!JSON.stringify(data).includes(nonce));
    return data.headers['x-ravelon-retry-id'];
  });
  assert.equal(ids.length, 3);
  assert.equal(new Set(ids).size, 2);
  const other = route();
  const sources = [f.source, other.source];
  assert.equal((await f.poll(sources)).statusCode, 200);
  assert.equal(
    (await f.post(`${PUBLIC_PATH}?key=${other.key}`, '{}', { 'idempotency-key': nonce })).statusCode,
    202,
  );
  const row = (await f.poll(sources))
    .json()
    .items.find((item: { digest: string }) => item.digest === other.source.digest);
  assert.ok(row);
  const retry = open(other.pair, other.source.digest, row.envelope).headers['x-ravelon-retry-id'];
  assert.match(retry, /^[a-f0-9]{64}$/);
  assert.ok(!ids.includes(retry));
});

test('switching vaults on one host never acknowledges or removes another mailbox', async (t) => {
  const f = await setup(t);
  const mailbox = randomUUID();
  const other = route();
  const poll = (sources: (typeof other.source)[] = [other.source], ack: string[] = []) =>
    f.poll(sources, ack, f.owner, f.id, mailbox);
  assert.equal((await f.poll()).statusCode, 200);
  assert.equal((await f.post()).statusCode, 202);
  const first = (await f.poll()).json().items[0];
  assert.deepEqual((await poll()).json().items, []);
  assert.equal((await poll([f.source])).statusCode, 404);
  assert.equal((await f.post(`${PUBLIC_PATH}?key=${other.key}`)).statusCode, 202);
  assert.equal((await poll([other.source], [first.id])).json().items.length, 1);
  assert.equal((await poll(Array.from({ length: 32 }, () => route().source))).statusCode, 429);
  assert.equal((await poll([])).statusCode, 200);
  assert.equal((await f.poll()).json().items[0].id, first.id);
});
