"use client";
import { useState } from "react";
import type { PaymentProof } from "@/types/tenant-invoice";
import {
  invoiceDateTime,
  invoiceMoney,
  invoiceState,
} from "@/lib/invoice-presentation";
import { PrivateProofViewer } from "@/components/shared/private-proof-viewer";
export function PaymentProofHistory({ proofs }: { proofs: PaymentProof[] }) {
  const [view, setView] = useState<PaymentProof>();
  if (!proofs.length)
    return (
      <p className="text-sm text-muted-foreground">Chưa gửi minh chứng.</p>
    );
  return (
    <div className="space-y-4">
      {proofs.map((p) => (
        <article
          key={p.id}
          className="min-w-0 space-y-2 rounded-xl border p-4 text-sm"
        >
          <div className="flex flex-wrap justify-between gap-2">
            <h3 className="font-semibold">
              MC-CK-{String(p.id).padStart(6, "0")}
            </h3>
            <span>{invoiceState(p.status)}</span>
          </div>
          <p>Khai báo: {invoiceMoney(p.amount)}</p>
          <p>Giao dịch: {invoiceDateTime(p.transferredAt)}</p>
          <p>Gửi minh chứng: {invoiceDateTime(p.createdAt)}</p>
          {p.transactionReference && (
            <p className="break-all">Mã tham chiếu: {p.transactionReference}</p>
          )}
          {p.status === "PENDING" && (
            <p className="rounded-xl bg-warning-muted p-3 text-warning">
              Đang chờ xác nhận thanh toán. Không chuyển thêm tiền cho cùng
              khoản đang đối soát.
            </p>
          )}
          {p.rejectionReason && (
            <p className="whitespace-pre-wrap text-danger">
              Lý do từ chối: {p.rejectionReason}
            </p>
          )}
          {p.reviewedAt && (
            <p>
              Xử lý: {invoiceDateTime(p.reviewedAt)}
              {p.reviewerName ? ` · ${p.reviewerName}` : ""}
            </p>
          )}
          {p.receivedAmount != null && (
            <p>Thực nhận đã xác nhận: {invoiceMoney(p.receivedAmount)}</p>
          )}
          <button
            className="min-h-10 rounded-xl border px-3 font-semibold"
            onClick={() => setView(p)}
          >
            Xem minh chứng đã gửi
          </button>
        </article>
      ))}
      {view && (
        <PrivateProofViewer
          id={view.id}
          name={view.originalName}
          portal="tenant"
          onClose={() => setView(undefined)}
        />
      )}
    </div>
  );
}
