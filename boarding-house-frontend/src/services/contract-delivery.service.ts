import { apiClient, type ApiEnvelope } from "./api-client";
export type ContractDeliveryRow = {
  id: number;
  channel: string;
  status: string;
  result_code?: string;
  source_key: string;
  created_at?: string | null;
  finished_at?: string | null;
};
export type ContractDeliveryState = {
  businessEmailEnabled: boolean;
  contractStatus: string;
  contractUrl: string;
  resendAfterSeconds: number;
  deliveries: ContractDeliveryRow[];
  submissionErrors: { description: string }[];
};
export const contractDeliveryService = {
  async status(id: number, signal?: AbortSignal) {
    return (
      await apiClient.get<ApiEnvelope<ContractDeliveryState>>(
        `/admin/contracts/${id}/delivery`,
        { signal },
      )
    ).data.data;
  },
  async resend(id: number, key: string) {
    return (
      await apiClient.post<ApiEnvelope<ContractDeliveryState>>(
        `/admin/contracts/${id}/delivery/resend`,
        {},
        { headers: { "Idempotency-Key": key } },
      )
    ).data.data;
  },
};
