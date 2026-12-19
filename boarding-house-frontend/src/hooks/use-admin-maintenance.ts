"use client";
import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useScopedQuery as useQuery } from "@/hooks/use-scoped-query";
import { adminMaintenanceService as api } from "@/services/admin-maintenance.service";
import type {
  MaintenanceFilters,
  MaintenancePayload,
} from "@/types/admin-maintenance";
export function useMaintenanceData(filters: MaintenanceFilters) {
  return {
    summary: useQuery({
      queryKey: ["maintenance-summary", filters.propertyId],
      queryFn: () => api.summary(filters),
    }),
    list: useQuery({
      queryKey: ["admin-maintenance", filters],
      queryFn: () => api.list(filters),
    }),
    options: useMaintenanceOptions(filters.propertyId),
  };
}
export function useMaintenanceOptions(propertyId?: number) {
  return useQuery({
    queryKey: ["maintenance-options", propertyId],
    queryFn: () => api.options(propertyId),
    staleTime: 60000,
  });
}
export function useMaintenanceEvidence(id: number) {
  return useQuery({
    queryKey: ["maintenance-evidence", id],
    queryFn: ({ signal }) => api.attachments(id, signal),
    enabled: id > 0,
  });
}
export function useMaintenanceFile(id: number) {
  return useMutation({
    mutationFn: (fileId: number) => api.attachment(id, fileId),
  });
}
export function useMaintenanceDetail(id: number) {
  return useQuery({
    queryKey: ["maintenance-detail", id],
    queryFn: () => api.detail(id),
    enabled: id > 0,
  });
}
export function useMaintenanceMutations(id?: number) {
  const [creationKey] = useState(() => crypto.randomUUID());
  const qc = useQueryClient();
  const refresh = async () => {
    await Promise.all(
      [
        "admin-maintenance",
        "maintenance-summary",
        "maintenance-calendar",
        "maintenance-evidence",
        "technician-tasks",
        "technician-task",
        "technician-dashboard",
        "technician-calendar",
        "technician-emergency",
        "technician-notifications",
        ...(id ? ["maintenance-detail"] : []),
      ].map((key) => qc.invalidateQueries({ queryKey: [key] })),
    );
  };
  return {
    create: useMutation({
      mutationFn: (p: MaintenancePayload) => api.create(p, creationKey),
      onSuccess: refresh,
    }),
    triage: useMutation({
      mutationFn: (p: object) => api.triage(id!, p),
      onSuccess: refresh,
    }),
    assign: useMutation({
      mutationFn: (p: object) => api.assign(id!, p),
      onSuccess: refresh,
    }),
    schedule: useMutation({
      mutationFn: (p: object) => api.schedule(id!, p),
      onSuccess: refresh,
    }),
    start: useMutation({
      mutationFn: (v: number) => api.start(id!, v),
      onSuccess: refresh,
    }),
    workLog: useMutation({
      mutationFn: (p: object) => api.workLog(id!, p),
      onSuccess: refresh,
    }),
    material: useMutation({
      mutationFn: (p: object) => api.material(id!, p),
      onSuccess: refresh,
    }),
    cost: useMutation({
      mutationFn: (p: object) => api.cost(id!, p),
      onSuccess: refresh,
    }),
    complete: useMutation({
      mutationFn: (p: object) => api.complete(id!, p),
      onSuccess: refresh,
    }),
    inspect: useMutation({
      mutationFn: (p: object) => api.inspect(id!, p),
      onSuccess: refresh,
    }),
    reopen: useMutation({
      mutationFn: (p: object) => api.reopen(id!, p),
      onSuccess: refresh,
    }),
    cancel: useMutation({
      mutationFn: (p: object) => api.cancel(id!, p),
      onSuccess: refresh,
    }),
  };
}
