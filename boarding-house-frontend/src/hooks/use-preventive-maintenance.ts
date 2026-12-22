"use client";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useScopedQuery } from "@/hooks/use-scoped-query";
import { preventiveMaintenanceService as api } from "@/services/preventive-maintenance.service";
import type {
  PlanAction,
  PlanFilters,
  PlanInput,
} from "@/types/preventive-maintenance";
export function usePreventivePlans(filters: PlanFilters) {
  return useScopedQuery({
    queryKey: ["preventive-plans", filters],
    queryFn: ({ signal }) => api.list(filters, signal),
  });
}
export function usePreventivePlan(id?: number) {
  return useScopedQuery({
    queryKey: ["preventive-plan", id],
    queryFn: ({ signal }) => api.detail(id!, signal),
    enabled: !!id,
  });
}
export function usePreventiveActions() {
  const qc = useQueryClient();
  const refresh = async () => {
    await Promise.all(
      [
        "preventive-plans",
        "preventive-plan",
        "maintenance-plans",
        "maintenance-calendar",
        "admin-maintenance",
        "maintenance-summary",
        "technician-preventive",
        "technician-tasks",
        "technician-calendar",
      ].map((k) => qc.invalidateQueries({ queryKey: [k] })),
    );
  };
  return {
    save: useMutation({
      mutationFn: ({ id, data }: { id?: number; data: PlanInput }) =>
        id ? api.update(id, data) : api.create(data),
      onSuccess: refresh,
    }),
    state: useMutation({
      mutationFn: ({
        id,
        action,
        version,
        reason,
      }: {
        id: number;
        action: PlanAction;
        version: number;
        reason: string;
      }) => api.state(id, action, version, reason),
      onSuccess: refresh,
    }),
    generate: useMutation({
      mutationFn: (id: number) => api.generate(id),
      onSuccess: refresh,
    }),
  };
}
