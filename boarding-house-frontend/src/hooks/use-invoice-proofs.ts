"use client";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useScopedQuery } from "./use-scoped-query";
import { invoiceProofService } from "@/services/invoice-proof.service";
import type { ProofApproval, ProofPortal } from "@/types/invoice-proof";
export function usePendingInvoiceProofs(propertyId?: number) {
  return useScopedQuery({
    queryKey: ["pending-invoice-proofs", propertyId],
    queryFn: ({ signal }) => invoiceProofService.pending(propertyId, signal),
    refetchInterval: 10000,
  });
}
export function useInvoiceProofs(invoice: number) {
  return useScopedQuery({
    queryKey: ["invoice-proofs", invoice],
    queryFn: ({ signal }) => invoiceProofService.list(invoice, signal),
    enabled: invoice > 0,
    refetchInterval: 10000,
  });
}
export function useProofActions(invoice: number) {
  const qc = useQueryClient();
  const refresh = async () => {
    await qc.invalidateQueries();
  };
  return {
    approve: useMutation({
      mutationFn: (request: {
        id: number;
        payload: ProofApproval;
        key: string;
      }) =>
        invoiceProofService.approve(
          invoice,
          request.id,
          request.payload,
          request.key,
        ),
      onSuccess: refresh,
      onError: refresh,
    }),
    reject: useMutation({
      mutationFn: (request: { id: number; version: number; reason: string }) =>
        invoiceProofService.reject(invoice, request.id, request),
      onSuccess: refresh,
      onError: refresh,
    }),
  };
}
export function useProofFile(id: number, portal: ProofPortal) {
  return useScopedQuery({
    queryKey: ["invoice-proof-file", portal, id],
    queryFn: ({ signal }) => invoiceProofService.file(id, portal, signal),
    enabled: id > 0,
    gcTime: 0,
    staleTime: 0,
    retry: 1,
  });
}
