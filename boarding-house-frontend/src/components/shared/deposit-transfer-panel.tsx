"use client";
import { useRef, useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  useDepositRequests,
  useDepositActions,
  useDepositInstructions,
} from "@/hooks/use-deposit-ledger";
import {
  DEPOSIT_CONSENT,
  depositVietnamNow,
  type DepositRequest,
} from "@/services/deposit-ledger.service";
import type { DepositEvidenceFile } from "@/services/deposit-evidence.service";
import {
  HandoverEvidenceInput,
  EvidenceGalleryDisclosure,
} from "./handover-evidence";
import { CurrencyInput } from "@/components/ui/number-input";
import { apiErrorMessage } from "@/lib/api-error";
import { formatCurrency, formatDate } from "@/lib/format";
const input =
  "mt-1 w-full rounded-xl border border-border bg-card px-3 py-2 text-sm";
export function DepositTransferPanel({
  portal,
  id,
  canReview,
  ready,
  remaining,
}: {
  portal: "admin" | "accountant" | "tenant";
  id: number;
  canReview: boolean;
  ready: boolean;
  remaining: number;
}) {
  const base = `/${portal}/deposit-ledger/${id}`;
  const instructions = useDepositInstructions(
    base,
    portal === "tenant" && ready && remaining > 0,
  );
  const list = useDepositRequests(base),
    action = useDepositActions(),
    client = useQueryClient();
  const [files, setFiles] = useState<DepositEvidenceFile[]>([]),
    [uploading, setUploading] = useState(false),
    [message, setMessage] = useState("");
  const retry = useRef({ body: "", key: "" }),
    lock = useRef(false);
  const pending = list.data?.some((r) => r.status === "PENDING");
  async function declare(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (lock.current || uploading || !files.length) return;
    const data = new FormData(event.currentTarget);
    const body = {
      amount: Number(data.get("amount")),
      method: String(data.get("method")),
      occurredAt: String(data.get("at")),
      bankReference: String(data.get("reference") ?? "").trim() || null,
      evidence: String(data.get("note") ?? ""),
      evidenceIds: files.map((f) => f.id),
    };
    const text = JSON.stringify(body);
    if (text !== retry.current.body)
      retry.current = { body: text, key: crypto.randomUUID() };
    lock.current = true;
    setMessage("");
    try {
      await action.mutateAsync({
        path: base + "/transfer-requests",
        body,
        key: retry.current.key,
      });
      setFiles([]);
      setMessage(
        "Đã gửi minh chứng, chờ người có quyền xác nhận thực thu. Số dư chưa thay đổi.",
      );
      await client.invalidateQueries();
    } catch (error) {
      setMessage(apiErrorMessage(error));
    } finally {
      lock.current = false;
    }
  }
  return (
    <section className="space-y-3 rounded-xl border p-4">
      <h4 className="font-semibold">
        Minh chứng và xác nhận tiền cọc thủ công
      </h4>
      <p className="text-xs text-muted-foreground">
        Ảnh và thông tin chuyển khoản phục vụ kiểm tra thủ công; không phải xác
        minh từ ngân hàng.
      </p>
      {portal === "tenant" && instructions.data?.bankAvailable && (
        <details className="rounded-xl border p-3 text-sm">
          <summary className="cursor-pointer">
            Thông tin nhận chuyển khoản (hướng dẫn)
          </summary>
          <p>
            {instructions.data.bankName} · {instructions.data.accountName}
          </p>
          <p>Số tài khoản: {instructions.data.accountNumber}</p>
          <p>Nội dung: {instructions.data.transferContent}</p>
          <p>Thông tin hướng dẫn không xác nhận tiền đã được nhận.</p>
        </details>
      )}
      {portal === "tenant" &&
        (!ready ? (
          <p className="text-sm text-warning">
            Cần hoàn tất xác nhận hợp đồng trước khi nộp cọc.
          </p>
        ) : remaining > 0 ? (
          <form onSubmit={declare} className="space-y-3">
            <fieldset
              disabled={action.isPending || pending}
              className="space-y-3"
            >
              <label className="block text-sm">
                Số tiền đã nộp
                <CurrencyInput
                  name="amount"
                  className={input}
                  min="0.01"
                  max={remaining}
                  step="0.01"
                  defaultValue={remaining}
                  required
                />
              </label>
              <label className="block text-sm">
                Phương thức
                <select name="method" className={input}>
                  <option value="CASH">Tiền mặt</option>
                  <option value="BANK_TRANSFER">Chuyển khoản</option>
                </select>
              </label>
              <label className="block text-sm">
                Thời gian nộp (Việt Nam)
                <input
                  name="at"
                  type="datetime-local"
                  step="1"
                  defaultValue={depositVietnamNow()}
                  className={input}
                  required
                />
              </label>
              <label className="block text-sm">
                Mã chuyển khoản / phiếu giấy (không bắt buộc)
                <input name="reference" maxLength={100} className={input} />
              </label>
              <p className="text-xs text-muted-foreground">
                Tiền mặt: chụp phiếu thu giấy. Chuyển khoản: chụp chứng từ giao
                dịch thực tế.
              </p>
              <HandoverEvidenceInput
                kind="deposit"
                contract={id}
                files={files}
                onChange={setFiles}
                disabled={action.isPending || !!pending}
                onBusyChange={setUploading}
              />
              <label className="block text-sm">
                Ghi chú
                <textarea name="note" maxLength={500} className={input} />
              </label>
              <button
                disabled={uploading || !files.length}
                className="rounded-xl bg-primary px-4 py-2 text-white disabled:opacity-50"
              >
                {pending
                  ? "Đang chờ xác nhận"
                  : action.isPending
                    ? "Đang gửi…"
                    : "Gửi minh chứng"}
              </button>
            </fieldset>
          </form>
        ) : (
          <p className="text-sm">
            Không còn tiền cọc phải nộp theo sổ hiện tại.
          </p>
        ))}
      {list.error && (
        <p role="alert" className="text-danger">
          {apiErrorMessage(list.error)}
        </p>
      )}
      <div className="max-h-[600px] space-y-3 overflow-y-auto">
        {list.data?.map((request) => (
          <RequestCard
            key={request.id + "-" + request.version}
            request={request}
            base={base}
            canReview={canReview}
          />
        ))}
      </div>
      {message && (
        <p role="status" className="text-sm">
          {message}
        </p>
      )}
    </section>
  );
}
function RequestCard({
  request: r,
  base,
  canReview,
}: {
  request: DepositRequest;
  base: string;
  canReview: boolean;
}) {
  const action = useDepositActions(),
    client = useQueryClient(),
    lock = useRef(false);
  const [actual, setActual] = useState(String(r.amount)),
    [reason, setReason] = useState(""),
    [consent, setConsent] = useState(false),
    [error, setError] = useState("");
  async function review(approve: boolean) {
    if (
      lock.current ||
      !reason.trim() ||
      (approve && (!consent || !r.images?.length))
    )
      return;
    lock.current = true;
    setError("");
    try {
      await action.mutateAsync({
        path: base + `/transfer-requests/${r.id}/review`,
        body: {
          approve,
          reason: reason.trim(),
          actualAmount: approve ? Number(actual) : null,
          confirmed: approve && consent,
          version: r.version,
        },
      });
      await client.invalidateQueries();
    } catch (e) {
      setError(apiErrorMessage(e));
    } finally {
      lock.current = false;
    }
  }
  return (
    <article className="space-y-2 rounded-xl bg-muted p-3 text-sm">
      <p className="font-semibold">
        {r.payment_method === "CASH" ? "Tiền mặt" : "Chuyển khoản"} · Khai báo{" "}
        {formatCurrency(Number(r.amount))} ·{" "}
        {r.status === "PENDING"
          ? "Chờ xác nhận"
          : r.status === "CONFIRMED"
            ? "Đã xác nhận thủ công"
            : "Từ chối"}
      </p>
      <p>
        {r.bank_reference} · {formatDate(r.created_at, true)}
      </p>
      <p className="break-words">{r.evidence}</p>
      {r.actual_confirmed_amount != null && (
        <p>Thực nhận: {formatCurrency(Number(r.actual_confirmed_amount))}</p>
      )}
      {r.reviewed_at && (
        <p>
          {r.reviewer_name} · {formatDate(r.reviewed_at, true)} ·{" "}
          {r.review_reason}
        </p>
      )}
      <EvidenceGalleryDisclosure kind="deposit" files={r.images ?? []} />
      {canReview && r.status === "PENDING" && (
        <fieldset disabled={action.isPending} className="space-y-3">
          {!r.images?.length && (
            <p className="text-warning">
              Yêu cầu cũ thiếu ảnh. Cần bổ sung bằng yêu cầu mới trước khi xác
              nhận.
            </p>
          )}
          <label className="block">
            Số tiền thực nhận
            <CurrencyInput
              min="0.01"
              step="0.01"
              className={input}
              value={actual}
              onChange={(e) => {
                setActual(e.target.value);
                setConsent(false);
              }}
            />
          </label>
          {Number(actual) !== Number(r.amount) && (
            <p className="text-warning">
              Số thực nhận khác số khai báo. Hãy ghi rõ lý do đối chiếu.
            </p>
          )}
          <label className="block">
            Kết quả kiểm tra / lý do
            <textarea
              maxLength={1000}
              className={input}
              value={reason}
              onChange={(e) => {
                setReason(e.target.value);
                setConsent(false);
              }}
            />
          </label>
          <label className="flex items-start gap-2">
            <input
              type="checkbox"
              checked={consent}
              onChange={(e) => setConsent(e.target.checked)}
            />
            {DEPOSIT_CONSENT}
          </label>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={
                !consent ||
                !reason.trim() ||
                !r.images?.length ||
                Number(actual) <= 0
              }
              className="rounded-xl bg-primary px-3 py-2 text-white disabled:opacity-50"
              onClick={() => void review(true)}
            >
              Xác nhận đã thu tiền
            </button>
            <button
              type="button"
              disabled={!reason.trim()}
              className="rounded-xl border px-3 py-2"
              onClick={() => void review(false)}
            >
              Từ chối
            </button>
          </div>
        </fieldset>
      )}
      {error && (
        <p role="alert" className="text-danger">
          {error}
        </p>
      )}
    </article>
  );
}
