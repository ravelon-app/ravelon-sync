import type { AuthContext } from '../auth/sessions.js';
import { emailVerificationRequired, type RouteContext } from '../routes/context.js';
import { readSetting } from './settings.js';

/** Independent of billing: self-hosted relay remains free. */
export async function agentRelayCapability(context: RouteContext, auth: Pick<AuthContext, 'user'>) {
  const platform = await readSetting(context.db, 'platform');
  const canConnect = !emailVerificationRequired(platform) || Boolean(auth.user.email_verified);
  return {
    protocol: 1 as const,
    enabled: true,
    canConnect,
    ...(canConnect && context.config.remoteConnect
      ? { remoteRelays: context.config.remoteConnect.relays }
      : {}),
    hostLimit: context.config.agentRelay.hostLimit,
    ...(context.pushRelay ? { attention: 1 as const } : {}),
  };
}
