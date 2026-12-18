// Copyright (c) 2026 Ravelon Sync contributors. MIT license, see LICENSE.
import { randomUUID, timingSafeEqual } from 'node:crypto';
import type { FastifyRequest } from 'fastify';
import type { AppDatabase } from '../../db/database.js';
import { ApiError } from '../../lib/errors.js';
import { sealDelivery } from './envelope.js';
import { type Exchange, type Incoming, signature } from './request.js';

const DAY = 86_400_000;
const MINUTE = 60_000;
const MAX_BATCH_BYTES = 2 * 1024 * 1024;
const MAX_PER_HOST = 8 * 1024 * 1024;
const MAX_EVENTS = 64;
const RATE = 60;
const iso = (ms: number) => new Date(ms).toISOString();
const unavailable = () => new ApiError(404, 'webhook_unavailable', 'Webhook unavailable');
const busy = () => {
  const err = new ApiError(429, 'webhook_busy', 'Try again later');
  err.retryAfterSeconds = 60;
  return err;
};

interface Owner {
  user_id: string;
  device_id: string;
}
interface Source {
  mailbox: string;
  host_id: string;
  digest: string;
  recipient: string;
  signature_header: string | null;
  hold_offline: number;
  renewed_at: string;
  times: string;
}
interface Delivery {
  id: string;
  digest: string;
  received_at: string;
  envelope: string;
}

/** All writes lock the host before its routes. This also serializes
 * updates to the per-host queue budget between PostgreSQL replicas. */
async function lockHost(db: AppDatabase, hostId: string) {
  const row = await db
    .prepare(
      `SELECT user_id,device_id FROM agent_relay_hosts h WHERE h.id = ?
     AND EXISTS (SELECT 1 FROM users u WHERE u.id = h.user_id AND u.disabled = 0)
     AND EXISTS (SELECT 1 FROM refresh_tokens r WHERE r.user_id = h.user_id AND r.device_id = h.device_id
       AND r.revoked_at IS NULL AND r.expires_at > ?)${db.dialect === 'postgres' ? ' FOR UPDATE' : ''}`,
    )
    .get<Owner>(hostId, iso(Date.now()));
  if (!row) throw unavailable();
  return row;
}

async function purgeHost(db: AppDatabase, hostId: string, now: number) {
  await db
    .prepare(`DELETE FROM agent_webhook_deliveries WHERE expires_at <= ?
    AND digest IN (SELECT digest FROM agent_webhook_sources WHERE host_id = ?)`)
    .run(iso(now), hostId);
}

export async function purgeDeliveries(db: AppDatabase) {
  const now = Date.now();
  await db.prepare('DELETE FROM agent_webhook_deliveries WHERE expires_at <= ?').run(iso(now));
  await db.prepare('DELETE FROM agent_webhook_sources WHERE renewed_at <= ?').run(iso(now - DAY));
}

/** The owner's complete enabled set. No controller can poll, acknowledge,
 * redirect or remove another session's deliveries, even on the same account. */
