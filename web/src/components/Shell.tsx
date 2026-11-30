import { useEffect, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import {
  ChevronsUpDown,
  History,
  KeyRound,
  LogOut,
  Megaphone,
  Search,
  Shield,
  UserCircle,
} from "lucide-react";

import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Separator } from "@/components/ui/separator";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarRail,
  SidebarTrigger,
  useSidebar,
} from "@/components/ui/sidebar";
import { useAuth } from "@/lib/auth";
import { initials, personLabel } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { locate, visibleGroups } from "@/lib/nav";
import { CommandMenu } from "./CommandMenu";
import { Badge, Button, cx, Notice } from "./kit";
import { Wordmark } from "./Wordmark";

export function Shell() {
  const { account } = useAuth();
  if (!account) return null;
  return (
    <SidebarProvider>
      <AppSidebar />
      <SidebarInset className="min-w-0">
        <ShellBody />
      </SidebarInset>
    </SidebarProvider>
  );
}

function AppSidebar() {
  const { t } = useI18n();
  const { account, config } = useAuth();
  const location = useLocation();
  const { isMobile, setOpenMobile } = useSidebar();

  // A route change on a phone closes the drawer instead of leaving it over
  // the page the person just opened.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the pathname is the trigger, not a value read inside
  useEffect(() => {
    if (isMobile) setOpenMobile(false);
  }, [location.pathname]);

  if (!account) return null;
  const isAdmin = account.user.role === "admin";
  const serverName = config?.serverName ?? account.deployment.serverName;

  return (
    <Sidebar collapsible="icon" variant="inset">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" asChild tooltip={serverName}>
              <Link to="/">
                <Wordmark name={serverName} />
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>

      <SidebarContent>
        {visibleGroups(isAdmin).map((group) => (
          <SidebarGroup key={group.id}>
            <SidebarGroupLabel className="label-caps">{t(group.labelKey)}</SidebarGroupLabel>
            <SidebarMenu>
              {group.items.map((item) => {
                const active = item.end
                  ? location.pathname === item.to
                  : location.pathname === item.to || location.pathname.startsWith(`${item.to}/`);
                return (
                  <SidebarMenuItem key={item.to}>
                    <SidebarMenuButton
                      asChild
                      isActive={active}
                      tooltip={t(item.labelKey)}
                      className={cx(
                        "text-[13px]",
                        // A teal icon on the raised background marks the current
                        // page; it reads the same expanded and collapsed, without
                        // a bar clipped by the rounded corner.
                        active && "[&>svg]:text-teal",
                      )}
                    >
                      <NavLink to={item.to} end={item.end}>
                        <item.icon />
                        <span>{t(item.labelKey)}</span>
                      </NavLink>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                );
              })}
            </SidebarMenu>
          </SidebarGroup>
        ))}
      </SidebarContent>

      <SidebarFooter>
        <UserMenu />
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}

function UserMenu() {
  const { t } = useI18n();
  const { account, signOut } = useAuth();
  const navigate = useNavigate();
  const { isMobile } = useSidebar();
  if (!account) return null;
  const isAdmin = account.user.role === "admin";

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <SidebarMenuButton
              size="lg"
              className="data-[state=open]:bg-sidebar-accent data-[state=open]:text-sidebar-accent-foreground"
            >
              <Avatar className="size-8 rounded-lg border border-border">
                <AvatarFallback className="rounded-lg bg-raised font-mono text-[11px] font-semibold text-teal">
                  {initials(account.user)}
                </AvatarFallback>
              </Avatar>
              <span className="grid min-w-0 flex-1 text-left leading-tight">
                <span className="truncate text-[13px] font-medium text-foreground">
                  {personLabel(account.user)}
                </span>
                <span className="truncate text-[11.5px] text-fg3">
                  {isAdmin ? t("admin.roleAdmin") : account.user.email}
                </span>
              </span>
              <ChevronsUpDown className="ml-auto size-4 text-fg3" />
            </SidebarMenuButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            className="min-w-56 rounded-lg"
            side={isMobile ? "bottom" : "right"}
            align="end"
            sideOffset={6}
          >
            <DropdownMenuLabel className="font-normal">
              <span className="block truncate text-[13px] font-medium text-foreground">
                {personLabel(account.user)}
              </span>
              <span className="block truncate text-[12px] text-fg3">{account.user.email}</span>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuItem onSelect={() => navigate("/account")}>
                <UserCircle />
                {t("nav.profile")}
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => navigate("/security")}>
                <KeyRound />
                {t("nav.security")}
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => navigate("/activity")}>
                <History />
                {t("nav.activity")}
              </DropdownMenuItem>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => void signOut()}>
              <LogOut />
              {t("auth.signOut")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}

