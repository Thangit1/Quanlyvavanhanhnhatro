"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ExternalLink, Loader2, RefreshCw, XCircle } from "lucide-react";
import { apiErrorMessage } from "@/lib/api-error";
import {
  useGatewayActions,
  usePendingGatewaySession,
} from "@/hooks/use-tenant-gateway";
import type {
  GatewaySession as Session,
  MockOutcome,
} from "@/services/tenant-gateway.service";
import { MOMO_MOCK_LABEL, MomoMockCheckout } from "./momo-mock-checkout";

export const providerName = (provider: string) =>
  provider === "SIMULATED"
    ? MOMO_MOCK_LABEL
    : provider === "VNPAY"
      ? "VNPay"
      : provider === "MOMO"
        ? "Ví MoMo"
        : provider;

const STATUS: Record<string, { text: string; tone: string }> = {
  PENDING: { text: "Đang chờ bạn thanh toán", tone: "text-link" },
  REQUESTING: { text: "Đang tạo giao dịch…", tone: "text-link" },
  SUCCEEDED: { text: "Thanh toán thành công", tone: "text-success" },
  TEST_SUCCEEDED: {
    text: "Thanh toán thử thành công (không thu tiền thật)",
    tone: "text-success",
  },
  FAILED: { text: "Giao dịch không thành công", tone: "text-danger" },
  CANCELLED: { text: "Đã hủy giao dịch", tone: "text-muted-foreground" },
  EXPIRED: { text: "Giao dịch đã hết hạn", tone: "text-muted-foreground" },
  REVIEW_REQUIRED: {
    text: "Đang chờ đối soát với chủ nhà",
    tone: "text-warning",
  },
};

/**
 * Thanh toán online qua MỘT cổng đã chọn (VNPay, MoMo, MoMo mô phỏng). Kết quả chỉ được ghi nhận khi cổng gọi
 * IPN đã xác minh; trang quay lại từ cổng không tự xác nhận đã thu tiền.
 */
