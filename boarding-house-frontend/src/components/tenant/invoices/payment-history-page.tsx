"use client";

import { useState } from "react";
import Link from "next/link";
import { PaymentTransactionsPanel } from "@/components/shared/payment-transactions-panel";
import { CheckCircle2, Download, ReceiptText } from "lucide-react";
import { useAuth } from "@/providers/auth-provider";
import {
  useTenantInvoices,
  useTenantPayments,
} from "@/hooks/use-tenant-invoices";
import { tenantInvoiceService } from "@/services/tenant-invoice.service";
import {
  EmptyState,
  ErrorState,
  PageLoading,
} from "@/components/shared/dashboard-ui";
import { date, InvoiceBadge, label, money, openBlob } from "./invoice-ui";

export function PaymentHistoryPage() {
  const { user } = useAuth();
  const [page, setPage] = useState(0);
  const [error, setError] = useState("");
  const tenant = user?.activeRole === "TENANT";
  const query = useTenantPayments(tenant, page);
  // Hóa đơn còn phải trả: đặt lên đầu trang để khách bấm "Thanh toán" là trả được ngay.
  const invoices = useTenantInvoices(tenant, { page: 0, size: 20 });
  const due = (invoices.data?.content ?? []).filter(
    (x) =>
      x.remainingAmount > 0 && x.status !== "PAID" && x.status !== "CANCELLED",
  );
  if (query.isLoading) return <PageLoading />;
  async function receipt(id: number) {
    setError("");
    try {
      openBlob((await tenantInvoiceService.receipt(id)).data);
    } catch {
      setError("Không thể mở biên nhận giao dịch.");
    }
  }
  return (
    <main className="mx-auto max-w-6xl space-y-6 p-4 sm:p-6">
      <div>
        <h1 className="text-3xl font-black">Thanh toán</h1>
        <p className="mt-1 text-muted-foreground">
          Trả các hóa đơn còn nợ và xem lại những khoản đã thanh toán.
        </p>
      </div>
      <section aria-labelledby="due-title" className="space-y-3">
        <h2 id="due-title" className="text-lg font-bold">
          Cần thanh toán
        </h2>
        {invoices.isLoading ? (
          <p className="text-sm text-muted-foreground">Đang tải hóa đơn…</p>
        ) : invoices.isError ? (
          <ErrorState onRetry={() => void invoices.refetch()} />
        ) : !due.length ? (
          <p className="flex items-center gap-2 rounded-xl bg-success-muted p-4 text-sm font-semibold text-success">
            <CheckCircle2 className="size-5" /> Bạn không còn hóa đơn nào cần
            thanh toán.
          </p>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {due.map((x) => (
              <article
                key={x.id}
                className="surface-card flex items-center justify-between gap-4 p-4"
              >
                <div className="min-w-0">
                  <p className="text-sm text-muted-foreground">
                    Kỳ {x.billingPeriod} · {x.roomCode}
                  </p>
                  <p className="text-2xl font-black">
                    {money(x.remainingAmount)}
                  </p>
                  <p
                    className={`text-xs ${x.overdueDays > 0 ? "font-semibold text-danger" : "text-muted-foreground"}`}
                  >
                    {x.overdueDays > 0
                      ? `Quá hạn ${x.overdueDays} ngày`
                      : `Hạn ${date(x.dueDate)}`}
                  </p>
                </div>
                <Link
                  href={`/tenant/invoices/${x.id}/payment`}
                  className="shrink-0 rounded-xl bg-primary px-5 py-3 text-sm font-bold text-white hover:bg-primary-hover"
                >
                  Thanh toán
                </Link>
              </article>
            ))}
          </div>
        )}
      </section>
      <h2 className="text-lg font-bold">Lịch sử thanh toán</h2>
      {error && (
        <p className="rounded-xl bg-danger-muted p-3 text-danger">{error}</p>
      )}
      {query.isError ? (
        <ErrorState onRetry={() => void query.refetch()} />
      ) : !query.data?.content.length ? (
        <EmptyState text="Chưa có khoản thanh toán nào được xác nhận." />
      ) : (
        <section className="overflow-hidden surface-card ">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-muted text-left text-muted-foreground">
                <tr>
                  <th className="p-4">Biên nhận</th>
                  <th className="p-4">Hóa đơn</th>
                  <th className="p-4">Thời gian</th>
                  <th className="p-4">Phương thức</th>
                  <th className="p-4">Trạng thái</th>
                  <th className="p-4 text-right">Số tiền</th>
                  <th className="p-4" />
                </tr>
              </thead>
              <tbody>
                {query.data.content.map((x) => (
                  <tr key={x.id} className="border-t">
                    <td className="p-4 font-semibold">
                      <ReceiptText className="mr-2 inline size-4 text-link" />
                      {x.receiptCode}
                    </td>
                    <td className="p-4 text-link">{x.invoiceCode}</td>
                    <td className="p-4">{date(x.paidAt)}</td>
                    <td className="p-4">{label(x.paymentMethod)}</td>
                    <td className="p-4">
                      <InvoiceBadge status={x.status} />
                    </td>
                    <td
                      className={`p-4 text-right font-bold ${x.status === "CONFIRMED" ? "text-success" : "text-muted-foreground"}`}
                    >
                      {money(x.amount)}
                    </td>
                    <td className="p-4">
                      {x.status === "CONFIRMED" && (
                        <button
                          onClick={() => receipt(x.id)}
                          className="inline-flex items-center gap-1 text-link"
                        >
                          <Download className="size-4" />
                          Biên nhận
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
      {(query.data?.totalPages ?? 0) > 1 && (
        <div className="flex justify-center gap-3">
          <button
            disabled={page === 0}
            onClick={() => setPage((v) => v - 1)}
            className="rounded-lg border px-4 py-2 disabled:opacity-40"
          >
            Trang trước
          </button>
          <span className="py-2">
            {page + 1}/{query.data?.totalPages}
          </span>
          <button
            disabled={page + 1 === query.data?.totalPages}
            onClick={() => setPage((v) => v + 1)}
            className="rounded-lg border px-4 py-2 disabled:opacity-40"
          >
            Trang sau
          </button>
        </div>
      )}
      <details className="group surface-card">
        <summary className="cursor-pointer list-none px-5 py-4 font-semibold">
          Các lần thanh toán online (kể cả thử nghiệm, đã hủy, thất bại)
          <span className="ml-2 text-sm font-normal text-muted-foreground group-open:hidden">
            — bấm để xem
          </span>
        </summary>
        <div className="border-t border-border p-2 sm:p-4">
          <PaymentTransactionsPanel />
        </div>
      </details>
    </main>
  );
}
