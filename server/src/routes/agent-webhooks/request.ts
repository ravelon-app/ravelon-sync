// Copyright (c) 2026 Ravelon Sync contributors. MIT license, see LICENSE.
import { createHash, createHmac } from 'node:crypto';
import type { FastifyRequest } from 'fastify';
import { z } from 'zod';
import { validRecipient } from './envelope.js';

export const BODY_BYTES = 1024 * 1024;
export const PUBLIC_PATH = '/v1/agents/hooks';
const digest = z.string().regex(/^[a-f0-9]{64}$/);
const token = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
const field = z.string().regex(/^[a-z0-9][a-z0-9_-]{0,95}$/);
const uuid = z.uuid().regex(/^[a-f0-9-]+$/);
const reserved =
  /^(?:host|forwarded|via|referer|origin|connection|authorization|cookie|set-cookie|proxy-.+|x-forwarded-.+|x-original-.+|x-real-.+|x-ravelon-.+|content-length|transfer-encoding|true-client-ip|cf-.+|__proto__|prototype|constructor)$/i;
const credential = /token|secret|passw|credential|auth|jwt|cookie|key|session|bearer/i;
const hidden = (name: string) => credential.test(name) || /signature|hmac/i.test(name);

export const hostParams = z.object({ id: uuid }).strict();
export const exchange = z
  .object({
    v: z.literal(1),
    mailbox: uuid,
    sources: z
      .array(
        z
          .object({
            digest,
            recipient: z.string().length(87).refine(validRecipient),
            signatureHeader: field
              .refine((name) => !reserved.test(name) && !credential.test(name))
              .nullable(),
            hold: z.boolean(),
          })
          .strict(),
      )
      .max(32)
      .refine((rows) => new Set(rows.map((s) => s.digest)).size === rows.length),
    ack: z.array(uuid).max(64),
  })
  .strict();
export type Exchange = z.infer<typeof exchange>;

export interface Incoming {
  digest: string;
  query: Record<string, string>;
  headers: Record<string, string>;
  body: Buffer;
}

/** All metadata is untrusted. Never pass the URL capability itself,
 * cookies, proxy fields or login credentials into a stored request. */
export function incoming(request: FastifyRequest): Incoming | undefined {
  const raw = request.raw.url ?? '';
  if (
    raw.length > 8192 ||
    !raw.startsWith(`${PUBLIC_PATH}?`) ||
    !Buffer.isBuffer(request.body) ||
    request.body.length > BODY_BYTES ||
    request.headers['content-encoding']
  )
    return;
  const params = new URLSearchParams(raw.slice(PUBLIC_PATH.length + 1));
  const keys = params.getAll('key');
  const secret = token.safeParse(keys[0]);
  if (
    keys.length !== 1 ||
    !secret.success ||
    Buffer.from(secret.data, 'base64url').toString('base64url') !== secret.data
  )
    return;
  const query: Record<string, string> = Object.create(null);
  for (const [name, value] of params) {
    if (name === 'key' || hidden(name) || reserved.test(name) || value.includes(secret.data)) continue;
    if (!field.safeParse(name.toLowerCase()).success || value.length > 2048 || Object.hasOwn(query, name))
      return;
    query[name] = value;
  }
  const headers: Record<string, string> = Object.create(null);
  const pairs = request.raw.rawHeaders;
  if (pairs.length > 192) return;
  for (let i = 0; i < pairs.length; i += 2) {
    const name = pairs[i].toLowerCase();
    const value = pairs[i + 1];
    // Give the receiving host a stable retry identifier. The reserved
    // field cannot be supplied by a caller and the original key is dropped.
    if (name === 'idempotency-key') {
      if (!value.trim() || value.length > 2048 || Object.hasOwn(headers, 'x-ravelon-retry-id')) return;
      headers['x-ravelon-retry-id'] = createHmac('sha256', secret.data)
        .update('ravelon-webhook-retry-v1:')
        .update(value)
        .digest('hex');
      continue;
    }
    if (!field.safeParse(name).success || reserved.test(name) || hidden(name) || value.includes(secret.data))
      continue;
    if (Object.hasOwn(headers, name) || value.length > 2048) return;
    headers[name] = value;
  }
  if (Buffer.byteLength(JSON.stringify([headers, query])) > 24576) return;
  return {
    digest: createHash('sha256').update(secret.data, 'ascii').digest('hex'),
    query,
    headers,
    body: request.body,
  };
}

/** The host verifies this independently. Duplicate signatures cannot be
 * combined by a proxy or parser and then interpreted differently there. */
export function signature(request: FastifyRequest, name: string | null) {
  if (!name) return null;
  const pairs = request.raw.rawHeaders;
  let found: string | null = null;
  for (let i = 0; i < pairs.length; i += 2) {
    if (pairs[i].toLowerCase() !== name) continue;
    const value = pairs[i + 1];
    if (found !== null || !/^[\x20-\x7e]{1,256}$/.test(value)) return null;
    found = value;
  }
  return found;
}
