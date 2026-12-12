"use client";
import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import {
  Bell,
  BookOpen,
  Building2,
  CalendarClock,
  ChartNoAxesCombined,
  CircleDollarSign,
  FileCheck2,
  FileSpreadsheet,
  Landmark,
  LayoutDashboard,
  ReceiptText,
  ShieldCheck,
  UsersRound,
  WalletCards,
} from "lucide-react";
import { useAuth } from "@/providers/auth-provider";
import { roleHome } from "@/types/auth";
import { StaffShell } from "@/components/shared/staff-shell";
import {
  AccountantScopeProvider,
  useAccountantScope,
} from "./accountant-scope";
const groups = [
  {
    name: "Tổng quan",
    items: [["Bảng điều khiển", "/accountant/dashboard", LayoutDashboard]],
  },
  {
    name: "Thu tiền",
    items: [
      ["Hóa đơn", "/accountant/invoices", ReceiptText],
      ["Thanh toán", "/accountant/payments", CircleDollarSign],
      ["Minh chứng CK", "/accountant/payment-proofs", FileCheck2],
      ["Biên lai", "/accountant/receipts", FileSpreadsheet],
      ["Khoản thu khác", "/accountant/other-income", WalletCards],
    ],
  },
  {
    name: "Công nợ & tiền cọc",
    items: [
      ["Công nợ", "/accountant/debts", UsersRound],
      ["Tiền cọc", "/accountant/deposits", WalletCards],
      ["Trả phòng & quyết toán", "/accountant/checkouts", CalendarClock],
      ["Thông báo & Công việc", "/accountant/notifications", Bell],
    ],
  },
  {
    name: "Chi & đối soát",
    items: [
      ["Phiếu chi", "/accountant/payment-vouchers", FileSpreadsheet],
      ["Chi phí", "/accountant/expenses", Building2],
      ["Đối soát", "/accountant/reconciliation", ShieldCheck],
    ],
  },
  {
    name: "Sổ & báo cáo",
    items: [
      ["Sổ quỹ", "/accountant/cashbook", BookOpen],
      ["Sổ ngân hàng", "/accountant/bankbook", Landmark],
      ["Dòng tiền", "/accountant/cash-flow", ChartNoAxesCombined],
      ["Kỳ kế toán", "/accountant/periods", CalendarClock],
      ["Báo cáo", "/accountant/reports", FileSpreadsheet],
    ],
  },
] as const;

export function AccountantShell({ children }: { children: React.ReactNode }) {
  const { user, isBootstrapping } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  useEffect(() => {
    if (isBootstrapping) return;
    if (!user)
      router.replace("/login?redirect=" + encodeURIComponent(pathname));
    else if (user.activeRole !== "ACCOUNTANT")
      router.replace(roleHome[user.activeRole]);
  }, [isBootstrapping, pathname, router, user]);
  if (isBootstrapping || !user || user.activeRole !== "ACCOUNTANT")
    return (
      <div className="grid min-h-screen place-items-center bg-background text-sm text-muted-foreground">
        Đang mở cổng kế toán…
      </div>
    );
  return (
    <AccountantScopeProvider>
      <StaffShell
        groups={groups}
        home="/accountant/dashboard"
        roleName="Kế toán"
        filters={<Filters />}
      >
        {children}
      </StaffShell>
    </AccountantScopeProvider>
  );
}
function Filters() {
  const scope = useAccountantScope();
  return (
    <div className="flex min-w-0 flex-wrap items-end gap-3">
      <label className="block min-w-0 text-xs font-medium text-muted-foreground">
        Khu trọ
        <select
          aria-label="Khu trọ"
          value={scope.propertyId ?? ""}
          onChange={(e) =>
            scope.setPropertyId(
              e.target.value ? Number(e.target.value) : undefined,
            )
          }
          className="mt-1 block w-full max-w-64 rounded-lg border border-input bg-card px-3 py-2 text-sm text-foreground"
        >
          <option value="">Tất cả khu trọ</option>
          {scope.properties.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </label>
      <label className="block min-w-0 text-xs font-medium text-muted-foreground">
        Kỳ kế toán
        <input
          aria-label="Kỳ kế toán"
          type="month"
          value={scope.period}
          onChange={(e) => scope.setPeriod(e.target.value)}
          className="mt-1 block w-full min-w-0 rounded-lg border border-input bg-card px-3 py-2 text-sm text-foreground"
        />
      </label>
    </div>
  );
}
