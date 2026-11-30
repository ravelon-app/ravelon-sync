import {
  Database,
  History,
  KeyRound,
  LayoutGrid,
  Link2,
  Monitor,
  ScrollText,
  Server,
  Settings,
  Ticket,
  UserCircle,
  Users,
  type LucideIcon,
} from "lucide-react";

import type { TranslationKey } from "./i18n";

export interface NavItem {
  to: string;
  labelKey: TranslationKey;
  icon: LucideIcon;
  /** Extra words the command palette matches on. */
  keywords?: string[];
  end?: boolean;
}

export interface NavGroup {
  id: "workspace" | "account" | "admin";
  labelKey: TranslationKey;
  items: NavItem[];
  adminOnly?: boolean;
}

/**
 * The information architecture, in one place.
 *
 * The sidebar, the breadcrumb and the command palette all read this list, so
 * a page added here is reachable from all three at once.
 */
export const NAV_GROUPS: NavGroup[] = [
  {
    id: "workspace",
    labelKey: "nav.workspace",
    items: [
      { to: "/", labelKey: "nav.overview", icon: LayoutGrid, end: true, keywords: ["home", "dashboard"] },
      { to: "/vaults", labelKey: "nav.vaults", icon: Database, keywords: ["storage", "share"] },
      { to: "/teams", labelKey: "nav.teams", icon: Users, keywords: ["members", "invite"] },
      {
        to: "/devices",
        labelKey: "nav.devices",
        icon: Monitor,
        keywords: ["sessions", "computers", "agents"],
      },
      { to: "/links", labelKey: "nav.links", icon: Link2, keywords: ["public", "share"] },
    ],
  },
  {
    id: "account",
    labelKey: "nav.account",
    items: [
      {
        to: "/account",
        labelKey: "nav.profile",
        icon: UserCircle,
        keywords: ["email", "password", "export"],
      },
      { to: "/security", labelKey: "nav.security", icon: KeyRound, keywords: ["mfa", "2fa", "two-factor"] },
      { to: "/activity", labelKey: "nav.activity", icon: History, keywords: ["log", "history"] },
    ],
  },
  {
    id: "admin",
    labelKey: "nav.admin",
    adminOnly: true,
    items: [
      { to: "/admin", labelKey: "nav.adminUsers", icon: Users, end: true, keywords: ["accounts"] },
      { to: "/admin/invites", labelKey: "nav.adminInvites", icon: Ticket },
      { to: "/admin/vaults", labelKey: "nav.adminVaults", icon: Database },
      { to: "/admin/audit", labelKey: "nav.adminAudit", icon: ScrollText, keywords: ["log"] },
      {
        to: "/admin/settings",
        labelKey: "nav.adminSettings",
        icon: Settings,
        keywords: ["smtp", "registration"],
      },
      { to: "/admin/system", labelKey: "nav.adminSystem", icon: Server, keywords: ["health", "version"] },
    ],
  },
];

export function visibleGroups(isAdmin: boolean): NavGroup[] {
  return NAV_GROUPS.filter((group) => !group.adminOnly || isAdmin);
}

/** The group and item for a path, for the breadcrumb. */
export function locate(pathname: string): { group: NavGroup; item: NavItem } | null {
  let best: { group: NavGroup; item: NavItem } | null = null;
  for (const group of NAV_GROUPS) {
    for (const item of group.items) {
      const matches = item.end
        ? pathname === item.to
        : pathname === item.to || pathname.startsWith(`${item.to}/`);
      if (matches && (!best || item.to.length > best.item.to.length)) best = { group, item };
    }
  }
  return best;
}
