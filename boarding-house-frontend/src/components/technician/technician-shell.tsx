"use client";
import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import {
  Bell,
  Boxes,
  CalendarDays,
  ChartNoAxesCombined,
  ClipboardList,
  LayoutDashboard,
  PackageCheck,
  ShieldAlert,
  Stethoscope,
  UserRound,
  Wrench,
} from "lucide-react";
import { useAuth } from "@/providers/auth-provider";
import { roleHome } from "@/types/auth";
import { StaffShell } from "@/components/shared/staff-shell";
const nav = [
  ["Tổng quan", "/technician/dashboard", LayoutDashboard],
  ["Công việc", "/technician/tasks", ClipboardList],
  ["Lịch làm việc", "/technician/calendar", CalendarDays],
  ["Khẩn cấp", "/technician/emergency", ShieldAlert],
  ["Bảo trì định kỳ", "/technician/preventive-maintenance", Stethoscope],
  ["Thiết bị", "/technician/assets", Wrench],
  ["Vật tư", "/technician/materials", Boxes],
  ["Yêu cầu vật tư", "/technician/material-requests", PackageCheck],
  ["Thông báo", "/technician/notifications", Bell],
  ["Hiệu suất", "/technician/performance", ChartNoAxesCombined],
  ["Tài khoản", "/technician/account", UserRound],
] as const;

const groups = [
  { name: "Tổng quan", items: nav.slice(0, 1) },
  { name: "Công việc kỹ thuật", items: nav.slice(1, 5) },
  { name: "Tài sản và vật tư", items: nav.slice(5, 8) },
  { name: "Thông tin và tài khoản", items: nav.slice(8) },
];
export function TechnicianShell({ children }: { children: React.ReactNode }) {
  const { user, isBootstrapping } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  useEffect(() => {
    if (isBootstrapping) return;
    if (!user)
      router.replace("/login?redirect=" + encodeURIComponent(pathname));
    else if (user.activeRole !== "TECHNICIAN")
      router.replace(roleHome[user.activeRole]);
  }, [isBootstrapping, pathname, router, user]);
  if (isBootstrapping || !user || user.activeRole !== "TECHNICIAN")
    return (
      <div className="grid min-h-screen place-items-center bg-background text-sm text-muted-foreground">
        Đang mở cổng kỹ thuật…
      </div>
    );
  return (
    <StaffShell
      groups={groups}
      home="/technician/dashboard"
      roleName="Nhân viên kỹ thuật"
    >
      {children}
    </StaffShell>
  );
}
