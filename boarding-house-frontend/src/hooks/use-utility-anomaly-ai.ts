"use client";
import { useMutation } from "@tanstack/react-query";
import { useScopedQuery as useQuery } from "@/hooks/use-scoped-query";
import {
  utilityWorkspaceService,
  type UtilityAiExplainRequest,
  type UtilityPortal,
} from "@/services/utility-workspace.service";

/** Chủ nhà của nhà trọ đã bật AI giải thích bất thường điện nước chưa. */
export const useUtilityAiAvailability = (
  propertyId: number,
  portal: UtilityPortal,
  enabled = true,
) =>
  useQuery({
    queryKey: ["utility-ai-availability", propertyId, portal],
    queryFn: ({ signal }) =>
      utilityWorkspaceService.aiAvailability(propertyId, portal, signal),
    enabled: enabled && propertyId > 0,
    retry: 0,
    staleTime: 60_000,
  });

/** Chỉ giải thích; không thay đổi chỉ số hay hóa đơn. */
export const useUtilityAiExplanation = (portal: UtilityPortal) =>
  useMutation({
    mutationFn: (payload: UtilityAiExplainRequest) =>
      utilityWorkspaceService.aiExplanation(payload, portal),
  });
