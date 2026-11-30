import { useNavigate } from "react-router-dom";
import { Copy, Database, LogOut, Ticket, Users } from "lucide-react";
import { toast } from "sonner";

import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
  CommandShortcut,
} from "@/components/ui/command";
import { useAuth } from "@/lib/auth";
import { useI18n } from "@/lib/i18n";
import { visibleGroups } from "@/lib/nav";

/**
 * ⌘K: jump to any page or start a common task without the mouse.
 *
 * Tasks open their page with `?new=1`, which the page turns into its create
 * dialog, so the palette never duplicates a form.
 */
export function CommandMenu({ open, onOpenChange }: { open: boolean; onOpenChange(open: boolean): void }) {
  const { t } = useI18n();
  const { account, signOut } = useAuth();
  const navigate = useNavigate();
  if (!account) return null;
  const isAdmin = account.user.role === "admin";

  const run = (action: () => void) => {
    onOpenChange(false);
    action();
  };

  const copyServerUrl = async () => {
    try {
      await navigator.clipboard.writeText(window.location.origin);
      toast.success(t("command.serverUrlCopied"));
    } catch {
      toast.error(window.location.origin);
    }
  };

  return (
    <CommandDialog
      open={open}
      onOpenChange={onOpenChange}
      title={t("command.title")}
      description={t("command.description")}
      className="sm:max-w-xl"
    >
      <CommandInput placeholder={t("command.placeholder")} />
      <CommandList>
        <CommandEmpty>{t("command.empty")}</CommandEmpty>
        <CommandGroup heading={t("command.actions")}>
          <CommandItem value="new vault create" onSelect={() => run(() => navigate("/vaults?new=1"))}>
            <Database />
            {t("vaults.create")}
          </CommandItem>
          <CommandItem value="new team create" onSelect={() => run(() => navigate("/teams?new=1"))}>
            <Users />
            {t("teams.create")}
          </CommandItem>
          {isAdmin ? (
            <CommandItem
              value="invite user account"
              onSelect={() => run(() => navigate("/admin/invites?new=1"))}
            >
              <Ticket />
              {t("admin.inviteCreate")}
            </CommandItem>
          ) : null}
          <CommandItem value="copy server url connect" onSelect={() => run(() => void copyServerUrl())}>
            <Copy />
            {t("command.copyServerUrl")}
          </CommandItem>
        </CommandGroup>
        {visibleGroups(isAdmin).map((group) => (
          <CommandGroup key={group.id} heading={t(group.labelKey)}>
            {group.items.map((item) => (
              <CommandItem
                key={item.to}
                value={`${group.id} ${t(item.labelKey)} ${item.to}`}
                keywords={item.keywords}
                onSelect={() => run(() => navigate(item.to))}
              >
                <item.icon />
                {t(item.labelKey)}
                {group.id === "admin" ? <CommandShortcut>{t("nav.admin")}</CommandShortcut> : null}
              </CommandItem>
            ))}
          </CommandGroup>
        ))}
        <CommandSeparator />
        <CommandGroup>
          <CommandItem value="sign out log out" onSelect={() => run(() => void signOut())}>
            <LogOut />
            {t("auth.signOut")}
          </CommandItem>
        </CommandGroup>
      </CommandList>
    </CommandDialog>
  );
}
