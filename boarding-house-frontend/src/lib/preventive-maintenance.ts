import type { PlanFrequency } from "@/types/preventive-maintenance";

export const planStatusLabels: Record<string, string> = {
  ACTIVE: "Đang áp dụng",
  PAUSED: "Tạm dừng",
  INACTIVE: "Tạm dừng",
  COMPLETED: "Đã kết thúc",
};
export const frequencyLabels: Record<PlanFrequency, string> = {
  DAILY: "ngày",
  WEEKLY: "tuần",
  MONTHLY: "tháng",
  QUARTERLY: "quý",
  YEARLY: "năm",
};
export const planEventLabels: Record<string, string> = {
  CREATED: "Tạo kế hoạch",
  UPDATED: "Cập nhật",
  PAUSED: "Tạm dừng",
  RESUMED: "Tiếp tục",
  FINISHED: "Kết thúc",
  GENERATED: "Phát sinh công việc",
  INSPECTED: "Nghiệm thu đạt",
};
export function frequencyText(type: string, interval: number) {
  return `Mỗi ${interval} ${frequencyLabels[type as PlanFrequency] ?? "chu kỳ"}`;
}
export function dateKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}
export function calendarOverdue(
  event: { planned: boolean; date: string; end?: string; status: string },
  now = new Date(),
) {
  if (["RESOLVED", "REJECTED", "CANCELLED"].includes(event.status))
    return false;
  if (event.planned) return event.date < dateKey(now);
  const end = event.end ? new Date(event.end).getTime() : NaN;
  return Number.isFinite(end) ? end < now.getTime() : event.date < dateKey(now);
}
export function localDate(value: string) {
  const [y, m, d] = value.slice(0, 10).split("-").map(Number);
  return new Date(y, m - 1, d, 12);
}
export function calendarRange(date: Date, view: "month" | "week" | "list") {
  const start = new Date(
    date.getFullYear(),
    date.getMonth(),
    view === "week" ? date.getDate() : 1,
    12,
  );
  if (view !== "list")
    start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
  const days =
    view === "week"
      ? 7
      : view === "month"
        ? 42
        : new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
  return Array.from(
    { length: days },
    (_, i) =>
      new Date(start.getFullYear(), start.getMonth(), start.getDate() + i, 12),
  );
}
