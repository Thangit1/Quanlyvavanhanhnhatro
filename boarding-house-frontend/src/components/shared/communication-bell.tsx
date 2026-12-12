"use client";
import Link from "next/link";
import { WebPushPreferences } from "./web-push-preferences";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Bell, CheckCheck } from "lucide-react";
import { useAuth } from "@/providers/auth-provider";
import { useScopedQuery } from "@/hooks/use-scoped-query";
import { apiClient, type ApiEnvelope } from "@/services/api-client";
import { apiErrorMessage } from "@/lib/api-error";
export type CommunicationRow = Record<string, string | number | boolean | null>;
export function communicationPath(role?: string) {
  return role === "TENANT"
    ? "/tenant/notifications"
    : role === "TECHNICIAN"
      ? "/technician/notifications"
      : role === "ACCOUNTANT"
        ? "/accountant/notifications"
        : "/admin/communications";
}
/** "vừa xong", "5 phút trước", "3 giờ trước", "2 ngày trước", hoặc ngày tháng. */
export function timeAgo(value: unknown) {
  const time = typeof value === "string" ? new Date(value).getTime() : NaN;
  if (Number.isNaN(time)) return "";
  const minutes = Math.round((Date.now() - time) / 60000);
  if (minutes < 1) return "vừa xong";
  if (minutes < 60) return `${minutes} phút trước`;
  if (minutes < 60 * 24) return `${Math.round(minutes / 60)} giờ trước`;
  if (minutes < 60 * 24 * 7) return `${Math.round(minutes / 1440)} ngày trước`;
  return new Date(time).toLocaleDateString("vi-VN");
}
/** Trang quản trị liên quan tới thông báo (chủ nhà/quản lý): chi tiết nếu có mã tham chiếu, không thì danh sách theo loại. */
function targetOf(row: CommunicationRow, role?: string) {
  if (role !== "OWNER" && role !== "MANAGER") return undefined;
  const id = Number(row.reference_id);
  const type = String(row.reference_type ?? "");
  if (Number.isSafeInteger(id) && id > 0) {
    if (type.startsWith("MAINTENANCE")) return `/admin/maintenance/${id}`;
    if (type === "INVOICE") return `/admin/invoices/${id}`;
    if (type === "CONTRACT") return `/admin/contracts/${id}`;
  }
  const category = String(row.category ?? "");
  if (category === "MAINTENANCE") return "/admin/maintenance";
  if (category === "PAYMENT" || category === "INVOICE")
    return "/admin/invoices";
  if (category === "CONTRACT") return "/admin/contracts";
  return undefined;
}
export function useCommunicationUnread() {
  return useScopedQuery({
    queryKey: ["communications-unread"],
    queryFn: async ({ signal }) =>
      (
        await apiClient.get<ApiEnvelope<{ unreadCount: number }>>(
          "/communications/unread",
          { signal },
        )
      ).data.data,
    refetchInterval: 60000,
  });
}
export function CommunicationBadge({ className = "" }: { className?: string }) {
  const { user } = useAuth();
  const q = useCommunicationUnread();
  if (!user || q.isError || !q.data?.unreadCount) return null;
  return (
    <span
      aria-label={`${q.data.unreadCount} thông báo chưa đọc`}
      className={`rounded-full bg-red-600 px-1.5 text-xs font-bold text-white ${className}`}
    >
      {q.data.unreadCount > 99 ? "99+" : q.data.unreadCount}
    </span>
  );
}
export function CommunicationBell() {
  const { user } = useAuth();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const unread = useCommunicationUnread();
  const recent = useScopedQuery({
    queryKey: ["communications-recent"],
    queryFn: async ({ signal }) =>
      (
        await apiClient.get<ApiEnvelope<{ rows: CommunicationRow[] }>>(
          "/communications/inbox",
          { params: { page: 0, size: 5 }, signal },
        )
      ).data.data,
    enabled: open,
    refetchInterval: 60000,
  });
  async function refresh() {
    await Promise.all([unread.refetch(), recent.refetch()]);
  }
  async function markAll() {
    setBusy(true);
    try {
      await apiClient.post("/communications/inbox/read-all");
      await refresh();
    } finally {
      setBusy(false);
    }
  }
  /** Bấm vào thông báo: đánh dấu đã đọc rồi mở đúng trang liên quan (nếu có), không thì trang danh sách. */
  async function openRow(row: CommunicationRow) {
    setOpen(false);
    if (!row.read_at)
      void apiClient
        .post(`/communications/inbox/${row.id}/read`)
        .then(refresh)
        .catch(() => undefined);
    const link = typeof row.link === "string" ? row.link : "";
    router.push(
      link.startsWith("/") && !link.startsWith("//")
        ? link
        : (targetOf(row, user?.activeRole) ??
            communicationPath(user?.activeRole)),
    );
  }
  if (!user) return null;
  return (
    <div className="relative">
      <button
        aria-label="Thông báo"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="relative grid size-10 place-items-center rounded-full border border-border bg-card"
      >
        <Bell className="size-5" />
        {!unread.isError && !!unread.data?.unreadCount && (
          <span className="absolute -right-1 -top-1 rounded-full bg-red-600 px-1.5 text-xs text-white">
            {unread.data.unreadCount > 99 ? "99+" : unread.data.unreadCount}
          </span>
        )}
        {unread.isError && (
          <span
            title="Không tải được số chưa đọc"
            className="absolute right-0 top-0 size-2 rounded-full bg-amber-500"
          />
        )}
      </button>
      {open && (
        <>
          <button
            aria-label="Đóng thông báo"
            onClick={() => setOpen(false)}
            className="fixed inset-0 z-30"
          />
          <section
            role="dialog"
            aria-label="Thông báo gần đây"
            className="fixed inset-x-3 top-16 z-40 flex max-h-[75vh] flex-col overflow-hidden surface-card shadow-xl sm:absolute sm:inset-x-auto sm:right-0 sm:top-12 sm:w-[380px]"
          >
            <header className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
              <div className="flex items-center gap-2">
                <h2 className="font-bold">Thông báo</h2>
                {!!unread.data?.unreadCount && (
                  <span className="rounded-full bg-accent px-2 py-0.5 text-xs font-semibold text-link">
                    {unread.data.unreadCount} mới
                  </span>
                )}
              </div>
              {!!unread.data?.unreadCount && (
                <button
                  disabled={busy}
                  onClick={() => void markAll()}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-link hover:underline disabled:opacity-50"
                >
                  <CheckCheck className="size-4" /> Đánh dấu đã đọc
                </button>
              )}
            </header>
            <div className="min-h-0 flex-1 overflow-y-auto">
              {recent.isError ? (
                <p role="alert" className="p-4 text-sm text-danger">
                  {apiErrorMessage(recent.error)}{" "}
                  <button
                    className="underline"
                    onClick={() => void recent.refetch()}
                  >
                    Thử lại
                  </button>
                </p>
              ) : recent.isLoading ? (
                <p className="p-4 text-sm text-muted-foreground">Đang tải…</p>
              ) : recent.data?.rows.length ? (
                <ul className="divide-y divide-border">
                  {recent.data.rows.map((r) => (
                    <li key={String(r.id)}>
                      <button
                        onClick={() => void openRow(r)}
                        className="flex w-full gap-3 px-4 py-3 text-left transition-colors hover:bg-muted"
                      >
                        <span
                          aria-hidden
                          className={`mt-1.5 size-2 shrink-0 rounded-full ${r.read_at ? "bg-transparent" : "bg-primary"}`}
                        />
                        <span className="min-w-0 flex-1">
                          <span
                            className={`block text-sm ${r.read_at ? "text-secondary-foreground" : "font-semibold"}`}
                          >
                            {String(r.title)}
                          </span>
                          <span className="line-clamp-2 text-xs text-muted-foreground">
                            {String(r.content)}
                          </span>
                          <span className="mt-0.5 block text-[11px] text-muted-foreground">
                            {timeAgo(r.created_at)}
                          </span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="p-8 text-center text-sm text-muted-foreground">
                  Chưa có thông báo nào.
                </p>
              )}
            </div>
            <Link
              href={communicationPath(user.activeRole)}
              onClick={() => setOpen(false)}
              className="border-t border-border px-4 py-3 text-center text-sm font-semibold text-link hover:bg-muted"
            >
              Xem tất cả thông báo
            </Link>
            <WebPushPreferences />
          </section>
        </>
      )}
    </div>
  );
}
