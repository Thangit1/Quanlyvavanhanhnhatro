import { apiClient, type ApiEnvelope } from "@/services/api-client";

export type InvoiceGateway = { provider: string; environment: string };
export type GatewaySession = {
  id: number;
  provider: string;
  environment: string;
  status: string;
  checkout_url?: string;
  result_code?: string;
  realMoney?: boolean;
  amount?: number;
};
export type MockOutcome = "SUCCESS" | "FAILED" | "CANCELLED";

/** Cổng thanh toán của người thuê. "SIMULATED" = MoMo mô phỏng: chỉ tạo giao dịch TEST, không thu tiền thật. */
export const tenantGatewayService = {
  gateways: async (invoiceId: number, signal?: AbortSignal) =>
    (
      await apiClient.get<ApiEnvelope<InvoiceGateway[]>>(
        `/tenant/invoices/${invoiceId}/gateways`,
        { signal },
      )
    ).data.data,
  create: async (invoiceId: number, provider: string, key: string) =>
    (
      await apiClient.post<ApiEnvelope<GatewaySession>>(
        provider === "SIMULATED"
          ? `/tenant/invoices/${invoiceId}/simulation`
          : `/tenant/invoices/${invoiceId}/gateway/${provider}`,
        {},
        { headers: { "Idempotency-Key": key } },
      )
    ).data.data,
  /** Phiên còn chờ thanh toán của hóa đơn (để tiếp tục hoặc ngừng sau khi tải lại trang). */
  pending: async (invoiceId: number) => {
    const page = (
      await apiClient.get<
        ApiEnvelope<{ content: (GatewaySession & { invoice_id: number })[] }>
      >(`/tenant/gateway-sessions`, { params: { page: 0, size: 20 } })
    ).data.data;
    return (
      page.content.find(
        (s) => s.invoice_id === invoiceId && s.status === "PENDING",
      ) ?? null
    );
  },
  session: async (sessionId: number) =>
    (
      await apiClient.get<ApiEnvelope<GatewaySession>>(
        `/tenant/gateway-sessions/${sessionId}`,
      )
    ).data.data,
  /** Phiên mô phỏng: chọn kết quả; phiên thật: chỉ hủy được. */
  change: async (session: GatewaySession, outcome: MockOutcome) => {
    const simulated = session.provider === "SIMULATED";
    return (
      await apiClient.post<ApiEnvelope<GatewaySession>>(
        `/tenant/gateway-sessions/${session.id}/${simulated ? "simulation-outcome" : "cancel"}`,
        simulated ? { outcome } : {},
      )
    ).data.data;
  },
};
