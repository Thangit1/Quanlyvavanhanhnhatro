import { apiClient, type ApiEnvelope } from "@/services/api-client";
import type {
  AiSuggestion,
  AiSuggestionRequest,
  IntegrationConfiguration,
  IntegrationKind,
  IntegrationOperation,
  IntegrationSavePayload,
  ZaloTemplate,
} from "@/types/integration";

const base = "/owner/integrations";
/** Backend bắt buộc Idempotency-Key cho thao tác có tác dụng phụ (gửi thử, gọi provider). */
const idempotent = () => ({ "Idempotency-Key": crypto.randomUUID() });

export const integrationService = {
  list: (signal?: AbortSignal) =>
    apiClient
      .get<ApiEnvelope<IntegrationConfiguration[]>>(base, { signal })
      .then(({ data }) => data.data),
  history: (kind: IntegrationKind, signal?: AbortSignal) =>
    apiClient
      .get<ApiEnvelope<Record<string, unknown>[]>>(`${base}/${kind}/history`, {
        signal,
      })
      .then(({ data }) => data.data),
  zaloTemplates: (signal?: AbortSignal) =>
    apiClient
      .get<ApiEnvelope<ZaloTemplate[]>>(`${base}/ZALO/templates`, { signal })
      .then(({ data }) => data.data),
  save: (kind: IntegrationKind, payload: IntegrationSavePayload) =>
    apiClient.put(`${base}/${kind}`, payload).then(({ data }) => data),
  execute: (kind: IntegrationKind, operation: string, payload: unknown = {}) =>
    apiClient
      .post<ApiEnvelope<IntegrationOperation>>(
        `${base}/${kind}/${operation}`,
        payload,
        {
          timeout: 95000,
          headers: idempotent(),
        },
      )
      .then(({ data }) => data.data),
  suggestAi: (payload: AiSuggestionRequest) =>
    apiClient
      .post<ApiEnvelope<AiSuggestion>>(`${base}/AI/suggest`, payload, {
        timeout: 25000,
        headers: idempotent(),
      })
      .then(({ data }) => data.data),
  zaloOauth: () =>
    apiClient
      .post<ApiEnvelope<{ url: string }>>(`${base}/ZALO/oauth`)
      .then(({ data }) => data.data),
  disconnectZalo: () =>
    apiClient.delete(`${base}/ZALO/connection`).then(({ data }) => data),
  generateVapid: () =>
    apiClient.post(`${base}/WEB_PUSH/keys`).then(({ data }) => data),
};
