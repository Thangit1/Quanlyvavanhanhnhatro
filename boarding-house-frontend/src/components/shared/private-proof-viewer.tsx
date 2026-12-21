"use client";
import Image from "next/image";
import { useEffect, useState } from "react";
import { Download, ZoomIn } from "lucide-react";
import { AccountModal } from "@/components/admin/accounts/account-ui";
import { useProofFile } from "@/hooks/use-invoice-proofs";
import { apiErrorMessage } from "@/lib/api-error";
import type { ProofPortal } from "@/types/invoice-proof";
function BlobPreview({ blob, name }: { blob: Blob; name: string }) {
  const [url] = useState(() => URL.createObjectURL(blob));
  const [zoom, setZoom] = useState(false);
  useEffect(() => () => URL.revokeObjectURL(url), [url]);
  return (
    <div className="min-w-0 space-y-3">
      <div className="flex flex-wrap gap-3">
        <a
          className="inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-sm"
          href={url}
          download={name}
        >
          <Download className="size-4" />
          Tải minh chứng
        </a>
        {blob.type.startsWith("image/") && (
          <button
            className="inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-sm"
            onClick={() => setZoom(!zoom)}
          >
            <ZoomIn className="size-4" />
            {zoom ? "Thu nhỏ" : "Phóng to"}
          </button>
        )}
      </div>
      <div className="max-h-[65dvh] overflow-auto rounded-xl border">
        {blob.type.startsWith("image/") ? (
          <Image
            unoptimized
            src={url}
            width={1200}
            height={900}
            alt="Minh chứng chuyển khoản riêng tư"
            className={zoom ? "max-w-none" : "h-auto w-full object-contain"}
          />
        ) : (
          <iframe
            sandbox=""
            title="Minh chứng PDF riêng tư"
            src={url}
            className="h-[60dvh] w-full"
          />
        )}
      </div>
    </div>
  );
}
export function PrivateProofViewer({
  id,
  portal,
  name,
  onClose,
}: {
  id: number;
  portal: ProofPortal;
  name: string;
  onClose: () => void;
}) {
  const q = useProofFile(id, portal);
  return (
    <AccountModal title="Minh chứng thanh toán" onClose={onClose}>
      {q.isLoading ? (
        <p role="status">Đang tải minh chứng…</p>
      ) : q.isError ? (
        <div role="alert">
          <p>
            {apiErrorMessage(
              q.error,
              "Không thể tải minh chứng trong phạm vi được phép.",
            )}
          </p>
          <button onClick={() => void q.refetch()}>Thử lại</button>
        </div>
      ) : (
        q.data && <BlobPreview key={id} blob={q.data} name={name} />
      )}
    </AccountModal>
  );
}