export function GatewayCheckout({
  invoiceId,
  provider,
  environment,
}: {
  invoiceId: number;
  provider: string;
  environment: string;
}) {
  const cache = useQueryClient();
  const actions = useGatewayActions(invoiceId);
  const pending = usePendingGatewaySession(invoiceId);
  const keys = useRef<Record<string, string>>({});
  const [created, setCreated] = useState<Session>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // Phiên đang theo dõi: vừa tạo trong trang này, hoặc phiên còn chờ từ lần trước (sau khi tải lại trang).
  const session = created ?? pending.data ?? undefined;
  const otherPending =
    session?.status === "PENDING" && session.provider !== provider
      ? session
      : undefined;
  const mine = session?.provider === provider ? session : undefined;
  const simulated = provider === "SIMULATED";
  const refreshSession = actions.refresh.mutateAsync;
  const sessionId = mine?.id;

  const refresh = useCallback(async () => {
    if (!sessionId) return;
    try {
      const data = await refreshSession(sessionId);
      setCreated(data);
      if (data.realMoney || data.status === "SUCCEEDED") {
        void cache.invalidateQueries({
          queryKey: ["tenant-invoice", invoiceId],
        });
        void cache.invalidateQueries({ queryKey: ["tenant-invoices"] });
        void cache.invalidateQueries({ queryKey: ["tenant-payments"] });
      }
    } catch (failure) {
      setError(apiErrorMessage(failure));
    }
  }, [sessionId, cache, invoiceId, refreshSession]);

  useEffect(() => {
    if (mine?.status !== "PENDING" || simulated) return;
    const timer = setInterval(() => void refresh(), 5000);
    return () => clearInterval(timer);
  }, [mine?.status, simulated, refresh]);

  async function start() {
    setBusy(true);
    setError("");
    try {
      if (
        !mine ||
        ["FAILED", "CANCELLED", "EXPIRED", "TEST_SUCCEEDED"].includes(
          mine.status,
        )
      )
        keys.current[provider] = crypto.randomUUID();
      const data = await actions.create.mutateAsync({
        provider,
        key: keys.current[provider],
      });
      setCreated(data);
      if (data.checkout_url && !simulated)
        window.open(data.checkout_url, "_blank", "noopener");
    } catch (failure) {
      const message = apiErrorMessage(failure);
      if (message.includes("GATEWAY_PAYMENT_ALREADY_PENDING")) {
        const existing = (await pending.refetch()).data;
        if (existing) setCreated(existing);
        setError(
          "Bạn đang có một giao dịch chưa xong. Hãy hoàn tất hoặc hủy giao dịch đó trước.",
        );
      } else setError(message);
    } finally {
      setBusy(false);
    }
  }

  async function change(target: Session, outcome: MockOutcome) {
    setBusy(true);
    setError("");
    try {
      setCreated(
        await actions.change.mutateAsync({ session: target, outcome }),
      );
      void pending.refetch();
    } catch (failure) {
      setError(apiErrorMessage(failure));
    } finally {
      setBusy(false);
    }
  }

  if (otherPending)
    return (
      <div className="space-y-3">
        <p className="rounded-xl bg-warning-muted p-4 text-sm text-warning">
          Bạn đang có giao dịch qua {providerName(otherPending.provider)} chưa
          xong. Hoàn tất hoặc hủy giao dịch đó trước khi chọn cách khác.
        </p>
        <div className="flex flex-wrap gap-2">
          {otherPending.checkout_url &&
            otherPending.provider !== "SIMULATED" && (
              <a
                href={otherPending.checkout_url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 font-semibold text-white hover:bg-primary-hover"
              >
                <ExternalLink className="size-4" /> Tiếp tục thanh toán
              </a>
            )}
          <button
            disabled={busy}
            onClick={() => void change(otherPending, "CANCELLED")}
            className="inline-flex items-center gap-2 rounded-xl border border-border px-4 py-2.5 font-semibold disabled:opacity-50"
          >
            <XCircle className="size-4" /> Hủy giao dịch đó
          </button>
        </div>
        {error && <p className="text-sm text-danger">{error}</p>}
      </div>
    );

  const status = mine ? STATUS[mine.status] : undefined;
  const canStart =
    !mine ||
    ["FAILED", "CANCELLED", "EXPIRED", "TEST_SUCCEEDED"].includes(mine.status);

  return (
    <div className="space-y-4">
      {environment === "TEST" && !simulated && (
        <p className="text-xs text-muted-foreground">
          Môi trường thử nghiệm (sandbox): dùng thẻ test, không thu tiền thật.
        </p>
      )}
      {simulated && (
        <p className="text-xs text-muted-foreground">
          Chỉ để trình diễn: giả lập kết quả ví MoMo, không thu tiền và không
          thay đổi công nợ.
        </p>
      )}

      {mine && status && (
        <div className="rounded-xl border border-border bg-muted p-4">
          <p className={`font-semibold ${status.tone}`}>{status.text}</p>
          {mine.status === "FAILED" && (
            <p className="mt-1 text-sm text-muted-foreground">
              {mine.result_code === "MOMO_NETWORK_BLOCKED"
                ? "MoMo đang chặn kết nối từ mạng của máy chủ (lỗi 403 của MoMo sandbox). Không có tiền nào bị trừ — hãy dùng cách thanh toán khác."
                : "Không có khoản nào được ghi nhận từ giao dịch này. Bạn có thể thử lại."}
            </p>
          )}
          {["CANCELLED", "EXPIRED"].includes(mine.status) && (
            <p className="mt-1 text-sm text-muted-foreground">
              Công nợ không thay đổi. Nếu tài khoản đã bị trừ tiền, hãy báo chủ
              nhà để đối soát trước khi thanh toán lại.
            </p>
          )}
          {mine.status === "REVIEW_REQUIRED" && (
            <p className="mt-1 text-sm text-muted-foreground">
              Vui lòng chưa thanh toán lại để tránh trả trùng.
            </p>
          )}
          {mine.status === "TEST_SUCCEEDED" && (
            <p className="mt-1 text-sm text-muted-foreground">
              Đây là giao dịch thử: hóa đơn thật vẫn giữ công nợ.
            </p>
          )}
          {simulated && mine.status === "PENDING" && (
            <MomoMockCheckout
              sessionId={mine.id}
              amount={mine.amount}
              busy={busy}
              onOutcome={(outcome) => void change(mine, outcome)}
            />
          )}
          {!simulated && mine.status === "PENDING" && (
            <p className="mt-1 text-sm text-muted-foreground">
              Hóa đơn chỉ chuyển “Đã thanh toán” khi {providerName(provider)}{" "}
              xác nhận với hệ thống; quay lại trang này không xác nhận đã thu
              tiền.
            </p>
          )}
          {!simulated && mine.status === "PENDING" && (
            <div className="mt-3 flex flex-wrap gap-2">
              {mine.checkout_url && (
                <a
                  href={mine.checkout_url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 font-semibold text-white hover:bg-primary-hover"
                >
                  <ExternalLink className="size-4" /> Mở trang thanh toán
                </a>
              )}
              <button
                onClick={() => void refresh()}
                className="inline-flex items-center gap-2 rounded-xl border border-border px-4 py-2.5 font-semibold"
              >
                <RefreshCw className="size-4" /> Kiểm tra kết quả
              </button>
              <button
                disabled={busy}
                onClick={() => void change(mine, "CANCELLED")}
                className="inline-flex items-center gap-2 rounded-xl px-4 py-2.5 font-semibold text-muted-foreground hover:text-danger disabled:opacity-50"
              >
                <XCircle className="size-4" /> Hủy giao dịch
              </button>
            </div>
          )}
        </div>
      )}

      {canStart && (
        <button
          disabled={busy}
          onClick={() => void start()}
          className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-primary px-6 font-bold text-white hover:bg-primary-hover disabled:opacity-50"
        >
          {busy && <Loader2 className="size-4 animate-spin" />}
          {mine ? "Thử lại" : `Thanh toán qua ${providerName(provider)}`}
        </button>
      )}
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