export async function exchangeDeliveries(
  db: AppDatabase,
  hostId: string,
  userId: string,
  deviceId: string,
  input: Exchange,
) {
  return db.transaction(async () => {
    const owner = await lockHost(db, hostId);
    if (owner.user_id !== userId || owner.device_id !== deviceId) throw unavailable();
    const now = Date.now();
    await purgeHost(db, hostId, now);
    const hosted = await db
      .prepare('SELECT * FROM agent_webhook_sources WHERE host_id = ?')
      .all<Source>(hostId);
    // A login has one host ID across local vaults. A complete manifest
    // replaces only its vault's random mailbox, never another vault's queue.
    const previous = hosted.filter((s) => s.mailbox === input.mailbox);
    if (hosted.length - previous.length + input.sources.length > 32) throw busy();
    for (const row of previous) {
      const current = input.sources.find((s) => s.digest === row.digest);
      if (!current) {
        await db
          .prepare('DELETE FROM agent_webhook_sources WHERE host_id = ? AND digest = ?')
          .run(hostId, row.digest);
        continue;
      }
      if (row.recipient !== current.recipient || row.signature_header !== current.signatureHeader)
        throw new ApiError(409, 'webhook_changed', 'Rotate the webhook URL');
      // Turning buffering off must also discard previously buffered deliveries.
      if (row.hold_offline && !current.hold) {
        await db.prepare('DELETE FROM agent_webhook_deliveries WHERE digest = ?').run(row.digest);
      }
      await db
        .prepare(
          'UPDATE agent_webhook_sources SET renewed_at = ?, hold_offline = ? WHERE digest = ? AND host_id = ?',
        )
        .run(iso(now), Number(current.hold), row.digest, hostId);
    }
    for (const item of input.sources) {
      if (previous.some((s) => s.digest === item.digest)) continue;
      const result = await db
        .prepare(`INSERT INTO agent_webhook_sources
        (digest,host_id,mailbox,recipient,signature_header,hold_offline,renewed_at,times)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(digest) DO NOTHING`)
        .run(
          item.digest,
          hostId,
          input.mailbox,
          item.recipient,
          item.signatureHeader,
          Number(item.hold),
          iso(now),
          '[]',
        );
      if (!result.changes) throw unavailable();
    }
    for (const id of input.ack) {
      await db
        .prepare(`DELETE FROM agent_webhook_deliveries WHERE id = ?
        AND digest IN (SELECT digest FROM agent_webhook_sources WHERE host_id = ? AND mailbox = ?)`)
        .run(id, hostId, input.mailbox);
    }
    const rows = await db
      .prepare(`SELECT d.id,d.digest,d.received_at,d.envelope
      FROM agent_webhook_deliveries d JOIN agent_webhook_sources s ON s.digest=d.digest
      WHERE s.host_id = ? AND s.mailbox = ? AND d.expires_at > ? ORDER BY d.received_at,d.id LIMIT 17`)
      .all<Delivery>(hostId, input.mailbox, iso(now));
    let bytes = 0;
    const items = [];
    for (const row of rows) {
      if (items.length === 16 || bytes + row.envelope.length > MAX_BATCH_BYTES) break;
      bytes += row.envelope.length;
      items.push({
        id: row.id,
        digest: row.digest,
        receivedAt: Date.parse(row.received_at),
        envelope: row.envelope,
      });
    }
    return { v: 1, items, more: rows.length > items.length };
  })();
}

type Receiver = {
  online: (hostId: string) => boolean;
  allowed: (owner: Owner) => Promise<boolean>;
};

export async function receive(db: AppDatabase, request: FastifyRequest, input: Incoming, receiver: Receiver) {
  const route = await db
    .prepare('SELECT host_id FROM agent_webhook_sources WHERE digest = ?')
    .get<{ host_id: string }>(input.digest);
  if (!route) throw unavailable();
  return db.transaction(async () => {
    const owner = await lockHost(db, route.host_id);
    const row = await db
      .prepare('SELECT * FROM agent_webhook_sources WHERE host_id = ? AND digest = ?')
      .get<Source>(route.host_id, input.digest);
    if (!row || !timingSafeEqual(Buffer.from(row.digest), Buffer.from(input.digest))) throw unavailable();
    const now = Date.now();
    if (row.renewed_at <= iso(now - DAY) || !(await receiver.allowed(owner))) throw unavailable();
    if (!row.hold_offline && (row.renewed_at <= iso(now - MINUTE) || !receiver.online(row.host_id)))
      throw new ApiError(503, 'webhook_offline', 'Computer offline');
    const times = (JSON.parse(row.times) as number[]).filter((t) => t > now - MINUTE);
    if (times.length >= RATE) throw busy();
    const publisher = signature(request, row.signature_header);
    if (row.signature_header && !publisher)
      throw new ApiError(401, 'invalid_signature', 'Invalid request signature');
    if (row.signature_header) delete input.headers[row.signature_header];
    const id = randomUUID();
    const envelope = sealDelivery(row.recipient, row.digest, {
      v: 1,
      hostId: row.host_id,
      id,
      digest: row.digest,
      receivedAt: now,
      headers: input.headers,
      query: input.query,
      signature: publisher,
      body: input.body.toString('base64url'),
    });
    await purgeHost(db, route.host_id, now);
    const usage = await db
      .prepare(`SELECT COUNT(*) AS events, COALESCE(SUM(length(d.envelope)),0) AS bytes
        FROM agent_webhook_deliveries d JOIN agent_webhook_sources s ON s.digest=d.digest
        WHERE s.host_id = ? AND d.expires_at > ?`)
      .get<{ events: number; bytes: number }>(row.host_id, iso(now));
    if (!usage || Number(usage.events) >= MAX_EVENTS || Number(usage.bytes) + envelope.length > MAX_PER_HOST)
      throw busy();
    await db
      .prepare(`INSERT INTO agent_webhook_deliveries (id,digest,received_at,expires_at,envelope)
       VALUES (?,?,?,?,?)`)
      .run(id, row.digest, iso(now), iso(now + (row.hold_offline ? DAY : MINUTE)), envelope);
    times.push(now);
    await db
      .prepare('UPDATE agent_webhook_sources SET times = ? WHERE digest = ?')
      .run(JSON.stringify(times), row.digest);
  })();
}
