import { Link, useNavigate } from "react-router-dom";
import {
  ArrowRight,
  Check,
  Database,
  FileLock2,
  KeyRound,
  Mail,
  Monitor,
  Plus,
  Users,
  type LucideIcon,
} from "lucide-react";

import { Badge, Button, CopyField, DataList, PageHeader, Panel, PanelHeader, Stat } from "@/components/kit";
import { buttonVariants } from "@/components/ui/button";
import { api } from "@/lib/api";
import { useAccount, useAuth } from "@/lib/auth";
import { formatBytes, formatNumber, formatRelative } from "@/lib/format";
import { useAsync, useDocumentTitle } from "@/lib/hooks";
import { useI18n, type TranslationKey } from "@/lib/i18n";
import type { Device, Team, Vault } from "@/lib/types";
import { cn } from "@/lib/utils";

interface Step {
  id: string;
  done: boolean;
  icon: LucideIcon;
  title: TranslationKey;
  body: TranslationKey;
  to: string;
  action: TranslationKey;
}

export function Overview() {
  const { t, locale } = useI18n();
  const { config } = useAuth();
  const account = useAccount();
  const navigate = useNavigate();
  useDocumentTitle(t("overview.title"), config?.serverName);

  const vaults = useAsync((signal) => api.get<{ vaults: Vault[] }>("/v1/vaults", { signal }), []);
  const teams = useAsync((signal) => api.get<{ teams: Team[] }>("/v1/teams", { signal }), []);
  const devices = useAsync((signal) => api.get<{ devices: Device[] }>("/v1/devices", { signal }), []);

  const vaultList = vaults.data?.vaults ?? [];
  const teamList = teams.data?.teams ?? [];
  const deviceList = devices.data?.devices ?? [];
  const records = vaultList.reduce((total, vault) => total + (vault.itemCount ?? 0), 0);
  const bytes = vaultList.reduce((total, vault) => total + (vault.storageBytes ?? 0), 0);

  // The origin the browser reached this page on is exactly what a Ravelon
  // client needs to type, so it is offered rather than described.
  const serverUrl = typeof window === "undefined" ? "" : window.location.origin;

  // Derived from what the account already shows, so the checklist needs no
  // state of its own and ticks itself off as the person goes.
  const loaded = !vaults.loading && !devices.loading;
  const steps: Step[] = [
    {
      id: "email",
      done: account.user.emailVerified,
      icon: Mail,
      title: "overview.stepEmail",
      body: "overview.stepEmailBody",
      to: "/account",
      action: "overview.stepEmailAction",
    },
    {
      id: "mfa",
      done: account.mfaEnabled,
      icon: KeyRound,
      title: "overview.stepMfa",
      body: "overview.stepMfaBody",
      to: "/security",
      action: "security.mfaEnable",
    },
    {
      id: "app",
      done: deviceList.some((device) => device.platform !== "web"),
      icon: Monitor,
      title: "overview.stepApp",
      body: "overview.stepAppBody",
      to: "/devices",
      action: "overview.stepAppAction",
    },
    {
      id: "sync",
      done: records > 0,
      icon: FileLock2,
      title: "overview.stepSync",
      body: "overview.stepSyncBody",
      to: "/vaults",
      action: "nav.vaults",
    },
  ];
  const completed = steps.filter((step) => step.done).length;
  const showChecklist = loaded && completed < steps.length;

  return (
    <>
      <PageHeader
        title={t("overview.title")}
        description={t("overview.greeting", { email: account.user.email })}
        action={
          <>
            <Button icon={<Users />} onClick={() => navigate("/teams?new=1")}>
              {t("teams.create")}
            </Button>
            <Button variant="primary" icon={<Plus />} onClick={() => navigate("/vaults?new=1")}>
              {t("vaults.create")}
            </Button>
          </>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat
          label={t("overview.yourVaults")}
          icon={<Database />}
          loading={vaults.loading}
          value={formatNumber(vaultList.length, locale)}
          hint={t("vaults.storage", { size: formatBytes(bytes) })}
        />
        <Stat
          label={t("overview.encryptedRecords")}
          icon={<FileLock2 />}
          loading={vaults.loading}
          value={formatNumber(records, locale)}
          hint={t("overview.encryptedHint")}
        />
        <Stat
          label={t("overview.yourTeams")}
          icon={<Users />}
          loading={teams.loading}
          value={formatNumber(teamList.length, locale)}
        />
        <Stat
          label={t("overview.yourDevices")}
          icon={<Monitor />}
          loading={devices.loading}
          value={formatNumber(deviceList.length, locale)}
        />
      </div>

      {showChecklist ? (
        <Panel className="mt-6">
          <PanelHeader
            title={t("overview.checklistTitle")}
            description={t("overview.checklistBody")}
            action={
              <Badge tone="accent">
                {t("overview.checklistProgress", { done: completed, total: steps.length })}
              </Badge>
            }
          />
          <div className="h-1 bg-raised" aria-hidden>
            <div
              className="h-full bg-teal transition-[width] duration-500"
              style={{ width: `${(completed / steps.length) * 100}%` }}
            />
          </div>
          <ol className="grid divide-y divide-line-soft md:grid-cols-2 md:divide-x md:divide-y-0 xl:grid-cols-4">
            {steps.map((step) => (
              <li key={step.id} className="flex flex-col gap-3 px-5 py-4">
                <div className="flex items-center gap-2.5">
                  <span
                    className={cn(
                      "grid size-7 shrink-0 place-items-center rounded-full border",
                      step.done ? "border-ok/40 bg-ok/10 text-ok" : "border-border bg-raised text-fg3",
                    )}
                  >
                    {step.done ? <Check className="size-3.5" /> : <step.icon className="size-3.5" />}
                  </span>
                  <p
                    className={cn(
                      "text-[13px] font-medium",
                      step.done ? "text-fg3 line-through" : "text-foreground",
                    )}
                  >
                    {t(step.title)}
                  </p>
                </div>
                <p className="flex-1 text-[12.5px] leading-relaxed text-fg3">{t(step.body)}</p>
                {!step.done ? (
                  <Link
                    to={step.to}
                    className={cn(buttonVariants({ variant: "outline", size: "sm" }), "self-start")}
                  >
                    {t(step.action)}
                    <ArrowRight />
                  </Link>
                ) : null}
              </li>
            ))}
          </ol>
        </Panel>
      ) : null}

      <div className="mt-6 grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <div className="space-y-6">
          <Panel>
            <PanelHeader
              title={t("overview.yourVaults")}
              action={
                <Link to="/vaults" className={buttonVariants({ variant: "ghost", size: "sm" })}>
                  {t("overview.viewAll")}
                  <ArrowRight />
                </Link>
              }
            />
            {vaultList.length === 0 ? (
              <p className="px-5 py-6 text-[13px] text-fg3">{t("vaults.empty")}</p>
            ) : (
              <ul className="divide-y divide-line-soft">
                {vaultList.slice(0, 6).map((vault) => (
                  <li key={vault.id}>
                    <Link
                      to="/vaults"
                      className="flex items-center justify-between gap-4 px-5 py-3 transition-colors hover:bg-raised/50"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <span className="grid size-8 shrink-0 place-items-center rounded-lg border border-border bg-raised">
                          <Database className="size-4 text-fg3" />
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-[13px] font-medium text-foreground">{vault.name}</p>
                          <p className="mt-0.5 text-[12px] text-fg3">
                            {t((vault.itemCount ?? 0) === 1 ? "vaults.recordsOne" : "vaults.records", {
                              count: formatNumber(vault.itemCount ?? 0, locale),
                            })}
                            {" · "}
                            {formatRelative(vault.updatedAt, locale)}
                          </p>
                        </div>
                      </div>
                      <Badge tone={vault.kind === "team" ? "accent" : "neutral"}>
                        {vault.kind === "team" ? t("vaults.team") : t("vaults.personal")}
                      </Badge>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          <Panel>
            <PanelHeader title={t("overview.connectTitle")} description={t("overview.connectBody")} />
            <div className="px-5 py-4">
              <CopyField value={serverUrl} label={t("overview.connectUrlLabel")} />
            </div>
          </Panel>
        </div>

        <div className="space-y-6">
          <Panel>
            <PanelHeader title={t("overview.securityTitle")} />
            <DataList
              rows={[
                {
                  label: t("common.email"),
                  value: account.user.emailVerified ? (
                    <Badge tone="ok">{t("account.emailVerified")}</Badge>
                  ) : (
                    <Badge tone="warn">{t("account.emailUnverified")}</Badge>
                  ),
                },
                {
                  label: t("security.mfaTitle"),
                  value: account.mfaEnabled ? (
                    <Badge tone="ok">{t("overview.on")}</Badge>
                  ) : (
                    <Badge tone="warn">{t("overview.off")}</Badge>
                  ),
                },
                {
                  label: t("common.role"),
                  value: account.user.role === "admin" ? t("admin.roleAdmin") : t("teams.roleMember"),
                },
              ]}
            />
          </Panel>

          <Panel>
            <PanelHeader
              title={t("overview.yourTeams")}
              action={
                <Link to="/teams" className={buttonVariants({ variant: "ghost", size: "sm" })}>
                  {t("overview.viewAll")}
                  <ArrowRight />
                </Link>
              }
            />
            {teamList.length === 0 ? (
              <p className="px-5 py-6 text-[13px] text-fg3">{t("teams.empty")}</p>
            ) : (
              <ul className="divide-y divide-line-soft">
                {teamList.map((team) => (
                  <li key={team.id} className="flex items-center justify-between gap-4 px-5 py-3">
                    <p className="truncate text-[13px] font-medium text-foreground">{team.name}</p>
                    <span className="shrink-0 text-[12px] text-fg3">
                      {t(team.members === 1 ? "teams.memberCountOne" : "teams.memberCount", {
                        count: team.members,
                      })}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      </div>
    </>
  );
}
