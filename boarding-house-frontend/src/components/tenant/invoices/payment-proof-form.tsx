"use client";
import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { ImagePlus, Trash2, Upload } from "lucide-react";
import { useInvoiceActions } from "@/hooks/use-tenant-invoices";
import { apiErrorMessage } from "@/lib/api-error";
import { invoiceMoney } from "@/lib/invoice-presentation";
const types: Record<string, string[]> = {
  "image/jpeg": ["jpg", "jpeg"],
  "image/png": ["png"],
  "image/webp": ["webp"],
  "application/pdf": ["pdf"],
};
export function paymentProofFileError(file: File) {
  if (!file.size) return "Tệp minh chứng rỗng.";
  if (file.size > 5 * 1024 * 1024)
    return "Minh chứng không được vượt quá 5 MB.";
  if (
    !types[file.type]?.includes(
      file.name.split(".").at(-1)?.toLowerCase() ?? "",
    )
  )
    return "Chỉ hỗ trợ JPEG, PNG, WebP hoặc PDF đúng định dạng.";
  return "";
}
function SelectedFile({
  file,
  onRemove,
}: {
  file: File;
  onRemove: () => void;
}) {
  const [url] = useState(() => URL.createObjectURL(file));
  useEffect(() => () => URL.revokeObjectURL(url), [url]);
  return (
    <div className="space-y-3 rounded-xl border p-3">
      {file.type.startsWith("image/") && (
        <Image
          src={url}
          unoptimized
          width={640}
          height={480}
          alt="Ảnh minh chứng xem trước"
          className="max-h-64 w-full rounded-lg object-contain"
        />
      )}
      <p className="break-all text-sm font-semibold">{file.name}</p>
      <p className="text-xs text-muted-foreground">
        {(file.size / 1024).toLocaleString("vi-VN", {
          maximumFractionDigits: 1,
        })}{" "}
        KB
      </p>
      <button
        type="button"
        className="inline-flex min-h-10 items-center gap-2 rounded-xl border px-3 text-sm"
        onClick={onRemove}
      >
        <Trash2 className="size-4" />
        Xóa ảnh / tệp đã chọn
      </button>
    </div>
  );
}
function localNow() {
  const p = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date());
  return p.replace(" ", "T");
}
export function PaymentProofForm({
  invoiceId,
  sessionId,
  amount,
}: {
  invoiceId: number;
  sessionId: number;
  amount: number;
}) {
  const actions = useInvoiceActions(invoiceId),
    picker = useRef<HTMLInputElement>(null),
    locked = useRef(false),
    fileSequence = useRef(0);
  const [file, setFile] = useState<File>(),
    [at, setAt] = useState(localNow),
    [reference, setReference] = useState(""),
    [bankName, setBankName] = useState(""),
    [note, setNote] = useState(""),
    [progress, setProgress] = useState(0),
    [validating, setValidating] = useState(false),
    [message, setMessage] = useState(""),
    [success, setSuccess] = useState(false);
  const attempt = useRef<{ signature: string; key: string } | null>(null);
  async function select(selected?: File) {
    const sequence = ++fileSequence.current;
    setFile(undefined);
    setSuccess(false);
    setMessage("");
    if (!selected) return;
    const error = paymentProofFileError(selected);
    if (error) {
      setMessage(error);
      return;
    }
    setValidating(true);
    try {
      if (selected.type.startsWith("image/")) {
        const url = URL.createObjectURL(selected);
        try {
          await new Promise<void>((resolve, reject) => {
            const image = new window.Image();
            image.onload = () =>
              image.width > 16384 ||
              image.height > 16384 ||
              image.width * image.height > 32000000
                ? reject(Error("Ảnh vượt kích thước cho phép."))
                : resolve();
            image.onerror = () =>
              reject(Error("Tệp không phải ảnh hợp lệ hoặc đã bị hỏng."));
            image.src = url;
          });
        } finally {
          URL.revokeObjectURL(url);
        }
      } else if (
        new TextDecoder().decode(await selected.slice(0, 5).arrayBuffer()) !==
        "%PDF-"
      )
        throw Error("Nội dung tệp PDF không hợp lệ.");
      if (sequence === fileSequence.current) setFile(selected);
    } catch (e) {
      if (sequence === fileSequence.current)
        setMessage(
          e instanceof Error ? e.message : "Không đọc được minh chứng.",
        );
    } finally {
      if (sequence === fileSequence.current) setValidating(false);
    }
  }
  async function submit() {
    if (locked.current) return;
    setMessage("");
    setSuccess(false);
    if (!file || !at || !reference.trim()) {
      setMessage(
        "Vui lòng chọn minh chứng hợp lệ, nhập thời gian chuyển và mã giao dịch ngân hàng.",
      );
      return;
    }
    locked.current = true;
    setProgress(0);
    try {
      const signature = JSON.stringify([
        invoiceId,
        sessionId,
        amount,
        at,
        reference.trim(),
        bankName,
        note,
        file.name,
        file.size,
        file.lastModified,
      ]);
      if (attempt.current?.signature !== signature)
        attempt.current = { signature, key: crypto.randomUUID() };
      await actions.proof.mutateAsync({
        sessionId,
        amount,
        transferredAt: at,
        transactionReference: reference.trim(),
        bankName,
        note,
        file,
        idempotencyKey: attempt.current.key,
        onProgress: setProgress,
      });
      setSuccess(true);
      setMessage(
        "Đã lưu minh chứng. Đang chờ kiểm tra và xác nhận tiền thực nhận.",
      );
      setFile(undefined);
    } catch (e) {
      setMessage(
        apiErrorMessage(
          e,
          "Không gửi được minh chứng. Vui lòng kiểm tra và thử lại.",
        ),
      );
    } finally {
      locked.current = false;
    }
  }
  const busy = actions.proof.isPending;
  return (
    <details className="rounded-xl border border-border">
      <summary className="cursor-pointer p-4 font-semibold">
        Đã chuyển khoản? Gửi minh chứng để đối soát
      </summary>
      <form
        noValidate
        className="space-y-4 border-t p-4"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <p className="text-sm">
          Số tiền khai báo chuyển khoản: <strong>{invoiceMoney(amount)}</strong>
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          {[
            ["Mã giao dịch ngân hàng *", reference, setReference, "text", 100],
            ["Thời gian giao dịch *", at, setAt, "datetime-local", undefined],
            ["Ngân hàng chuyển", bankName, setBankName, "text", 150],
            ["Ghi chú", note, setNote, "text", 500],
          ].map(([label, value, setter, type, max]) => (
            <label className="min-w-0 text-sm" key={String(label)}>
              {String(label)}
              <input
                disabled={busy}
                className="mt-1 block min-h-11 w-full rounded-xl border border-input bg-card px-3"
                type={String(type)}
                value={String(value)}
                maxLength={max as number | undefined}
                onChange={(e) =>
                  (setter as (value: string) => void)(e.target.value)
                }
              />
            </label>
          ))}
        </div>
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            if (!busy) void select(e.dataTransfer.files[0]);
          }}
        >
          <button
            type="button"
            disabled={busy}
            onClick={() => picker.current?.click()}
            className="flex min-h-32 w-full flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-input bg-muted/40 p-4 text-center"
          >
            <ImagePlus className="size-7 text-primary" />
            <span className="text-sm font-semibold">
              {file
                ? "Nhấn để thay đổi minh chứng"
                : "Nhấn để chọn ảnh hoặc kéo thả ảnh vào đây"}
            </span>
            <span className="text-xs text-muted-foreground">
              JPEG, PNG, WebP, PDF · tối đa 5 MB
            </span>
          </button>
          <input
            ref={picker}
            type="file"
            className="sr-only"
            tabIndex={-1}
            aria-label="Tệp minh chứng chuyển khoản"
            accept="image/jpeg,image/png,image/webp,application/pdf"
            disabled={busy}
            onChange={(e) => {
              void select(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
        </div>
        {file && (
          <SelectedFile
            key={`${file.name}-${file.lastModified}`}
            file={file}
            onRemove={() => {
              if (!busy) void select();
            }}
          />
        )}
        {validating && <p role="status">Đang kiểm tra tệp…</p>}
        {busy && (
          <div role="status">
            <p>Đang gửi minh chứng: {progress}%</p>
            <progress className="w-full" max={100} value={progress} />
          </div>
        )}
        {message && (
          <p
            role={success ? "status" : "alert"}
            className={`text-sm ${success ? "text-success" : "text-danger"}`}
          >
            {message}
          </p>
        )}
        <button
          disabled={busy || validating || !file || !at || !reference.trim()}
          className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-primary px-4 font-semibold text-white disabled:opacity-50"
        >
          <Upload className="size-4" />
          {busy ? "Đang gửi…" : "Gửi minh chứng"}
        </button>
      </form>
    </details>
  );
}
