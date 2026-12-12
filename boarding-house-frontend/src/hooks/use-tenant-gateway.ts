"use client";
import { useMutation } from "@tanstack/react-query";
import { useScopedQuery as useQuery } from "@/hooks/use-scoped-query";
import {
  tenantGatewayService as service,
  type GatewaySession,
  type MockOutcome,
} from "@/services/tenant-gateway.service";

export const useInvoiceGateways = (invoiceId: number) =>
  useQuery({
    queryKey: ["invoice-gateways", invoiceId],
    queryFn: ({ signal }) => service.gateways(invoiceId, signal),
  });

export const usePendingGatewaySession = (invoiceId: number) =>
  useQuery({
    queryKey: ["invoice-gateway-pending", invoiceId],
    queryFn: () => service.pending(invoiceId),
  });

export function useGatewayActions(invoiceId: number) {
  const create = useMutation({
    mutationFn: (input: { provider: string; key: string }) =>
      service.create(invoiceId, input.provider, input.key),
  });
  const refresh = useMutation({
    mutationFn: (sessionId: number) => service.session(sessionId),
  });
  const change = useMutation({
    mutationFn: (input: { session: GatewaySession; outcome: MockOutcome }) =>
      service.change(input.session, input.outcome),
  });
  return { create, refresh, change };
}