function ShellBody() {
  const { t } = useI18n();
  const { account, config } = useAuth();
  const location = useLocation();
  const [paletteOpen, setPaletteOpen] = useState(false);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() === "k" && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        setPaletteOpen((open) => !open);
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  if (!account) return null;
  const where = locate(location.pathname);
  const announcement = account.deployment.announcement;
  const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);

  return (
    <>
      <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center gap-2 border-b border-line-soft bg-background/90 px-3 backdrop-blur supports-[backdrop-filter]:bg-background/75 sm:px-4 md:rounded-t-xl">
        <SidebarTrigger className="-ml-1 text-fg2" aria-label={t("nav.toggleSidebar")} />
        <Separator orientation="vertical" className="mr-1 data-[orientation=vertical]:h-4" />
        <Breadcrumb className="min-w-0 flex-1">
          <BreadcrumbList className="flex-nowrap text-[13px]">
            {where ? (
              <>
                <BreadcrumbItem className="hidden sm:inline-flex">{t(where.group.labelKey)}</BreadcrumbItem>
                <BreadcrumbSeparator className="hidden sm:inline-flex" />
                <BreadcrumbItem className="min-w-0">
                  <BreadcrumbPage className="truncate">{t(where.item.labelKey)}</BreadcrumbPage>
                </BreadcrumbItem>
              </>
            ) : null}
          </BreadcrumbList>
        </Breadcrumb>
        <Button
          variant="secondary"
          size="sm"
          onClick={() => setPaletteOpen(true)}
          className="h-8 gap-2 text-fg3 hover:text-foreground sm:w-56 sm:justify-start"
          aria-label={t("command.open")}
          aria-keyshortcuts={isMac ? "Meta+K" : "Control+K"}
        >
          <Search />
          <span className="hidden sm:inline">{t("command.placeholderShort")}</span>
          <kbd className="pointer-events-none ml-auto hidden h-5 items-center gap-0.5 rounded border border-border bg-ink px-1.5 font-mono text-[10.5px] text-fg3 sm:inline-flex">
            {isMac ? "⌘" : "Ctrl"} K
          </kbd>
        </Button>
        {account.user.role === "admin" ? (
          <Badge tone="accent" className="hidden md:inline-flex">
            <Shield className="size-3" />
            {t("admin.roleAdmin")}
          </Badge>
        ) : null}
      </header>

      <main className="flex-1 px-4 py-6 sm:px-8 sm:py-8">
        <div className="mx-auto w-full max-w-6xl">
          {config?.maintenanceMode ? (
            <Notice tone="warn" className="mb-6" title={t("status.maintenance")}>
              {config.maintenanceMessage || null}
            </Notice>
          ) : null}
          {announcement ? (
            <div
              role="status"
              className={cx(
                "mb-6 flex items-start gap-3 rounded-lg border px-4 py-3 text-[13px] leading-relaxed",
                announcement.tone === "warn" ? "border-warn/35 bg-warn/8" : "border-teal/30 bg-teal/6",
              )}
            >
              <Megaphone
                className={cx(
                  "mt-0.5 size-4 shrink-0",
                  announcement.tone === "warn" ? "text-warn" : "text-teal",
                )}
              />
              <p className="min-w-0 text-fg2">{announcement.message}</p>
            </div>
          ) : null}
          {/* canSync is the server's effective policy, which also covers
              domain sign-up, not only the explicit setting. */}
          {!account.entitlements.canSync && !account.user.emailVerified ? (
            <Notice tone="warn" className="mb-6">
              <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                {t("overview.securityEmailUnverified")}
                <NavLink to="/account" className="font-medium text-teal underline-offset-2 hover:underline">
                  {t("account.resendVerification")}
                </NavLink>
              </span>
            </Notice>
          ) : null}
          <Outlet />
        </div>
      </main>

      <CommandMenu open={paletteOpen} onOpenChange={setPaletteOpen} />
    </>
  );
}

/** Sign-in, sign-up and the other pages that exist before there is a session. */
export function AuthLayout({
  title,
  subtitle,
  children,
  footer,
  wide,
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  wide?: boolean;
}) {
  const { config } = useAuth();
  const { t } = useI18n();

  return (
    <div className="relative flex min-h-full flex-col items-center justify-center px-5 py-12">
      {/* A faint grid, so the sign-in page has a sense of place without an
          illustration or a gradient. */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 [mask-image:radial-gradient(ellipse_at_center,black_20%,transparent_70%)] opacity-40"
        style={{
          backgroundImage:
            "linear-gradient(var(--color-line-soft) 1px, transparent 1px), linear-gradient(90deg, var(--color-line-soft) 1px, transparent 1px)",
          backgroundSize: "32px 32px",
        }}
      />
      <div className={cx("relative w-full", wide ? "max-w-2xl" : "max-w-md")}>
        <div className="mb-8 flex flex-col items-center gap-3 text-center">
          <Wordmark name={config?.serverName ?? "Ravelon Sync"} large />
          <Badge tone="neutral">
            <Shield className="size-3" />
            {t("brand.tagline")}
          </Badge>
        </div>

        <div className="animate-rise overflow-hidden rounded-xl border border-border bg-card shadow-xl shadow-black/30">
          <div className="border-b border-line-soft px-6 py-5">
            <h1 className="text-lg font-semibold tracking-[-0.01em] text-foreground">{title}</h1>
            {subtitle ? <p className="mt-1.5 text-[13px] leading-relaxed text-fg2">{subtitle}</p> : null}
          </div>
          <div className="px-6 py-6">{children}</div>
        </div>

        {footer ? <div className="mt-5 text-center text-[13px] text-fg2">{footer}</div> : null}

        {config?.maintenanceMode ? (
          <Notice tone="warn" className="mt-5">
            {config.maintenanceMessage || t("status.maintenance")}
          </Notice>
        ) : null}
      </div>
    </div>
  );
}

export function AuthFooterLink({ children, onClick }: { children: React.ReactNode; onClick(): void }) {
  return (
    <Button variant="ghost" size="sm" onClick={onClick}>
      {children}
    </Button>
  );
}
