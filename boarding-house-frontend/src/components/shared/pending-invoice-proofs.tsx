"use client";
import Link from "next/link";
import { useAuth } from "@/providers/auth-provider";
import { usePendingInvoiceProofs } from "@/hooks/use-invoice-proofs";
import { invoiceCodeLabel, invoiceMoney } from "@/lib/invoice-presentation";
import { apiErrorMessage } from "@/lib/api-error";
export function PendingInvoiceProofs({ propertyId }: { propertyId?: number }) {
  const { user } = useAuth(),
    q = usePendingInvoiceProofs(propertyId);
  if (q.isLoading)
    return (
      <p role="status" className="text-sm text-muted-foreground">
        Đang kiểm tra giao dịch chờ đối soát…
      </p>
    );
  if (q.isError)
    return (
      <p role="alert" className="text-sm text-danger">
        {apiErrorMessage(q.error, "Không tải được giao dịch chờ đối soát.")}
      </p>
    );
  if (!q.data?.totalElements) return null;
  const root = user?.activeRole === "ACCOUNTANT" ? "/accountant" : "/admin";
  return (
    <section className="surface-card space-y-3 p-4">
      <h2 className="font-bold">
        Chuyển khoản chờ xác nhận · {q.data.totalElements}
      </h2>
      <p className="text-sm text-muted-foreground">
        Chưa tính vào khoản thu hoặc số tiền đã thanh toán.
      </p>
      <ul className="space-y-2">
        {q.data.rows.slice(0, 5).map((p) => (
          <li key={p.id}>
            <Link
              href={`${root}/invoices/${p.invoice_id}#payment-proofs`}
              className="block break-words rounded-xl border p-3 text-sm text-link"
            >
              {p.tenant_name} · {p.property_name} · {p.room_code} ·{" "}
              {invoiceCodeLabel(p.invoice_code, p.invoice_id)} ·{" "}
              {invoiceMoney(p.amount)}
            </Link>
          </li>
        ))}
      </ul>
      {q.data.totalElements > 5 && (
        <Link className="text-sm text-link underline" href={`${root}/invoices`}>
          Xem danh sách hóa đơn để xử lý các giao dịch còn lại
        </Link>
      )}
    </section>
  );
}
