"use client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { integrationService as service } from "@/services/integration.service";
import type {
  AiSuggestionRequest,
  IntegrationKind,
  IntegrationSavePayload,
} from "@/types/integration";

const CENTER = "integration-center";
const HISTORY = "integration-history";

export const useIntegrations = (userId: number | undefined, enabled: boolean) =>
  useQuery({
    queryKey: [CENTER, userId],
    queryFn: ({ signal }) => service.list(signal),
    enabled,
  });

export const useIntegrationHistory = (
  userId: number | undefined,
  kind: IntegrationKind | undefined,
) =>
  useQuery({
    queryKey: [HISTORY, userId, kind],
    queryFn: ({ signal }) => service.history(kind as IntegrationKind, signal),
    enabled: !!kind,
  });

export const useZaloTemplates = (enabled: boolean) =>
  useQuery({
    queryKey: ["integration-templates"],
    queryFn: ({ signal }) => service.zaloTemplates(signal),
    enabled,
  });

/** Làm mới cấu hình (và nhật ký nếu cần) sau mỗi thao tác thay đổi trạng thái. */
function useRefresh() {
  const client = useQueryClient();
  return async (withHistory = false) => {
    await client.invalidateQueries({ queryKey: [CENTER] });
    if (withHistory) await client.invalidateQueries({ queryKey: [HISTORY] });
  };
}

export function useIntegrationOperation() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (input: {
      kind: IntegrationKind;
      operation: string;
      payload?: unknown;
    }) => service.execute(input.kind, input.operation, input.payload),
    onSettled: () => refresh(true),
  });
}

export function useSaveIntegration() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (input: {
      kind: IntegrationKind;
      payload: IntegrationSavePayload;
    }) => service.save(input.kind, input.payload),
    onSuccess: () => refresh(),
  });
}

export const useAiSuggestion = () =>
  useMutation({
    mutationFn: (payload: AiSuggestionRequest) => service.suggestAi(payload),
  });

export const useZaloOauth = () =>
  useMutation({ mutationFn: () => service.zaloOauth() });

export function useDisconnectZalo() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: () => service.disconnectZalo(),
    onSuccess: () => refresh(),
  });
}

export function useGenerateVapid() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: () => service.generateVapid(),
    onSuccess: () => refresh(),
  });
}
