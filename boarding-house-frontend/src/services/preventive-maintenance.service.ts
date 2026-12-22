import { apiClient, type ApiEnvelope } from "@/services/api-client";
import type {
  PlanAction,
  PlanFilters,
  PlanInput,
  PlanPage,
  PreventivePlan,
} from "@/types/preventive-maintenance";
const base = "/admin/maintenance/preventive-plans";
export const preventiveMaintenanceService = {
  async calendar(
    params: { from: string; to: string; propertyId?: number },
    signal?: AbortSignal,
  ) {
    return (
      await apiClient.get<ApiEnvelope<PreventivePlan[]>>(`${base}/calendar`, {
        params,
        signal,
      })
    ).data.data;
  },
  async list(params: PlanFilters, signal?: AbortSignal) {
    return (
      await apiClient.get<ApiEnvelope<PlanPage>>(base, { params, signal })
    ).data.data;
  },
  async detail(id: number, signal?: AbortSignal) {
    return (
      await apiClient.get<ApiEnvelope<PreventivePlan>>(`${base}/${id}`, {
        signal,
      })
    ).data.data;
  },
  async create(data: PlanInput) {
    return (await apiClient.post<ApiEnvelope<PreventivePlan>>(base, data)).data
      .data;
  },
  async update(id: number, data: PlanInput) {
    return (
      await apiClient.put<ApiEnvelope<PreventivePlan>>(`${base}/${id}`, data)
    ).data.data;
  },
  async state(id: number, action: PlanAction, version: number, reason: string) {
    return (
      await apiClient.post<ApiEnvelope<PreventivePlan>>(
        `${base}/${id}/${action}`,
        { version, reason },
      )
    ).data.data;
  },
  async generate(id: number) {
    return (
      await apiClient.post<
        ApiEnvelope<{
          planId: number;
          taskId: number;
          dueDate: string;
          created: boolean;
        }>
      >(`${base}/${id}/generate`)
    ).data.data;
  },
};
