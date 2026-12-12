"use client";

import Link from "next/link";
import { ChevronDown } from "lucide-react";
import {
  settingNavigation,
  type SettingNavItem,
} from "@/constants/setting-groups";
import type { SettingSection } from "@/types/admin-setting";

/** Nhóm mục cài đặt theo việc chủ nhà cần làm (thay vì một danh sách 15 mục phẳng). */
export const SETTING_GROUPS: { title: string; sections: SettingSection[] }[] = [
  {
    title: "Chung",
    sections: ["overview", "profile", "general", "organization"],
  },
  {
    title: "Nhà trọ & cho thuê",
    sections: ["properties", "rental", "contracts"],
  },
  { title: "Tiền & hóa đơn", sections: ["billing", "utilities", "payments"] },
  {
    title: "Thông báo & kết nối",
    sections: ["notifications", "integrations", "ai"],
  },
  { title: "Hệ thống", sections: ["security", "audit-logs"] },
];

export const settingHref = (section: SettingSection) =>
  section === "overview" ? "/admin/settings" : `/admin/settings/${section}`;

/** Các nhóm và mục người dùng hiện tại được xem (mục chỉ dành cho chủ nhà bị ẩn với vai trò khác). */
export function visibleGroups(isOwner: boolean) {
  return SETTING_GROUPS.map((group) => ({
    title: group.title,
    items: group.sections
      .map((section) =>
        settingNavigation.find((item) => item.section === section),
      )
      .filter(
        (item): item is SettingNavItem =>
          !!item && (isOwner || !item.ownerOnly),
      ),
  })).filter((group) => group.items.length > 0);
}

export function SettingsNavigation({
  section,
  isOwner,
}: {
  section: SettingSection;
  isOwner: boolean;
}) {
  const groups = visibleGroups(isOwner);
  return (
    <>
      <label className="relative block lg:hidden">
        <span className="sr-only">Chọn mục cài đặt</span>
        <select
          value={section}
          onChange={(event) => {
            window.location.href = settingHref(
              event.target.value as SettingSection,
            );
          }}
          className="min-h-12 w-full appearance-none rounded-xl border border-input bg-card px-4 pr-10 text-sm font-semibold text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          {groups.map((group) => (
            <optgroup key={group.title} label={group.title}>
              {group.items.map((item) => (
                <option key={item.section} value={item.section}>
                  {item.label}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
        <ChevronDown className="pointer-events-none absolute right-3 top-3.5 size-5 text-muted-foreground" />
      </label>
      <aside className="hidden lg:block">
        <nav aria-label="Danh mục cài đặt" className="sticky top-24 space-y-5">
          {groups.map((group) => (
            <div key={group.title}>
              <p className="px-3 pb-1.5 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                {group.title}
              </p>
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active = item.section === section;
                  return (
                    <Link
                      key={item.section}
                      href={settingHref(item.section)}
                      title={item.description}
                      aria-current={active ? "page" : undefined}
                      className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors ${active ? "bg-accent font-semibold text-link" : "text-secondary-foreground hover:bg-muted"}`}
                    >
                      <Icon className="size-4 shrink-0" />
                      {item.label}
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>
      </aside>
    </>
  );
}
