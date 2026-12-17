"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ChevronDown, ChevronUp } from "lucide-react";
import { useScopedQuery } from "@/hooks/use-scoped-query";
import axios from "axios";
import { contractDeliveryService } from "@/services/contract-delivery.service";
import {
  deliveryErrorLabel,
  deliveryHistory,
  resendRemaining,
} from "@/lib/contract-delivery";
import { formatDate } from "@/lib/format";
import { apiErrorMessage } from "@/lib/api-error";
export function ContractDeliveryStatus({ contractId }: { contractId: number }) {
  const query = useScopedQuery({
    queryKey: ["contract-delivery", contractId],
    queryFn: ({ signal }) => contractDeliveryService.status(contractId, signal),
  });
  const [now, setNow] = useState(() => Date.now());
  const [limitedUntil, setLimitedUntil] = useState(0);
  const [expanded, setExpanded] = useState(false);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const remaining = resendRemaining(
    Math.max(
      limitedUntil,
      (query.dataUpdatedAt ?? 0) + (query.data?.resendAfterSeconds ?? 0) * 1000,
    ),
    Math.max(now, query.dataUpdatedAt ?? 0),
  );
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const key = useRef("");
  const lock = useRef(false);
  const labels: Record<string, string> = {
    QUEUED: "Chờ gửi",
    SCHEDULED: "Đã lên lịch",
    DISPATCHING: "Đang gửi",
    SENT: "Đã gửi",
    DELIVERED: "Đã thông báo",
    FAILED: "Chưa gửi được",
    UNKNOWN: "Chưa xác định — kiểm tra hộp thư trước khi gửi lại",
    CANCELLED: "Đã hủy do trạng thái thay đổi",
  };
  if (query.isLoading)
    return <p role="status">Đang kiểm tra tiến trình gửi hợp đồng…</p>;
  if (query.isError || !query.data)
    return (
      <p role="alert" className="text-danger">
        Không tải được trạng thái gửi.{" "}
        <button onClick={() => void query.refetch()}>Thử lại</button>
      </p>
    );
  const data = query.data;
  return (
    <section className="surface-card space-y-4 p-5">
      <h2 className="text-lg font-bold">Tài khoản và gửi hợp đồng</h2>
      {data.contractStatus === "PENDING_CONFIRMATION" && (
        <Link
          href={`/admin/contracts/${contractId}/edit?mode=agreement`}
          className="inline-block text-sm font-semibold text-link underline"
        >
          Chỉnh sửa điều khoản và yêu cầu hai bên xác nhận lại
        </Link>
      )}
      {!data.businessEmailEnabled && (
        <p className="rounded-xl bg-warning-muted p-3 text-sm">
          Email nghiệp vụ đang tắt. Hợp đồng vẫn được lưu; chưa gửi email kích
          hoạt hoặc hợp đồng.
        </p>
      )}
      {data.contractStatus === "DRAFT" &&
        data.submissionErrors.map((e, i) => (
          <p key={i} role="alert" className="text-sm text-danger">
            Đã lưu bản nháp, chưa gửi hợp đồng: {e.description}
          </p>
        ))}
      <p className="text-xs text-secondary-foreground">
        Trạng thái “Đã gửi” nghĩa là máy chủ SMTP đã chấp nhận, chưa xác minh
        email đã vào hộp thư. Email vẫn phải tuân theo giới hạn người nhận của
        môi trường kiểm thử.
      </p>
      <ul
        id={`contract-delivery-history-${contractId}`}
        aria-label="Lịch sử gửi hợp đồng"
        tabIndex={expanded ? 0 : undefined}
        className={
          expanded
            ? "max-h-[300px] space-y-2 overflow-y-auto overscroll-contain text-sm"
            : "space-y-2 text-sm"
        }
      >
        {deliveryHistory(data.deliveries, expanded).map((d) => (
          <li
            key={d.id}
            className="flex flex-wrap justify-between gap-2 rounded-xl border p-3"
          >
            <span className="min-w-0 break-words">
              {d.source_key.includes(":ACTIVATE:")
                ? "Kích hoạt tài khoản"
                : d.source_key.includes(":SIGNED:")
                  ? "Hai bên xác nhận"
                  : d.source_key.includes(":DEPOSIT-")
                    ? "Xác nhận thu cọc"
                    : "Gửi hợp đồng"}{" "}
              · {d.channel === "EMAIL" ? "Email" : "Thông báo nội bộ"}
            </span>
            <span className="min-w-0 break-words">
              {labels[d.status] || d.status}
              {d.result_code && d.status === "FAILED"
                ? ` · ${deliveryErrorLabel(d.result_code)}`
                : ""}
            </span>
            {(d.finished_at || d.created_at) && (
              <time
                dateTime={d.finished_at || d.created_at || undefined}
                className="w-full text-xs text-muted-foreground"
              >
                {d.finished_at
                  ? d.status === "SENT"
                    ? "Gửi lúc: "
                    : d.status === "DELIVERED"
                      ? "Thông báo lúc: "
                      : "Hoàn tất lúc: "
                  : "Yêu cầu lúc: "}
                {formatDate(d.finished_at || d.created_at, true)}
              </time>
            )}
          </li>
        ))}
      </ul>
      {data.deliveries.length > 3 && (
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls={`contract-delivery-history-${contractId}`}
          onClick={() => setExpanded((value) => !value)}
          className="inline-flex items-center gap-2 rounded-lg py-2 text-sm font-semibold text-link hover:underline"
        >
          {expanded ? "Thu gọn" : `Xem lịch sử gửi (${data.deliveries.length})`}
          {expanded ? (
            <ChevronUp aria-hidden className="size-4" />
          ) : (
            <ChevronDown aria-hidden className="size-4" />
          )}
        </button>
      )}
      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          className="rounded-xl border px-4 py-2"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(data.contractUrl);
              setMessage(
                "Đã sao chép liên kết xem hợp đồng; người nhận cần đăng nhập.",
              );
            } catch {
              setMessage("Không sao chép được liên kết.");
            }
          }}
        >
          Sao chép liên kết hợp đồng
        </button>
        {data.contractStatus === "PENDING_CONFIRMATION" && (
          <button
            type="button"
            disabled={
              busy ||
              !data.businessEmailEnabled ||
              remaining > 0 ||
              data.deliveries.some(
                (d) =>
                  ["QUEUED", "SCHEDULED", "DISPATCHING"].includes(d.status) &&
                  d.channel === "EMAIL",
              )
            }
            className="rounded-xl bg-primary px-4 py-2 text-white disabled:opacity-50"
            onClick={async () => {
              if (lock.current) return;
              lock.current = true;
              setBusy(true);
              setMessage("");
              key.current ||= crypto.randomUUID();
              try {
                await contractDeliveryService.resend(contractId, key.current);
                setLimitedUntil(0);
                key.current = "";
                await query.refetch();
                setMessage(
                  "Đã kiểm tra yêu cầu gửi lại. Xem trạng thái thực tế ở trên; không tạo thêm hợp đồng hoặc tài khoản.",
                );
              } catch (e) {
                if (axios.isAxiosError(e) && e.response?.status === 429) {
                  const retry = Number(e.response.headers?.["retry-after"]);
                  setLimitedUntil(
                    Date.now() +
                      (Number.isFinite(retry) && retry > 0 ? retry : 60) * 1000,
                  );
                  setNow(Date.now());
                  const refreshed = await query.refetch();
                  if (
                    !refreshed.isError &&
                    refreshed.data?.resendAfterSeconds !== undefined
                  ) {
                    setLimitedUntil(
                      Date.now() +
                        Math.max(0, refreshed.data.resendAfterSeconds) * 1000,
                    );
                  }
                  setMessage(deliveryErrorLabel("CONTRACT_RESEND_LIMIT"));
                } else setMessage(apiErrorMessage(e));
              } finally {
                lock.current = false;
                setBusy(false);
              }
            }}
          >
            {busy
              ? "Đang ghi yêu cầu…"
              : remaining > 0
                ? `Gửi lại sau ${remaining} giây`
                : "Gửi lại email"}
          </button>
        )}
      </div>
      {message && (
        <p role="status" className="text-sm">
          {message}
        </p>
      )}
    </section>
  );
}
