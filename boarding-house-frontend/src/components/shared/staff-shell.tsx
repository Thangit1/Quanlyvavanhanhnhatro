"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  Building2,
  ChevronLeft,
  ChevronRight,
  Menu,
  X,
  type LucideIcon,
} from "lucide-react";
import {
  CommunicationBell,
  CommunicationBadge,
} from "@/components/shared/communication-bell";
import { AdminUserMenu } from "@/components/admin/admin-user-menu";
export type StaffNavGroup = {
  readonly name: string;
  readonly items: readonly (readonly [string, string, LucideIcon])[];
};
/** Visual structure follows AdminShell; role wrappers retain their existing access checks and scope. */
export function StaffShell({
  groups,
  home,
  roleName,
  filters,
  children,
}: {
  groups: readonly StaffNavGroup[];
  home: string;
  roleName: string;
  filters?: ReactNode;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const base = home.slice(0, home.lastIndexOf("/"));
  const [menu, setMenu] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const drawer = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (menu) drawer.current?.showModal();
    else drawer.current?.close();
  }, [menu]);
  const title = pathname.endsWith("/change-password")
    ? "Đổi mật khẩu"
    : pathname.endsWith("/account")
      ? "Thông tin cá nhân"
      : (groups
          .flatMap((g) => g.items)
          .filter(
            ([, href]) =>
              pathname === href ||
              (href !== home && pathname.startsWith(href + "/")),
          )
          .sort((a, b) => b[1].length - a[1].length)[0]?.[0] ?? roleName);
  function navigation(compact: boolean) {
    const paths = groups
      .flatMap((g) => g.items.map(([, href]) => href))
      .filter((href) => !/[?#]/.test(href));
    const activePath = paths
      .filter(
        (href) =>
          pathname === href ||
          (href !== home && pathname.startsWith(href + "/")),
      )
      .sort((a, b) => b.length - a.length)[0];
    return (
      <nav aria-label={`Điều hướng ${roleName}`} className="space-y-5">
        {groups.map((group) => (
          <section key={group.name}>
            <p
              className={`mb-2 px-3 text-[10px] font-bold uppercase tracking-widest text-muted-foreground ${compact ? "sr-only" : ""}`}
            >
              {group.name}
            </p>
            <div className="space-y-1">
              {group.items.map(([label, href, Icon]) => (
                <Link
                  key={href}
                  title={compact ? label : undefined}
                  aria-label={compact ? label : undefined}
                  aria-current={href === activePath ? "page" : undefined}
                  href={href}
                  onClick={() => setMenu(false)}
                  className={`flex min-h-10 items-center gap-3 rounded-lg px-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-2 transition focus-visible:ring-2 focus-visible:ring-ring ${href === activePath ? "bg-accent text-link" : "text-secondary-foreground hover:bg-muted"}`}
                >
                  <Icon aria-hidden className="size-4.5 shrink-0" />
                  {!compact && <span>{label}</span>}
                  {!compact && href === "/technician/notifications" && (
                    <CommunicationBadge className="ml-auto" />
                  )}
                </Link>
              ))}
            </div>
          </section>
        ))}
      </nav>
    );
  }
  return (
    <div className="min-h-screen bg-background">
      <a
        href="#page-content"
        className="sr-only z-50 rounded bg-card p-3 focus:not-sr-only focus:fixed"
      >
        Đến nội dung chính
      </a>
      <aside
        className={`fixed inset-y-0 left-0 z-30 hidden flex-col border-r border-border bg-card lg:flex ${collapsed ? "w-20" : "w-64"}`}
      >
        <Link
          href={home}
          aria-label="SmartHome AI — Tổng quan"
          className="flex h-20 shrink-0 items-center gap-3 px-5"
        >
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary hover:bg-primary-hover text-white">
            <Building2 className="size-6" />
          </span>
          {!collapsed && (
            <span className="text-lg font-extrabold text-foreground">
              SmartHome <span className="text-link">AI</span>
            </span>
          )}
        </Link>
        <div className="flex-1 overflow-y-auto px-3 pb-5">
          {navigation(collapsed)}
        </div>
        <button
          aria-label={collapsed ? "Mở rộng sidebar" : "Thu gọn sidebar"}
          aria-expanded={!collapsed}
          onClick={() => setCollapsed(!collapsed)}
          className="m-3 flex min-h-10 items-center justify-center gap-2 rounded-lg border text-sm text-muted-foreground"
        >
          {collapsed ? (
            <ChevronRight className="size-4" />
          ) : (
            <>
              <ChevronLeft className="size-4" />
              Thu gọn
            </>
          )}
        </button>
      </aside>
      <dialog
        ref={drawer}
        onCancel={() => setMenu(false)}
        onClose={() => setMenu(false)}
        onClick={(e) => {
          if (e.target === drawer.current) setMenu(false);
        }}
        aria-label="Menu quản trị"
        className="fixed inset-y-0 left-0 m-0 h-dvh max-h-dvh w-72 max-w-[85vw] border-0 bg-card p-0 shadow-2xl backdrop:bg-slate-950/40"
      >
        <div className="flex items-center justify-between border-b p-5 font-bold">
          SmartHome AI
          <button
            autoFocus
            aria-label="Đóng menu"
            onClick={() => setMenu(false)}
            className="rounded-lg p-2"
          >
            <X />
          </button>
        </div>
        <div className="h-[calc(100dvh-85px)] overflow-y-auto p-4">
          {navigation(false)}
        </div>
      </dialog>
      <div className={collapsed ? "lg:pl-20" : "lg:pl-64"}>
        <header className="sticky top-0 z-20 border-b border-border bg-card backdrop-blur">
          <div className="flex min-h-20 items-center gap-3 px-4 sm:px-6">
            <button
              aria-label="Mở menu"
              aria-expanded={menu}
              onClick={() => setMenu(true)}
              className="grid size-10 shrink-0 place-items-center rounded-lg hover:bg-muted lg:hidden"
            >
              <Menu />
            </button>
            <div className="min-w-0 flex-1">
              <nav
                aria-label="Breadcrumb"
                className="mb-1 flex items-center gap-1 text-xs text-muted-foreground"
              >
                <Link href={home}>{roleName}</Link>
                <ChevronRight className="size-3" />
                <span aria-current="page" className="truncate">
                  {title}
                </span>
              </nav>
              <p className="truncate font-semibold text-foreground">{title}</p>
            </div>
            {filters && <div className="hidden md:block">{filters}</div>}
            <CommunicationBell />
            <AdminUserMenu
              profileHref={`${base}/account`}
              passwordHref={`${base}/account/change-password`}
            />
          </div>
          {filters && (
            <div className="border-t px-4 py-2 md:hidden">{filters}</div>
          )}
        </header>
        <div id="page-content">{children}</div>
      </div>
    </div>
  );
}
