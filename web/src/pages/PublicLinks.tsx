import { useState } from "react";
import { Check, Copy, Link2, Lock } from "lucide-react";
import { toast } from "sonner";

import {
  Badge,
  Button,
  Dialog,
  EmptyState,
  LoadingBlock,
  Notice,
  PageHeader,
  Panel,
  PanelHeader,
  useCopy,
} from "@/components/kit";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { formatDateTime, formatRelative } from "@/lib/format";
import { useAction, useAsync, useDocumentTitle } from "@/lib/hooks";
import { useI18n } from "@/lib/i18n";
import type { PublicLink } from "@/lib/types";
import { cn } from "@/lib/utils";

/** Links expiring within this window are flagged so they can be re-shared in time. */
const SOON_MS = 24 * 60 * 60 * 1000;

export function PublicLinks() {
  const { t, locale } = useI18n();
  const { config } = useAuth();
  useDocumentTitle(t("links.title"), config?.serverName);

  const links = useAsync((signal) => api.get<{ links: PublicLink[] }>("/v1/public-links", { signal }), []);
  const { run, pending, error, reset } = useAction();
  const [revoking, setRevoking] = useState<PublicLink | null>(null);
  const list = links.data?.links ?? [];

  const revoke = async (link: PublicLink) => {
    const removed = await run(() => api.delete(`/v1/public-links/${encodeURIComponent(link.id)}`));
    if (removed === undefined) return;
    setRevoking(null);
    toast.success(t("links.revoked"));
    links.reload();
  };

  return (
    <>
      <PageHeader title={t("links.title")} description={t("links.subtitle")} />

      {links.error ? (
        <Notice tone="danger" className="mb-4">
          {links.error}
        </Notice>
      ) : null}

      <Panel>
        <PanelHeader
          title={t("links.active")}
          description={t("links.zeroKnowledge")}
          action={<Badge tone="neutral">{list.length}</Badge>}
        />
        {links.loading ? (
          <LoadingBlock />
        ) : list.length === 0 ? (
          <EmptyState icon={<Link2 />} title={t("links.empty")}>
            {t("links.emptyBody")}
          </EmptyState>
        ) : (
          <ul className="divide-y divide-line-soft">
            {list.map((link) => (
              <LinkRow key={link.id} link={link} locale={locale} onRevoke={() => setRevoking(link)} />
            ))}
          </ul>
        )}
      </Panel>

      <div className="mt-4 flex items-start gap-2.5 px-1 text-[12.5px] leading-relaxed text-fg3">
        <Lock className="mt-0.5 size-3.5 shrink-0" aria-hidden />
        <p>{t("links.keyNote")}</p>
      </div>

      <Dialog
        open={Boolean(revoking)}
        onClose={() => {
          setRevoking(null);
          reset();
        }}
        tone="danger"
        title={t("links.revoke")}
        description={t("links.revokeBody")}
        footer={
          <>
            <Button onClick={() => setRevoking(null)}>{t("common.cancel")}</Button>
            <Button variant="danger" loading={pending} onClick={() => revoking && void revoke(revoking)}>
              {t("links.revoke")}
            </Button>
          </>
        }
      >
        {error ? <Notice tone="danger">{error}</Notice> : null}
        {revoking ? (
          <code className="block truncate rounded-md border border-border bg-ink px-3 py-2 font-mono text-[12px] text-fg2">
            {revoking.url}
          </code>
        ) : null}
      </Dialog>
    </>
  );
}

function LinkRow({ link, locale, onRevoke }: { link: PublicLink; locale: string; onRevoke(): void }) {
  const { t } = useI18n();
  const { copied, copy } = useCopy();
  const expiresSoon = Date.parse(link.expiresAt) - Date.now() < SOON_MS;

  return (
    <li className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center">
      <span className="hidden size-9 shrink-0 place-items-center rounded-lg border border-border bg-raised sm:grid">
        <Link2 className="size-4 text-fg3" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate font-mono text-[12.5px] text-foreground">{link.url}</p>
        <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-fg3">
          <span>
            {t("common.created")} {formatRelative(link.createdAt, locale)}
          </span>
          <span aria-hidden>·</span>
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                className={cn("cursor-default rounded", expiresSoon ? "text-warn" : undefined)}
              >
                {t("links.expires", { when: formatRelative(link.expiresAt, locale) })}
              </button>
            </TooltipTrigger>
            <TooltipContent>{formatDateTime(link.expiresAt, locale)}</TooltipContent>
          </Tooltip>
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <Button
          size="sm"
          onClick={() => void copy(link.url)}
          icon={copied ? <Check className="text-ok" /> : <Copy />}
        >
          {copied ? t("common.copied") : t("common.copy")}
        </Button>
        <Button size="sm" variant="danger" onClick={onRevoke}>
          {t("links.revoke")}
        </Button>
      </div>
    </li>
  );
}
