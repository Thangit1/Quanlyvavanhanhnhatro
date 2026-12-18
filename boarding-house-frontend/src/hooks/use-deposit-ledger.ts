"use client";
import { useMutation } from "@tanstack/react-query";
import { useScopedQuery } from "./use-scoped-query";
import {
  depositLedgerService,
  type DepositRow,
  type DepositDetail,
  type DepositRequest,
} from "@/services/deposit-ledger.service";
export function useDepositAccounts(base: string, keyword = "") {
  return useScopedQuery({
    queryKey: ["deposit-ledger", base, keyword],
    queryFn: ({ signal }) =>
      depositLedgerService.get<DepositRow[]>(
        base + "?keyword=" + encodeURIComponent(keyword),
        signal,
      ),
  });
}
export function useDepositDetail(
  base: string,
  id?: number,
  keyword = "",
  page = 0,
) {
  return useScopedQuery({
    queryKey: ["deposit-ledger-detail", base, id, keyword, page],
    enabled: !!id,
    queryFn: ({ signal }) =>
      depositLedgerService.get<DepositDetail>(
        `${base}/${id}?keyword=${encodeURIComponent(keyword)}&page=${page}`,
        signal,
      ),
  });
}
export function useDepositRequests(base: string) {
  return useScopedQuery({
    queryKey: ["deposit-transfer-requests", base],
    queryFn: ({ signal }) =>
      depositLedgerService.get<DepositRequest[]>(
        base + "/transfer-requests",
        signal,
      ),
  });
}
export function useDepositActions() {
  return useMutation({
    mutationFn: (p: { path: string; body?: unknown; key?: string }) =>
      depositLedgerService.post(p.path, p.body, p.key),
  });
}
export function useDepositInstructions(base: string, enabled: boolean) {
  return useScopedQuery({
    queryKey: ["deposit-transfer-info", base],
    enabled,
    queryFn: ({ signal }) =>
      depositLedgerService.get<{
        bankAvailable: boolean;
        bankName: string;
        accountName: string;
        accountNumber: string;
        transferContent: string;
      }>(base + "/transfer-info", signal),
  });
}
