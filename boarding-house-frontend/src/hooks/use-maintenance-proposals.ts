"use client";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useScopedQuery } from "@/hooks/use-scoped-query";
import {
  maintenanceProposalsService as api,
  type ProposalKind,
} from "@/services/maintenance-proposals.service";
export function useMaintenanceProposals(
  tab: ProposalKind,
  taskId: number,
  propertyId: number,
  page: number,
) {
  return useScopedQuery({
    queryKey: ["maintenance-proposals", tab, taskId, propertyId, page],
    queryFn: ({ signal }) => api.list(tab, taskId, propertyId, page, signal),
    enabled: taskId > 0 && propertyId > 0,
    refetchInterval: 15_000,
  });
}
export function useReviewMaintenanceProposal() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (x: {
      tab: ProposalKind;
      id: number;
      version: number;
      approve: boolean;
      reason: string;
    }) =>
      api.review(x.tab, x.id, {
        version: x.version,
        approve: x.approve,
        reason: x.reason,
      }),
    onSuccess: async () => {
      await Promise.all(
        [
          "maintenance-proposals",
          "operations-workspace",
          "maintenance-detail",
          "admin-maintenance",
          "maintenance-summary",
          "technician-task",
          "technician-tasks",
          "technician-dashboard",
          "technician-notifications",
          "technician-material-requests",
        ].map((key) => qc.invalidateQueries({ queryKey: [key] })),
      );
    },
  });
}
