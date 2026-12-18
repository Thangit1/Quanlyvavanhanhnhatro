"use client";
import { useMutation } from "@tanstack/react-query";
import { handoverEvidenceService } from "@/services/handover-evidence.service";
import { useScopedQuery } from "./use-scoped-query";
export function useHandoverEvidenceBlob(id: number) {
  return useScopedQuery({
    queryKey: ["handover-evidence-blob", id],
    queryFn: ({ signal }) => handoverEvidenceService.file(id, signal),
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
export function useHandoverEvidenceActions() {
  return {
    upload: useMutation({
      mutationFn: (p: {
        contract: number;
        file: File;
        key: string;
        progress: (value: number) => void;
      }) =>
        handoverEvidenceService.upload(p.contract, p.file, p.key, p.progress),
    }),
    remove: useMutation({ mutationFn: handoverEvidenceService.remove }),
    file: useMutation({
      mutationFn: (id: number) => handoverEvidenceService.file(id),
    }),
  };
}
