"use client";
import { useMutation } from "@tanstack/react-query";
import { handoverEvidenceService } from "@/services/handover-evidence.service";
import { depositEvidenceService } from "@/services/deposit-evidence.service";
import { useScopedQuery } from "./use-scoped-query";
export function useHandoverEvidenceBlob(
  id: number,
  kind: "handover" | "deposit" = "handover",
) {
  return useScopedQuery({
    queryKey: [kind + "-evidence-blob", id],
    queryFn: ({ signal }) =>
      (kind === "deposit"
        ? depositEvidenceService
        : handoverEvidenceService
      ).file(id, signal),
    enabled: id > 0,
    staleTime: 60000,
    gcTime: 0,
    refetchInterval: false,
  });
}
export function useHandoverReportSearch(keyword: string, page: number) {
  return useScopedQuery({
    queryKey: ["handover-report-search", keyword, page],
    queryFn: ({ signal }) =>
      handoverEvidenceService.search(keyword, page, signal),
    enabled: !!keyword.trim(),
  });
}
export function useHandoverEvidenceActions(
  kind: "handover" | "deposit" = "handover",
) {
  const service =
    kind === "deposit" ? depositEvidenceService : handoverEvidenceService;
  return {
    upload: useMutation({
      mutationFn: (p: {
        contract: number;
        file: File;
        key: string;
        progress: (value: number) => void;
      }) => service.upload(p.contract, p.file, p.key, p.progress),
    }),
    remove: useMutation({ mutationFn: service.remove }),
    file: useMutation({
      mutationFn: (id: number) => service.file(id),
    }),
  };
}
