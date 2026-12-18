import { apiClient, type ApiEnvelope } from "./api-client";
import type { DepositEvidenceFile } from "./deposit-evidence.service";
export type DepositRow = Record<string, string | number | boolean | null>;
export type DepositTransaction = DepositRow & { images: DepositEvidenceFile[] };
export type DepositDetail = DepositRow & {
  transactions: DepositTransaction[];
  refunds: DepositRow[];
};
export type DepositRequest = {
  id: number;
  amount: number;
  actual_confirmed_amount: number | null;
  payment_method: string | null;
  bank_reference: string | null;
  evidence: string;
  status: string;
  version: number;
  review_reason?: string;
  reviewer_name?: string;
  reviewed_at?: string;
  created_at: string;
  images: DepositEvidenceFile[];
};
export const depositLedgerService = {
  async get<T>(path: string, signal?: AbortSignal) {
    return (await apiClient.get<ApiEnvelope<T>>(path, { signal })).data.data;
  },
  async post(path: string, body?: unknown, key?: string) {
    return (
      await apiClient.post(
        path,
        body,
        key ? { headers: { "Idempotency-Key": key } } : undefined,
      )
    ).data;
  },
};
export function depositVietnamNow() {
  const p = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).format(new Date());
  return p.replace(" ", "T");
}
export const DEPOSIT_CONSENT =
  "Tôi đã kiểm tra minh chứng và xác nhận số tiền ghi nhận là chính xác.";
