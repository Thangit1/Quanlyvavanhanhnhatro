"use client";
import { useState } from "react";
import { Bell, CheckCircle2, Clock, FileText, XCircle } from "lucide-react";
import type { InvoiceHistory } from "@/types/admin-invoice";
import {
  invoiceDateTime,
  invoiceEvent,
  invoiceEventTone,
  invoiceState,
} from "@/lib/invoice-presentation";
const tones = {
  danger: "bg-danger-muted text-danger",
  warning: "bg-warning-muted text-warning",
  success: "bg-success-muted text-success",
  info: "bg-primary-muted text-primary",
  muted: "bg-muted text-muted-foreground",
};
export function InvoiceTimeline({
  events,
  loading = false,
  error,
  onRetry,
}: {
  events: InvoiceHistory[];
  loading?: boolean;
  error?: string;
  onRetry?: () => void;
}) {
  const [visible, setVisible] = useState(10);
  if (loading) return <p role="status">Đang tải lịch sử…</p>;
  if (error)
    return (
      <div role="alert">
        <p>{error}</p>
        {onRetry && <button onClick={onRetry}>Thử lại</button>}
      </div>
    );
  if (!events.length)
    return (
      <p className="text-sm text-muted-foreground">Chưa có lịch sử thay đổi.</p>
    );
  const sorted = [...events].sort(
    (a, b) => b.createdAt.localeCompare(a.createdAt) || b.id - a.id,
  );
  return (
    <>
      <ol className="space-y-5">
        {sorted.slice(0, visible).map((event) => {
          const tone = invoiceEventTone(event.action),
            Icon =
              tone === "danger"
                ? XCircle
                : tone === "success"
                  ? CheckCircle2
                  : tone === "warning"
                    ? Bell
                    : tone === "info"
                      ? FileText
                      : Clock;
          const actor = [
            event.actorName,
            event.actorRole
              ? (
                  {
                    OWNER: "Chủ nhà",
                    MANAGER: "Quản lý khu trọ",
                    ACCOUNTANT: "Kế toán",
                    TENANT: "Người thuê",
                    TECHNICIAN: "Nhân viên kỹ thuật",
                  } as Record<string, string>
                )[event.actorRole]
              : undefined,
          ]
            .filter(Boolean)
            .join(" · ");
          return (
            <li
              key={event.id}
              className="relative flex min-w-0 gap-3 border-l border-border pl-3"
            >
              <span
                className={`grid size-8 shrink-0 place-items-center rounded-full ${tones[tone]}`}
              >
                <Icon className="size-4" />
              </span>
              <div className="min-w-0 space-y-1 break-words text-sm">
                <h3 className="font-semibold">{invoiceEvent(event.action)}</h3>
                {actor && <p>{actor}</p>}
                <p className="text-xs text-muted-foreground">
                  {invoiceDateTime(event.createdAt)}
                </p>
                {event.previousStatus &&
                  event.newStatus &&
                  event.previousStatus !== event.newStatus && (
                    <p>
                      {invoiceState(event.previousStatus)} →{" "}
                      {invoiceState(event.newStatus)}
                    </p>
                  )}
                {event.action === "PAYMENT_PROOF_SUBMITTED" && (
                  <p className="text-muted-foreground">
                    Đang chờ kiểm tra giao dịch ngân hàng và xác nhận tiền thực
                    nhận.
                  </p>
                )}
                {event.reason && (
                  <p className="whitespace-pre-wrap text-muted-foreground">
                    {event.reason}
                  </p>
                )}
              </div>
            </li>
          );
        })}
      </ol>
      {sorted.length > visible && (
        <button
          className="mt-4 rounded-xl border px-4 py-2 text-sm"
          onClick={() => setVisible((n) => n + 10)}
        >
          Xem thêm lịch sử
        </button>
      )}
    </>
  );
}
