"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { apiErrorMessage } from "@/lib/api-error";
import {
  useGatewayActions,
  useInvoiceGateways,
} from "@/hooks/use-tenant-gateway";
import type {
  GatewaySession as Session,
  MockOutcome,
} from "@/services/tenant-gateway.service";
import { MOMO_MOCK_LABEL, MomoMockCheckout } from "./momo-mock-checkout";

const providerLabel = (provider: string) =>
  provider === "SIMULATED" ? MOMO_MOCK_LABEL : provider;

export function GatewayPaymentPanel({ invoiceId }: { invoiceId: number }) {
  const cache = useQueryClient();
  const providers = useInvoiceGateways(invoiceId);
  const actions = useGatewayActions(invoiceId);
  const keys = useRef<Record<string, string>>({});
  const [session, setSession] = useState<Session>();
  const sessionId = session?.id;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const refreshSession = actions.refresh.mutateAsync;
  async function create(provider: string) {
    setBusy(true);
    setError("");
    try {
      if (
        session?.provider === provider &&
        ["FAILED", "CANCELLED", "EXPIRED", "TEST_SUCCEEDED"].includes(
          session.status,
        )
      ) {
        keys.current[provider] = crypto.randomUUID();
      }
      keys.current[provider] ||= crypto.randomUUID();
      setSession(
        await actions.create.mutateAsync({
          provider,
          key: keys.current[provider],
        }),
      );
    } catch (failure) {
      setError(apiErrorMessage(failure));
    } finally {
      setBusy(false);
    }
  }
  const refresh = useCallback(async () => {
    if (!sessionId) return;
    try {
      const data = await refreshSession(sessionId);
      setSession(data);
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
    if (session?.status !== "PENDING") return;
    const timer = setInterval(() => {
      void refresh();
    }, 5000);
    return () => clearInterval(timer);
  }, [session?.status, refresh]);
  async function change(outcome: MockOutcome) {
    if (!session) return;
    setBusy(true);
    setError("");
    try {
      setSession(await actions.change.mutateAsync({ session, outcome }));
    } catch (failure) {
      setError(apiErrorMessage(failure));
    } finally {
      setBusy(false);
    }
  }
  if (!providers.data?.length && !providers.isError) return null;
  const simulated = session?.provider === "SIMULATED";
  return (
    <section className="surface-card space-y-3 p-6">
      <h2 className="text-xl font-bold">Cổng thanh toán</h2>
      <p className="text-sm text-muted-foreground">
        Chỉ IPN được xác minh mới cập nhật kết quả. Trang quay lại từ provider
        không xác nhận đã thu tiền. Giao dịch TEST và {MOMO_MOCK_LABEL} được lưu
        riêng và không ghi thành tiền thực thu.
      </p>
      <div className="flex flex-wrap gap-3">
        {providers.data?.map((item) => (
          <button
            key={item.provider}
            disabled={busy || session?.status === "REVIEW_REQUIRED"}
            className={
              item.provider === "SIMULATED"
                ? "rounded-xl border border-[#a50064]/40 px-4 py-3 font-semibold text-[#a50064] disabled:opacity-50"
                : "rounded-xl border border-input px-4 py-3 font-semibold text-link disabled:opacity-50"
            }
            onClick={() => void create(item.provider)}
          >
            {item.provider === "SIMULATED"
              ? `${MOMO_MOCK_LABEL} — không thu tiền thật`
              : `${item.provider} · ${item.environment === "TEST" ? "Thử nghiệm" : "Thực tế"}`}
          </button>
        ))}
      </div>
      {session && (
        <div className="rounded-xl bg-muted p-4 text-sm">
          <p>
            {providerLabel(session.provider)} · {session.environment} ·{" "}
            {session.status}
          </p>
          {simulated && session.status === "PENDING" && (
            <MomoMockCheckout
              sessionId={session.id}
              amount={session.amount}
              busy={busy}
              onOutcome={(outcome) => void change(outcome)}
            />
          )}
          {!simulated && session.status === "PENDING" && (
            <button
              disabled={busy}
              className="mt-3 rounded-xl border px-4 py-2 disabled:opacity-50"
              onClick={() => void change("CANCELLED")}
            >
              Ngừng phiên này
            </button>
          )}
          {!simulated &&
            session.checkout_url &&
            session.status === "PENDING" && (
              <a
                className="mt-2 inline-block font-bold text-link underline"
                target="_blank"
                rel="noreferrer"
                href={session.checkout_url}
              >
                Mở trang thanh toán{" "}
                {session.environment === "TEST" ? "sandbox" : "provider"}
              </a>
            )}
          {!simulated && (
            <button className="ml-4 underline" onClick={() => void refresh()}>
              Kiểm tra kết quả IPN
            </button>
          )}
          {session.status === "TEST_SUCCEEDED" && (
            <p className="mt-2 text-warning">
              {simulated
                ? `${MOMO_MOCK_LABEL}: thanh toán thành công (demo). Hóa đơn thật vẫn giữ công nợ; cần giao dịch thực tế đã xác minh để tất toán.`
                : "Sandbox thành công; hóa đơn thật vẫn giữ công nợ và cần giao dịch thực tế đã xác minh để tất toán."}
            </p>
          )}
          {session.status === "FAILED" && (
            <p className="mt-2 text-danger" role="status">
              Giao dịch chưa thành công. Hóa đơn chưa được thanh toán bởi giao
              dịch này; hãy kiểm tra công nợ trước khi thử lại.
            </p>
          )}
          {["CANCELLED", "EXPIRED"].includes(session.status) && (
            <p className="mt-2 text-warning">
              Phiên đã hủy hoặc hết hạn; công nợ không tự thay đổi. Nếu tài
              khoản đã bị trừ tiền, hãy liên hệ chủ nhà để đối soát trước khi
              thanh toán lại.
            </p>
          )}
          {session.status === "REVIEW_REQUIRED" && (
            <p className="mt-2 text-warning" role="status">
              Giao dịch cần đối soát với chủ nhà hoặc kế toán. Vui lòng chưa
              thanh toán lại để tránh thu trùng.
            </p>
          )}
        </div>
      )}
      {(error || providers.isError) && (
        <p role="alert" className="text-sm text-danger">
          {error || apiErrorMessage(providers.error)}
        </p>
      )}
    </section>
  );
}
