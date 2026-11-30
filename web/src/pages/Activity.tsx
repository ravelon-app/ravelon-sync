import { useMemo, useState } from "react";
import {
  Database,
  History,
  KeyRound,
  LogIn,
  Monitor,
  Share2,
  ShieldAlert,
  UserCircle,
  Users,
} from "lucide-react";

import { EmptyState, LoadingBlock, Notice, PageHeader, Panel } from "@/components/kit";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { formatRelative } from "@/lib/format";
import { useAsync, useDocumentTitle } from "@/lib/hooks";
import { useI18n, type TranslationKey } from "@/lib/i18n";
import type { ActivityEntry } from "@/lib/types";

/** Readable names for the actions a person will recognise as their own. */
export const ACTIVITY_LABELS: Record<string, TranslationKey> = {
  "auth.login": "activity.authLogin",
  "auth.login_failed": "activity.authLoginFailed",
  "auth.mfa_failed": "activity.authMfaFailed",
  "auth.register": "activity.authRegister",
  "auth.password_change": "activity.authPasswordChange",
  "auth.password_reset": "activity.authPasswordReset",
  "auth.password_reset_request": "activity.authPasswordResetRequest",
  "auth.email_verified": "activity.authEmailVerified",
  "account.email_change": "activity.accountEmailChange",
  "account.email_change_request": "activity.accountEmailChangeRequest",
  "device.revoke": "activity.deviceRevoke",
  "device.revoke_others": "activity.deviceRevokeOthers",
  "device.paired": "activity.devicePaired",
  "device.pair_approved": "activity.devicePairApproved",
  "mfa.enabled": "activity.mfaEnabled",
  "mfa.disabled": "activity.mfaDisabled",
  "mfa.recovery_codes_replaced": "activity.mfaRecoveryCodes",
  "vault.create": "activity.vaultCreate",
  "vault.delete": "activity.vaultDelete",
  "vault.rename": "activity.vaultRename",
  "team.create": "activity.teamCreate",
  "team.invite": "activity.teamInvite",
  "team.invite_accept": "activity.teamInviteAccept",
  "public_link.create": "activity.publicLinkCreate",
  "public_link.revoke": "activity.publicLinkRevoke",
  "sync.push": "activity.syncPush",
  "sync.snapshot_upload": "activity.syncSnapshot",
  "admin.settings_platform": "activity.adminSettings",
  "admin.settings_smtp": "activity.adminSettings",
  "admin.invite_create": "activity.adminInvite",
};

type Filter = "all" | "signins" | "security" | "data";

function category(action: string): Exclude<Filter, "all"> {
  if (action.startsWith("auth.login") || action === "auth.mfa_failed" || action.startsWith("device.")) {
    return "signins";
  }
  if (action.startsWith("auth.") || action.startsWith("mfa.") || action.startsWith("account."))
    return "security";
  return "data";
}

function iconFor(action: string) {
  if (action.endsWith("_failed")) return ShieldAlert;
  if (action.startsWith("auth.login")) return LogIn;
  if (action.startsWith("device.")) return Monitor;
  if (action.startsWith("mfa.") || action.startsWith("auth.")) return KeyRound;
  if (action.startsWith("account.")) return UserCircle;
  if (action.startsWith("vault.") || action.startsWith("sync.")) return Database;
  if (action.startsWith("team.")) return Users;
  if (action.startsWith("public_link.")) return Share2;
  return History;
}

export function Activity() {
  const { t, locale } = useI18n();
  const { config } = useAuth();
  useDocumentTitle(t("activity.title"), config?.serverName);
  const [filter, setFilter] = useState<Filter>("all");

  const activity = useAsync(
    (signal) => api.get<{ entries: ActivityEntry[] }>("/v1/account/activity?limit=200", { signal }),
    [],
  );

  // Grouped by calendar day, newest first, so a burst of sign-ins reads as
  // one moment rather than a wall of rows.
  const days = useMemo(() => {
    const entries = (activity.data?.entries ?? []).filter(
      (entry) => filter === "all" || category(entry.action) === filter,
    );
    const groups = new Map<string, ActivityEntry[]>();
    for (const entry of entries) {
      const day = new Date(entry.createdAt).toLocaleDateString(locale, {
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric",
      });
      groups.set(day, [...(groups.get(day) ?? []), entry]);
    }
    return [...groups.entries()];
  }, [activity.data, filter, locale]);

  return (
    <>
      <PageHeader title={t("activity.title")} description={t("activity.subtitle")} />

      <Tabs value={filter} onValueChange={(value) => setFilter(value as Filter)} className="mb-4">
        <TabsList>
          <TabsTrigger value="all">{t("activity.filterAll")}</TabsTrigger>
          <TabsTrigger value="signins">{t("activity.filterSignIns")}</TabsTrigger>
          <TabsTrigger value="security">{t("activity.filterSecurity")}</TabsTrigger>
          <TabsTrigger value="data">{t("activity.filterData")}</TabsTrigger>
        </TabsList>
      </Tabs>

      {activity.error ? <Notice tone="danger">{activity.error}</Notice> : null}

      <Panel>
        {activity.loading ? (
          <LoadingBlock rows={5} />
        ) : days.length === 0 ? (
          <EmptyState icon={<History />} title={t("activity.empty")} />
        ) : (
          days.map(([day, entries]) => (
            <section key={day} className="border-b border-line-soft last:border-b-0">
              <h2 className="label-caps bg-raised/40 px-5 py-2">{day}</h2>
              <ol className="divide-y divide-line-soft">
                {entries.map((entry) => {
                  const Icon = iconFor(entry.action);
                  const label = ACTIVITY_LABELS[entry.action];
                  const failed = entry.action.endsWith("_failed");
                  return (
                    <li key={entry.id} className="flex items-center gap-4 px-5 py-3">
                      <span
                        className={
                          failed
                            ? "grid size-8 shrink-0 place-items-center rounded-lg border border-warn/40 bg-warn/10 text-warn"
                            : "grid size-8 shrink-0 place-items-center rounded-lg border border-border bg-raised text-fg3"
                        }
                      >
                        <Icon className="size-4" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[13px] font-medium text-foreground">
                          {label ? t(label) : <code className="font-mono text-[12.5px]">{entry.action}</code>}
                        </p>
                        <p className="mt-0.5 truncate text-[12px] text-fg3">
                          {formatRelative(entry.createdAt, locale)}
                          {entry.ip ? (
                            <>
                              {" · "}
                              <span className="font-mono">{entry.ip}</span>
                            </>
                          ) : null}
                        </p>
                      </div>
                      <time
                        dateTime={entry.createdAt}
                        className="hidden shrink-0 font-mono text-[12px] text-fg3 tabular-nums sm:block"
                      >
                        {new Date(entry.createdAt).toLocaleTimeString(locale, {
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </time>
                    </li>
                  );
                })}
              </ol>
            </section>
          ))
        )}
      </Panel>
    </>
  );
}
