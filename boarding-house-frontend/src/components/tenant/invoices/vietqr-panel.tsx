"use client";
import { useState } from "react";
import { useScopedQuery } from "@/hooks/use-scoped-query";
import { apiClient, type ApiEnvelope } from "@/services/api-client";
type Instructions = {
  available: boolean;
  qrUrl?: string;
  amount?: number;
  transferContent?: string;
};
export function VietQrPanel({
  invoiceId,
  sessionId,
}: {
  invoiceId: number;
  sessionId: number;
}) {
  const [imageFailed, setImageFailed] = useState(false);
  const query = useScopedQuery({
    queryKey: ["invoice-vietqr", invoiceId, sessionId],
    queryFn: async () =>
      (
        await apiClient.get<ApiEnvelope<Instructions>>(
          `/tenant/invoices/${invoiceId}/bank-transfer/${sessionId}/qr`,
        )
      ).data.data,
    retry: false,
  });
  if (query.isLoading)
    return <p className="text-sm text-muted-foreground">Đang tạo mã QR…</p>;
  if (query.isError || !query.data?.available || imageFailed)
    return (
      <p className="rounded-xl bg-muted p-4 text-sm text-muted-foreground">
        Chưa tạo được mã QR. Bạn vẫn chuyển khoản được theo thông tin bên cạnh.
      </p>
    );
  return (
    <figure className="mx-auto w-full max-w-[280px] rounded-xl border border-border bg-white p-3 text-center">
      {/* Mã do VietQR sinh động theo phiên, không phải ảnh tĩnh trong repo. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={query.data.qrUrl}
        alt="Mã VietQR đúng số tiền và nội dung chuyển khoản của hóa đơn"
        width={256}
        height={300}
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setImageFailed(true)}
        className="mx-auto max-w-full"
      />
      <figcaption className="mt-2 text-xs text-slate-600">
        Mở app ngân hàng → Quét mã QR
      </figcaption>
    </figure>
  );
}
