// Copyright (c) 2026 Ravelon Sync contributors. MIT license, see LICENSE.
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { ApiError, type RouteContext, allowed, gate } from './gate.js';
import { exchangeDeliveries, purgeDeliveries, receive } from './mailbox.js';
import { BODY_BYTES, PUBLIC_PATH, exchange, hostParams, incoming } from './request.js';

type RequireRelay = (
  request: FastifyRequest,
) => Promise<{ auth: { user: { id: string }; deviceId: string } }>;

function retention(app: FastifyInstance, context: RouteContext) {
  let timer: NodeJS.Timeout | undefined;
  let running: Promise<void> | undefined;
  function clean() {
    running ??= purgeDeliveries(context.db)
      .catch(() => {
        app.log.warn('Webhook retention sweep failed');
      })
      .finally(() => {
        running = undefined;
      });
    return running;
  }
  app.addHook('onReady', async () => {
    await clean();
    timer = setInterval(clean, 60_000);
    timer.unref();
  });
  app.addHook('preClose', async () => {
    clearInterval(timer);
    await running;
  });
}

/** Only an authenticated host session can publish the complete manifest,
 * renew it, fetch encrypted events or acknowledge them. No task details,
 * signing secrets or callback destinations are registered here. */
export function registerAgentWebhooks(
  app: FastifyInstance,
  context: RouteContext,
  online: (hostId: string) => boolean,
  requireRelay: RequireRelay,
) {
  retention(app, context);
  app.post('/v1/agents/hosts/:id/webhooks', { bodyLimit: 20 * 1024 }, async (request, reply) => {
    reply.header('Cache-Control', 'no-store');
    const { auth } = await requireRelay(request);
    await gate(context);
    const { id } = hostParams.parse(request.params);
    const manifest = exchange.safeParse(request.body);
    if (!manifest.success) throw new ApiError(400, 'bad_webhook_manifest', 'Invalid webhook manifest');
    return exchangeDeliveries(context.db, id, auth.user.id, auth.deviceId, manifest.data);
  });

  // Encapsulation keeps all other JSON routes using the normal parser.
  // Never log a publisher's URL, parser error, body, signature or headers.
  app.register(async (scope) => {
    scope.removeAllContentTypeParsers();
    scope.addContentTypeParser(
      /^(?:application\/(?:json|x-www-form-urlencoded|[a-z0-9.+-]+\+json)|text\/plain)(?:\s*;|$)/i,
      { parseAs: 'buffer', bodyLimit: BODY_BYTES },
      (_req, body, done) => done(null, body),
    );
    scope.setErrorHandler((err, request, reply) => {
      if (Buffer.isBuffer(request.body)) request.body.fill(0);
      reply.header('Cache-Control', 'no-store');
      if (err instanceof ApiError) {
        if (err.retryAfterSeconds !== undefined) reply.header('Retry-After', String(err.retryAfterSeconds));
        return reply.code(err.status).send({ error: { code: err.code, message: err.message } });
      }
      const code = (err as { statusCode?: number }).statusCode;
      if (code && [400, 413, 415].includes(code)) {
        return reply
          .code(code)
          .send({ error: { code: 'bad_webhook_request', message: 'Invalid webhook request' } });
      }
      app.log.error('Webhook delivery failed');
      return reply.code(500).send({ error: { code: 'delivery_failed', message: 'Webhook unavailable' } });
    });
    scope.post(
      PUBLIC_PATH,
      {
        bodyLimit: BODY_BYTES,
        onRequest: async (request, reply) => {
          reply.header('Cache-Control', 'no-store');
          await gate(context, request);
        },
      },
      async (request, reply) => {
        try {
          const input = incoming(request);
          if (!input) throw new ApiError(400, 'bad_webhook_request', 'Invalid webhook request');
          await receive(context.db, request, input, { online, allowed: (owner) => allowed(context, owner) });
          return reply.code(202).send({ queued: true });
        } finally {
          if (Buffer.isBuffer(request.body)) request.body.fill(0);
        }
      },
    );
  });
}
