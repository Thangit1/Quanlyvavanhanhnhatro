"use client";
import { useEffect, useRef, useState } from "react";
import { Eye } from "lucide-react";
import { AccountModal } from "@/components/admin/accounts/account-ui";
import { CurrencyInput } from "@/components/ui/number-input";
import { useAuth } from "@/providers/auth-provider";
import { useInvoiceProofs, useProofActions } from "@/hooks/use-invoice-proofs";
import {
  invoiceCodeLabel,
  invoiceDateTime,
  invoiceMoney,
  invoiceState,
} from "@/lib/invoice-presentation";
import { apiErrorMessage } from "@/lib/api-error";
import { requiredNumericValue } from "@/lib/numeric-input";
import type { InvoiceProof } from "@/types/invoice-proof";
import { PrivateProofViewer } from "./private-proof-viewer";
const input =
  "mt-1 w-full rounded-xl border border-input bg-card px-3 py-2 text-sm";
const button =
  "min-h-10 rounded-xl border border-border bg-card px-3 py-2 text-sm font-semibold disabled:opacity-50";
export function InvoiceProofPanel({ invoiceId }: { invoiceId: number }) {
  const { user } = useAuth(),
    q = useInvoiceProofs(invoiceId);
  const anchor = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!q.isLoading && window.location.hash === "#payment-proofs")
      anchor.current?.scrollIntoView({ block: "start", behavior: "smooth" });
  }, [q.isLoading]);
  return (
    <section
      ref={anchor}
      id="payment-proofs"
      className="surface-card scroll-mt-20 space-y-4 p-5"
    >
      <h2 className="text-lg font-bold">Thanh toán chờ xác nhận</h2>
      <p className="text-sm text-muted-foreground">
        Ảnh minh chứng chỉ là thông tin đối soát. Chỉ khoản tiền đã xác nhận hợp
        lệ mới được cộng vào số tiền đã thanh toán.
      </p>
      {q.isLoading ? (
        <p role="status">Đang tải minh chứng…</p>
      ) : q.isError ? (
        <div role="alert">
          <p>{apiErrorMessage(q.error)}</p>
          <button className={button} onClick={() => void q.refetch()}>
            Thử lại
          </button>
        </div>
      ) : q.data?.length ? (
        <div className="space-y-4">
          {[...q.data]
            .sort(
              (a, b) =>
                Number(b.status === "PENDING") - Number(a.status === "PENDING"),
            )
            .map((proof) => (
              <ProofCard
                key={`${user?.id}-${user?.activeRole}-${proof.id}-${proof.version}`}
                proof={proof}
              />
            ))}
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">
          Không có minh chứng chuyển khoản đang chờ xác nhận.
        </p>
      )}
    </section>
  );
}
function ProofCard({ proof: p }: { proof: InvoiceProof }) {
  const actions = useProofActions(p.invoice_id),
    { user } = useAuth();
  const [viewer, setViewer] = useState(false),
    [decision, setDecision] = useState<"approve" | "reject" | null>(null);
  const [amount, setAmount] = useState<number | string>(p.amount),
    [receivedAt, setReceivedAt] = useState(p.transferred_at.slice(0, 19)),
    [reference, setReference] = useState(p.transaction_reference ?? ""),
    [note, setNote] = useState(""),
    [verified, setVerified] = useState(false),
    [error, setError] = useState("");
  const locked = useRef(false),
    attempt = useRef<{ signature: string; key: string } | null>(null);
  const busy = actions.approve.isPending || actions.reject.isPending;
  async function submit() {
    if (locked.current) return;
    locked.current = true;
    setError("");
    try {
      if (!note.trim())
        throw Error(
          decision === "reject"
            ? "Vui lòng nhập lý do từ chối."
            : "Vui lòng ghi chú kết quả đối soát.",
        );
      if (decision === "approve") {
        const receivedAmount = requiredNumericValue(amount);
        if (!verified)
          throw Error("Cần xác nhận đã kiểm tra tiền thực nhận tại ngân hàng.");
        if (receivedAmount <= 0 || receivedAmount > p.remaining_amount)
          throw Error(
            "Số tiền thực nhận phải lớn hơn 0 và không vượt công nợ. Khoản thừa cần xử lý theo quy trình riêng.",
          );
        if (!receivedAt || !reference.trim())
          throw Error("Cần thời điểm nhận tiền và mã giao dịch ngân hàng.");
        const payload = {
          version: p.version,
          receivedAmount,
          receivedAt,
          referenceCode: reference.trim(),
          note: note.trim(),
          receivedVerified: verified,
          issueReceipt: true,
        };
        const signature = JSON.stringify(payload);
        if (attempt.current?.signature !== signature)
          attempt.current = { signature, key: crypto.randomUUID() };
        await actions.approve.mutateAsync({
          id: p.id,
          payload,
          key: attempt.current.key,
        });
      } else
        await actions.reject.mutateAsync({
          id: p.id,
          version: p.version,
          reason: note.trim(),
        });
      setDecision(null);
    } catch (e) {
      setError(apiErrorMessage(e, e instanceof Error ? e.message : undefined));
    } finally {
      locked.current = false;
    }
  }
  return (
    <article className="min-w-0 space-y-4 rounded-xl border border-border p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h3 className="font-semibold">{p.proof_code}</h3>
        <span className="rounded-full bg-muted px-3 py-1 text-xs">
          {invoiceState(p.status)}
        </span>
      </div>
      <dl className="grid min-w-0 gap-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
        {[
          ["Người gửi", p.tenant_name],
          ["Nhà trọ / phòng", `${p.property_name} · ${p.room_code}`],
          ["Hóa đơn", invoiceCodeLabel(p.invoice_code, p.invoice_id)],
          [
            "Kỳ hóa đơn",
            p.billing_period.slice(0, 7).split("-").reverse().join("/"),
          ],
          ["Tổng hóa đơn", invoiceMoney(p.total_amount)],
          ["Đã xác nhận", invoiceMoney(p.paid_amount)],
          ["Còn phải thu", invoiceMoney(p.remaining_amount)],
          ["Số tiền khai báo", invoiceMoney(p.amount)],
          ["Phương thức", "Chuyển khoản / VietQR"],
          ["Thời gian giao dịch", invoiceDateTime(p.transferred_at)],
          ["Gửi minh chứng", invoiceDateTime(p.created_at)],
          ["Mã tham chiếu", p.transaction_reference],
          ["Ngân hàng", p.bank_name],
          ["Ghi chú", p.note],
          [
            "Thực nhận đã xác nhận",
            p.received_amount == null
              ? undefined
              : invoiceMoney(p.received_amount),
          ],
          ["Người xử lý", p.reviewer_name],
          [
            "Thời điểm xử lý",
            p.reviewed_at ? invoiceDateTime(p.reviewed_at) : undefined,
          ],
          ["Lý do từ chối", p.rejection_reason],
          ["Ghi chú đối soát", p.review_note],
        ]
          .filter(([, v]) => v != null && v !== "")
          .map(([label, value]) => (
            <div className="min-w-0" key={label}>
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="break-words font-medium">{value}</dd>
            </div>
          ))}
      </dl>
      <div className="flex flex-wrap gap-2">
        <button className={button} onClick={() => setViewer(true)}>
          <Eye className="mr-2 inline size-4" />
          Xem minh chứng
        </button>
        {p.can_approve && (
          <button
            className={`${button} bg-primary text-primary-foreground`}
            onClick={() => {
              setError("");
              setDecision("approve");
            }}
          >
            Xác nhận đã nhận tiền
          </button>
        )}
        {p.can_reject && (
          <button
            className={`${button} text-danger`}
            onClick={() => {
              setError("");
              setDecision("reject");
            }}
          >
            Từ chối minh chứng
          </button>
        )}
      </div>
      {viewer && (
        <PrivateProofViewer
          id={p.id}
          name={p.original_name}
          portal={user?.activeRole === "ACCOUNTANT" ? "accountant" : "admin"}
          onClose={() => setViewer(false)}
        />
      )}
      {decision && (
        <AccountModal
          title={
            decision === "approve"
              ? "Xác nhận đã nhận tiền"
              : "Xác nhận từ chối minh chứng"
          }
          onClose={() => {
            if (!busy) setDecision(null);
          }}
        >
          <form
            noValidate
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              void submit();
            }}
          >
            <p className="break-words text-sm">
              {p.tenant_name} · {p.room_code} ·{" "}
              {invoiceCodeLabel(p.invoice_code, p.invoice_id)} · Khai báo{" "}
              {invoiceMoney(p.amount)}
            </p>
            {decision === "approve" && (
              <>
                <p className="text-sm">
                  Chuyển khoản / VietQR. Hãy đối chiếu giao dịch ngân hàng thực
                  tế trước khi ghi sổ.
                </p>
                <label className="block text-sm">
                  Số tiền thực nhận đã đối soát
                  <CurrencyInput
                    className={input}
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                  />
                </label>
                <label className="block text-sm">
                  Thời gian nhận tiền
                  <input
                    type="datetime-local"
                    className={input}
                    value={receivedAt}
                    onChange={(e) => setReceivedAt(e.target.value)}
                  />
                </label>
                <label className="block text-sm">
                  Mã tham chiếu giao dịch
                  <input
                    className={input}
                    maxLength={100}
                    value={reference}
                    onChange={(e) => setReference(e.target.value)}
                  />
                </label>
                <p className="text-sm">
                  Còn phải thu dự kiến:{" "}
                  {invoiceMoney(p.remaining_amount - (Number(amount) || 0))}
                </p>
                <label className="flex items-start gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={verified}
                    onChange={(e) => setVerified(e.target.checked)}
                  />
                  Tôi đã kiểm tra và nhận đúng khoản tiền thực tế
                </label>
              </>
            )}
            <label className="block text-sm">
              {decision === "reject"
                ? "Lý do từ chối bắt buộc"
                : "Ghi chú đối soát bắt buộc"}
              <textarea
                className={input}
                maxLength={decision === "reject" ? 1000 : 500}
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
            </label>
            {error && (
              <p role="alert" className="text-sm text-danger">
                {error}
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              <button
                className={button}
                type="button"
                disabled={busy}
                onClick={() => setDecision(null)}
              >
                Quay lại
              </button>
              <button
                className={`${button} bg-primary text-primary-foreground`}
                disabled={
                  busy || !note.trim() || (decision === "approve" && !verified)
                }
              >
                {busy
                  ? "Đang xử lý…"
                  : decision === "approve"
                    ? "Xác nhận và ghi nhận khoản thu"
                    : "Xác nhận từ chối"}
              </button>
            </div>
          </form>
        </AccountModal>
      )}
    </article>
  );
}
