"use client";
import Link from "next/link";
import { useState } from "react";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Plus,
  Repeat2,
} from "lucide-react";
import { AdminShell } from "@/components/admin/admin-shell";
import {
  SummaryCard,
  LoadingSkeleton,
} from "@/components/shared/management-ui";
import { useMaintenanceOptions } from "@/hooks/use-admin-maintenance";
import { useScopedQuery } from "@/hooks/use-scoped-query";
import { useManagementProperty } from "@/providers/management-scope";
import { adminMaintenanceService } from "@/services/admin-maintenance.service";
import { preventiveMaintenanceService } from "@/services/preventive-maintenance.service";
import { apiErrorMessage } from "@/lib/api-error";
import {
  calendarOverdue,
  calendarRange,
  dateKey,
} from "@/lib/preventive-maintenance";
import { formatDate } from "@/lib/format";
import { PriorityBadge, StatusBadge } from "./maintenance-shared";
import { maintenanceStyles as styles } from "./maintenance-styles";

type Event = {
  key: string;
  title: string;
  property: string;
  room?: string;
  asset?: string;
  assignee?: string;
  date: string;
  time?: string;
  end?: string;
  status: string;
  priority: string;
  periodic: boolean;
  planned: boolean;
  href: string;
};
export function MaintenanceCalendar() {
  const [view, setView] = useState<"month" | "week" | "list">("month"),
    [date, setDate] = useState(new Date());
  const [propertyId, setProperty] = useManagementProperty(),
    [kind, setKind] = useState("");
  const options = useMaintenanceOptions(propertyId),
    days = calendarRange(date, view),
    from = dateKey(days[0]),
    to = dateKey(days.at(-1)!);
  const tasks = useScopedQuery({
    queryKey: ["maintenance-calendar", from, to],
    queryFn: () => adminMaintenanceService.calendar({ from, to }),
  });
  const plans = useScopedQuery({
    queryKey: ["preventive-plans", "calendar", from, to, propertyId],
    queryFn: ({ signal }) =>
      preventiveMaintenanceService.calendar({ from, to, propertyId }, signal),
  });
  const events: Event[] = [
    ...(tasks.data ?? [])
      .filter((x) => !propertyId || x.propertyId === propertyId)
      .map((x) => ({
        key: `task-${x.id}-${x.start}`,
        title: x.title,
        property: x.propertyName,
        room: x.roomCode,
        asset: x.assetName,
        assignee: x.assigneeName,
        date: x.start.slice(0, 10),
        end: x.end,
        time: new Date(x.start).toLocaleTimeString("vi-VN", {
          hour: "2-digit",
          minute: "2-digit",
        }),
        status: x.status,
        priority: x.priority,
        periodic: x.maintenanceType === "PREVENTIVE",
        planned: false,
        href: `/admin/maintenance/${x.id}`,
      })),
    ...(plans.data ?? []).map((x) => ({
      key: `plan-${x.id}`,
      title: x.name,
      property: x.propertyName,
      room: x.roomName,
      asset: x.assetName,
      assignee: x.assigneeName,
      date: x.nextRunDate,
      status: x.status,
      priority: x.priority,
      periodic: true,
      planned: true,
      href: `/admin/maintenance/preventive?planId=${x.id}`,
    })),
  ]
    .filter((x) => !kind || (kind === "PREVENTIVE") === x.periodic)
    .sort(
      (a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title),
    );
  const today = dateKey(new Date()),
    soon = dateKey(
      new Date(
        new Date().getFullYear(),
        new Date().getMonth(),
        new Date().getDate() + 7,
      ),
    );
  const open = (x: Event) =>
    x.planned || !["RESOLVED", "CANCELLED", "REJECTED"].includes(x.status);
  const error = tasks.error || plans.error;
  const move = (step: number) =>
    setDate((d) =>
      view === "week"
        ? new Date(d.getFullYear(), d.getMonth(), d.getDate() + 7 * step, 12)
        : new Date(d.getFullYear(), d.getMonth() + step, 1, 12),
    );
  const card = (x: Event) => (
    <Link
      key={x.key}
      href={x.href}
      className={`block min-w-0 space-y-1 rounded-xl border p-3 text-sm ${x.periodic ? "border-link/25 bg-accent/40" : "border-border bg-card"}`}
    >
      <span className="flex flex-wrap items-center gap-1 text-xs font-semibold text-link">
        {x.periodic ? (
          <Repeat2 className="size-3" />
        ) : (
          <CalendarDays className="size-3" />
        )}
        {x.periodic ? "Bảo trì định kỳ" : "Sửa chữa sự cố"}
        {x.planned && " · kế hoạch"}
      </span>
      <h3 className="break-words font-bold text-foreground">{x.title}</h3>
      <p className="text-xs text-muted-foreground">
        {x.time ? `${x.time} · ` : ""}
        {x.property} · {x.room || "Khu vực chung"}
      </p>
      {x.asset && <p className="text-xs">Thiết bị: {x.asset}</p>}
      <p className="text-xs">Phụ trách: {x.assignee || "Chưa phân công"}</p>
      <div className="flex flex-wrap gap-1">
        <PriorityBadge priority={x.priority} />
        {x.planned ? (
          <span className="text-xs text-muted-foreground">
            Chưa phát sinh công việc
          </span>
        ) : (
          <StatusBadge status={x.status} />
        )}
      </div>
      {open(x) && calendarOverdue(x) && (
        <p className="text-xs font-bold text-danger">Quá hạn</p>
      )}
    </Link>
  );
  return (
    <AdminShell
      title="Lịch bảo trì"
      subtitle="Lịch sửa chữa và kế hoạch bảo trì định kỳ theo tháng, tuần hoặc danh sách."
      readOnly
    >
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-black">Lịch bảo trì</h1>
          <div className="flex flex-wrap gap-2">
            <Link href="/admin/maintenance" className={styles.secondary}>
              Danh sách sửa chữa
            </Link>
            <Link
              href="/admin/maintenance/preventive"
              className={styles.secondary}
            >
              Quản lý kế hoạch
            </Link>
            <Link
              href={`/admin/maintenance/preventive?create=1${propertyId ? `&propertyId=${propertyId}` : ""}`}
              className={styles.primary}
            >
              <Plus className="size-4" />
              Tạo kế hoạch định kỳ
            </Link>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <SummaryCard label="Lịch trong khoảng xem" value={events.length} />
          <SummaryCard
            label="Bảo trì định kỳ"
            value={events.filter((x) => x.periodic).length}
          />
          <SummaryCard
            label="Sắp đến hạn (7 ngày)"
            value={
              events.filter(
                (x) =>
                  open(x) &&
                  !calendarOverdue(x) &&
                  x.date >= today &&
                  x.date <= soon,
              ).length
            }
          />
          <SummaryCard
            label="Quá hạn"
            value={events.filter((x) => open(x) && calendarOverdue(x)).length}
          />
        </div>
        <div className="surface-card flex flex-wrap items-center justify-between gap-3 p-4">
          <div className="flex items-center gap-2">
            <button
              className={styles.secondary}
              aria-label="Kỳ trước"
              onClick={() => move(-1)}
            >
              <ChevronLeft className="size-4" />
            </button>
            <button
              className={styles.secondary}
              onClick={() => setDate(new Date())}
            >
              Hôm nay
            </button>
            <button
              className={styles.secondary}
              aria-label="Kỳ tiếp theo"
              onClick={() => move(1)}
            >
              <ChevronRight className="size-4" />
            </button>
            <b className="text-sm">
              {view === "week"
                ? `${formatDate(from)} – ${formatDate(to)}`
                : date.toLocaleDateString("vi-VN", {
                    month: "long",
                    year: "numeric",
                  })}
            </b>
          </div>
          <div className="flex flex-wrap gap-2">
            <select
              aria-label="Nhà trọ"
              className="rounded-xl border border-input bg-card px-3 py-2 text-sm"
              value={propertyId ?? ""}
              onChange={(e) => setProperty(Number(e.target.value) || undefined)}
            >
              <option value="">Tất cả nhà trọ</option>
              {options.data?.properties.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </select>
            <select
              aria-label="Loại công việc"
              className="rounded-xl border border-input bg-card px-3 py-2 text-sm"
              value={kind}
              onChange={(e) => setKind(e.target.value)}
            >
              <option value="">Tất cả công việc</option>
              <option value="PREVENTIVE">Bảo trì định kỳ</option>
              <option value="CORRECTIVE">Sửa chữa sự cố</option>
            </select>
            {(
              [
                ["month", "Tháng"],
                ["week", "Tuần"],
                ["list", "Danh sách"],
              ] as const
            ).map(([v, label]) => (
              <button
                key={v}
                className={view === v ? styles.primary : styles.secondary}
                aria-pressed={view === v}
                onClick={() => setView(v)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        {tasks.isLoading || plans.isLoading ? (
          <LoadingSkeleton />
        ) : error ? (
          <div role="alert" className="surface-card p-5">
            <p>{apiErrorMessage(error, "Không tải được lịch bảo trì.")}</p>
            <button
              className={styles.secondary}
              onClick={() => {
                void tasks.refetch();
                void plans.refetch();
              }}
            >
              Tải lại
            </button>
          </div>
        ) : view === "list" ? (
          <div className="space-y-4">
            {!events.length ? (
              <div className="surface-card p-10 text-center text-muted-foreground">
                Chưa có công việc hoặc kế hoạch trong khoảng xem.
              </div>
            ) : (
              days
                .filter((d) => events.some((x) => x.date === dateKey(d)))
                .map((d) => (
                  <section key={dateKey(d)} className="surface-card p-4">
                    <h2 className="mb-3 font-bold">{formatDate(dateKey(d))}</h2>
                    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                      {events.filter((x) => x.date === dateKey(d)).map(card)}
                    </div>
                  </section>
                ))
            )}
          </div>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-border">
            <div className="min-w-[840px]">
              <div className="grid grid-cols-7 bg-muted">
                {[
                  "Thứ hai",
                  "Thứ ba",
                  "Thứ tư",
                  "Thứ năm",
                  "Thứ sáu",
                  "Thứ bảy",
                  "Chủ nhật",
                ].map((x) => (
                  <div key={x} className="p-3 text-center text-sm font-bold">
                    {x}
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-7">
                {days.map((d) => (
                  <section
                    key={dateKey(d)}
                    className={`min-h-40 space-y-2 border-t border-r border-border p-2 ${dateKey(d) === today ? "bg-accent/30" : "bg-card"}`}
                    aria-label={formatDate(dateKey(d))}
                  >
                    <h2
                      className={`text-right text-sm font-bold ${d.getMonth() !== date.getMonth() ? "text-muted-foreground" : ""}`}
                    >
                      {d.getDate()}
                      {dateKey(d) === today && " · Hôm nay"}
                    </h2>
                    {events.filter((x) => x.date === dateKey(d)).map(card)}
                  </section>
                ))}
              </div>
            </div>
          </div>
        )}
        <p className="text-xs text-muted-foreground">
          Màu nhấn: bảo trì định kỳ. Thẻ kế hoạch chưa phát sinh mở màn hình
          quản lý kế hoạch; thẻ công việc mở quy trình thực hiện và nghiệm thu.
          Các số đếm theo khoảng ngày đang xem.
        </p>
      </div>
    </AdminShell>
  );
}
