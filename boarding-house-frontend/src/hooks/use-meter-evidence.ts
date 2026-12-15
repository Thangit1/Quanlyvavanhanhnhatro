"use client";
import { useMutation } from "@tanstack/react-query";
import { useScopedQuery } from "./use-scoped-query";
import { meterEvidenceService } from "@/services/meter-evidence.service";
export function useMeterEvidenceActions() {
  return {
    upload: useMutation({
      mutationFn: (p: {
        room: number;
        type: string;
        purpose: string;
        stage: string;
        file: File;
        key: string;
      }) =>
        meterEvidenceService.upload(
          p.room,
          p.type,
          p.purpose,
          p.stage,
          p.file,
          p.key,
        ),
    }),
    remove: useMutation({ mutationFn: meterEvidenceService.remove }),
    file: useMutation({
      mutationFn: (id: number) => meterEvidenceService.file(id),
    }),
  };
}
export function useMeterEvidenceHistory(
  room: number,
  page: number,
  enabled: boolean,
) {
  return useScopedQuery({
    queryKey: ["meter-evidence-history", room, page],
    queryFn: ({ signal }) => meterEvidenceService.history(room, page, signal),
    enabled: enabled && room > 0,
  });
}
