"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { FileCheck2, FileClock, Files, History, Search } from "lucide-react";
import { useAuth } from "@/providers/auth-provider";
import { useTenantContracts } from "@/hooks/use-tenant-contracts";
import { tenantContractService } from "@/services/tenant-contract.service";
import type { ContractSummary } from "@/types/tenant-contract";
import {
  EmptyState,
  ErrorState,
  PageLoading,
} from "@/components/shared/dashboard-ui";
import { ContractCard } from "./contract-card";

type Tab = "CURRENT" | "EXPIRING" | "HISTORY";
const tabs: Array<[Tab, string]> = [
  ["CURRENT", "Hợp đồng hiện tại"],
  ["EXPIRING", "Sắp hết hạn"],
  ["HISTORY", "Lịch sử hợp đồng"],
];

export function ContractListPage() {
  const { user } = useAuth();
  const [tab, setTab] = useState<Tab>("CURRENT");
  const [search, setSearch] = useState("");
  const [keyword, setKeyword] = useState("");
  const [page, setPage] = useState(0);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setKeyword(search.trim());
      setPage(0);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [search]);
  const [sort, setSort] = useState("endDate,desc");
  const [downloading, setDownloading] = useState<number | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const query = useTenantContracts(user?.activeRole === "TENANT", {
    page,
    size: 50,
    sort,
    keyword: keyword || undefined,
  });
  const contracts = useMemo(
    () => query.data?.content ?? [],
    [query.data?.content],
  );
  const groups = useMemo(
    () => ({
      current: contracts.filter((item) =>
        [
          "ACTIVE",
          "PENDING_CONFIRMATION",
          "TERMINATION_REQUESTED",
          "SETTLING",
        ].includes(item.status),
      ),
      expiring: contracts.filter((item) => item.status === "EXPIRING"),
      history: contracts.filter((item) =>
        ["EXPIRED", "TERMINATED", "CANCELLED"].includes(item.status),
      ),
    }),
    [contracts],
  );
  const visible = useMemo(() => {
    const source =
      tab === "CURRENT"
        ? groups.current
        : tab === "EXPIRING"
          ? groups.expiring
          : groups.history;
    return source;
  }, [groups, tab]);

  async function download(contract: ContractSummary) {
    setActionError(null);
    setDownloading(contract.id);
    try {
      const response = await tenantContractService.downloadContract(
        contract.id,
      );
      const disposition = response.headers["content-disposition"] as
        string | undefined;
      const encoded = disposition?.match(/filename\*=UTF-8''([^;]+)/i)?.[1];
      const fallback = disposition?.match(/filename="?([^";]+)"?/i)?.[1];
      const fileName = encoded
        ? decodeURIComponent(encoded)
        : (fallback ?? `${contract.contractCode}.pdf`);
      const url = URL.createObjectURL(response.data);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = fileName;
      anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      setActionError("Không thể tải tệp hợp đồng. Vui lòng thử lại.");
    } finally {
      setDownloading(null);
    }
  }
  if (query.isLoading) return <PageLoading />;

  return (
    <main className="mx-auto max-w-7xl space-y-6 p-4 sm:p-6">
      <nav aria-label="Breadcrumb" className="text-sm text-muted-foreground">
        <Link href="/tenant/home" className="hover:text-link">
          Trang chủ
        </Link>
        <span aria-hidden="true"> / </span>
        <span>Hợp đồng</span>
      </nav>
      <header>
        <h1 className="text-2xl font-extrabold text-foreground sm:text-3xl">
          Hợp đồng thuê phòng
        </h1>
        <p className="mt-2 text-muted-foreground">
          Theo dõi hợp đồng hiện tại và lịch sử thuê phòng của bạn.
        </p>
      </header>
      {query.isError && <ErrorState onRetry={() => void query.refetch()} />}
      {actionError && (
        <div
          role="alert"
          className="rounded-xl border border-danger-border bg-danger-muted p-4 text-sm text-danger"
        >
          {actionError}
        </div>
      )}
      {query.data && (
        <>
          <section
            aria-label="Tóm tắt hợp đồng"
            className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4"
          >
            {[
              {
                value: query.data.totalElements,
                label: "Tổng hợp đồng",
                Icon: Files,
                colors: "bg-accent text-link",
              },
              {
                value: groups.current.length,
                label: "Đang hiệu lực",
                Icon: FileCheck2,
                colors: "bg-success-muted text-success",
              },
              {
                value: groups.expiring.length,
                label: "Sắp hết hạn",
                Icon: FileClock,
                colors: "bg-warning-muted text-warning",
              },
              {
                value: groups.history.length,
                label: "Đã kết thúc",
                Icon: History,
                colors: "bg-muted text-secondary-foreground",
              },
            ].map(({ value, label, Icon, colors }) => (
              <article key={label} className="surface-card p-5 sm:p-6 ">
                <div className="flex items-center justify-between">
                  <span className="text-sm text-muted-foreground">{label}</span>
                  <span
                    className={`grid size-9 place-items-center rounded-xl ${colors}`}
                  >
                    <Icon className="size-5" />
                  </span>
                </div>
                <p className="mt-3 text-3xl font-extrabold text-foreground">
                  {value}
                </p>
              </article>
            ))}
          </section>
          <section className="surface-card p-4 ">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
              <div
                role="tablist"
                aria-label="Loại hợp đồng"
                className="flex overflow-x-auto rounded-xl bg-muted p-1"
              >
                {tabs.map(([value, label]) => (
                  <button
                    key={value}
                    role="tab"
                    aria-selected={tab === value}
                    onClick={() => setTab(value)}
                    className={`whitespace-nowrap rounded-lg px-4 py-2 text-sm font-semibold ${tab === value ? "bg-card text-link shadow-card" : "text-muted-foreground"}`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div className="flex flex-col gap-2 sm:flex-row">
                <label className="relative">
                  <span className="sr-only">Tìm hợp đồng</span>
                  <Search className="absolute left-3 top-2.5 size-4 text-muted-foreground" />
                  <input
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    placeholder="Mã hợp đồng, phòng, người thuê, nhà trọ"
                    className="w-full rounded-xl border border-input py-2 pl-9 pr-3 text-sm focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-2 focus:border-ring sm:w-64"
                  />
                </label>
                <label>
                  <span className="sr-only">Sắp xếp</span>
                  <select
                    value={sort}
                    onChange={(event) => {
                      setSort(event.target.value);
                      setPage(0);
                    }}
                    className="w-full rounded-xl border border-input bg-card px-3 py-2 text-sm sm:w-auto"
                  >
                    <option value="endDate,desc">Ngày kết thúc mới nhất</option>
                    <option value="endDate,asc">Sắp hết hạn trước</option>
                    <option value="startDate,desc">
                      Ngày bắt đầu mới nhất
                    </option>
                  </select>
                </label>
              </div>
            </div>
          </section>
          <section
            aria-live="polite"
            aria-busy={query.isFetching}
            className="space-y-4"
          >
            {visible.length ? (
              visible.map((contract) => (
                <ContractCard
                  key={contract.id}
                  contract={contract}
                  downloading={downloading === contract.id}
                  onDownload={download}
                />
              ))
            ) : (
              <EmptyState
                text={
                  contracts.length
                    ? "Không có hợp đồng phù hợp với bộ lọc."
                    : "Bạn chưa có hợp đồng thuê phòng."
                }
              />
            )}
          </section>
          {query.data.totalPages > 1 && (
            <nav
              aria-label="Phân trang hợp đồng"
              className="flex flex-wrap items-center justify-center gap-3 text-sm"
            >
              <button
                type="button"
                disabled={page === 0 || query.isFetching}
                onClick={() => setPage((value) => value - 1)}
                className="rounded-xl border px-4 py-2 disabled:opacity-50"
              >
                Trang trước
              </button>
              <span>
                Trang {page + 1} / {query.data.totalPages}
              </span>
              <button
                type="button"
                disabled={page + 1 >= query.data.totalPages || query.isFetching}
                onClick={() => setPage((value) => value + 1)}
                className="rounded-xl border px-4 py-2 disabled:opacity-50"
              >
                Trang sau
              </button>
            </nav>
          )}
        </>
      )}
    </main>
  );
}
