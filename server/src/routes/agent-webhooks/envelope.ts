// Copyright (c) 2026 Ravelon Sync contributors. MIT license, see LICENSE.
import { createCipheriv, createECDH, createHash, ECDH, randomBytes } from 'node:crypto';

const CURVE = 'prime256v1';

export function validRecipient(value: string) {
  const point = Buffer.from(value, 'base64url');
  if (point.length !== 65 || point[0] !== 4 || point.toString('base64url') !== value) return false;
  try {
    return Buffer.compare(ECDH.convertKey(point, CURVE) as Buffer, point) === 0;
  } catch {
    return false;
  }
}

function word(value: number) {
  const bytes = Buffer.alloc(4);
  bytes.writeUInt32BE(value);
  return bytes;
}

/**
 * Compact JWE, RFC 7516 section 3.1 and RFC 7518 section 4.6.2. The only
 * suite is P-256 ECDH-ES with A256GCM. PartyVInfo is the route digest.
 * A new ephemeral sender key per delivery. The host checks any publisher
 * signature on the original octets after opening the envelope.
 */
export function sealDelivery(recipient: string, digest: string, input: object) {
  const ephemeral = createECDH(CURVE);
  const point = ephemeral.generateKeys();
  const context = Buffer.from(digest, 'hex');
  const header = Buffer.from(
    JSON.stringify({
      alg: 'ECDH-ES',
      enc: 'A256GCM',
      apv: context.toString('base64url'),
      epk: {
        kty: 'EC',
        crv: 'P-256',
        x: point.subarray(1, 33).toString('base64url'),
        y: point.subarray(33).toString('base64url'),
      },
    }),
  ).toString('base64url');
  const shared = ephemeral.computeSecret(Buffer.from(recipient, 'base64url'));
  const key = createHash('sha256')
    .update(word(1))
    .update(shared)
    .update(word(7))
    .update('A256GCM')
    .update(word(0))
    .update(word(context.byteLength))
    .update(context)
    .update(word(256))
    .digest();
  shared.fill(0);
  const payload = Buffer.from(JSON.stringify(input));
  try {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', key, iv);
    cipher.setAAD(Buffer.from(header, 'ascii'));
    const bytes = Buffer.concat([cipher.update(payload), cipher.final()]);
    return [
      header,
      '',
      iv.toString('base64url'),
      bytes.toString('base64url'),
      cipher.getAuthTag().toString('base64url'),
    ].join('.');
  } finally {
    key.fill(0);
    payload.fill(0);
  }
}
