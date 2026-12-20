import { apiClient, type ApiEnvelope } from "@/services/api-client";
import type { ProposalPage } from "@/lib/maintenance-proposals";
export type ProposalKind = "costs" | "approvals";
export const maintenanceProposalsService = {
  async list(
    tab: ProposalKind,
    maintenanceId: number,
    propertyId: number,
    page = 0,
    signal?: AbortSignal,
  ) {
    return (
      await apiClient.get<ApiEnvelope<ProposalPage>>("/admin/operations", {
        params: {
          tab,
          maintenanceId,
          propertyId,
          status: "PENDING",
          page,
          size: 20,
        },
        signal,
      })
    ).data.data;
  },
  async review(
    tab: ProposalKind,
    id: number,
    decision: { version: number; approve: boolean; reason: string },
  ) {
    // The API resolves the actual property from this proposal ID; never send the global property filter.
    return (
      await apiClient.post(
        `/admin/operations/${tab === "costs" ? "costs" : "material-requests"}/${id}/review`,
        decision,
      )
    ).data;
  },
};
