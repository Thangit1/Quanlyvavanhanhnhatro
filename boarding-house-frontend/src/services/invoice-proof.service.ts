import { apiClient, type ApiEnvelope } from "./api-client";
import type {
  InvoiceProof,
  ProofApproval,
  ProofPortal,
} from "@/types/invoice-proof";
export const invoiceProofService = {
  pending: async (propertyId?: number, signal?: AbortSignal) =>
    (
      await apiClient.get<
        ApiEnvelope<{ rows: InvoiceProof[]; totalElements: number }>
      >("/admin/invoices/payment-proofs", {
        params: {
          propertyId: propertyId && propertyId > 0 ? propertyId : undefined,
        },
        signal,
      })
    ).data.data,
  list: async (invoice: number, signal?: AbortSignal) =>
    (
      await apiClient.get<ApiEnvelope<InvoiceProof[]>>(
        `/admin/invoices/${invoice}/payment-proofs`,
        { signal },
      )
    ).data.data,
  approve: async (
    invoice: number,
    id: number,
    payload: ProofApproval,
    key: string,
  ) =>
    (
      await apiClient.post<ApiEnvelope<InvoiceProof>>(
        `/admin/invoices/${invoice}/payment-proofs/${id}/approve`,
        payload,
        { headers: { "Idempotency-Key": key } },
      )
    ).data.data,
  reject: async (
    invoice: number,
    id: number,
    payload: { version: number; reason: string },
  ) =>
    (
      await apiClient.post<ApiEnvelope<InvoiceProof>>(
        `/admin/invoices/${invoice}/payment-proofs/${id}/reject`,
        payload,
      )
    ).data.data,
  file: async (id: number, portal: ProofPortal, signal?: AbortSignal) =>
    (
      await apiClient.get<Blob>(`/${portal}/payment-proofs/${id}/file`, {
        responseType: "blob",
        signal,
      })
    ).data,
};
