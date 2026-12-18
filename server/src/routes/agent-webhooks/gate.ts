// Copyright (c) 2026 Ravelon Sync contributors. MIT license, see LICENSE.
import type { FastifyRequest } from 'fastify';
import { type RouteContext, assertNotInMaintenance, clientIp } from '../context.js';
import { getUserById } from '../../auth/sessions.js';
import { agentRelayCapability } from '../../lib/agent-relay-capability.js';

export type { RouteContext };
export { ApiError } from '../../lib/errors.js';

export async function gate(context: RouteContext, request?: FastifyRequest) {
  if (request && context.config.rateLimit.enabled)
    context.limiter.hit(`agent-hook:${clientIp(request)}`, 120);
  await assertNotInMaintenance(context);
}

export async function allowed(context: RouteContext, owner: { user_id: string }) {
  const user = await getUserById(context.db, owner.user_id);
  return Boolean(user && !user.disabled && (await agentRelayCapability(context, { user })).canConnect);
}
